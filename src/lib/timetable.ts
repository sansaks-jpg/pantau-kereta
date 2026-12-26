import { readFile } from "node:fs/promises";
import path from "node:path";
import { desc, lt } from "drizzle-orm";
import { db } from "@/db";
import { timetableSnapshots } from "@/db/schema";
import { fetchKrlTrips, mergeKrl } from "./krl.mjs";

const DAY = 24 * 3600e3;
const RETRY = 30 * 60e3;

type Trips = { meta: { krlLive?: { fetchedAt: string } } } & Record<string, unknown>;

const readData = async (name: string) => JSON.parse(await readFile(path.join(process.cwd(), "public", "data", name), "utf8"));

let bundled: Promise<Trips> | null = null;
let cache: { at: number; body: string; fetchedAt: number } | null = null;
let refreshing = false;
let lastAttempt = 0;

/** Newest timetable: the DB snapshot if it is newer than the bundled file. */
export async function currentTimetable(): Promise<{ body: string; fetchedAt: number }> {
  if (cache && Date.now() - cache.at < 5 * 60e3) return cache;
  bundled ??= readData("trips.json");
  const base = await bundled;
  let data = base;
  let fetchedAt = Date.parse(base.meta.krlLive?.fetchedAt ?? "") || 0;
  if (db) {
    try {
      const [snap] = await db.select().from(timetableSnapshots).orderBy(desc(timetableSnapshots.fetchedAt)).limit(1);
      if (snap && snap.fetchedAt.getTime() > fetchedAt) {
        fetchedAt = snap.fetchedAt.getTime();
        data = mergeKrl(base, { trips: snap.trips as unknown[], sourceUpdatedAt: snap.sourceUpdatedAt, fetchedAt: snap.fetchedAt.toISOString() }) as Trips;
      }
    } catch (e) {
      console.error("timetable: database unavailable, serving bundled file", e);
    }
  }
  cache = { at: Date.now(), body: JSON.stringify(data), fetchedAt };
  return cache;
}

/** Pull a fresh KRL timetable if the current one is older than a day. Safe to call on every request. */
export async function refreshIfStale(fetchedAt: number) {
  if (!db || refreshing || Date.now() - fetchedAt < DAY || Date.now() - lastAttempt < RETRY) return;
  refreshing = true;
  lastAttempt = Date.now();
  try {
    const snap = await fetchKrlTrips(await readData("network.json"));
    await db.insert(timetableSnapshots).values({ sourceUpdatedAt: snap.sourceUpdatedAt, tripCount: snap.trips.length, trips: snap.trips });
    await db.delete(timetableSnapshots).where(lt(timetableSnapshots.fetchedAt, new Date(Date.now() - 14 * DAY)));
    cache = null;
  } catch (e) {
    console.error("timetable: refresh failed", e);
  } finally {
    refreshing = false;
  }
}
