// Live onboard GPS calibration engine with multi-layer anti-cheat:
// 1. Clicking "Saya di kereta ini" verifies the rider is genuinely on the train via 2 accurate GPS fixes
//    (<= 80m accuracy, <= 120m from track) proving >= 50m physical forward movement along the route
//    within the train type's realistic speed envelope (per-line max km/h + anti-teleport + sensor check).
// 2. As soon as 1 passenger passes verification, the live GPS calibration immediately broadcasts to ALL users.
// 3. Subsequent station stops & departures sync to the server too, and the calibration persists up to 3 hours
//    even if the rider's GPS later disconnects.
import { haversineM, isSuspiciousSample, matchTrip, maxSpeedKmhForLine } from './match.js';
import { jakartaClock } from './sched.js';

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';
const IS_STATIC = process.env.NEXT_PUBLIC_STATIC_EXPORT === '1';
export const LIVE_ENABLED = true;

export const MAX_TRACK_DIST_M = 120;
export const MAX_ACCURACY_M = 80;
export const MIN_FORWARD_M = 50;
const MIN_SPEED_KMH = 10;
const MIN_DELAY_SEC = -8 * 60;
const MAX_DELAY_SEC = 2 * 3600;
const POLL_EVERY = 8000;
const RECALIBRATE_EVERY = 12000;
const CALIBRATION_TTL_MS = 3 * 3600e3;
const LS_KEY = 'pantau-kereta:calibrations';

const live = new Map(); // `${date}|${tripId}` -> { delay, riders, confirmed, speed, got, age, local? }
let share = null; // { id, date, label, watch, status, message, last, delay, anchor, progressM, verified }
let engineRef = null;
let onChange = () => {};

export const liveOf = (date, id) => {
  const v = live.get(`${date}|${id}`);
  if (!v) return null;
  const totalAge = v.age + (Date.now() - v.got) / 1000;
  if (totalAge * 1000 > CALIBRATION_TTL_MS) {
    live.delete(`${date}|${id}`);
    return null;
  }
  return v;
};

export const liveList = () => {
  const out = [];
  for (const [k] of live) {
    const date = k.slice(0, 10), id = k.slice(11);
    const v = liveOf(date, id);
    if (v) out.push({ date, id, ...v });
  }
  return out;
};

export const liveCount = () => liveList().filter((x) => x.confirmed).length;

export const sharing = () => share;

export const delayText = (sec) => {
  const m = Math.round(sec / 60);
  return m >= 2 ? `telat ${m} mnt` : m <= -2 ? `lebih cepat ${-m} mnt` : 'tepat waktu';
};

export const ageText = (sec) => {
  const m = Math.floor(sec / 60);
  if (m < 1) return 'baru saja';
  if (m < 60) return `${m} mnt lalu`;
  return `${Math.floor(m / 60)} jam lalu`;
};

function device() {
  try {
    let id = localStorage.getItem('pantau-kereta:device');
    if (!id || !/^[a-zA-Z0-9_-]{8,64}$/.test(id)) {
      id = (crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^a-zA-Z0-9_-]/g, '');
      localStorage.setItem('pantau-kereta:device', id);
    }
    return id;
  } catch {
    return 'anon-' + Math.random().toString(36).slice(2, 12);
  }
}

function loadLocalCalibrations() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
    const now = Date.now();
    for (const [k, v] of Object.entries(raw)) {
      if (!v || now - v.savedAt > CALIBRATION_TTL_MS) continue;
      live.set(k, {
        delay: v.delay,
        riders: v.riders || 1,
        confirmed: true,
        speed: v.speed ?? null,
        age: Math.max(0, Math.round((now - v.savedAt) / 1000)),
        got: now,
        local: true,
      });
    }
  } catch {}
}

function saveLocalCalibration(date, id, delay, speed = null, confirmed = true, riders = 1, isLocal = IS_STATIC) {
  const key = `${date}|${id}`;
  const now = Date.now();
  const prev = live.get(key);
  const blended = prev ? Math.round(prev.delay * 0.25 + delay * 0.75) : Math.round(delay);
  live.set(key, { delay: blended, riders: Math.max(riders, prev?.riders || 1), confirmed, speed, age: 0, got: now, local: isLocal });
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
    for (const [k, v] of Object.entries(raw)) {
      if (!v || now - v.savedAt > CALIBRATION_TTL_MS) delete raw[k];
    }
    raw[key] = { delay: blended, riders, confirmed, speed, savedAt: now };
    localStorage.setItem(LS_KEY, JSON.stringify(raw));
  } catch {}
  return blended;
}

function removeLocalCalibration(date, id) {
  const key = `${date}|${id}`;
  live.delete(key);
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
    delete raw[key];
    localStorage.setItem(LS_KEY, JSON.stringify(raw));
  } catch {}
}

async function poll() {
  if (IS_STATIC) return;
  try {
    const r = await fetch(`${BASE}/api/live`, { cache: 'no-store' });
    if (!r.ok) return;
    const { trains } = await r.json();
    const sig = (m) => [...m.entries()].map(([k, v]) => `${k}:${Math.round(v.delay / 15)}:${v.riders}:${v.confirmed ? 1 : 0}`).sort().join('|');
    const before = sig(live);
    const got = Date.now();
    const seen = new Set();
    for (const t of trains) {
      const k = `${t.date}|${t.id}`;
      seen.add(k);
      live.set(k, {
        delay: t.delay,
        riders: t.riders,
        confirmed: !!t.confirmed,
        speed: t.speed,
        age: t.age,
        got,
        local: false,
      });
    }
    for (const [k, v] of live) {
      if (!seen.has(k) && !v.local) live.delete(k);
    }
    onChange(sig(live) !== before);
  } catch {}
}

export function initLive(cb) {
  onChange = cb;
  loadLocalCalibrations();
  if (!IS_STATIC) {
    poll();
    setInterval(() => {
      if (!document.hidden) poll();
    }, POLL_EVERY);
  }
}

/** Snap a GPS fix to the trip locally; returns { dist, delay, s, stopIdx, maxKmh } or { error }. */
function snapFix(id, date, lat, lng) {
  if (!engineRef) return { error: 'Jadwal belum siap.' };
  const now = jakartaClock();
  const days = Math.round((Date.parse(now.date) - Date.parse(date)) / 864e5);
  if (days !== 0 && days !== 1) return { error: 'Kereta ini bukan perjalanan hari ini.' };
  const trip = engineRef.day(date).byId.get(id);
  if (!trip) return { error: 'Kereta tidak ada di jadwal.' };
  const m = matchTrip(engineRef, trip, now.sec + days * 86400, [lng, lat]);
  if (!m || m.dist > MAX_TRACK_DIST_M) {
    return { error: `Posisimu ${m ? Math.round(m.dist) + ' m' : 'terlalu jauh'} dari rel kereta ini (harus ≤ ${MAX_TRACK_DIST_M} m).` };
  }
  if (m.delay < MIN_DELAY_SEC || m.delay > MAX_DELAY_SEC) {
    return { error: 'Selisih waktu tidak cocok dengan jadwal kereta ini.' };
  }
  const line = engineRef.lines.get(trip.line);
  return { ...m, maxKmh: maxSpeedKmhForLine(line) };
}

/** Push a verified fix to /api/live so ALL other users immediately see the live train position. */
async function pushServerPing(s, payload, fallbackDelay, speedMs, okText) {
  if (IS_STATIC) {
    const calibrated = saveLocalCalibration(s.date, s.id, fallbackDelay, speedMs, true, 1, true);
    s.verified = true;
    s.status = 'ok';
    s.delay = calibrated;
    s.message = `${okText(calibrated, 1, true)}`;
    onChange(true);
    return;
  }
  try {
    const r = await fetch(`${BASE}/api/live`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tripId: s.id, date: s.date, device: device(), ...payload }),
    });
    const j = await r.json();
    if (share !== s) return;
    if (r.ok) {
      saveLocalCalibration(s.date, s.id, j.delay, speedMs, !!j.confirmed, j.riders || 1, false);
      s.verified = true;
      s.status = 'ok';
      s.delay = j.delay;
      s.message = okText(j.delay, j.riders || 1, false);
      poll();
    } else {
      s.status = 'warn';
      s.message = j.error || 'Verifikasi posisi ditolak anti-cheat server.';
    }
  } catch {
    const calibrated = saveLocalCalibration(s.date, s.id, fallbackDelay, speedMs, true, 1, true);
    if (share === s) {
      s.verified = true;
      s.status = 'ok';
      s.delay = calibrated;
      s.message = okText(calibrated, 1, true);
    }
  }
  onChange(true);
}

/** Process incoming GPS fixes through the 2-point kinematic + anti-cheat verification gate. */
async function handlePosition(pos) {
  const s = share;
  if (!s) return;
  const { latitude: lat, longitude: lng, accuracy } = pos.coords;
  const gpsSpeed = Number.isFinite(pos.coords.speed) && pos.coords.speed >= 0 ? Number(pos.coords.speed.toFixed(2)) : null;
  const ts = Date.now();

  if (!Number.isFinite(accuracy) || accuracy > MAX_ACCURACY_M) {
    s.status = 'warn';
    s.message = `Akurasi GPS masih ${Math.round(accuracy || 999)} m (butuh ≤ ${MAX_ACCURACY_M} m). Dekatkan ke jendela.`;
    onChange(true);
    return;
  }

  if (isSuspiciousSample({ lat, lng, accuracy, ts }, MAX_ACCURACY_M)) {
    s.status = 'warn';
    s.anchor = null;
    s.progressM = 0;
    s.message = 'Sinyal GPS terindikasi tidak wajar / mock GPS (anti-cheat).';
    onChange(true);
    return;
  }

  const m = snapFix(s.id, s.date, lat, lng);
  if (m.error) {
    s.status = 'warn';
    s.anchor = null;
    s.progressM = 0;
    s.message = m.error;
    onChange(true);
    return;
  }

  const maxKmh = m.maxKmh || 145;
  const sample = { lat, lng, accuracy, ts, speed: gpsSpeed, s: m.s, delay: m.delay };

  // Step 1: lock initial anchor sample on track
  if (!s.anchor) {
    s.anchor = sample;
    s.progressM = 0;
    s.status = 'wait';
    s.message = `Titik awal di rel terkunci · tunggu kereta melaju ${MIN_FORWARD_M} m untuk siaran live`;
    onChange(true);
    return;
  }

  const dtSec = (ts - s.anchor.ts) / 1000;
  const ds = sample.s - s.anchor.s;
  const chordM = haversineM(s.anchor.lat, s.anchor.lng, lat, lng);

  // Anti-teleport / fake-GPS joystick jump detector
  if (dtSec > 0.5 && chordM > 150 && (chordM / dtSec) * 3.6 > maxKmh * 1.15) {
    s.anchor = sample;
    s.progressM = 0;
    s.status = 'warn';
    s.message = 'Lonjakan GPS tidak wajar terdeteksi (anti-cheat). Mengulang verifikasi…';
    onChange(true);
    return;
  }

  // Moving backward along the route? Reset anchor so opposite-direction trains never get misreported
  if (ds < -25) {
    s.anchor = sample;
    s.progressM = 0;
    s.status = 'warn';
    s.message = 'Arah gerak berlawanan dengan tujuan kereta ini. Pastikan memilih kereta yang benar.';
    onChange(true);
    return;
  }

  // Anchor stale (> 145s) without enough forward movement -> refresh anchor
  if (dtSec > 145 && ds < MIN_FORWARD_M) {
    s.anchor = sample;
    s.progressM = 0;
    s.status = 'wait';
    s.message = 'Kereta masih diam · verifikasi otomatis lanjut begitu kereta bergerak.';
    onChange(true);
    return;
  }

  s.progressM = Math.max(0, Math.min(MIN_FORWARD_M, Math.round(ds)));

  // Already verified onboard rider stopped at a station: sync dwell ONCE to server so ALL users see it
  const stationaryAtStop = s.verified && m.stopIdx >= 0 && Math.abs(ds) < 15 && (gpsSpeed === null || gpsSpeed < 1.5);
  if (stationaryAtStop) {
    if (dtSec >= 6) s.anchor = sample;
    const trip = engineRef?.day(s.date)?.byId.get(s.id);
    const curLive = liveOf(s.date, s.id);
    const nowC = jakartaClock();
    const dayOff = Math.round((Date.parse(nowC.date) - Date.parse(s.date)) / 864e5) * 86400;
    const curVTime = nowC.sec + dayOff - (curLive?.delay || 0);
    const curState = trip ? engineRef.state(trip, curVTime) : null;
    const alreadyDwellingHere = curState?.kind === 'dwell' && curState.at === m.stopIdx;
    if (!alreadyDwellingHere && ts - s.last >= 8000) {
      s.last = ts;
      const stName = trip ? engineRef.st.get(trip.sids[m.stopIdx])?.name || trip.sids[m.stopIdx] : 'stasiun';
      const currSample = { lat, lng, accuracy, ts, speed: gpsSpeed };
      await pushServerPing(
        s,
        { curr: currSample, sync: true },
        m.delay,
        0,
        (dl, _riders, local) => `Berhenti di ${stName} (${delayText(dl)}) · ${local ? 'tersimpan lokal' : 'live ke semua pengguna'}`,
      );
    }
    return;
  }

  // Already verified rider departing out of a station (ds >= 50 m, dtSec >= 4s): sync promptly to ALL users!
  if (ds < MIN_FORWARD_M || dtSec < 4 || chordM < 25) {
    s.status = 'wait';
    s.message = `Memverifikasi gerak kereta: ${s.progressM}/${MIN_FORWARD_M} m searah rel…`;
    onChange(true);
    return;
  }

  const speedKmh = (ds / dtSec) * 3.6;
  if (speedKmh < MIN_SPEED_KMH || speedKmh > maxKmh) {
    s.anchor = sample;
    s.progressM = 0;
    s.status = 'warn';
    s.message = `Kecepatan (${Math.round(speedKmh)} km/jam) di luar batas wajar kereta ini (10–${maxKmh} km/jam).`;
    onChange(true);
    return;
  }

  // Sensor speed cross-check
  if (gpsSpeed !== null && Math.abs(gpsSpeed * 3.6 - speedKmh) > Math.max(55, maxKmh * 0.65)) {
    s.anchor = sample;
    s.progressM = 0;
    s.status = 'warn';
    s.message = 'Kecepatan sensor GPS tidak konsisten dengan gerak peta (anti-cheat).';
    onChange(true);
    return;
  }

  // Passed 2-point forward-motion + anti-cheat verification -> immediately broadcast live to ALL users!
  if (s.verified && ts - s.last < RECALIBRATE_EVERY) return;
  s.last = ts;
  const prevSample = { lat: s.anchor.lat, lng: s.anchor.lng, accuracy: s.anchor.accuracy, ts: s.anchor.ts, speed: s.anchor.speed };
  const currSample = { lat, lng, accuracy, ts, speed: gpsSpeed };
  s.anchor = sample;

  await pushServerPing(
    s,
    { prev: prevSample, curr: currSample },
    m.delay,
    Number((ds / dtSec).toFixed(1)),
    (dl, riders, local) => local
      ? `Terverifikasi lokal (${delayText(dl)}) · tetap aktif 3 jam walau GPS putus`
      : `Live GPS aktif · tampil ke semua pengguna (${delayText(dl)}${riders > 1 ? ` · ${riders} pelapor` : ''})`,
  );
}

/** Community anti-cheat flag for a suspicious single-rider live GPS report. */
export async function flagLive(id, date) {
  if (IS_STATIC) {
    removeLocalCalibration(date, id);
    onChange(true);
    return { ok: true, cleared: true, message: 'Kalibrasi lokal dihapus.' };
  }
  try {
    const r = await fetch(`${BASE}/api/live`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tripId: id, date }),
    });
    const j = await r.json();
    if (j.cleared) removeLocalCalibration(date, id);
    poll();
    return { ok: r.ok, ...j };
  } catch {
    return { ok: false, message: 'Gagal menghubungi server.' };
  }
}

/** Start verified onboard live GPS sharing. 1 verified rider broadcasts immediately to all users. */
export function startShare(id, date, label) {
  if (!navigator.geolocation) return 'Perangkat ini tidak mendukung GPS.';
  stopShare(true);
  const s = {
    id,
    date,
    label,
    status: 'wait',
    message: 'Mengambil posisi GPS awal di jalur rel…',
    last: 0,
    delay: null,
    anchor: null,
    progressM: 0,
    verified: false,
  };
  share = s;
  s.watch = navigator.geolocation.watchPosition(
    (p) => handlePosition(p),
    (e) => {
      if (share !== s) return;
      s.status = 'warn';
      s.message =
        e.code === 1
          ? 'Izin lokasi ditolak. Aktifkan di pengaturan browser.'
          : s.verified && s.delay !== null
            ? `GPS terputus · live (${delayText(s.delay)}) tetap aktif`
            : 'GPS belum dapat sinyal. Coba dekat jendela.';
      onChange(true);
    },
    { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
  );
  onChange(true);
  return null;
}

/** Stop local GPS watching WITHOUT erasing already-verified calibration. */
export function stopShare(quiet) {
  const s = share;
  if (!s) return;
  share = null;
  if (s.watch != null) navigator.geolocation.clearWatch(s.watch);
  if (!quiet) onChange(true);
}

/** Explicitly retract/cancel the user's report (e.g., picked the wrong train). */
export function retractShare(id, date) {
  const targetId = id || share?.id;
  const targetDate = date || share?.date;
  stopShare(true);
  if (targetId && targetDate) removeLocalCalibration(targetDate, targetId);
  if (!IS_STATIC) {
    fetch(`${BASE}/api/live?device=${encodeURIComponent(device())}`, { method: 'DELETE', keepalive: true }).then(poll).catch(() => {});
  }
  onChange(true);
}

/**
 * Shift the timetable engine for live verified calibrations (1 verified rider broadcasts globally).
 */
export function attachLive(E, simulating) {
  engineRef = E;
  const find = E.find.bind(E), running = E.running.bind(E), departures = E.departures.bind(E);
  E.find = (id, clock, date) => {
    const f = find(id, clock, date);
    if (!f || simulating()) return f;
    const l = liveOf(f.trip.date, f.trip.id);
    if (!l || !l.confirmed) return f;
    return { ...f, t: f.t - l.delay, live: l };
  };
  E.running = (clock, act) => {
    const out = running(clock, act);
    if (simulating() || !live.size) return out;
    const confirmedList = liveList().filter((x) => x.confirmed);
    if (!confirmedList.length) return out;
    const confirmedKeys = new Set(confirmedList.map((x) => `${x.date}|${x.id}`));
    const rest = out.filter((r) => !confirmedKeys.has(`${r.trip.date}|${r.trip.id}`));
    for (const x of confirmedList) {
      const f = E.find(x.id, clock, x.date);
      const s = f && E.state(f.trip, f.t);
      if (s) rest.push({ trip: f.trip, s, t: f.t, live: f.live });
    }
    return rest;
  };
  E.departures = (sid, clock, limit = 40, horizon = 6 * 3600) => {
    if (simulating() || !live.size) return departures(sid, clock, limit, horizon);
    const out = [];
    for (const { d, t } of E.windows(clock)) {
      for (const [trip, i] of d.byStation.get(sid) || []) {
        if (i === trip.sids.length - 1 || !E.shown(trip)) continue;
        const l = liveOf(trip.date, trip.id);
        const dl = l && l.confirmed ? l.delay : 0;
        const dep = trip.dep[i] + dl;
        const arr = trip.arr[i] + dl;
        if (dep >= t - 30 && dep <= t + horizon) {
          out.push({
            trip,
            i,
            dep,
            schedDep: trip.dep[i],
            delay: dl,
            atStation: t >= arr - 15 && t <= dep + 15,
            wait: dep - t,
          });
        }
      }
    }
    out.sort((a, b) => a.wait - b.wait);
    return out.slice(0, limit);
  };
}
