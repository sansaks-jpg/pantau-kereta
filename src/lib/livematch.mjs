// Server-side anti-trolling kinematic verification of a rider's GPS samples against the timetable and track.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Engine, jakartaClock } from "../engine/sched.js";
import { matchTrip } from "../engine/match.js";

const readData = async (name) => JSON.parse(await readFile(path.join(process.cwd(), "public", "data", name), "utf8"));

export const MAX_TRACK_DIST_M = 120;
export const MIN_FORWARD_M = 80;
export const MIN_SPEED_KMH = 12;
export const MAX_SPEED_KMH = 360;
export const MIN_DELAY_SEC = -8 * 60;
export const MAX_DELAY_SEC = 2 * 3600;

let base = null;
let cached = null;

async function engine(trips) {
  base ??= Promise.all([readData("network.json"), readData("kai.json")]);
  const [net, kai] = await base;
  if (!cached || cached.stamp !== trips.fetchedAt) cached = { stamp: trips.fetchedAt, E: new Engine(net, JSON.parse(trips.body), kai) };
  return cached.E;
}

/**
 * Verifies 2 consecutive GPS samples along the trip's track to prove the user is actually
 * riding this train (not standing at home near tracks, walking, or going the opposite way).
 */
export async function verifyMotionFix(timetable, { tripId, date, prev, curr }) {
  const E = await engine(timetable);
  const now = jakartaClock();
  const days = Math.round((Date.parse(now.date) - Date.parse(date)) / 864e5);
  if (days !== 0 && days !== 1) return { error: "Kereta ini bukan perjalanan hari ini." };
  const trip = E.day(date).byId.get(tripId);
  if (!trip) return { error: "Kereta tidak ada di jadwal." };

  const dtSec = (curr.ts - prev.ts) / 1000;
  if (!Number.isFinite(dtSec) || dtSec < 4 || dtSec > 180) {
    return { error: "Rentang waktu dua sampel GPS tidak valid. Tunggu kereta bergerak sebentar." };
  }
  const nowSec = now.sec + days * 86400;
  const m1 = matchTrip(E, trip, nowSec - dtSec, [prev.lng, prev.lat]);
  const m2 = matchTrip(E, trip, nowSec, [curr.lng, curr.lat]);

  if (!m1 || !m2 || m1.dist > MAX_TRACK_DIST_M || m2.dist > MAX_TRACK_DIST_M) {
    return { error: "Posisimu belum tepat di jalur rel kereta ini (harus ≤ 120 m dari rel)." };
  }
  const ds = m2.s - m1.s;
  if (ds < MIN_FORWARD_M) {
    return { error: "Arah gerak belum cocok atau kereta masih diam. Tunggu kereta melaju searah tujuan (≥ 80 m)." };
  }
  const speedKmh = (ds / dtSec) * 3.6;
  if (speedKmh < MIN_SPEED_KMH || speedKmh > MAX_SPEED_KMH) {
    return { error: `Kecepatan gerak (${Math.round(speedKmh)} km/jam) tidak sesuai pergerakan kereta.` };
  }
  if (m2.delay < MIN_DELAY_SEC || m2.delay > MAX_DELAY_SEC) {
    return { error: "Selisih waktu terlalu jauh dari jadwal kereta ini. Pastikan memilih kereta yang benar." };
  }
  return { delay: Math.round(m2.delay), speedMs: Number((ds / dtSec).toFixed(1)) };
}
