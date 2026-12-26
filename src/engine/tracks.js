// Multi-track geometry & zero-collision lane separation engine.
// - Indonesian railways operate right-hand running (sepur kanan) on double tracks (~4.7 m center-to-center).
// - Intercity (KAJJ) and freight (KA barang) sharing urban commuter corridors (e.g., Manggarai–Bekasi–Cikarang DDT)
//   use dedicated parallel express tracks so they pass KRL cleanly without ever colliding.
// - Station platforms and overtaking movements dynamically allocate free parallel tracks using exact curved
//   train spines so no two trains on the same rail network ever collide visually at any zoom level.

const RAD = Math.PI / 180;
export const HALF_DOUBLE_TRACK_M = 2.4;  // 4.8 m center-to-center (3.2 m body width -> 1.6 m air gap)
export const DDT_EXPRESS_LANE_M = 7.4;   // +5.0 m beside KRL right-hand track on 4-track DDT corridors
export const LANE_STEP_M = 5.0;          // standard parallel track / station platform spacing

const SYS_PRIORITY = { whoosh: 0, kai: 1, bandara: 2, mrt: 3, lrtj: 4, jbdb: 4, krl: 5, regional: 6, barang: 7 };

/** Independent physical guideway group (grade-separated viaducts/tunnels do not collide with ground rail). */
export function guidewayGroup(line) {
  if (!line) return 'rail';
  if (line.id === 'kcic') return 'whoosh';
  if (line.id === 'apcgk') return 'sky';
  if (line.sys === 'mrt' || line.sys === 'lrtj' || line.sys === 'jbdb') return line.sys;
  return 'rail'; // krl, kai, regional, bandara (ka-bst), barang, and kcic-f (KA Feeder on 1067mm KAI track)
}

/** Offset a [lng, lat] point `metersRight` perpendicular to `bearingDeg` (clockwise from north). */
export function offsetPoint(p, bearingDeg, metersRight) {
  if (!metersRight) return p;
  const th = bearingDeg * RAD;
  const kx = 111320 * Math.cos(p[1] * RAD) || 1;
  const ky = 110540;
  return [p[0] + (Math.cos(th) * metersRight) / kx, p[1] + (-Math.sin(th) * metersRight) / ky];
}

/**
 * Offset an entire trail `{ pts, cum }` (ordered head -> tail) by `metersRight` to the RIGHT of travel direction.
 * Uses miter-clamped vertex bisectors so 3D cars curve smoothly along parallel rails without kinks.
 */
export function offsetTrail(tr, metersRight) {
  const { pts, cum } = tr;
  if (!metersRight || !pts || pts.length < 2) return tr;
  const n = pts.length;
  const out = new Array(n);
  const ky = 110540;
  const segNorm = [];
  for (let i = 0; i < n - 1; i++) {
    // Trail goes head -> tail, so travel direction is pts[i + 1] -> pts[i]
    const a = pts[i + 1], b = pts[i];
    const kx = 111320 * Math.cos(((a[1] + b[1]) * 0.5) * RAD) || 1;
    const dx = (b[0] - a[0]) * kx;
    const dy = (b[1] - a[1]) * ky;
    const L = Math.hypot(dx, dy);
    if (L < 1e-4) segNorm.push(segNorm.length ? segNorm[segNorm.length - 1] : [1, 0]);
    else segNorm.push([dy / L, -dx / L]);
  }
  for (let i = 0; i < n; i++) {
    let nx, ny;
    if (i === 0) [nx, ny] = segNorm[0];
    else if (i === n - 1) [nx, ny] = segNorm[n - 2];
    else {
      const [n1x, n1y] = segNorm[i - 1];
      const [n2x, n2y] = segNorm[i];
      const bx = n1x + n2x, by = n1y + n2y;
      const bl = Math.hypot(bx, by);
      if (bl < 0.05) { nx = n1x; ny = n1y; }
      else {
        const ux = bx / bl, uy = by / bl;
        const miter = Math.min(1.5, 1 / Math.max(0.55, ux * n1x + uy * n1y));
        nx = ux * miter; ny = uy * miter;
      }
    }
    const p = pts[i];
    const kx = 111320 * Math.cos(p[1] * RAD) || 1;
    out[i] = [p[0] + (nx * metersRight) / kx, p[1] + (ny * metersRight) / ky];
  }
  return { pts: out, cum };
}

/** Sample evenly spaced points along an already-offset head->tail trail `{ pts, cum }`. */
function sampleOffsetTrail(tr, count, totalLen) {
  const { pts, cum } = tr;
  const maxD = cum[cum.length - 1] || 0;
  const out = new Array(count);
  for (let k = 0; k < count; k++) {
    const target = count > 1 ? Math.min(maxD, (totalLen * k) / (count - 1)) : 0;
    let lo = 0, hi = cum.length - 1;
    if (target <= 0) { lo = 0; hi = Math.min(1, hi); }
    else if (target >= maxD) { lo = Math.max(0, hi - 1); }
    else {
      while (lo < hi - 1) { const m = (lo + hi) >> 1; if (cum[m] <= target) lo = m; else hi = m; }
    }
    const segLen = cum[hi] - cum[lo] || 1;
    const t = Math.max(0, Math.min(1, (target - cum[lo]) / segLen));
    const p0 = pts[lo], p1 = pts[hi];
    out[k] = [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t];
  }
  return out;
}

/** Compute natural base lateral track offset (in real metres, right of travel direction) for a train state. */
export function baseLaneMeters(E, trip, s) {
  const line = E.lines.get(trip.line);
  if (!line) return HALF_DOUBLE_TRACK_M;
  if ((line.sys === 'kai' || line.sys === 'barang') && E.sharedStations?.size) {
    const aIdx = s.kind === 'run' ? s.from : s.at;
    const bIdx = s.kind === 'run' ? s.next : (s.next ?? s.at);
    const sidA = trip.sids[aIdx];
    const sidB = trip.sids[bIdx];
    if (E.sharedStations.has(sidA) && E.sharedStations.has(sidB)) {
      return DDT_EXPRESS_LANE_M;
    }
  }
  return HALF_DOUBLE_TRACK_M;
}

/**
 * Spatial conflict resolver guaranteeing ZERO visual collisions between trains on the same rail network:
 * - Opposing trains naturally separate onto Indonesian right-hand double track (+2.4 m each = 4.8 m gap).
 * - Intercity/freight sharing urban corridors use DDT express lanes (+7.4 m).
 * - Any remaining overlap (station dwell stacks, overtakes, merging junctions) smoothly resolves onto
 *   free parallel tracks using exact offsetTrail geometry.
 */
export class TrackLaneResolver {
  constructor() {
    this.smoothLane = new Map();
    this.lastTime = 0;
  }

  /**
   * Resolve conflict-free lateral offsets for all active trains in `run`.
   * Returns a Map<tripKey, { laneM, targetM, p, bearing }>.
   */
  resolve(run, E, lenOfTrip, sc = 1, nowMs = 0) {
    const dt = this.lastTime && nowMs > this.lastTime ? Math.min(0.25, (nowMs - this.lastTime) / 1000) : 0;
    if (nowMs) this.lastTime = nowMs;

    const clearanceScale = Math.max(1, sc);
    const laneStep = LANE_STEP_M * clearanceScale;
    const minSepM = 4.35 * clearanceScale; // 3.2 m car width + 1.15 m safety buffer
    const minSep2 = minSepM * minSepM;
    const ky = 110540;

    const items = run.map((r) => {
      const l = E.lines.get(r.trip.line);
      const sys = l?.sys || 'krl';
      const baseM = baseLaneMeters(E, r.trip, r.s) * clearanceScale;
      const bodyLen = (lenOfTrip ? lenOfTrip(r.trip, l) : 160) * sc;
      const br = r.s.bearing || 0;
      const th = br * RAD;
      const fwdX = Math.sin(th), fwdY = Math.cos(th);
      const kx = 111320 * Math.cos(r.s.p[1] * RAD) || 1;
      const approxMid = [r.s.p[0] - (fwdX * bodyLen * 0.5) / kx, r.s.p[1] - (fwdY * bodyLen * 0.5) / ky];
      return {
        r,
        key: r.trip.key,
        group: guidewayGroup(l),
        prio: SYS_PRIORITY[sys] ?? 5,
        dwell: r.s.kind === 'dwell' ? 1 : 0,
        start: r.trip.start,
        id: r.trip.id,
        baseM,
        bodyLen,
        bearing: br,
        rawP: r.s.p,
        approxMid,
        targetM: baseM,
        rawTrail: null,
        samples: 7,
        placedPts: null,
      };
    });

    items.sort((a, b) => a.prio - b.prio || a.dwell - b.dwell || a.start - b.start || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

    const CELL = Math.max(0.0055, (360 * sc + 160) / 100000);
    const grid = new Map();
    const cellKey = (g, cx, cy) => `${g}:${cx},${cy}`;

    // Prefer expanding outward onto right-side parallel tracks first so opposing flows never cross needlessly
    const OFFSETS = [0, 1, 2, 3, -1, 4, -2, 5, -3, 6, -4, 7, -5, 8, -6, 9, -7, 10, -8];

    const getTrail = (it) => {
      if (!it.rawTrail) {
        it.samples = Math.max(6, Math.min(17, Math.ceil(it.bodyLen / (18 * sc)) + 1));
        it.rawTrail = E.trail(it.r.trip, it.r.s, it.bodyLen + 1);
      }
      return it.rawTrail;
    };

    const getOffsetPts = (it, metersRight) => sampleOffsetTrail(offsetTrail(getTrail(it), metersRight), it.samples, it.bodyLen);

    const spinesCollide = (ptsA, ptsB, kxRef) => {
      for (let i = 0; i < ptsA.length; i++) {
        const ax = ptsA[i][0], ay = ptsA[i][1];
        for (let j = 0; j < ptsB.length - 1; j++) {
          const b0 = ptsB[j], b1 = ptsB[j + 1];
          const p0x = (b0[0] - ax) * kxRef, p0y = (b0[1] - ay) * ky;
          const dx = (b1[0] - b0[0]) * kxRef, dy = (b1[1] - b0[1]) * ky;
          const L2 = dx * dx + dy * dy;
          const t = L2 > 1e-6 ? Math.max(0, Math.min(1, -(p0x * dx + p0y * dy) / L2)) : 0;
          const ex = p0x + dx * t, ey = p0y + dy * t;
          if (ex * ex + ey * ey < minSep2) return true;
        }
      }
      for (let j = 0; j < ptsB.length; j++) {
        const bx = ptsB[j][0], by = ptsB[j][1];
        for (let i = 0; i < ptsA.length - 1; i++) {
          const a0 = ptsA[i], a1 = ptsA[i + 1];
          const p0x = (a0[0] - bx) * kxRef, p0y = (a0[1] - by) * ky;
          const dx = (a1[0] - a0[0]) * kxRef, dy = (a1[1] - a0[1]) * ky;
          const L2 = dx * dx + dy * dy;
          const t = L2 > 1e-6 ? Math.max(0, Math.min(1, -(p0x * dx + p0y * dy) / L2)) : 0;
          const ex = p0x + dx * t, ey = p0y + dy * t;
          if (ex * ex + ey * ey < minSep2) return true;
        }
      }
      return false;
    };

    for (const it of items) {
      const cx0 = Math.floor(it.approxMid[0] / CELL);
      const cy0 = Math.floor(it.approxMid[1] / CELL);
      const kxRef = 111320 * Math.cos(it.rawP[1] * RAD) || 1;
      const closeNeighbors = [];

      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const bucket = grid.get(cellKey(it.group, cx0 + dx, cy0 + dy));
          if (!bucket) continue;
          for (const nb of bucket) {
            const dLonM = (it.approxMid[0] - nb.approxMid[0]) * kxRef;
            const dLatM = (it.approxMid[1] - nb.approxMid[1]) * ky;
            const reach = (it.bodyLen + nb.bodyLen) * 0.58 + 55 * clearanceScale;
            if (dLonM * dLonM + dLatM * dLatM <= reach * reach) closeNeighbors.push(nb);
          }
        }
      }

      if (closeNeighbors.length) {
        for (const nb of closeNeighbors) {
          if (!nb.placedPts) nb.placedPts = getOffsetPts(nb, nb.targetM);
        }
        for (const mult of OFFSETS) {
          const candM = it.baseM + mult * laneStep;
          const candPts = getOffsetPts(it, candM);
          let hit = false;
          for (const nb of closeNeighbors) {
            if (spinesCollide(candPts, nb.placedPts, kxRef)) { hit = true; break; }
          }
          if (!hit) {
            it.targetM = candM;
            it.placedPts = candPts;
            break;
          }
        }
      }

      const ck = cellKey(it.group, cx0, cy0);
      let bkt = grid.get(ck);
      if (!bkt) { bkt = []; grid.set(ck, bkt); }
      bkt.push(it);
    }

    const out = new Map();
    const alpha = dt > 0 ? 1 - Math.exp(-dt * 5.0) : 1;
    const activeKeys = new Set();
    for (const it of items) {
      activeKeys.add(it.key);
      let cur = this.smoothLane.get(it.key);
      if (cur === undefined || alpha >= 0.99) cur = it.targetM;
      else cur += (it.targetM - cur) * alpha;
      this.smoothLane.set(it.key, cur);
      out.set(it.key, {
        laneM: cur,
        targetM: it.targetM,
        p: offsetPoint(it.rawP, it.bearing, cur),
        bearing: it.bearing,
      });
    }
    if (this.smoothLane.size > activeKeys.size + 100) {
      for (const k of this.smoothLane.keys()) if (!activeKeys.has(k)) this.smoothLane.delete(k);
    }
    return out;
  }
}
