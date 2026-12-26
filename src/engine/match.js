// Turns a GPS fix from a rider into "how late is this train": snap the fix to the trip's track,
// look up when the timetable had the train at that spot, and compare with now.
import { moveAt } from './sched.js';

const RAD = Math.PI / 180;

/** Geodesic distance in metres between two WGS84 coordinates. */
export function haversineM(lat1, lng1, lat2, lng2) {
  const dLat = (lat2 - lat1) * RAD;
  const dLng = (lng2 - lng1) * RAD;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

/** Realistic physical maximum speed (km/h) per Indonesian rail system (+GPS tolerance). */
export function maxSpeedKmhForLine(line) {
  if (!line) return 145;
  if (line.id === 'kcic') return 365;   // Whoosh HSR (350 km/h commercial)
  if (line.id === 'apcgk') return 70;   // Skytrain Kalayang
  if (line.sys === 'kai') return 145;   // KA Jarak Jauh (120 km/h max + tolerance)
  if (line.sys === 'barang') return 95; // KA Barang (70–80 km/h max + tolerance)
  if (line.sys === 'bandara') return 125;
  return 115; // KRL, MRT, LRT, Komuter daerah
}

/** Basic spoof / corrupted GPS sanity gate (bounds, accuracy, exact integer mock coords). */
export function isSuspiciousSample(s, maxAccuracyM = 80) {
  if (!s || typeof s !== 'object') return true;
  const { lat, lng, accuracy, ts } = s;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(accuracy) || !Number.isFinite(ts)) return true;
  if (lat < -11.5 || lat > 6.5 || lng < 94.5 || lng > 141.5) return true; // Indonesia bbox
  if (accuracy < 0.5 || accuracy > maxAccuracyM) return true;
  // Mock GPS apps often emit exact integer degrees (e.g. -6.000000, 107.000000)
  if (Math.abs(lat - Math.round(lat)) < 1e-6 && Math.abs(lng - Math.round(lng)) < 1e-6) return true;
  return false;
}

/** Nearest point of polyline `pl` to `p`: { dist (m), s (m along the line) }. */
function project(pl, p) {
  const kx = 111320 * Math.cos(p[1] * RAD), ky = 110540;
  let best = { dist: Infinity, s: 0 };
  for (let i = 1; i < pl.coords.length; i++) {
    const a = pl.coords[i - 1], b = pl.coords[i];
    const ax = (a[0] - p[0]) * kx, ay = (a[1] - p[1]) * ky, dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky;
    const L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
    const dist = Math.hypot(ax + dx * t, ay + dy * t);
    if (dist < best.dist) best = { dist, s: pl.cum[i - 1] + (pl.cum[i] - pl.cum[i - 1]) * t };
  }
  return best;
}

/**
 * Best match of fix `p` ([lng, lat]) on a trip at service-day time `t`.
 * Returns { dist: metres from the track, delay: seconds (+ = late), s: cumulative metres along trip } or null.
 */
export function matchTrip(E, trip, t, p) {
  const V = E.vtimes(trip), n = trip.sids.length;
  let best = null;
  let cumBefore = 0;
  for (let i = 0; i < n - 1; i++) {
    const pl = E.seg(trip.sids[i], trip.sids[i + 1]);
    const q = project(pl, p);
    const totalS = cumBefore + q.s;
    cumBefore += pl.len;
    if (q.dist > 1500) continue;
    let at;
    // standing at a station: any time between arrival and departure is "on time"
    const near = q.s < 80 ? i : q.s > pl.len - 80 ? i + 1 : -1;
    const stopIdx = near >= 0 && (trip.flags[near] & 1) ? near : -1;
    if (stopIdx >= 0) {
      const lo = stopIdx === 0 ? V.dep[0] - 60 : V.arr[stopIdx];
      const hi = V.dep[stopIdx];
      // If current clock is inside the scheduled dwell, delay is 0; otherwise pin to midpoint of dwell
      // so Engine.state(trip, clock - delay) reliably reports { kind: 'dwell', at: stopIdx }.
      at = t >= lo && t <= hi ? t : (lo + hi) / 2;
    } else {
      const m = E.segMotion(trip, i);
      let lo = 0, hi = m.T;
      for (let k = 0; k < 28; k++) { const mid = (lo + hi) / 2; if (moveAt(m, mid).s < q.s) lo = mid; else hi = mid; }
      at = V.dep[i] + hi;
    }
    const delay = t - at;
    // where legs overlap (loops, branches) prefer the one that implies the smaller delay
    const score = q.dist + Math.abs(delay) * 0.05;
    if (!best || score < best.score) best = { dist: q.dist, delay, s: totalS, stopIdx, score };
  }
  return best;
}
