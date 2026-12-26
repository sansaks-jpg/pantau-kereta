// Turns a GPS fix from a rider into "how late is this train": snap the fix to the trip's track,
// look up when the timetable had the train at that spot, and compare with now.
import { moveAt } from './sched.js';

const RAD = Math.PI / 180;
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
    const near = q.s < 150 ? i : q.s > pl.len - 150 ? i + 1 : -1;
    if (near >= 0 && trip.flags[near] & 1) {
      at = Math.max(near === 0 ? Math.min(t, V.dep[0]) : V.arr[near], Math.min(t, V.dep[near]));
    } else {
      const m = E.segMotion(trip, i);
      let lo = 0, hi = m.T;
      for (let k = 0; k < 28; k++) { const mid = (lo + hi) / 2; if (moveAt(m, mid).s < q.s) lo = mid; else hi = mid; }
      at = V.dep[i] + hi;
    }
    const delay = t - at;
    // where legs overlap (loops, branches) prefer the one that implies the smaller delay
    const score = q.dist + Math.abs(delay) * 0.05;
    if (!best || score < best.score) best = { dist: q.dist, delay, s: totalS, score };
  }
  return best;
}
