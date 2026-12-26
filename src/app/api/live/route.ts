import { createHash } from "node:crypto";
import { and, count, eq, gt, lt, ne } from "drizzle-orm";
import { db } from "@/db";
import { livePings } from "@/db/schema";
import { verifyMotionFix } from "@/lib/livematch.mjs";
import { currentTimetable } from "@/lib/timetable";

export const dynamic = "force-dynamic";

// Persistent schedule calibration: stays active up to 3 hours even after a rider's GPS disconnects.
const CALIBRATION_TTL = 3 * 3600e3;
const HALF_LIFE_SEC = 25 * 60; // newer reports carry more weight
const MIN_QUORUM_RIDERS = 2; // require >= 2 independent devices/networks before moving a train globally
const MAX_ACCURACY_M = 80;
const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 32);

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Outlier-resistant recency-weighted delay estimator.
 * - Filters outliers via MAD when >= 3 reports exist.
 * - Applies exponential time decay (25 min half-life) so newer reports smoothly adjust the offset.
 */
function aggregateDelay(rows: { delaySec: number; updatedAt: Date }[], nowMs: number): number {
  if (rows.length === 1) return rows[0].delaySec;
  let filtered = rows;
  if (rows.length >= 3) {
    const med = median(rows.map((r) => r.delaySec));
    const mad = Math.max(90, median(rows.map((r) => Math.abs(r.delaySec - med))));
    const kept = rows.filter((r) => Math.abs(r.delaySec - med) <= 2.5 * mad);
    if (kept.length) filtered = kept;
  }
  let wSum = 0;
  let vSum = 0;
  for (const r of filtered) {
    const ageSec = Math.max(0, (nowMs - r.updatedAt.getTime()) / 1000);
    const w = Math.exp((-Math.LN2 * ageSec) / HALF_LIFE_SEC);
    wSum += w;
    vSum += w * r.delaySec;
  }
  return Math.round(vSum / wSum);
}

/** Trains with verified passenger calibration reports. Global shift requires >= 2 independent riders. */
export async function GET() {
  if (!db) return Response.json({ trains: [] });
  try {
    const nowMs = Date.now();
    const rows = await db.select().from(livePings).where(gt(livePings.updatedAt, new Date(nowMs - CALIBRATION_TTL)));
    const groups = new Map<string, typeof rows>();
    for (const r of rows) {
      const k = `${r.serviceDate}|${r.tripId}`;
      groups.set(k, [...(groups.get(k) ?? []), r]);
    }
    const trains = [...groups.values()].map((g) => {
      const newest = g.reduce((a, b) => (a.updatedAt > b.updatedAt ? a : b));
      const uniqueIps = new Set(g.map((r) => r.ipHash)).size;
      const confirmed = g.length >= MIN_QUORUM_RIDERS && uniqueIps >= MIN_QUORUM_RIDERS;
      return {
        id: newest.tripId,
        date: newest.serviceDate,
        delay: aggregateDelay(g, nowMs),
        riders: g.length,
        confirmed,
        speed: newest.speed,
        age: Math.max(0, Math.round((nowMs - newest.updatedAt.getTime()) / 1000)),
      };
    });
    return Response.json({ trains }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error(e);
    return Response.json({ trains: [] }, { status: 503 });
  }
}

function validSample(s: unknown): s is { lat: number; lng: number; accuracy: number; ts: number } {
  if (!s || typeof s !== "object") return false;
  const o = s as Record<string, unknown>;
  return (
    typeof o.lat === "number" && Number.isFinite(o.lat) &&
    typeof o.lng === "number" && Number.isFinite(o.lng) &&
    typeof o.accuracy === "number" && o.accuracy > 0 && o.accuracy <= MAX_ACCURACY_M &&
    typeof o.ts === "number" && Number.isFinite(o.ts)
  );
}

export async function POST(req: Request) {
  if (!db) return Response.json({ error: "Database belum dikonfigurasi." }, { status: 503 });
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return Response.json({ error: "Format tidak dikenali." }, { status: 400 });
  }
  const { tripId, date, prev, curr, device } = b ?? {};
  if (
    typeof tripId !== "string" || tripId.length > 60 ||
    typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) ||
    typeof device !== "string" || device.length < 8 || device.length > 64 ||
    !validSample(prev) || !validSample(curr)
  ) {
    return Response.json({ error: "Verifikasi membutuhkan 2 sampel GPS akurat (≤ 80 m)." }, { status: 400 });
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const id = hash(device);
  const ipHash = hash(`ip:${ip}`);
  try {
    const tt = await currentTimetable();
    const m = await verifyMotionFix(tt, { tripId, date, prev, curr });
    if (m.error !== undefined) {
      return Response.json({ error: m.error }, { status: 422 });
    }
    const nowMs = Date.now();
    // Prevent same network from forging quorum
    const [{ n }] = await db
      .select({ n: count() })
      .from(livePings)
      .where(and(eq(livePings.ipHash, ipHash), ne(livePings.device, id), gt(livePings.updatedAt, new Date(nowMs - CALIBRATION_TTL))));
    if (n >= 4) return Response.json({ error: "Terlalu banyak perangkat dari jaringan ini." }, { status: 429 });

    const row = {
      tripId,
      serviceDate: date,
      ipHash,
      delaySec: m.delay,
      speed: m.speedMs,
      updatedAt: new Date(nowMs),
    };
    await db.insert(livePings).values({ device: id, ...row }).onConflictDoUpdate({ target: livePings.device, set: row });
    await db.delete(livePings).where(lt(livePings.updatedAt, new Date(nowMs - CALIBRATION_TTL)));

    // Check whether this train now has quorum (>= 2 independent riders)
    const peers = await db
      .select({ ipHash: livePings.ipHash })
      .from(livePings)
      .where(and(eq(livePings.tripId, tripId), eq(livePings.serviceDate, date), gt(livePings.updatedAt, new Date(nowMs - CALIBRATION_TTL))));
    const confirmed = peers.length >= MIN_QUORUM_RIDERS && new Set(peers.map((p) => p.ipHash)).size >= MIN_QUORUM_RIDERS;
    return Response.json({ delay: m.delay, riders: peers.length, confirmed });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Laporan posisi belum bisa disimpan." }, { status: 503 });
  }
}

export async function DELETE(req: Request) {
  const device = new URL(req.url).searchParams.get("device");
  if (db && device) {
    try {
      await db.delete(livePings).where(eq(livePings.device, hash(device)));
    } catch (e) {
      console.error(e);
    }
  }
  return Response.json({ ok: true });
}
