import { createHash } from "node:crypto";
import { and, count, eq, gt, lt, ne } from "drizzle-orm";
import { db } from "@/db";
import { livePings } from "@/db/schema";
import { haversineM, MAX_ACCURACY_M, verifyMotionFix, verifySingleFix, type GpsSample } from "@/lib/livematch.mjs";
import { currentTimetable } from "@/lib/timetable";

export const dynamic = "force-dynamic";

// Persistent live GPS calibration:
// - 1 verified onboard rider is enough to broadcast immediately to ALL users (MIN_QUORUM_RIDERS = 1).
// - Protected by multi-layer anti-cheat: kinematic track proof, per-line physical speed limits,
//   timestamp freshness, geodesic chord consistency, sensor velocity cross-check, per-device
//   anti-teleport & delay-jump guards, multi-rider outlier rejection, per-IP rate limiting,
//   and community suspicious-report flagging (PATCH).
const CALIBRATION_TTL = 3 * 3600e3;
const STATION_SYNC_WINDOW = 20 * 60e3;
const HALF_LIFE_SEC = 20 * 60;
const MIN_QUORUM_RIDERS = 1;
const MIN_PING_GAP_MS = 5_000;
const SWITCH_TRIP_COOLDOWN_MS = 60_000;
const IP_WINDOW_MS = 60_000;
const MAX_POSTS_PER_IP_MIN = 15;
const FLAG_CLEAR_THRESHOLD = 2; // 2 independent users flagging a single-rider ping clears it

const DEVICE_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const TRIP_RE = /^[a-zA-Z0-9_.:-]{1,64}$/;

const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 32);

// Bounded in-memory anti-cheat trackers (complements DB-backed checks without requiring schema migrations)
type DeviceTrailEntry = { lat: number; lng: number; ts: number; tripId: string; date: string; delaySec: number; maxKmh: number };
const deviceTrail = new Map<string, DeviceTrailEntry>();
const ipRate = new Map<string, number[]>();
const liveFlags = new Map<string, Map<string, number>>(); // `${date}|${tripId}` -> Map<ipHash, ts>

function pruneMaps(nowMs: number) {
  if (deviceTrail.size > 5000) {
    for (const [k, v] of deviceTrail) if (nowMs - v.ts > CALIBRATION_TTL) deviceTrail.delete(k);
  }
  if (ipRate.size > 5000) {
    for (const [k, arr] of ipRate) if (!arr.length || nowMs - arr[arr.length - 1] > IP_WINDOW_MS) ipRate.delete(k);
  }
  if (liveFlags.size > 1000) {
    for (const [k, m] of liveFlags) {
      for (const [ik, ts] of m) if (nowMs - ts > CALIBRATION_TTL) m.delete(ik);
      if (!m.size) liveFlags.delete(k);
    }
  }
}

function checkIpRate(ipHash: string, nowMs: number): boolean {
  const arr = (ipRate.get(ipHash) ?? []).filter((t) => nowMs - t < IP_WINDOW_MS);
  if (arr.length >= MAX_POSTS_PER_IP_MIN) {
    ipRate.set(ipHash, arr);
    return false;
  }
  arr.push(nowMs);
  ipRate.set(ipHash, arr);
  return true;
}

function clientIp(req: Request): string {
  return (
    req.headers.get("cf-connecting-ip")?.trim() ||
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "local"
  );
}

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Outlier-resistant recency-weighted delay estimator.
 * - Filters outliers via MAD when >= 3 reports exist.
 * - Applies exponential time decay so newer GPS fixes smoothly dominate.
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

/** Trains with verified live GPS reports. Even 1 verified passenger broadcasts to all users. */
export async function GET() {
  if (!db) return Response.json({ trains: [], count: 0 });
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
      const confirmed = g.length >= MIN_QUORUM_RIDERS;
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
    return Response.json({ trains, count: trains.filter((t) => t.confirmed).length }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error(e);
    return Response.json({ trains: [], count: 0 }, { status: 503 });
  }
}

function validSample(s: unknown): s is GpsSample {
  if (!s || typeof s !== "object") return false;
  const o = s as Record<string, unknown>;
  if (
    typeof o.lat !== "number" || !Number.isFinite(o.lat) || o.lat < -11.5 || o.lat > 6.5 ||
    typeof o.lng !== "number" || !Number.isFinite(o.lng) || o.lng < 94.5 || o.lng > 141.5 ||
    typeof o.accuracy !== "number" || !Number.isFinite(o.accuracy) || o.accuracy < 0.5 || o.accuracy > MAX_ACCURACY_M ||
    typeof o.ts !== "number" || !Number.isFinite(o.ts)
  ) {
    return false;
  }
  if (o.speed !== undefined && o.speed !== null && (typeof o.speed !== "number" || !Number.isFinite(o.speed) || o.speed < -1)) {
    return false;
  }
  return true;
}

export async function POST(req: Request) {
  if (!db) return Response.json({ error: "Database belum dikonfigurasi." }, { status: 503 });
  const nowMs = Date.now();
  pruneMaps(nowMs);

  const ipHash = hash(`ip:${clientIp(req)}`);
  if (!checkIpRate(ipHash, nowMs)) {
    return Response.json({ error: "Terlalu banyak permintaan laporan GPS. Coba sebentar lagi." }, { status: 429 });
  }

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return Response.json({ error: "Format tidak dikenali." }, { status: 400 });
  }
  const { tripId, date, prev, curr, device, sync } = b ?? {};
  const isStationSync = sync === true;
  if (
    typeof tripId !== "string" || !TRIP_RE.test(tripId) ||
    typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) ||
    typeof device !== "string" || !DEVICE_RE.test(device) ||
    !validSample(curr) || (!isStationSync && !validSample(prev))
  ) {
    return Response.json({ error: "Verifikasi membutuhkan sampel GPS akurat (≤ 80 m)." }, { status: 400 });
  }

  const id = hash(device);

  // Per-device minimum interval & anti-teleport check (fast in-memory pre-check)
  const lastTrail = deviceTrail.get(id);
  if (lastTrail) {
    const gapMs = nowMs - lastTrail.ts;
    if (gapMs < MIN_PING_GAP_MS) {
      return Response.json({ error: "Pembaruan terlalu cepat, tunggu beberapa detik." }, { status: 429 });
    }
    if (gapMs > 0 && gapMs < 3600e3) {
      const jumpM = haversineM(lastTrail.lat, lastTrail.lng, curr.lat, curr.lng);
      const maxReachKmh = Math.max(lastTrail.maxKmh || 145, 165) * 1.25;
      if (jumpM > 300 && (jumpM / (gapMs / 1000)) * 3.6 > maxReachKmh) {
        return Response.json({ error: "Terdeteksi lonjakan lokasi tidak wajar / teleport (anti-cheat GPS)." }, { status: 422 });
      }
    }
  }

  try {
    const [existing] = await db
      .select({
        tripId: livePings.tripId,
        serviceDate: livePings.serviceDate,
        delaySec: livePings.delaySec,
        updatedAt: livePings.updatedAt,
      })
      .from(livePings)
      .where(eq(livePings.device, id))
      .limit(1);

    // Cooldown when jumping to a different train without retracting first
    if (existing && (existing.tripId !== tripId || existing.serviceDate !== date)) {
      const sinceMs = nowMs - existing.updatedAt.getTime();
      if (sinceMs < SWITCH_TRIP_COOLDOWN_MS) {
        return Response.json({ error: "Tunggu 1 menit atau batalkan laporan lama sebelum pindah kereta." }, { status: 429 });
      }
    }

    const tt = await currentTimetable();
    let m:
      | { delay: number; speedMs: number; maxKmh: number; error?: undefined }
      | { error: string; delay?: undefined; speedMs?: undefined; maxKmh?: undefined };

    if (isStationSync) {
      // Only allow single-fix station dwell sync if this device was ALREADY motion-verified on this exact trip
      const validExisting =
        existing &&
        existing.tripId === tripId &&
        existing.serviceDate === date &&
        nowMs - existing.updatedAt.getTime() < STATION_SYNC_WINDOW;
      if (!validExisting) {
        return Response.json({ error: "Perlu verifikasi gerak terlebih dahulu." }, { status: 422 });
      }
      m = await verifySingleFix(tt, { tripId, date, curr });
    } else {
      m = await verifyMotionFix(tt, {
        tripId,
        date,
        prev: prev as GpsSample,
        curr,
      });
    }

    if (m.error !== undefined) {
      return Response.json({ error: m.error }, { status: 422 });
    }

    // Anti-delay-jump check on same train (prevents spoofing a sudden +40 min jump mid-ride)
    if (existing && existing.tripId === tripId && existing.serviceDate === date) {
      const elapsedSec = Math.max(1, (nowMs - existing.updatedAt.getTime()) / 1000);
      if (elapsedSec < 900) {
        const maxAllowedJump = isStationSync ? 480 : Math.max(180, elapsedSec * 1.5 + 120);
        if (Math.abs(m.delay - existing.delaySec) > maxAllowedJump) {
          return Response.json({ error: "Perubahan selisih waktu terlalu drastis (anti-cheat GPS)." }, { status: 422 });
        }
      }
    }

    // Multi-rider consensus outlier shield: if >= 2 other riders already agree on this train,
    // reject a single wildly conflicting spoof (> 12 min away from their median).
    const otherPeers = await db
      .select({ delaySec: livePings.delaySec, updatedAt: livePings.updatedAt })
      .from(livePings)
      .where(
        and(
          eq(livePings.tripId, tripId),
          eq(livePings.serviceDate, date),
          ne(livePings.device, id),
          gt(livePings.updatedAt, new Date(nowMs - 30 * 60e3)),
        ),
      );
    if (otherPeers.length >= 2) {
      const med = median(otherPeers.map((p) => p.delaySec));
      if (Math.abs(m.delay - med) > 12 * 60) {
        return Response.json({ error: "Posisi jauh berbeda dari konsensus penumpang lain di kereta ini (anti-cheat)." }, { status: 422 });
      }
    }

    // Rate-limit multi-device bot floods from one network
    const [{ n }] = await db
      .select({ n: count() })
      .from(livePings)
      .where(and(eq(livePings.ipHash, ipHash), ne(livePings.device, id), gt(livePings.updatedAt, new Date(nowMs - CALIBRATION_TTL))));
    if (n >= 5) return Response.json({ error: "Terlalu banyak perangkat aktif dari jaringan ini." }, { status: 429 });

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

    deviceTrail.set(id, { lat: curr.lat, lng: curr.lng, ts: nowMs, tripId, date, delaySec: m.delay, maxKmh: m.maxKmh });
    // Clear stale flags once fresh verified motion updates arrive
    if (!isStationSync) liveFlags.delete(`${date}|${tripId}`);

    const peers = await db
      .select({ delaySec: livePings.delaySec, updatedAt: livePings.updatedAt })
      .from(livePings)
      .where(and(eq(livePings.tripId, tripId), eq(livePings.serviceDate, date), gt(livePings.updatedAt, new Date(nowMs - CALIBRATION_TTL))));
    const confirmed = peers.length >= MIN_QUORUM_RIDERS;
    const aggDelay = aggregateDelay(peers, nowMs);
    return Response.json({ delay: aggDelay, riders: peers.length, confirmed });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Laporan posisi belum bisa disimpan." }, { status: 503 });
  }
}

/** Community anti-cheat safeguard: flag a suspicious single-rider live GPS calibration. */
export async function PATCH(req: Request) {
  if (!db) return Response.json({ error: "Database belum dikonfigurasi." }, { status: 503 });
  const nowMs = Date.now();
  pruneMaps(nowMs);

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return Response.json({ error: "Format tidak dikenali." }, { status: 400 });
  }
  const { tripId, date } = b ?? {};
  if (typeof tripId !== "string" || !TRIP_RE.test(tripId) || typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return Response.json({ error: "Parameter kereta tidak valid." }, { status: 400 });
  }

  const ipHash = hash(`ip:${clientIp(req)}`);
  const key = `${date}|${tripId}`;
  try {
    const active = await db
      .select({ device: livePings.device, ipHash: livePings.ipHash })
      .from(livePings)
      .where(and(eq(livePings.tripId, tripId), eq(livePings.serviceDate, date), gt(livePings.updatedAt, new Date(nowMs - CALIBRATION_TTL))));
    if (!active.length) return Response.json({ ok: true, cleared: false, flags: 0 });
    // Multi-rider consensus (>= 2 independent riders) cannot be grief-cleared by anonymous flags
    if (active.length >= 2) {
      return Response.json({
        ok: true,
        cleared: false,
        flags: 0,
        message: "Posisi ini sudah dikonfirmasi beberapa penumpang. Ikut bagikan GPS jika kamu di kereta ini.",
      });
    }

    let flaggers = liveFlags.get(key);
    if (!flaggers) {
      flaggers = new Map();
      liveFlags.set(key, flaggers);
    }
    for (const [k, ts] of flaggers) if (nowMs - ts > CALIBRATION_TTL) flaggers.delete(k);
    flaggers.set(ipHash, nowMs);

    if (flaggers.size >= FLAG_CLEAR_THRESHOLD) {
      await db.delete(livePings).where(and(eq(livePings.tripId, tripId), eq(livePings.serviceDate, date)));
      liveFlags.delete(key);
      return Response.json({ ok: true, cleared: true, flags: flaggers.size, message: "Kalibrasi mencurigakan dihapus dan dikembalikan ke jadwal." });
    }
    return Response.json({
      ok: true,
      cleared: false,
      flags: flaggers.size,
      message: `Laporan kejanggalan dicatat (${flaggers.size}/${FLAG_CLEAR_THRESHOLD}). Jika 1 pengguna lain juga melapor, posisi otomatis dikembalikan ke jadwal.`,
    });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Gagal mencatat laporan." }, { status: 503 });
  }
}

export async function DELETE(req: Request) {
  const device = new URL(req.url).searchParams.get("device");
  if (db && device && DEVICE_RE.test(device)) {
    const id = hash(device);
    deviceTrail.delete(id);
    try {
      await db.delete(livePings).where(eq(livePings.device, id));
    } catch (e) {
      console.error(e);
    }
  }
  return Response.json({ ok: true });
}
