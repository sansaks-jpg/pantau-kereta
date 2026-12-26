// Server-side kinematic + anti-cheat verification of a rider's GPS samples against the timetable and track.
// One verified passenger on the train is enough to broadcast live GPS calibration to all users,
// while strict physical & anti-spoofing checks prevent fake GPS, teleport, and replay cheats.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Engine, jakartaClock } from "../engine/sched.js";
import { haversineM, isSuspiciousSample, matchTrip, maxSpeedKmhForLine } from "../engine/match.js";

const readData = async (name) => JSON.parse(await readFile(path.join(process.cwd(), "public", "data", name), "utf8"));

export { haversineM };

export const MAX_TRACK_DIST_M = 120;
export const MAX_ACCURACY_M = 80;
export const MIN_FORWARD_M = 50;
export const MIN_SPEED_KMH = 10;
export const MAX_SPEED_KMH = 365;
export const MIN_DELAY_SEC = -8 * 60;
export const MAX_DELAY_SEC = 2 * 3600;
export const MAX_CLOCK_SKEW_MS = 90_000; // Reject replayed or future-dated GPS payloads

let base = null;
let cached = null;

async function engine(trips) {
  base ??= Promise.all([readData("network.json"), readData("kai.json"), readData("freight.json")]);
  const [net, kai, freight] = await base;
  if (!cached || cached.stamp !== trips.fetchedAt) {
    const E = new Engine(net, JSON.parse(trips.body), kai);
    if (freight) E.addFreight(freight);
    cached = { stamp: trips.fetchedAt, E };
  }
  return cached.E;
}

/**
 * Verifies 2 consecutive GPS samples along the trip's track to prove the user is genuinely
 * riding this train and not spoofing location, replaying old timestamps, or teleporting.
 */
export async function verifyMotionFix(timetable, { tripId, date, prev, curr }) {
  if (isSuspiciousSample(prev, MAX_ACCURACY_M) || isSuspiciousSample(curr, MAX_ACCURACY_M)) {
    return { error: "Sampel GPS tidak valid atau terindikasi tidak wajar (anti-cheat)." };
  }
  const nowMs = Date.now();
  if (Math.abs(nowMs - curr.ts) > MAX_CLOCK_SKEW_MS) {
    return { error: "Waktu sampel GPS tidak sinkron dengan jam server (anti-cheat)." };
  }
  const dtSec = (curr.ts - prev.ts) / 1000;
  if (!Number.isFinite(dtSec) || dtSec < 4 || dtSec > 150) {
    return { error: "Rentang waktu dua sampel GPS tidak valid (harus 4–150 detik)." };
  }

  const E = await engine(timetable);
  const now = jakartaClock();
  const days = Math.round((Date.parse(now.date) - Date.parse(date)) / 864e5);
  if (days !== 0 && days !== 1) return { error: "Kereta ini bukan perjalanan hari ini." };
  const trip = E.day(date).byId.get(tripId);
  if (!trip) return { error: "Kereta tidak ada di jadwal." };

  const line = E.lines.get(trip.line);
  const maxKmh = maxSpeedKmhForLine(line);
  const nowSec = now.sec + days * 86400;
  const m1 = matchTrip(E, trip, nowSec - dtSec, [prev.lng, prev.lat]);
  const m2 = matchTrip(E, trip, nowSec, [curr.lng, curr.lat]);

  if (!m1 || !m2 || m1.dist > MAX_TRACK_DIST_M || m2.dist > MAX_TRACK_DIST_M) {
    return { error: "Posisimu belum tepat di jalur rel kereta ini (harus ≤ 120 m dari rel)." };
  }

  // Geodesic chord consistency prevents loop-snap spoofing & teleport jumps
  const chordM = haversineM(prev.lat, prev.lng, curr.lat, curr.lng);
  if (chordM < 25) {
    return { error: "Perpindahan fisik GPS terlalu kecil. Tunggu kereta benar-benar melaju." };
  }
  const chordKmh = (chordM / dtSec) * 3.6;
  if (chordKmh > maxKmh * 1.15) {
    return { error: `Lonjakan perpindahan GPS (${Math.round(chordKmh)} km/jam) melebihi batas fisik kereta (anti-cheat).` };
  }

  const ds = m2.s - m1.s;
  if (ds < MIN_FORWARD_M) {
    return { error: `Arah gerak belum cocok atau kereta masih diam. Tunggu kereta melaju searah tujuan (≥ ${MIN_FORWARD_M} m).` };
  }
  const speedKmh = (ds / dtSec) * 3.6;
  if (speedKmh < MIN_SPEED_KMH || speedKmh > maxKmh) {
    return { error: `Kecepatan (${Math.round(speedKmh)} km/jam) tidak sesuai batas fisik kereta ini (maks ${maxKmh} km/jam).` };
  }

  // Cross-check optional hardware GPS velocity sensor when reported by the device
  if (typeof curr.speed === "number" && Number.isFinite(curr.speed) && curr.speed >= 0) {
    const sensorKmh = curr.speed * 3.6;
    if (sensorKmh > maxKmh * 1.25 || Math.abs(sensorKmh - speedKmh) > Math.max(55, maxKmh * 0.65)) {
      return { error: "Kecepatan sensor GPS tidak konsisten dengan perpindahan (anti-cheat)." };
    }
  }

  if (m2.delay < MIN_DELAY_SEC || m2.delay > MAX_DELAY_SEC) {
    return { error: "Selisih waktu terlalu jauh dari jadwal kereta ini. Pastikan memilih kereta yang benar." };
  }
  return { delay: Math.round(m2.delay), speedMs: Number((ds / dtSec).toFixed(1)), maxKmh };
}

/**
 * Verifies a single GPS fix for an already motion-verified onboard rider (e.g. syncing a station dwell).
 */
export async function verifySingleFix(timetable, { tripId, date, curr }) {
  if (isSuspiciousSample(curr, MAX_ACCURACY_M)) {
    return { error: "Sampel GPS tidak valid (anti-cheat)." };
  }
  if (Math.abs(Date.now() - curr.ts) > MAX_CLOCK_SKEW_MS) {
    return { error: "Waktu sampel GPS tidak sinkron dengan jam server." };
  }
  const E = await engine(timetable);
  const now = jakartaClock();
  const days = Math.round((Date.parse(now.date) - Date.parse(date)) / 864e5);
  if (days !== 0 && days !== 1) return { error: "Kereta ini bukan perjalanan hari ini." };
  const trip = E.day(date).byId.get(tripId);
  if (!trip) return { error: "Kereta tidak ada di jadwal." };
  const line = E.lines.get(trip.line);
  const maxKmh = maxSpeedKmhForLine(line);
  if (typeof curr.speed === "number" && Number.isFinite(curr.speed) && curr.speed * 3.6 > maxKmh * 1.25) {
    return { error: "Kecepatan GPS melebihi batas fisik kereta (anti-cheat)." };
  }
  const nowSec = now.sec + days * 86400;
  const m = matchTrip(E, trip, nowSec, [curr.lng, curr.lat]);
  if (!m || m.dist > MAX_TRACK_DIST_M) {
    return { error: "Posisi keluar dari koridor rel." };
  }
  if (m.delay < MIN_DELAY_SEC || m.delay > MAX_DELAY_SEC) {
    return { error: "Selisih waktu di luar batas wajar." };
  }
  return { delay: Math.round(m.delay), speedMs: 0, maxKmh };
}
