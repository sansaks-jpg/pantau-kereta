import { createHash } from "node:crypto";
import { and, count, eq, gt, lt, ne } from "drizzle-orm";
import { db } from "@/db";
import { livePings } from "@/db/schema";
import { matchFix, matchStation } from "@/lib/livematch.mjs";
import { currentTimetable } from "@/lib/timetable";

export const dynamic = "force-dynamic";

// Persistent schedule calibration: stays active up to 3 hours even after a rider's GPS disconnects.
const CALIBRATION_TTL = 3 * 3600e3;
const HALF_LIFE_SEC = 25 * 60; // newer reports get higher weight via exponential decay
const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 32);

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Outlier-resistant recency-weighted delay estimator.
 * - Filters extreme outlier reports via MAD when >= 3 reports exist.
 * - Applies exponential time decay (25 min half-life) so newer reports steer the offset
 *   while older reports keep the train calibrated even when GPS drops.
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

/** Trains with calibrated schedule offsets from passenger position reports. */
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
      return {
        id: newest.tripId,
        date: newest.serviceDate,
        delay: aggregateDelay(g, nowMs),
        riders: g.length,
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

export async function POST(req: Request) {
  if (!db) return Response.json({ error: "Database belum dikonfigurasi." }, { status: 503 });
  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return Response.json({ error: "Format tidak dikenali." }, { status: 400 });
  }
  const { tripId, date, lat, lng, accuracy, speed, device, stationId } = b ?? {};
  if (
    typeof tripId !== "string" || tripId.length > 60 ||
    typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) ||
    typeof device !== "string" || device.length < 8 || device.length > 64
  ) {
    return Response.json({ error: "Data laporan tidak lengkap." }, { status: 400 });
  }
  const isManual = typeof stationId === "string" && stationId.length > 0 && stationId.length <= 32;
  if (!isManual) {
    if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return Response.json({ error: "Data lokasi tidak lengkap." }, { status: 400 });
    }
    if (typeof accuracy !== "number" || !(accuracy <= 500)) {
      return Response.json({ error: "Akurasi GPS terlalu rendah (>500 m). Coba dekat jendela atau pilih stasiun manual." }, { status: 422 });
    }
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const id = hash(device);
  const ipHash = hash(`ip:${ip}`);
  try {
    const tt = await currentTimetable();
    const m = isManual
      ? await matchStation(tt, { tripId, date, stationId: stationId as string })
      : await matchFix(tt, { tripId, date, lat: lat as number, lng: lng as number });
    if (m.error !== undefined) {
      return Response.json({ error: m.error }, { status: 422 });
    }
    const nowMs = Date.now();
    // one network cannot flood fake crowd consensus
    const [{ n }] = await db
      .select({ n: count() })
      .from(livePings)
      .where(and(eq(livePings.ipHash, ipHash), ne(livePings.device, id), gt(livePings.updatedAt, new Date(nowMs - CALIBRATION_TTL))));
    if (n >= 8) return Response.json({ error: "Terlalu banyak perangkat dari jaringan ini." }, { status: 429 });
    const row = {
      tripId,
      serviceDate: date,
      ipHash,
      delaySec: m.delay,
      speed: typeof speed === "number" && speed >= 0 && speed < 110 ? speed : null,
      updatedAt: new Date(nowMs),
    };
    await db.insert(livePings).values({ device: id, ...row }).onConflictDoUpdate({ target: livePings.device, set: row });
    await db.delete(livePings).where(lt(livePings.updatedAt, new Date(nowMs - CALIBRATION_TTL)));
    return Response.json({ delay: m.delay });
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
