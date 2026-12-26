// Passenger position check-in & persistent schedule calibration.
// When a rider reports their position (GPS or station), the train's schedule offset (delay)
// is immediately calibrated and persisted for up to 3 hours—even if GPS disconnects later.
// Works both with PostgreSQL (/api/live) and locally in static GitHub Pages mode.
import { matchTrip } from './match.js';
import { jakartaClock } from './sched.js';

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';
const IS_STATIC = process.env.NEXT_PUBLIC_STATIC_EXPORT === '1';
export const LIVE_ENABLED = true;

const POLL_EVERY = 15000;
const AUTO_REPORT_EVERY = 30000; // low-power periodic re-calibration while user keeps check-in open
const CALIBRATION_TTL_MS = 3 * 3600e3; // 3 hours persistence even after GPS disconnects
const LS_KEY = 'pantau-kereta:calibrations';

const live = new Map(); // `${date}|${tripId}` -> { delay, riders, speed, got, age, local? }
let share = null; // { id, date, label, watch, timer, status, message, last, delay, auto }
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
    if (!id) {
      id = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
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
        speed: v.speed ?? null,
        age: Math.max(0, Math.round((now - v.savedAt) / 1000)),
        got: now,
        local: true,
      });
    }
  } catch {}
}

function saveLocalCalibration(date, id, delay, speed = null) {
  const key = `${date}|${id}`;
  const now = Date.now();
  const prev = live.get(key);
  // Smooth EWMA blend if already calibrated recently on this device
  const blended = prev ? Math.round(prev.delay * 0.25 + delay * 0.75) : Math.round(delay);
  live.set(key, { delay: blended, riders: Math.max(1, prev?.riders || 1), speed, age: 0, got: now, local: IS_STATIC });
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
    for (const [k, v] of Object.entries(raw)) {
      if (!v || now - v.savedAt > CALIBRATION_TTL_MS) delete raw[k];
    }
    raw[key] = { delay: blended, riders: 1, speed, savedAt: now };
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
    const before = [...live.keys()].join();
    const got = Date.now();
    const seen = new Set();
    for (const t of trains) {
      const k = `${t.date}|${t.id}`;
      seen.add(k);
      live.set(k, { delay: t.delay, riders: t.riders, speed: t.speed, age: t.age, got, local: false });
    }
    // Keep non-expired local fallback entries only if server didn't return them
    for (const [k, v] of live) {
      if (!seen.has(k) && !v.local) live.delete(k);
    }
    onChange([...live.keys()].join() !== before);
  } catch {
    /* offline: keep existing calibrated offsets */
  }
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

/** Compute delay locally from GPS fix (used for instant calibration & GitHub Pages static mode). */
function localMatchGps(id, date, lat, lng) {
  if (!engineRef) return { error: 'Jadwal belum siap.' };
  const now = jakartaClock();
  const days = Math.round((Date.parse(now.date) - Date.parse(date)) / 864e5);
  if (days !== 0 && days !== 1) return { error: 'Kereta ini bukan perjalanan hari ini.' };
  const trip = engineRef.day(date).byId.get(id);
  if (!trip) return { error: 'Kereta tidak ada di jadwal.' };
  const m = matchTrip(engineRef, trip, now.sec + days * 86400, [lng, lat]);
  if (!m || m.dist > 500) return { error: 'Posisimu terlalu jauh dari jalur kereta ini. Pilih stasiun manual jika GPS tidak akurat.' };
  if (m.delay < -20 * 60 || m.delay > 4 * 3600) return { error: 'Posisimu tidak cocok dengan jam kereta ini.' };
  return { delay: Math.round(m.delay) };
}

/** Compute delay locally from a manual station check-in. */
function localMatchStation(id, date, stationId) {
  if (!engineRef) return { error: 'Jadwal belum siap.' };
  const now = jakartaClock();
  const days = Math.round((Date.parse(now.date) - Date.parse(date)) / 864e5);
  if (days !== 0 && days !== 1) return { error: 'Kereta ini bukan perjalanan hari ini.' };
  const trip = engineRef.day(date).byId.get(id);
  if (!trip) return { error: 'Kereta tidak ada di jadwal.' };
  const idx = trip.sids.indexOf(stationId);
  if (idx < 0) return { error: 'Stasiun tidak ada pada rute kereta ini.' };
  const t = now.sec + days * 86400;
  const V = engineRef.vtimes(trip);
  const scheduled = Math.max(idx === 0 ? Math.min(t, V.dep[0]) : V.arr[idx], Math.min(t, V.dep[idx]));
  const delay = Math.round(t - scheduled);
  if (delay < -20 * 60 || delay > 4 * 3600) return { error: 'Waktu laporan terlalu jauh dari jadwal kereta ini.' };
  return { delay };
}

/** Submit a single GPS position check-in; persists in DB & local cache even if GPS disconnects later. */
async function sendGpsReport(pos, force = false) {
  const s = share;
  if (!s) return;
  if (!force && Date.now() - s.last < AUTO_REPORT_EVERY) return;
  s.last = Date.now();
  const { latitude: lat, longitude: lng, accuracy, speed } = pos.coords;
  const cleanSpeed = Number.isFinite(speed) && speed >= 0 ? speed : null;

  if (IS_STATIC) {
    const m = localMatchGps(s.id, s.date, lat, lng);
    if (share !== s) return;
    if (m.error) {
      s.status = 'warn';
      s.message = m.error;
    } else {
      const calibrated = saveLocalCalibration(s.date, s.id, m.delay, cleanSpeed);
      s.status = 'ok';
      s.delay = calibrated;
      s.message = `Posisi disimpan (${delayText(calibrated)}) · tetap jalan walau GPS putus`;
    }
    onChange(true);
    return;
  }

  try {
    const r = await fetch(`${BASE}/api/live`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tripId: s.id, date: s.date, lat, lng, accuracy, speed: cleanSpeed, device: device() }),
    });
    const j = await r.json();
    if (share !== s) return;
    if (r.ok) {
      saveLocalCalibration(s.date, s.id, j.delay, cleanSpeed);
      s.status = 'ok';
      s.delay = j.delay;
      s.message = `Posisi tersimpan (${delayText(j.delay)}) · tetap aktif walau GPS putus`;
      poll();
    } else {
      s.status = 'warn';
      s.message = j.error || 'Posisi belum bisa disimpan.';
    }
  } catch {
    // Offline fallback: calibrate locally so the user still sees the adjusted train immediately
    const m = localMatchGps(s.id, s.date, lat, lng);
    if (share === s) {
      if (!m.error) {
        const calibrated = saveLocalCalibration(s.date, s.id, m.delay, cleanSpeed);
        s.status = 'ok';
        s.delay = calibrated;
        s.message = `Tersimpan lokal (${delayText(calibrated)}) · akan sinkron saat online`;
      } else {
        s.status = 'warn';
        s.message = 'Sinyal putus, posisi terakhir tetap aktif.';
      }
    }
  }
  onChange(true);
}

/** Manual check-in at a specific station on the train's route (no GPS required). */
export async function checkInStation(id, date, label, stationId) {
  let delay = null;
  if (IS_STATIC) {
    const m = localMatchStation(id, date, stationId);
    if (m.error) return { error: m.error };
    delay = saveLocalCalibration(date, id, m.delay, null);
  } else {
    try {
      const r = await fetch(`${BASE}/api/live`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tripId: id, date, stationId, device: device() }),
      });
      const j = await r.json();
      if (!r.ok) return { error: j.error || 'Gagal menyimpan laporan stasiun.' };
      delay = saveLocalCalibration(date, id, j.delay, null);
      poll();
    } catch {
      const m = localMatchStation(id, date, stationId);
      if (m.error) return { error: m.error };
      delay = saveLocalCalibration(date, id, m.delay, null);
    }
  }
  if (share && share.id === id && share.date === date) {
    share.status = 'ok';
    share.delay = delay;
    share.message = `Dilaporkan di stasiun (${delayText(delay)})`;
  }
  onChange(true);
  return { delay };
}

/** Trigger an immediate manual GPS re-check-in while onboard. */
export function nudgeShare() {
  if (!share || !navigator.geolocation) return;
  share.status = 'wait';
  share.message = 'Memperbarui posisi…';
  onChange(true);
  navigator.geolocation.getCurrentPosition(
    (p) => sendGpsReport(p, true),
    () => {
      if (share) {
        share.status = 'warn';
        share.message = 'GPS belum dapat sinyal. Posisi terakhir tetap dipakai.';
        onChange(true);
      }
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
  );
}

/** Start onboard check-in for a train. Saves offset persistently even if GPS later disconnects. */
export function startShare(id, date, label) {
  if (!navigator.geolocation) return 'Perangkat ini tidak mendukung GPS.';
  stopShare(true);
  const s = { id, date, label, status: 'wait', message: 'Mengambil posisi GPS untuk kalibrasi…', last: 0, delay: null };
  share = s;
  s.watch = navigator.geolocation.watchPosition(
    (p) => sendGpsReport(p, s.delay === null),
    (e) => {
      if (share !== s) return;
      s.status = 'warn';
      s.message =
        e.code === 1
          ? 'Izin lokasi ditolak. Aktifkan di pengaturan browser.'
          : s.delay !== null
            ? `GPS terputus · kereta tetap jalan dari kalibrasi (${delayText(s.delay)})`
            : 'GPS belum dapat sinyal. Bisa lapor lewat stasiun di bawah.';
      onChange(true);
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
  );
  onChange(true);
  return null;
}

/**
 * Stop local GPS watching WITHOUT erasing the calibrated offset in the database.
 * The train keeps moving smoothly from the last reported offset.
 */
export function stopShare(quiet) {
  const s = share;
  if (!s) return;
  share = null;
  if (s.watch != null) navigator.geolocation.clearWatch(s.watch);
  if (s.timer != null) clearInterval(s.timer);
  if (!quiet) onChange(true);
}

/** Explicitly retract a wrong report (only when the user cancels a mistaken check-in). */
export function retractShare() {
  const s = share;
  if (!s) return;
  const { id, date } = s;
  stopShare(true);
  removeLocalCalibration(date, id);
  if (!IS_STATIC) {
    fetch(`${BASE}/api/live?device=${encodeURIComponent(device())}`, { method: 'DELETE', keepalive: true }).then(poll).catch(() => {});
  }
  onChange(true);
}

/**
 * Shift the timetable engine by the calibrated delay offset so the train continues
 * smoothly along the track from the reported position even after GPS disconnects.
 */
export function attachLive(E, simulating) {
  engineRef = E;
  const find = E.find.bind(E), running = E.running.bind(E);
  const effective = (t, l) => t - l.delay;
  E.find = (id, clock, date) => {
    const f = find(id, clock, date);
    if (!f || simulating()) return f;
    const l = liveOf(f.trip.date, f.trip.id);
    return l ? { ...f, t: effective(f.t, l), live: l } : f;
  };
  E.running = (clock, act) => {
    const out = running(clock, act);
    if (simulating() || !live.size) return out;
    const rest = out.filter((r) => !liveOf(r.trip.date, r.trip.id));
    for (const x of liveList()) {
      const f = E.find(x.id, clock, x.date);
      const s = f && E.state(f.trip, f.t);
      if (s) rest.push({ trip: f.trip, s, t: f.t, live: f.live });
    }
    return rest;
  };
}
