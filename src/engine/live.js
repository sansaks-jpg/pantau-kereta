// Anti-trolling onboard calibration engine:
// 1. Clicking "Saya di kereta ini" NEVER moves the train on 1 click.
// 2. Requires 2 consecutive accurate GPS fixes (<= 80m accuracy, <= 120m from track)
//    proving >= 80m FORWARD movement along the exact trip at train speed (12..360 km/h).
// 3. On server mode, global train shift activates once >= 2 independent riders confirm (quorum);
//    a single verified report is recorded as pending without disrupting other users.
// 4. Once verified, the schedule offset persists up to 3 hours even if GPS disconnects.
import { matchTrip } from './match.js';
import { jakartaClock } from './sched.js';

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';
const IS_STATIC = process.env.NEXT_PUBLIC_STATIC_EXPORT === '1';
export const LIVE_ENABLED = true;

const MAX_TRACK_DIST_M = 120;
const MAX_ACCURACY_M = 80;
const MIN_FORWARD_M = 80;
const MIN_SPEED_KMH = 12;
const MAX_SPEED_KMH = 360;
const MIN_DELAY_SEC = -8 * 60;
const MAX_DELAY_SEC = 2 * 3600;
const POLL_EVERY = 15000;
const RECALIBRATE_EVERY = 30000;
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
        confirmed: !!v.confirmed,
        speed: v.speed ?? null,
        age: Math.max(0, Math.round((now - v.savedAt) / 1000)),
        got: now,
        local: true,
      });
    }
  } catch {}
}

function saveLocalCalibration(date, id, delay, speed = null, confirmed = true, riders = 1) {
  const key = `${date}|${id}`;
  const now = Date.now();
  const prev = live.get(key);
  const blended = prev ? Math.round(prev.delay * 0.25 + delay * 0.75) : Math.round(delay);
  live.set(key, { delay: blended, riders: Math.max(riders, prev?.riders || 1), confirmed, speed, age: 0, got: now, local: IS_STATIC });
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
    const before = [...live.keys()].join();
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
    onChange([...live.keys()].join() !== before);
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

/** Snap a GPS fix to the trip locally; returns { dist, delay, s } or { error }. */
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
  return m;
}

/** Process incoming GPS fixes through the 2-point forward-motion verification gate. */
async function handlePosition(pos) {
  const s = share;
  if (!s) return;
  const { latitude: lat, longitude: lng, accuracy } = pos.coords;
  const ts = Date.now();

  if (!Number.isFinite(accuracy) || accuracy > MAX_ACCURACY_M) {
    s.status = 'warn';
    s.message = `Akurasi GPS masih ${Math.round(accuracy || 999)} m (butuh ≤ ${MAX_ACCURACY_M} m). Dekatkan ke jendela.`;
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

  const sample = { lat, lng, accuracy, ts, s: m.s, delay: m.delay };

  // Step 1: lock first anchor sample on track (never moves the train yet!)
  if (!s.anchor) {
    s.anchor = sample;
    s.progressM = 0;
    s.status = 'wait';
    s.message = `Titik awal di rel terkunci · tunggu kereta melaju ${MIN_FORWARD_M} m untuk verifikasi`;
    onChange(true);
    return;
  }

  const dtSec = (ts - s.anchor.ts) / 1000;
  const ds = sample.s - s.anchor.s;

  // Moving backward along the route? Reset anchor so cars/trains in opposite direction fail verification
  if (ds < -25) {
    s.anchor = sample;
    s.progressM = 0;
    s.status = 'warn';
    s.message = 'Arah gerak berlawanan dengan tujuan kereta ini. Pastikan memilih kereta yang benar.';
    onChange(true);
    return;
  }

  // Anchor too old (> 160s) without enough movement -> refresh anchor
  if (dtSec > 160 && ds < MIN_FORWARD_M) {
    s.anchor = sample;
    s.progressM = 0;
    s.status = 'wait';
    s.message = 'Kereta masih diam · verifikasi otomatis lanjut begitu kereta bergerak.';
    onChange(true);
    return;
  }

  s.progressM = Math.max(0, Math.min(MIN_FORWARD_M, Math.round(ds)));

  // Once already verified on this moving train, if the train is genuinely stationary at a station:
  // 1) Sync the station stop ONCE when entering or if scheduled departure passed while still stationary.
  // 2) Keep refreshing s.anchor while stationary so when the train departs, dtSec starts fresh and speed passes >= 12 km/h.
  // 3) As soon as ds >= 15m forward (train departing), NEVER pin it back to the station!
  const gpsSpeed = Number.isFinite(pos.coords.speed) ? pos.coords.speed : null;
  const stationaryAtStop = s.verified && m.stopIdx >= 0 && Math.abs(ds) < 15 && (gpsSpeed === null || gpsSpeed < 1.5);
  if (stationaryAtStop) {
    // Keep anchor fresh at departure moment so acceleration out of the station isn't diluted by dwell time
    if (dtSec >= 6) s.anchor = sample;
    const trip = engineRef?.day(s.date)?.byId.get(s.id);
    const curLive = liveOf(s.date, s.id);
    const nowC = jakartaClock();
    const dayOff = Math.round((Date.parse(nowC.date) - Date.parse(s.date)) / 864e5) * 86400;
    const curVTime = nowC.sec + dayOff - (curLive?.delay || 0);
    const curState = trip ? engineRef.state(trip, curVTime) : null;
    const alreadyDwellingHere = curState?.kind === 'dwell' && curState.at === m.stopIdx;
    // Only calibrate if not already shown dwelling at this stop (avoids pinning train forever after departure)
    if (!alreadyDwellingHere && ts - s.last >= 8000) {
      s.last = ts;
      const stName = trip ? engineRef.st.get(trip.sids[m.stopIdx])?.name || trip.sids[m.stopIdx] : 'stasiun';
      const calibrated = saveLocalCalibration(s.date, s.id, m.delay, 0, true, curLive?.riders || 1);
      s.status = 'ok';
      s.delay = calibrated;
      s.message = `Berhenti di ${stName} (${delayText(calibrated)}) · lanjut otomatis saat berangkat`;
      onChange(true);
    }
    return;
  }

  // After verification, if train is moving forward out of a station (ds >= 40m, speed >= 10 km/h), recalibrate quickly
  if (s.verified && ds >= 40 && dtSec >= 3 && ts - s.last >= 10000) {
    const depSpeedKmh = (ds / dtSec) * 3.6;
    if (depSpeedKmh >= 10 && depSpeedKmh <= MAX_SPEED_KMH) {
      s.last = ts;
      s.anchor = sample;
      const curLive = liveOf(s.date, s.id);
      const calibrated = saveLocalCalibration(s.date, s.id, m.delay, Number((ds / dtSec).toFixed(1)), curLive ? curLive.confirmed : true, curLive?.riders || 1);
      s.status = 'ok';
      s.delay = calibrated;
      s.message = `Kereta berjalan (${delayText(calibrated)}) · tetap aktif 3 jam walau GPS putus`;
      onChange(true);
      return;
    }
  }

  if (ds < MIN_FORWARD_M || dtSec < 4) {
    s.status = 'wait';
    s.message = `Memverifikasi gerak kereta: ${s.progressM}/${MIN_FORWARD_M} m searah rel…`;
    onChange(true);
    return;
  }

  const speedKmh = (ds / dtSec) * 3.6;
  if (speedKmh < MIN_SPEED_KMH || speedKmh > MAX_SPEED_KMH) {
    s.anchor = sample;
    s.progressM = 0;
    s.status = 'warn';
    s.message = `Kecepatan (${Math.round(speedKmh)} km/jam) belum sesuai kereta. Menunggu sampel berikutnya…`;
    onChange(true);
    return;
  }

  // Passed 2-point forward-motion kinematic verification!
  if (s.verified && ts - s.last < RECALIBRATE_EVERY) return;
  s.last = ts;
  const prevSample = { lat: s.anchor.lat, lng: s.anchor.lng, accuracy: s.anchor.accuracy, ts: s.anchor.ts };
  const currSample = { lat, lng, accuracy, ts };
  // Slide anchor forward for next verification cycle
  s.anchor = sample;

  if (IS_STATIC) {
    const calibrated = saveLocalCalibration(s.date, s.id, m.delay, Number((ds / dtSec).toFixed(1)), true, 1);
    s.verified = true;
    s.status = 'ok';
    s.delay = calibrated;
    s.message = `Terverifikasi (${delayText(calibrated)}) · tetap aktif 3 jam walau GPS putus`;
    onChange(true);
    return;
  }

  try {
    const r = await fetch(`${BASE}/api/live`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tripId: s.id, date: s.date, prev: prevSample, curr: currSample, device: device() }),
    });
    const j = await r.json();
    if (share !== s) return;
    if (r.ok) {
      saveLocalCalibration(s.date, s.id, j.delay, Number((ds / dtSec).toFixed(1)), !!j.confirmed, j.riders || 1);
      s.verified = true;
      s.status = 'ok';
      s.delay = j.delay;
      s.message = j.confirmed
        ? `Terkonfirmasi ${j.riders} penumpang (${delayText(j.delay)}) · tetap aktif walau GPS putus`
        : `Terverifikasi (${delayText(j.delay)}) · menunggu 1 penumpang lain untuk konfirmasi global`;
      poll();
    } else {
      s.status = 'warn';
      s.message = j.error || 'Verifikasi posisi ditolak server.';
    }
  } catch {
    const calibrated = saveLocalCalibration(s.date, s.id, m.delay, Number((ds / dtSec).toFixed(1)), true, 1);
    if (share === s) {
      s.verified = true;
      s.status = 'ok';
      s.delay = calibrated;
      s.message = `Terverifikasi lokal (${delayText(calibrated)}) · tetap aktif walau sinyal putus`;
    }
  }
  onChange(true);
}

/** Start verified onboard check-in. Never shifts the train until 2-point forward motion passes. */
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
            ? `GPS terputus · kalibrasi (${delayText(s.delay)}) tetap aktif`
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
 * Shift the timetable engine ONLY for confirmed calibrations (or locally verified on this device).
 * Pending single-user reports from strangers NEVER hijack the map!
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
