// Server-side check of a rider's GPS fix or station check-in against the timetable and track.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Engine, jakartaClock } from "../engine/sched.js";
import { matchTrip } from "../engine/match.js";

const readData = async (name) => JSON.parse(await readFile(path.join(process.cwd(), "public", "data", name), "utf8"));

let base = null;
let cached = null;

async function engine(trips) {
  base ??= Promise.all([readData("network.json"), readData("kai.json")]);
  const [net, kai] = await base;
  if (!cached || cached.stamp !== trips.fetchedAt) cached = { stamp: trips.fetchedAt, E: new Engine(net, JSON.parse(trips.body), kai) };
  return cached.E;
}

/** timetable: { body, fetchedAt }. Returns { delay } or { error }. */
export async function matchFix(timetable, { tripId, date, lat, lng }) {
  const E = await engine(timetable);
  const now = jakartaClock();
  const days = Math.round((Date.parse(now.date) - Date.parse(date)) / 864e5);
  if (days !== 0 && days !== 1) return { error: "Kereta ini bukan perjalanan hari ini." };
  const trip = E.day(date).byId.get(tripId);
  if (!trip) return { error: "Kereta tidak ada di jadwal." };
  const t = now.sec + days * 86400;
  const m = matchTrip(E, trip, t, [lng, lat]);
  if (!m || m.dist > 500) return { error: "Posisimu terlalu jauh dari jalur kereta ini. Lapor saat berada di kereta atau stasiun." };
  if (m.delay < -20 * 60 || m.delay > 4 * 3600) return { error: "Posisimu tidak cocok dengan jam kereta ini. Pilih kereta yang lain." };
  return { delay: Math.round(m.delay) };
}

/** Manual station check-in fallback when GPS is weak inside carriages or tunnels. */
export async function matchStation(timetable, { tripId, date, stationId }) {
  const E = await engine(timetable);
  const now = jakartaClock();
  const days = Math.round((Date.parse(now.date) - Date.parse(date)) / 864e5);
  if (days !== 0 && days !== 1) return { error: "Kereta ini bukan perjalanan hari ini." };
  const trip = E.day(date).byId.get(tripId);
  if (!trip) return { error: "Kereta tidak ada di jadwal." };
  const idx = trip.sids.indexOf(stationId);
  if (idx < 0) return { error: "Stasiun tidak ada pada rute kereta ini." };
  const t = now.sec + days * 86400;
  const V = E.vtimes(trip);
  const scheduled = Math.max(idx === 0 ? Math.min(t, V.dep[0]) : V.arr[idx], Math.min(t, V.dep[idx]));
  const delay = Math.round(t - scheduled);
  if (delay < -20 * 60 || delay > 4 * 3600) return { error: "Waktu laporan terlalu jauh dari jadwal kereta ini." };
  return { delay };
}
