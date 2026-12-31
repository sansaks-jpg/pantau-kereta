/* Bus, BRT, JakLingko, angkot, LRT Palembang and non-Java rail.
 * Data: official TransJakarta GTFS (CC BY 4.0) + ShioriLabs Commute API observed headways (ODbL 1.0)
 * + OpenStreetMap (ODbL 1.0) + verified official operator schedules (official.json).
 * Renders continuous live-clock positions (2D directional sprites & 3D WebGL models) with transparent source labels. */
import maplibregl from 'maplibre-gl';
import OFFICIAL from './official.json';

export const TRANSIT_MODES = ['tj', 'jaklingko', 'brt', 'bus', 'angkot', 'lrt', 'lokal'];
const LABEL = { tj: 'TransJakarta', jaklingko: 'JakLingko', brt: 'BRT Kota', bus: 'Bus', angkot: 'Angkot', lrt: 'LRT', lokal: 'KA luar Jawa' };
const CHIPS = ['tj', 'jaklingko', 'brt', 'bus', 'angkot', 'lrt', 'lokal'];
const chipOf = (r) => (r.mode === 'rail' ? 'lokal' : r.mode);

const COMMUTE_API = 'https://api.commute.shiorilabs.id';
const CARZ = 14;
const MAX_2D_VEHICLES = 260;
const MAX_3D_VEHICLES = 85;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

let H, INDEX, map, failed = false;
const byId = new Map();
const loaded = new Map(); // region -> { routeId: dirs }
const loading = new Map();
const pathCache = new Map(); // `${routeId}:${dirIdx}` -> prepared path & stop projection
const observedHeadway = new Map(); // routeCode (upper) -> { headwayMin, basis, hub, fetchedAt }
let liveHeadwayStatus = { ok: false, count: 0, fetchedAt: 0 };
const activeVehicles = new Map(); // vid -> vehicle snapshot
let lastVehiclesList = [];
let lastModeCounts = {};
let selectedVehicleId = null;

const V = { region: (typeof localStorage !== 'undefined' && localStorage.getItem('pantau-kereta:region')) || '', mode: '', limit: 60, dir: 0, near: null };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();
const rp = (v) => (v === 0 ? 'Gratis' : `Rp${v.toLocaleString('id-ID')}`);
const dateId = (v) => (v ? new Date(v).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }) : '—');
const metres = (a, b) => Math.hypot((a[0] - b[0]) * 111320 * Math.cos((a[1] * DEG2RAD)), (a[1] - b[1]) * 110540);
const hm = (t) => t.split(':').reduce((a, v) => a * 60 + Number(v), 0) * 60;
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0); };
const minsTxt = (s) => { const m = Math.max(0, Math.round(s / 60)); return m < 1 ? 'sekarang' : m < 60 ? `${m} mnt` : `${Math.floor(m / 60)} j ${m % 60} mnt`; };

/* ---------- public API: ShioriLabs Commute API observed TransJakarta headway ---------- */
async function fetchObservedHeadways() {
  try {
    const res = await fetch(`${COMMUTE_API}/hubs`, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return;
    const json = await res.json();
    const hubs = Array.isArray(json?.data) ? json.data : [];
    const tjStops = [];
    const seenCodes = new Set();
    for (const hub of hubs) {
      for (const m of hub.members || []) {
        if (m.operator === 'TJ' && m.code && !seenCodes.has(m.code)) {
          seenCodes.add(m.code);
          tjStops.push({ code: m.code, name: m.name || hub.name });
        }
      }
      if (tjStops.length >= 6) break;
    }
    if (!tjStops.length) tjStops.push({ code: 'H00275P', name: 'Kota' });

    const results = await Promise.allSettled(
      tjStops.map(async (st) => {
        const r = await fetch(`${COMMUTE_API}/stations/TJ/${encodeURIComponent(st.code)}/headway`, { signal: AbortSignal.timeout(6000) });
        if (!r.ok) return [];
        const j = await r.json();
        return (j?.data || []).map((row) => ({ ...row, hub: st.name }));
      }),
    );

    const now = Date.now();
    let count = 0;
    for (const item of results) {
      if (item.status !== 'fulfilled') continue;
      for (const row of item.value) {
        if (!row?.line || !row.headwayS || row.headwayS < 60) continue;
        const code = String(row.line).replace(/^TJ:/i, '').trim().toUpperCase();
        if (!code) continue;
        const prev = observedHeadway.get(code);
        // Prefer OBSERVED over INTERPOLATED/SCALED
        const rank = (b) => (b === 'OBSERVED' ? 3 : b === 'INTERPOLATED' ? 2 : 1);
        if (!prev || rank(row.basis) >= rank(prev.basis)) {
          observedHeadway.set(code, {
            headwayMin: Math.max(2, Math.round(row.headwayS / 60)),
            headwaySec: Math.max(120, Math.round(row.headwayS)),
            basis: row.basis || 'OBSERVED',
            hub: row.hub,
            fetchedAt: now,
          });
          count++;
        }
      }
    }
    liveHeadwayStatus = { ok: observedHeadway.size > 0, count: observedHeadway.size, fetchedAt: now };
    if (count > 0 && H) H.rerender();
  } catch {
    // Graceful fallback to static GTFS frequencies
  }
}

export async function initTransit(host) {
  H = host;
  try {
    const r = await fetch(`${H.base}/data/transit/index.json`);
    if (!r.ok) throw new Error(String(r.status));
    INDEX = await r.json();
    for (const x of INDEX.routes) byId.set(x.id, x);
  } catch (e) {
    console.warn('transit data unavailable', e);
    failed = true;
  }
  H.rerender();
  sync();
  fetchObservedHeadways();
  setInterval(fetchObservedHeadways, 10 * 60e3);
}

function loadRegion(id) {
  if (loaded.has(id)) return Promise.resolve(loaded.get(id));
  if (!loading.has(id))
    loading.set(id, fetch(`${H.base}/data/transit/${id}.json`)
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((j) => { loaded.set(id, j); H.rerender(); sync(); return j; })
      .catch((e) => { console.warn('transit region', id, e); return null; })
      .finally(() => loading.delete(id)));
  return loading.get(id);
}

/* ---------- 2D directional vehicle sprites ---------- */
function drawTransitSprite(kind, px = 2) {
  const specs = {
    tj: { w: 14, h: 30, b: '#F5F7FA', s1: '#1E5AA8', s2: '#00AEEF', ac: true, win: true },
    jaklingko: { w: 12, h: 20, b: '#F7FAFC', s1: '#00A0C6', s2: '#1E5AA8', ac: true, win: true },
    brt: { w: 14, h: 28, b: '#F4F6F9', s1: '#0B7A75', s2: '#F59E0B', ac: true, win: true },
    bus: { w: 13, h: 25, b: '#F4F6F9', s1: '#5B5F97', s2: '#A5B4FC', ac: true, win: true },
    angkot: { w: 11, h: 18, b: '#C2571A', s1: '#E5E9F0', s2: '#1F2937', ac: false, win: true },
    lrt: { w: 14, h: 42, b: '#EEF1F6', s1: '#C8102E', s2: '#F2A900', ac: true, win: true, rail: 3 },
    rail: { w: 14, h: 46, b: '#F4F5F7', s1: '#F7941D', s2: '#24398F', ac: true, win: true, rail: 3 },
  };
  const sp = specs[kind] || specs.bus;
  const P = 5;
  const Wt = sp.w + P * 2, Ht = sp.h + P * 2;
  const c = document.createElement('canvas');
  c.width = Math.ceil(Wt * px);
  c.height = Math.ceil(Ht * px);
  const g = c.getContext('2d');
  g.scale(px, px);
  const rr = (x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); };

  if (sp.rail) {
    const gap = 1.6;
    const cl = (sp.h - (sp.rail - 1) * gap) / sp.rail;
    for (let i = 0; i < sp.rail; i++) {
      const y = P + i * (cl + gap);
      const rad = i === 0 ? [5, 5, 2, 2] : i === sp.rail - 1 ? [2, 2, 5, 5] : [2, 2, 2, 2];
      g.save();
      g.shadowColor = 'rgba(12,16,32,.42)'; g.shadowBlur = 4 * px; g.shadowOffsetY = 1 * px;
      rr(P - 1.2, y - 1.2, sp.w + 2.4, cl + 2.4, rad); g.fillStyle = '#fff'; g.fill();
      g.restore();
      rr(P, y, sp.w, cl, rad); g.fillStyle = sp.b; g.fill();
      g.save(); g.clip();
      g.fillStyle = sp.s1; g.fillRect(P, y, 2.8, cl); g.fillRect(P + sp.w - 2.8, y, 2.8, cl);
      g.fillStyle = sp.s2; g.fillRect(P + 2.8, y, 1.1, cl); g.fillRect(P + sp.w - 3.9, y, 1.1, cl);
      if (i === 0) {
        g.fillStyle = '#14243d'; rr(P + 2.2, y + 1.4, sp.w - 4.4, 3.6, 1.5); g.fill();
        g.fillStyle = '#fff7c0'; g.fillRect(P + 2.5, y + 0.3, 2.2, 1.1); g.fillRect(P + sp.w - 4.7, y + 0.3, 2.2, 1.1);
      }
      g.restore();
    }
  } else {
    g.save();
    g.shadowColor = 'rgba(12,16,32,.44)'; g.shadowBlur = 4.5 * px; g.shadowOffsetY = 1.2 * px;
    rr(P - 1.4, P - 1.4, sp.w + 2.8, sp.h + 2.8, 4.5); g.fillStyle = '#fff'; g.fill();
    g.restore();
    rr(P, P, sp.w, sp.h, 3.5); g.fillStyle = sp.b; g.fill();
    g.save(); g.clip();
    // Side livery bands
    g.fillStyle = sp.s1;
    g.fillRect(P, P, 2.6, sp.h);
    g.fillRect(P + sp.w - 2.6, P, 2.6, sp.h);
    // Front windshield (points north = top)
    g.fillStyle = '#14243d';
    rr(P + 1.8, P + 1.6, sp.w - 3.6, 4.2, 1.5); g.fill();
    // Headlights at nose
    g.fillStyle = '#fff6b0';
    g.fillRect(P + 1.8, P + 0.3, 2.4, 1.2);
    g.fillRect(P + sp.w - 4.2, P + 0.3, 2.4, 1.2);
    // Taillights at rear
    g.fillStyle = '#ff3b3b';
    g.fillRect(P + 2, P + sp.h - 1.3, 2.2, 1.1);
    g.fillRect(P + sp.w - 4.2, P + sp.h - 1.3, 2.2, 1.1);
    // Roof AC unit or sign
    if (sp.ac) {
      g.fillStyle = '#cdd4df';
      rr(P + 3.2, P + sp.h * 0.36, sp.w - 6.4, sp.h * 0.32, 1.5); g.fill();
      g.fillStyle = sp.s2;
      g.fillRect(P + 3.6, P + sp.h * 0.25, sp.w - 7.2, 1.6);
    } else {
      g.fillStyle = '#fde047';
      rr(P + 3, P + 6.5, sp.w - 6, 2.4, 1); g.fill();
    }
    g.restore();
  }
  return g.getImageData(0, 0, c.width, c.height);
}

/* ---------- polyline stitching, stop projection & real-time scheduling ---------- */
function bearingBetween(a, b) {
  const cos = Math.cos(((a[1] + b[1]) * 0.5) * DEG2RAD);
  const dx = (b[0] - a[0]) * cos;
  const dy = b[1] - a[1];
  if (Math.abs(dx) < 1e-10 && Math.abs(dy) < 1e-10) return 0;
  return (Math.atan2(dx, dy) * RAD2DEG + 360) % 360;
}

/** Stitch MultiLineString segments into one clean directed polyline (handles reversed OSM ways). */
function stitchSegments(segs, stops) {
  const valid = (segs || []).filter((s) => Array.isArray(s) && s.length >= 2);
  if (!valid.length) return [];
  if (valid.length === 1) return valid[0];

  const used = new Uint8Array(valid.length);
  // Start from the segment whose endpoint is closest to stops[0], or index 0
  let startIdx = 0;
  let flipFirst = false;
  if (stops?.length) {
    const s0 = [stops[0][1], stops[0][2]];
    let bestD = Infinity;
    for (let i = 0; i < valid.length; i++) {
      const dA = metres(s0, valid[i][0]);
      const dB = metres(s0, valid[i][valid[i].length - 1]);
      if (dA < bestD) { bestD = dA; startIdx = i; flipFirst = false; }
      if (dB < bestD) { bestD = dB; startIdx = i; flipFirst = true; }
    }
  } else if (valid.length > 1) {
    const a0 = valid[0][0], a1 = valid[0][valid[0].length - 1];
    const b0 = valid[1][0], b1 = valid[1][valid[1].length - 1];
    if (Math.min(metres(a0, b0), metres(a0, b1)) < Math.min(metres(a1, b0), metres(a1, b1))) flipFirst = true;
  }

  used[startIdx] = 1;
  const out = flipFirst ? [...valid[startIdx]].reverse() : [...valid[startIdx]];

  for (let step = 1; step < valid.length; step++) {
    const tail = out[out.length - 1];
    let best = -1, bestDist = Infinity, bestFlip = false;
    // Check immediate next segment first (most OSM relations are ordered)
    for (let i = 0; i < valid.length; i++) {
      if (used[i]) continue;
      const seg = valid[i];
      const dStart = metres(tail, seg[0]);
      const dEnd = metres(tail, seg[seg.length - 1]);
      if (dStart < bestDist) { bestDist = dStart; best = i; bestFlip = false; }
      if (dEnd < bestDist) { bestDist = dEnd; best = i; bestFlip = true; }
      if (bestDist < 12) break; // exact junction match
    }
    if (best < 0) break;
    used[best] = 1;
    // Skip disconnected branch segments > 1.8 km away to prevent long straight-line teleport artifacts
    if (bestDist > 1800) continue;
    const pts = bestFlip ? [...valid[best]].reverse() : valid[best];
    for (let k = 0; k < pts.length; k++) {
      if (metres(out[out.length - 1], pts[k]) > 1.5) out.push(pts[k]);
    }
  }
  return out;
}

function scheduleRuleOf(r) {
  const scheds = OFFICIAL.schedules || {};
  for (const rule of Object.values(scheds)) {
    if (rule.match?.mode === r.mode && rule.match?.region === r.region) return rule;
  }
  for (const rule of Object.values(scheds)) {
    if (rule.match?.mode === r.mode && !rule.match?.region) return rule;
  }
  return { source: 'Estimasi pola operasi', speedKmh: 22, dwellSec: 18, windows: [['1111111', '05:30', '20:30', 16]] };
}

function prepareDir(r, dir, dirIdx) {
  const key = `${r.id}:${dirIdx}`;
  let cached = pathCache.get(key);
  if (cached) return cached;

  const pts = stitchSegments(dir.line, dir.stops);
  if (pts.length < 2) {
    cached = { valid: false };
    pathCache.set(key, cached);
    return cached;
  }

  const cum = new Float64Array(pts.length);
  let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    if (x < minLng) minLng = x;
    if (x > maxLng) maxLng = x;
    if (y < minLat) minLat = y;
    if (y > maxLat) maxLat = y;
    if (i > 0) cum[i] = cum[i - 1] + metres(pts[i - 1], pts[i]);
  }
  const totalM = cum[pts.length - 1];
  if (totalM < 150) {
    cached = { valid: false };
    pathCache.set(key, cached);
    return cached;
  }

  const rule = scheduleRuleOf(r);
  const speedMs = ((r.mode === 'tj' && r.sub === 'BRT' ? 27 : r.mode === 'tj' ? 22 : r.mode === 'jaklingko' ? 19 : rule.speedKmh || 22) / 3.6);
  const dwellSec = r.mode === 'lrt' ? 32 : r.mode === 'rail' ? 75 : r.mode === 'tj' && r.sub === 'BRT' ? 22 : r.mode === 'jaklingko' || r.mode === 'angkot' ? 12 : (rule.dwellSec || 18);

  // Project stops monotonically along the stitched polyline
  const stops = [];
  let cursorIdx = 0;
  for (let si = 0; si < (dir.stops || []).length; si++) {
    const s = dir.stops[si];
    const sp = [s[1], s[2]];
    let bestIdx = cursorIdx, bestD = Infinity;
    for (let i = cursorIdx; i < pts.length; i++) {
      const d = metres(sp, pts[i]);
      if (d < bestD) { bestD = d; bestIdx = i; }
      if (d > bestD + 600 && bestD < 80) break;
    }
    if (bestD > 350 && cursorIdx > 0) {
      // Try full scan in case OSM stops weren't sorted
      for (let i = 0; i < pts.length; i++) {
        const d = metres(sp, pts[i]);
        if (d < bestD) { bestD = d; bestIdx = i; }
      }
    }
    const dist = cum[bestIdx];
    if (!stops.length || dist >= stops[stops.length - 1].dist - 10) {
      cursorIdx = Math.max(cursorIdx, bestIdx);
      stops.push({
        name: s[0] || `Halte ${si + 1}`,
        p: sp,
        dist: Math.max(stops.length ? stops[stops.length - 1].dist : 0, dist),
        gtfsSec: s.length > 3 && Number.isFinite(s[3]) ? s[3] * 60 : null,
      });
    }
  }

  // Assign arrival/departure timestamps (relative seconds from trip departure 0)
  const hasGtfsTimes = stops.length >= 2 && stops[stops.length - 1].gtfsSec != null && stops[stops.length - 1].gtfsSec >= 120;
  let tripDurSec;
  if (hasGtfsTimes) {
    for (let i = 0; i < stops.length; i++) {
      const arr = stops[i].gtfsSec ?? Math.round((stops[i].dist / totalM) * stops[stops.length - 1].gtfsSec);
      const dw = i === 0 || i === stops.length - 1 ? 0 : Math.min(dwellSec, 25);
      stops[i].arr = i > 0 ? Math.max(stops[i - 1].dep + 15, arr) : 0;
      stops[i].dep = stops[i].arr + dw;
    }
    tripDurSec = Math.max(240, stops[stops.length - 1].arr);
  } else {
    const runTotal = Math.max(240, Math.min(14400, totalM / speedMs));
    if (stops.length >= 2) {
      const totalDwell = Math.min(runTotal * 0.35, Math.max(0, stops.length - 2) * dwellSec);
      const perDwell = stops.length > 2 ? totalDwell / (stops.length - 2) : 0;
      for (let i = 0; i < stops.length; i++) {
        const frac = totalM > 0 ? stops[i].dist / totalM : i / (stops.length - 1);
        const arr = frac * runTotal + Math.max(0, i - 1) * perDwell;
        stops[i].arr = i === 0 ? 0 : Math.max(stops[i - 1].dep + 12, arr);
        stops[i].dep = i === 0 || i === stops.length - 1 ? stops[i].arr : stops[i].arr + perDwell;
      }
      tripDurSec = Math.max(240, stops[stops.length - 1].arr);
    } else {
      tripDurSec = runTotal;
    }
  }

  cached = {
    valid: true,
    pts,
    cum,
    totalM,
    bbox: [minLng, minLat, maxLng, maxLat],
    stops,
    tripDurSec,
    speedMs,
    dwellSec,
    rule,
  };
  pathCache.set(key, cached);
  return cached;
}

/** Sample point & bearing at distance `d` along a prepared path, with optional lateral lane offset (metres; negative = left lane). */
function samplePath(path, d, laneOffsetM = 0) {
  const { pts, cum, totalM } = path;
  const target = Math.max(0, Math.min(totalM, d));
  let lo = 0, hi = cum.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= target) lo = mid; else hi = mid;
  }
  const segLen = cum[hi] - cum[lo];
  const f = segLen > 1e-4 ? (target - cum[lo]) / segLen : 0;
  let lng = pts[lo][0] + (pts[hi][0] - pts[lo][0]) * f;
  let lat = pts[lo][1] + (pts[hi][1] - pts[lo][1]) * f;

  // Smooth lookahead bearing over ~18m to avoid sharp 90° flickers on short OSM segments
  const dAhead = Math.min(totalM, target + 18);
  const dBack = Math.max(0, target - 10);
  const pAt = (dd) => {
    let a = 0, b = cum.length - 1;
    while (a + 1 < b) { const m = (a + b) >> 1; if (cum[m] <= dd) a = m; else b = m; }
    const sl = cum[b] - cum[a];
    const t = sl > 1e-4 ? (dd - cum[a]) / sl : 0;
    return [pts[a][0] + (pts[b][0] - pts[a][0]) * t, pts[a][1] + (pts[b][1] - pts[a][1]) * t];
  };
  const b = bearingBetween(pAt(dBack), pAt(dAhead));

  if (laneOffsetM) {
    const rad = b * DEG2RAD;
    // Right perpendicular of bearing b is (cos(b), -sin(b)) in (east, north); negative laneOffsetM = left lane (Indonesia LHT)
    const eastM = Math.cos(rad) * laneOffsetM;
    const northM = -Math.sin(rad) * laneOffsetM;
    lng += eastM / (111320 * Math.cos(lat * DEG2RAD));
    lat += northM / 110540;
  }
  return { p: [lng, lat], b };
}

function vehicleProfile(r) {
  const col = r.color || '#1E5AA8';
  if (r.mode === 'lrt') {
    return {
      sprite: 'lrt',
      armada: 'LRT Sumsel (INKA · 3 Kereta)',
      cars: [
        { len: 17.2, liv: 'lrtplm', end: 'front', kind: 'emu' },
        { len: 17.2, liv: 'lrtplm', end: '', kind: 'emu' },
        { len: 17.2, liv: 'lrtplm', end: 'rear', kind: 'emu' },
      ],
      laneM: 0,
    };
  }
  if (r.mode === 'rail') {
    return {
      sprite: 'rail',
      armada: 'Kereta Api Regional (CC 201 + 4 Kereta)',
      cars: [
        { len: 14.1, liv: 'cc201', kind: 'loco' },
        { len: 20.5, liv: 'lokal', kind: 'eko' },
        { len: 20.5, liv: 'lokal', kind: 'eko' },
        { len: 20.5, liv: 'lokal', kind: 'eko' },
        { len: 20.5, liv: 'lokal', kind: 'eko' },
      ],
      laneM: 0,
    };
  }
  if (r.mode === 'jaklingko') {
    return {
      sprite: 'jaklingko',
      armada: 'Mikrotrans JakLingko (AC)',
      cars: [{ len: 5.2, liv: 'jaklingko', kind: 'mikrotrans' }],
      laneM: -2.4,
    };
  }
  if (r.mode === 'angkot') {
    return {
      sprite: 'angkot',
      armada: 'Angkot / Angkutan Kota',
      cars: [{ len: 4.5, liv: 'angkot', kind: 'angkot', v: { b: '#EEF2F6', s1: col, s2: '#1F2937', cab: col } }],
      laneM: -2.4,
    };
  }
  if (r.mode === 'tj') {
    const isMainBrt = r.sub === 'BRT' && /^(1|2|3|4|5|6|7|8|9|10|11|12|13|14)[A-Z]?$/i.test(r.code || '');
    if (isMainBrt) {
      return {
        sprite: 'tj',
        armada: 'TransJakarta BRT (Bus Gandeng / High-Deck)',
        cars: [
          { len: 10.2, liv: 'tjbrt', kind: 'bus_artic_f', v: { b: '#F5F7FA', s1: '#1B4F9C', s2: col, cab: '#1B4F9C' } },
          { len: 7.4, liv: 'tjbrt', kind: 'bus_artic_r', v: { b: '#F5F7FA', s1: '#1B4F9C', s2: col, cab: '#1B4F9C' } },
        ],
        laneM: -2.8,
      };
    }
    return {
      sprite: 'tj',
      armada: `TransJakarta ${r.sub || 'Non-BRT'}`,
      cars: [{ len: 11.8, liv: 'tj', kind: 'bus_brt', v: { b: '#F5F7FA', s1: '#1E5AA8', s2: col, cab: '#1E5AA8' } }],
      laneM: -2.6,
    };
  }
  if (r.mode === 'brt') {
    return {
      sprite: 'brt',
      armada: `${r.net || 'BRT Kota'} (Bus BRT)`,
      cars: [{ len: 11.6, liv: 'brt', kind: 'bus_brt', v: { b: '#F4F6F9', s1: col, s2: '#F59E0B', cab: col } }],
      laneM: -2.6,
    };
  }
  return {
    sprite: 'bus',
    armada: `${r.net || 'Bus Kota'} (Bus Sedang)`,
    cars: [{ len: 9.4, liv: 'bus', kind: 'bus_city', v: { b: '#F4F6F9', s1: col, s2: '#CBD5E1', cab: col } }],
    laneM: -2.6,
  };
}

function activeWindowFor(r, dir, c) {
  const rule = scheduleRuleOf(r);
  const windows = dir.windows?.length ? dir.windows : rule.windows;
  if (!windows?.length) return null;
  const idx = (c.dow + 6) % 7;
  for (const [days, a, b, hwMin] of windows) {
    if (days[idx] !== '1') continue;
    const s = hm(a), e = hm(b);
    const inNow = (c.sec >= s && c.sec <= e) || (e >= 86400 && c.sec + 86400 <= e);
    if (inNow) {
      let headwaySec = Math.max(180, (hwMin || 15) * 60);
      let srcKind = r.src === 'gtfs' ? 'gtfs' : (rule.match?.region ? 'official' : 'corridor');
      let srcLabel = r.src === 'gtfs' ? 'Jadwal GTFS Resmi' : (rule.match?.region ? 'Jadwal Resmi Operator' : 'Estimasi Koridor');
      if (r.mode === 'tj' && r.code) {
        const obs = observedHeadway.get(r.code.toUpperCase());
        if (obs && obs.headwaySec >= 120 && obs.headwaySec <= 3600) {
          headwaySec = obs.headwaySec;
          srcKind = 'api_headway';
          srcLabel = `API Headway Live (${obs.basis}) + GTFS`;
        }
      }
      return { startSec: s, endSec: e, headwaySec, srcKind, srcLabel };
    }
  }
  return null;
}

/** Compute live vehicle state at elapsed time `el` along a prepared path. */
function evalVehicleState(path, el, laneOffsetM) {
  const { stops, tripDurSec, totalM } = path;
  const progress = Math.max(0, Math.min(1, el / tripDurSec));
  let dist = progress * totalM;
  let kind = 'run';
  let atStop = null;
  let prevStop = stops[0] || null;
  let nextStop = stops[stops.length - 1] || null;
  let etaSec = Math.max(0, tripDurSec - el);
  let speedKmh = Math.round(path.speedMs * 3.6);

  if (stops.length >= 2) {
    let found = false;
    for (let i = 0; i < stops.length; i++) {
      const st = stops[i];
      if (el >= st.arr && el <= st.dep) {
        kind = 'dwell';
        atStop = st;
        prevStop = i > 0 ? stops[i - 1] : st;
        nextStop = i + 1 < stops.length ? stops[i + 1] : st;
        dist = st.dist;
        etaSec = Math.max(0, (nextStop?.arr ?? st.dep) - el);
        speedKmh = 0;
        found = true;
        break;
      }
      if (i + 1 < stops.length && el > st.dep && el < stops[i + 1].arr) {
        const nxt = stops[i + 1];
        const segDur = Math.max(1, nxt.arr - st.dep);
        const f = (el - st.dep) / segDur;
        // Smooth ease-in-out acceleration/deceleration near stops
        const eased = f < 0.15 ? (f * f) / 0.15 * 0.5 + f * 0.5 : f > 0.85 ? 1 - ((1 - f) * (1 - f)) / 0.15 * 0.5 - (1 - f) * 0.5 : f;
        dist = st.dist + (nxt.dist - st.dist) * eased;
        prevStop = st;
        nextStop = nxt;
        etaSec = Math.max(0, nxt.arr - el);
        const segDist = Math.max(0, nxt.dist - st.dist);
        speedKmh = Math.min(rMaxKmh(path), Math.max(6, Math.round((segDist / segDur) * 3.6)));
        found = true;
        break;
      }
    }
    if (!found && el >= stops[stops.length - 1].arr) {
      kind = 'dwell';
      atStop = stops[stops.length - 1];
      dist = atStop.dist;
      speedKmh = 0;
      etaSec = 0;
    }
  }

  const pose = samplePath(path, dist, laneOffsetM);
  return { p: pose.p, b: pose.b, dist, kind, atStop, prevStop, nextStop, etaSec, speedKmh, progress };
}
const rMaxKmh = (path) => Math.max(45, Math.round(path.speedMs * 3.6 * 1.6));

/** Should a route display vehicles at current zoom & filter state? */
function vehiclesVisibleFor(r, z, selRouteId, nearRouteIds) {
  if (r.id === selRouteId || nearRouteIds?.has(r.id)) return true;
  const picked = H.modes();
  if (picked.length) return picked.includes(chipOf(r));
  // Default unfiltered view: show trunk modes from z>=9.5, plus urban feeder/angkot/mikrotrans as user zooms in
  if (r.mode === 'brt' || r.mode === 'lrt' || r.mode === 'rail') return true;
  if (r.mode === 'tj' && r.sub === 'BRT') return true;
  if (r.mode === 'tj' && z >= 12.2) return true;
  if ((r.mode === 'jaklingko' || r.mode === 'bus') && z >= 13.0) return true;
  if (r.mode === 'angkot' && z >= 13.6) return true;
  return false;
}

/** Compute currently active vehicles for visible loaded regions at clock `c`. */
function computeVehicles(c, z, bounds) {
  if (!INDEX) return [];
  const d = H.detail();
  const selRouteId = d?.type === 'transit' ? d.id : null;
  const halte = d?.type === 'halte' ? parseHalte(d.id) : null;
  const nearRouteIds = halte ? new Set(routesAt(halte).map((x) => x.r.id)) : null;

  const pad = z >= CARZ ? 0.025 : 0.06;
  const bw = bounds.getWest() - pad, be = bounds.getEast() + pad, bs = bounds.getSouth() - pad, bn = bounds.getNorth() + pad;
  const center = map.getCenter();
  const out = [];
  const counts = {};

  for (const r of INDEX.routes) {
    const regData = loaded.get(r.region);
    if (!regData) continue;
    const dirs = regData[r.id];
    if (!dirs?.length) continue;

    // Show up to 2 directions (main outbound & inbound), or the chosen direction when route is selected
    const dirIndices = r.id === selRouteId ? [Math.min(V.dir, dirs.length - 1)] : dirs.length > 1 ? [0, 1] : [0];
    const isRouteVis = vehiclesVisibleFor(r, z, selRouteId, nearRouteIds);

    for (const dirIdx of dirIndices) {
      const dir = dirs[dirIdx];
      if (!dir?.line?.length) continue;
      const win = activeWindowFor(r, dir, c);
      if (!win) continue;

      const path = prepareDir(r, dir, dirIdx);
      if (!path.valid) continue;

      // Bounding box quick reject (keep selected vehicle/route even if panning)
      const [rw, rs, re, rn] = path.bbox;
      const inBbox = re >= bw && rw <= be && rn >= bs && rs <= bn;
      const hasSelVeh = selectedVehicleId && selectedVehicleId.startsWith(`ptv:${r.id}:${dirIdx}:`);
      if (!inBbox && !hasSelVeh && r.id !== selRouteId) continue;

      const phase = (hashStr(`${r.id}:${dirIdx}`) % win.headwaySec);
      const firstDep = win.startSec + phase;
      const is24h = win.startSec === 0 && win.endSec >= 86340;
      // Number of active slots overlapping c.sec (allow pre-midnight wrap on 24h corridors)
      const rawMin = Math.ceil((c.sec - path.tripDurSec - firstDep) / win.headwaySec);
      const minSlot = is24h ? rawMin : Math.max(0, rawMin);
      const maxSlot = Math.floor((Math.min(c.sec, win.endSec) - firstDep) / win.headwaySec);

      const chip = chipOf(r);
      const activeInDir = Math.max(0, maxSlot - minSlot + 1);
      if (activeInDir > 0) counts[chip] = (counts[chip] || 0) + activeInDir;

      if (!isRouteVis && !hasSelVeh) continue;

      const prof = vehicleProfile(r);
      const laneM = z >= 12.8 ? prof.laneM : 0;

      for (let slot = minSlot; slot <= maxSlot; slot++) {
        const dep = firstDep + slot * win.headwaySec;
        const el = c.sec - dep;
        if (el < 0 || el > path.tripDurSec) continue;
        const vid = `ptv:${r.id}:${dirIdx}:${slot}`;
        const isSel = vid === selectedVehicleId;
        const st = evalVehicleState(path, el, laneM);
        const [vx, vy] = st.p;
        if (!isSel && (vx < bw || vx > be || vy < bs || vy > bn)) continue;

        const prio = isSel ? 0 : r.id === selRouteId ? 1 : (r.mode === 'lrt' || r.mode === 'rail' || r.mode === 'brt' || (r.mode === 'tj' && r.sub === 'BRT')) ? 2 : r.mode === 'tj' ? 3 : 4;
        const distCenter = Math.hypot(vx - center.lng, vy - center.lat);
        out.push({
          id: vid,
          route: r,
          dir,
          dirIdx,
          path,
          prof,
          win,
          dep,
          el,
          ...st,
          isSel,
          prio,
          distCenter,
        });
      }
    }
  }

  lastModeCounts = counts;
  out.sort((a, b) => a.prio - b.prio || a.distCenter - b.distCenter);
  activeVehicles.clear();
  const capped = out.slice(0, MAX_2D_VEHICLES);
  for (const v of capped) activeVehicles.set(v.id, v);
  lastVehiclesList = capped;
  return capped;
}

/** Called synchronously inside main.js sync3dFrame() at 60fps when zoom >= CARZ. */
export function collectTransit3d(c, bounds, sc, models) {
  if (!map || !INDEX) return null;
  const z = map.getZoom();
  if (z < CARZ) return null;
  const list = computeVehicles(c, z, bounds);
  let selPos = null;
  const limit = Math.min(list.length, MAX_3D_VEHICLES);
  for (let i = 0; i < limit; i++) {
    const v = list[i];
    const cars = v.prof.cars;
    const mode = v.route.mode;
    const vsc = mode === 'angkot' || mode === 'jaklingko' ? sc * 1.35 : (mode === 'tj' || mode === 'brt' || mode === 'bus') ? sc * 1.18 : sc;
    if (cars.length === 1) {
      models.push({ id: `${v.id}#0`, p: v.p, b: v.b, car: cars[0], scale: vsc });
      if (v.isSel) selPos = v.p;
    } else {
      // Multi-car (Articulated TransJakarta BRT / LRT Palembang 3-car / KA Luar Jawa) curving cleanly along polyline!
      let back = 0;
      for (let ci = 0; ci < cars.length; ci++) {
        const car = cars[ci];
        const centerOff = (back + car.len * 0.5) * vsc;
        const pose = samplePath(v.path, v.dist - centerOff, v.prof.laneM);
        models.push({ id: `${v.id}#${ci}`, p: pose.p, b: pose.b, car, scale: vsc });
        if (v.isSel && ci === 0) selPos = pose.p;
        back += car.len + (car.kind?.startsWith('bus_artic') ? 0.65 : 0.45);
      }
    }
  }
  return selPos;
}

/** Update 2D GeoJSON layers for transit vehicles (dots, sprites, labels, click hitboxes). */
export function drawTransitVehicles(c, in3d) {
  if (!map?.getSource('pt-veh') || !INDEX) return null;
  const z = map.getZoom();
  if (z < 8.8) {
    if (lastVehiclesList.length) {
      lastVehiclesList = [];
      activeVehicles.clear();
      map.getSource('pt-veh').setData(FC());
    }
    return null;
  }
  const list = in3d ? lastVehiclesList : computeVehicles(c, z, map.getBounds());
  const d = H.detail();
  const selRouteId = d?.type === 'transit' ? d.id : null;
  const feats = [];
  let selPos = null;
  for (const v of list) {
    const r = v.route;
    const lbl = (r.code || LABEL[chipOf(r)]).slice(0, 7);
    const dim = selRouteId && r.id !== selRouteId && !v.isSel ? 1 : 0;
    if (v.isSel) selPos = v.p;
    feats.push({
      type: 'Feature',
      properties: {
        id: v.id,
        rid: r.id,
        color: r.color || '#1E5AA8',
        sp: 'ptsp-' + v.prof.sprite,
        b: v.b,
        lbl,
        sel: v.isSel ? 1 : 0,
        dim,
        in3d: in3d ? 1 : 0,
        live: v.win.srcKind === 'api_headway' ? 1 : 0,
        sk: v.isSel ? 0 : dim ? 3 : v.prio,
      },
      geometry: { type: 'Point', coordinates: v.p },
    });
  }
  map.getSource('pt-veh').setData(FC(feats));
  return selPos;
}

export function transitModeCounts() { return lastModeCounts; }
export function getTransitVehicle(vid) { return activeVehicles.get(vid) || null; }
export function setSelectedTransitVehicle(vid) { selectedVehicleId = vid || null; }
export function getSelectedTransitVehiclePos() {
  if (!selectedVehicleId) return null;
  return activeVehicles.get(selectedVehicleId)?.p || null;
}

export function transitVehicleCardHtml(vid, liveOnly = false) {
  const v = activeVehicles.get(vid);
  if (!v) return '<div class="tcard"><b>Armada sudah selesai beroperasi atau di luar area peta.</b></div>';
  const r = v.route;
  const dirLabel = v.dir.headsign || v.dir.label || r.name;
  const srcPill = v.win.srcKind === 'api_headway'
    ? `<span class="ptpill live">API Headway Live + GTFS</span>`
    : v.win.srcKind === 'gtfs'
      ? `<span class="ptpill gtfs">Estimasi Jadwal GTFS</span>`
      : v.win.srcKind === 'official'
        ? `<span class="ptpill offc">Jadwal Resmi Operator</span>`
        : `<span class="ptpill est">Estimasi Koridor OSM</span>`;
  const where = v.kind === 'dwell' && v.atStop
    ? `Berhenti di <b>${esc(v.atStop.name)}</b>`
    : v.prevStop && v.nextStop && v.prevStop !== v.nextStop
      ? `Antara <b>${esc(v.prevStop.name)}</b> dan <b>${esc(v.nextStop.name)}</b>`
      : `Beroperasi di <b>${esc(r.name)}</b>`;
  const nxt = v.nextStop && v.nextStop !== v.atStop
    ? `<div class="kv"><span>Berikutnya</span><b>${esc(v.nextStop.name)} <em>(${minsTxt(v.etaSec)})</em></b></div>`
    : '';
  const pct = Math.round(v.progress * 100);
  const spd = v.speedKmh === 0 ? 'Berhenti · 0 km/j' : `≈ ${v.speedKmh} km/j`;
  const hwMin = Math.round(v.win.headwaySec / 60);
  const firstStop = v.path.stops[0]?.name || 'Awal';
  const lastStop = v.path.stops[v.path.stops.length - 1]?.name || dirLabel;
  const live = `<div class="ptsrcrow">${srcPill}<span class="pthw">Headway ±${hwMin} mnt</span></div>
    <div class="nowl">${where}</div>${nxt}
    <div class="prog"><i style="width:${pct}%"></i></div>
    <div class="ends"><span>${esc(firstStop.slice(0, 18))}</span><span>${esc(spd)}</span><span>${esc(lastStop.slice(0, 18))}</span></div>`;
  if (liveOnly) return live;
  return `<div id="tcard" class="tcard" style="--c:${esc(r.color)}" role="dialog" aria-label="${esc(r.name)}">
    <div class="th">${badge(r)}<div class="tt2"><b>${esc(r.name)}</b><span>${esc(v.prof.armada)} · ke ${esc(dirLabel)}</span></div><button type="button" class="x" data-act="card-close" aria-label="Tutup"><svg class="i"><use href="#i-x"/></svg></button></div>
    <div id="ptlive">${live}</div>
    <div class="acts"><button type="button" class="btn small primary" data-open="transit:${esc(r.id)}">Detail rute</button><button type="button" class="btn small" data-pt-follow="${esc(v.id)}">Ikuti 3D</button></div></div>`;
}

/* ---------- map ---------- */
const FC = (features = []) => ({ type: 'FeatureCollection', features });

export function attachTransitMap(m) {
  map = m;
  const dpr = Math.max(2, Math.min(3, Math.ceil(window.devicePixelRatio || 1)));
  for (const k of ['tj', 'jaklingko', 'brt', 'bus', 'angkot', 'lrt', 'rail']) {
    if (!map.hasImage('ptsp-' + k)) map.addImage('ptsp-' + k, drawTransitSprite(k, dpr), { pixelRatio: dpr });
  }

  const beforeLine = map.getLayer('st-c') ? 'st-c' : undefined;
  const beforeVeh = map.getLayer('tr-halo') ? 'tr-halo' : undefined;
  map.addSource('pt-lines', { type: 'geojson', data: FC() });
  map.addSource('pt-stops', { type: 'geojson', data: FC() });
  map.addSource('pt-veh', { type: 'geojson', data: FC() });

  const sel = ['==', ['get', 'sel'], 1];
  map.addLayer({ id: 'pt-case', type: 'line', source: 'pt-lines', filter: sel, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#111418', 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 5, 15, 11] } }, beforeLine);
  map.addLayer({ id: 'pt-lines', type: 'line', source: 'pt-lines', layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['get', 'sel'] }, paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 8, ['case', sel, 3, 1.1], 15, ['case', sel, 7, 3]], 'line-opacity': ['case', ['==', ['get', 'dim'], 1], 0.14, 0.78] } }, beforeLine);
  map.addLayer({ id: 'pt-stops', type: 'circle', source: 'pt-stops', minzoom: 10, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 2.2, 15, 6], 'circle-color': '#fff', 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 2 } }, beforeVeh);
  map.addLayer({ id: 'pt-stop-l', type: 'symbol', source: 'pt-stops', minzoom: 13.5, layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, 0.9], 'text-anchor': 'top', 'text-optional': true }, paint: { 'text-color': H.dark ? '#dfe3ea' : '#1f2630', 'text-halo-color': H.dark ? '#0d1117' : '#fff', 'text-halo-width': 1.6 } }, beforeVeh);

  // Transit vehicle layers (2D dots -> 2D directional sprites -> 3D Three.js models at zoom >= CARZ)
  const vOp = (o) => ['case', ['==', ['get', 'dim'], 1], o * 0.25, o];
  map.addLayer({ id: 'pt-v-halo', type: 'circle', source: 'pt-veh', filter: ['==', ['get', 'sel'], 1], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 13, 14, 22, 18, 28], 'circle-color': ['get', 'color'], 'circle-opacity': 0.28, 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 2 } }, beforeVeh);
  map.addLayer({ id: 'pt-v-dot', type: 'circle', source: 'pt-veh', minzoom: 8.8, maxzoom: 12.2, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 3.2, 12.2, 5.6], 'circle-color': ['get', 'color'], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5, 'circle-opacity': vOp(0.95) } }, beforeVeh);
  map.addLayer({ id: 'pt-v-sp', type: 'symbol', source: 'pt-veh', minzoom: 12.2, maxzoom: CARZ, layout: { 'icon-image': ['get', 'sp'], 'icon-rotate': ['get', 'b'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['get', 'sk'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 12.2, 0.72, CARZ, 1.0] }, paint: { 'icon-opacity': vOp(1) } }, beforeVeh);
  map.addLayer({ id: 'pt-v-lbl', type: 'symbol', source: 'pt-veh', minzoom: 11.4, filter: ['==', ['get', 'dim'], 0], layout: { 'text-field': ['get', 'lbl'], 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 11.4, 8.5, 15, 10.5], 'text-offset': [1.05, 0], 'text-anchor': 'left', 'text-optional': true, 'symbol-sort-key': ['get', 'sk'], 'text-padding': 3 }, paint: { 'text-color': '#ffffff', 'text-halo-color': ['get', 'color'], 'text-halo-width': 2.3 } });
  // Invisible click/hover hitbox across all zooms (including over 3D buses/angkot!)
  map.addLayer({ id: 'pt-v-hit', type: 'circle', source: 'pt-veh', minzoom: 8.8, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 8, 14, 14, 17, 22], 'circle-opacity': 0, 'circle-stroke-width': 0 } });

  map.on('moveend', sync);
  map.on('click', (e) => {
    const bb = [[e.point.x - 8, e.point.y - 8], [e.point.x + 8, e.point.y + 8]];
    const rail = ['tr-c', 'car-c', 'st-c', 'lines'].filter((l) => map.getLayer(l));
    if (map.queryRenderedFeatures(bb, { layers: rail }).length) return; // trains and rail stations win
    const veh = map.queryRenderedFeatures(bb, { layers: ['pt-v-hit'] })[0];
    if (veh && H.openTransitVehicle) return H.openTransitVehicle(veh.properties.id);
    const stop = map.queryRenderedFeatures(bb, { layers: ['pt-stops'] })[0];
    if (stop) return H.open('halte', stop.properties.key);
    const line = map.queryRenderedFeatures(bb, { layers: ['pt-lines'] })[0];
    if (line) H.open('transit', line.properties.id);
  });
  for (const id of ['pt-v-hit', 'pt-lines', 'pt-stops']) {
    map.on('mouseenter', id, () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', id, () => (map.getCanvas().style.cursor = ''));
  }
  if (matchMedia('(hover: hover)').matches && H.hoverTransitVehicle) {
    map.on('mousemove', 'pt-v-hit', (e) => {
      const f = e.features?.[0];
      if (f) H.hoverTransitVehicle(f.properties.id, e.lngLat);
    });
    map.on('mouseleave', 'pt-v-hit', () => H.hoverTransitVehicle(null));
  }
  sync();
}

const halteKey = (region, s) => `${region}~${s[1]}~${s[2]}~${s[0]}`;

/** Which routes are drawn: the picked one, else the chosen chips, else the trunk (BRT / LRT / rail) routes. */
function visible(r) {
  const picked = H.modes();
  if (picked.length) return picked.includes(chipOf(r));
  return r.mode === 'brt' || r.mode === 'lrt' || r.mode === 'rail' || (r.mode === 'tj' && r.sub === 'BRT');
}

let lastSig = '';
export function sync() {
  if (!map?.getSource('pt-lines') || !INDEX) return;
  const d = H.detail();
  const selId = d?.type === 'transit' ? d.id : null;
  const halte = d?.type === 'halte' ? parseHalte(d.id) : null;
  const z = map.getZoom(), b = map.getBounds();
  const regions = z < 7.5 ? [] : INDEX.regions.filter(({ bbox: [w, s, e, n] }) => w <= b.getEast() && e >= b.getWest() && s <= b.getNorth() && n >= b.getSouth()).map((r) => r.id);
  if (selId && byId.has(selId)) regions.push(byId.get(selId).region);
  if (halte) regions.push(halte.region);
  for (const id of regions) if (!loaded.has(id)) loadRegion(id);
  const ready = [...new Set(regions)].filter((id) => loaded.has(id)).sort();
  const sig = [ready.join(), selId, V.dir, halte?.key, H.modes().join()].join('|');
  if (sig === lastSig) return;
  lastSig = sig;
  const near = halte ? new Set(routesAt(halte).map((x) => x.r.id)) : null;
  const lines = [], stops = [];
  for (const r of INDEX.routes) {
    if (!ready.includes(r.region)) continue;
    const isSel = r.id === selId || !!near?.has(r.id);
    if (!isSel && !visible(r)) continue;
    const dirs = loaded.get(r.region)[r.id];
    if (!dirs) continue;
    const show = r.id === selId ? [dirs[V.dir] || dirs[0]] : r.src === 'osm' ? dirs : [dirs[0]];
    for (const dir of show)
      lines.push({ type: 'Feature', properties: { id: r.id, color: r.color, sel: isSel ? 1 : 0, dim: (selId || near) && !isSel ? 1 : 0 }, geometry: { type: 'MultiLineString', coordinates: dir.line } });
    if (r.id === selId)
      for (const s of show[0].stops) stops.push({ type: 'Feature', properties: { name: s[0] || 'Pemberhentian', color: r.color, key: halteKey(r.region, s) }, geometry: { type: 'Point', coordinates: [s[1], s[2]] } });
  }
  if (halte) stops.push({ type: 'Feature', properties: { name: halte.name || 'Pemberhentian', color: '#111418', key: halte.key }, geometry: { type: 'Point', coordinates: halte.p } });
  map.getSource('pt-lines').setData(FC(lines));
  map.getSource('pt-stops').setData(FC(stops));
}

export function focusTransit(d, pad, duration) {
  if (!map || !INDEX) return;
  if (d.type === 'halte') {
    const h = parseHalte(d.id);
    loadRegion(h.region).then(() => map.flyTo({ center: h.p, zoom: Math.max(map.getZoom(), 14.5), padding: pad, duration }));
    return;
  }
  const r = byId.get(d.id);
  if (!r) return;
  loadRegion(r.region).then((j) => {
    const pts = (j?.[r.id]?.[V.dir] || j?.[r.id]?.[0])?.line.flat();
    if (!pts?.length) return;
    const b = pts.reduce((b, p) => b.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
    map.fitBounds(b, { padding: pad, duration, maxZoom: 14 });
  });
}

/* ---------- schedule helpers ---------- */
function status(windows, c, r) {
  const rule = r ? scheduleRuleOf(r) : null;
  const ws = windows?.length ? windows : rule?.windows;
  if (!ws?.length) return null;
  const idx = (c.dow + 6) % 7;
  let next = null;
  for (const [days, a, b, h] of ws) {
    if (days[idx] !== '1') continue;
    const s = hm(a), e = hm(b);
    if ((c.sec >= s && c.sec < e) || c.sec + 86400 < e) {
      let hw = h;
      let liveApi = false;
      if (r?.mode === 'tj' && r.code) {
        const obs = observedHeadway.get(r.code.toUpperCase());
        if (obs) { hw = obs.headwayMin; liveApi = true; }
      }
      return { on: true, headway: hw, liveApi };
    }
    if (s > c.sec && (next == null || s < next)) next = s;
  }
  return { on: false, next };
}
const clockTxt = (sec) => `${String(Math.floor(sec / 3600) % 24).padStart(2, '0')}.${String(Math.floor(sec / 60) % 60).padStart(2, '0')}`;
function bestStatus(dirs, c, r) {
  const all = (dirs || []).map((d) => status(d.windows, c, r)).filter(Boolean);
  if (!all.length) return status([], c, r);
  if (all[0].on) return all[0];
  const on = all.filter((s) => s.on).sort((a, b) => a.headway - b.headway)[0];
  return on || { on: false, next: all.map((s) => s.next).filter((v) => v != null).sort((a, b) => a - b)[0] };
}
function statusSide(r, dirs = loaded.get(r.region)?.[r.id]) {
  const st = bestStatus(dirs, H.clock(), r);
  if (st) {
    return st.on
      ? `<span class="side"><b>±${st.headway} mnt</b><span class="on">${st.liveApi ? 'live API' : 'beroperasi'}</span></span>`
      : `<span class="side"><b>${st.next != null ? clockTxt(st.next) : '—'}</b><span class="off">${st.next != null ? 'mulai lagi' : 'tidak beroperasi'}</span></span>`;
  }
  return `<span class="side"><span class="off">${r.stops ? `${r.stops} halte` : 'rute'}</span></span>`;
}
const DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
function dayText(mask) {
  if (mask === '1111111') return 'Setiap hari';
  if (mask === '1111100') return 'Sen–Jum';
  if (mask === '0000011') return 'Sab–Min';
  if (mask === '1111110') return 'Sen–Sab';
  return DAYS.filter((_, i) => mask[i] === '1').join(', ');
}

/** Active vehicles currently operating on one specific route & direction for the route detail panel. */
function routeActiveFleet(r, dir, dirIdx, c) {
  const win = activeWindowFor(r, dir, c);
  if (!win) return [];
  const path = prepareDir(r, dir, dirIdx);
  if (!path.valid) return [];
  const prof = vehicleProfile(r);
  const phase = (hashStr(`${r.id}:${dirIdx}`) % win.headwaySec);
  const firstDep = win.startSec + phase;
  const is24h = win.startSec === 0 && win.endSec >= 86340;
  const rawMin = Math.ceil((c.sec - path.tripDurSec - firstDep) / win.headwaySec);
  const minSlot = is24h ? rawMin : Math.max(0, rawMin);
  const maxSlot = Math.floor((Math.min(c.sec, win.endSec) - firstDep) / win.headwaySec);
  const list = [];
  for (let slot = minSlot; slot <= maxSlot; slot++) {
    const dep = firstDep + slot * win.headwaySec;
    const el = c.sec - dep;
    if (el < 0 || el > path.tripDurSec) continue;
    const st = evalVehicleState(path, el, prof.laneM);
    const vid = `ptv:${r.id}:${dirIdx}:${slot}`;
    const veh = { id: vid, route: r, dir, dirIdx, path, prof, win, dep, el, ...st };
    activeVehicles.set(vid, veh);
    list.push(veh);
  }
  return list.sort((a, b) => b.progress - a.progress);
}

/* ---------- views ---------- */
const badge = (r) => `<span class="lb" style="background:${esc(r.color)}">${esc((r.code || LABEL[chipOf(r)]).slice(0, 8))}</span>`;
const subline = (r) => esc([r.net || LABEL[chipOf(r)], r.sub].filter(Boolean).join(' · '));
export const routeRow = (r, dirs) => `<button type="button" class="row" data-open="transit:${esc(r.id)}">${badge(r)}<span class="main"><b>${esc(r.name)}</b><span>${subline(r)}</span></span>${statusSide(r, dirs)}</button>`;

const matches = (r, q) => norm(`${r.code} ${r.name} ${r.net} ${r.sub} ${LABEL[chipOf(r)]}`).includes(q) || norm(r.code).replace(/ /g, '') === q.replace(/ /g, '');

export function searchTransit(q) {
  if (!INDEX) return '';
  const n = norm(q);
  if (!n) return '';
  const hit = INDEX.routes.filter((r) => matches(r, n)).sort((a, b) => Number(norm(b.code) === n) - Number(norm(a.code) === n)).slice(0, 10);
  return hit.length ? `<div class="sech"><h2>Bus, BRT &amp; angkot</h2></div><div class="list">${hit.map((r) => routeRow(r)).join('')}</div>` : '';
}

function currentRegion() {
  if (INDEX.regions.some((r) => r.id === V.region)) return V.region;
  const c = map?.getCenter();
  const at = c && INDEX.regions.find(({ bbox: [w, s, e, n] }) => c.lng >= w && c.lng <= e && c.lat >= s && c.lat <= n);
  return at?.id || 'jakarta';
}

export function transitSummaryCard() {
  if (!INDEX) return '';
  const totalLive = Object.values(lastModeCounts).reduce((a, b) => a + b, 0);
  const sub = liveHeadwayStatus.ok
    ? `${INDEX.regions.length} wilayah · ${totalLive ? `${totalLive} armada aktif di peta · ` : ''}GTFS + API Headway Live`
    : `${INDEX.regions.length} wilayah · ${totalLive ? `${totalLive} armada aktif di peta · ` : ''}GTFS resmi & OSM`;
  return `<div class="sech"><h2>Semua transportasi umum</h2><button type="button" data-tab="transum">Buka</button></div>
    <div class="list"><button type="button" class="row" data-tab="transum"><svg class="i"><use href="#i-bus"/></svg><span class="main"><b>${INDEX.routes.length} rute bus, BRT, JakLingko &amp; angkot</b><span>${esc(sub)}</span></span><svg class="i chev"><use href="#i-chev"/></svg></button></div>`;
}

export function transitView() {
  if (failed) return '<p class="hint"><b>Data bus belum bisa dimuat.</b> Periksa koneksi lalu muat ulang halaman.</p>';
  if (!INDEX) return '<p class="hint">Memuat data transportasi umum…</p>';
  const q = norm(H.query());
  const region = currentRegion();
  const reg = INDEX.regions.find((r) => r.id === region);
  if (!loaded.has(region)) loadRegion(region);
  const inRegion = INDEX.routes.filter((r) => r.region === region);
  const counts = {};
  for (const r of inRegion) counts[chipOf(r)] = (counts[chipOf(r)] || 0) + 1;
  if (V.mode && !counts[V.mode]) V.mode = '';
  const list = (q ? INDEX.routes.filter((r) => matches(r, q)) : inRegion).filter((r) => !V.mode || chipOf(r) === V.mode);

  let h = `<div class="ptbar"><label><span>Wilayah</span><select data-pt-region aria-label="Pilih wilayah">${[...INDEX.regions].map((r) => `<option value="${r.id}"${r.id === region ? ' selected' : ''}>${esc(r.name)} (${r.count})</option>`).join('')}</select></label>
    <button type="button" class="btn small" data-pt="near"><svg class="i"><use href="#i-locate"/></svg>Halte terdekat</button></div>
    <div class="ptchips" role="group" aria-label="Jenis moda"><button type="button" data-pt-mode="" aria-pressed="${!V.mode}">Semua</button>${CHIPS.filter((k) => counts[k]).map((k) => `<button type="button" data-pt-mode="${k}" aria-pressed="${V.mode === k}">${LABEL[k]} <em>${counts[k]}</em></button>`).join('')}</div>`;

  if (V.near) h += nearBlock();

  if (q) {
    const stops = findStops(region, q);
    if (stops.length) h += `<div class="sech"><h2>Halte di ${esc(reg.name)}</h2></div><div class="list">${stops.map((s) => `<button type="button" class="row" data-open="halte:${esc(halteKey(region, s))}"><svg class="i"><use href="#i-pin"/></svg><span class="main"><b>${esc(s[0])}</b><span>Lihat rute yang berhenti di sini</span></span></button>`).join('')}</div>`;
  }

  h += `<div class="sech"><h2>${q ? 'Hasil rute (semua wilayah)' : 'Rute'}</h2><span>${list.length} rute</span></div>`;
  h += list.length ? `<div class="list">${list.slice(0, V.limit).map((r) => routeRow(r)).join('')}</div>` : '<p class="hint">Tidak ada rute yang cocok.</p>';
  if (list.length > V.limit) h += `<button type="button" class="btn" data-pt="more">Tampilkan ${list.length - V.limit} rute lainnya</button>`;

  if (!q && !V.mode) {
    const off = OFFICIAL.regions[region];
    if (off) h += `<div class="sech"><h2>${esc(off.title)}</h2><span>daftar resmi</span></div><div class="list">${off.routes.map(([c, n, hours]) => `<div class="row"><span class="lb" style="background:#0B7A75">${esc(c)}</span><span class="main"><b class="wrap">${esc(n)}</b><span>${esc(hours)}</span></span></div>`).join('')}</div>
      <p class="stamp">${esc(off.note)} <a href="${esc(off.url)}" target="_blank" rel="noopener">Sumber: ${esc(off.source)}</a></p>`;
    const rail = H.railLines(reg.bbox);
    if (rail) h += `<div class="sech"><h2>Kereta di wilayah ini</h2><span>jadwal &amp; posisi</span></div><div class="list">${rail}</div>`;
  }
  h += `<p class="stamp">TransJakarta/JakLingko: GTFS resmi (${dateId(INDEX.updated.gtfs)})${liveHeadwayStatus.ok ? ` + API Headway Live ShioriLabs (${liveHeadwayStatus.count} koridor terukur)` : ''}. Kota lain: OpenStreetMap (${dateId(INDEX.updated.osm)}) + jadwal operasional resmi. Zoom in ke peta (≥14) untuk melihat model 3D armada.</p>`;
  return h;
}

export function transitDetail(id) {
  const r = byId.get(id);
  if (!r) return INDEX ? '<p class="hint">Rute tidak ditemukan.</p>' : '<p class="hint">Memuat…</p>';
  const dirs = loaded.get(r.region)?.[id];
  if (!dirs) { loadRegion(r.region); return '<p class="hint">Memuat rute…</p>'; }
  if (V.dir >= dirs.length) V.dir = 0;
  const d = dirs[V.dir];
  const c = H.clock();
  const st = status(d.windows, c, r);
  const rule = scheduleRuleOf(r);
  const fareVal = r.fare != null ? rp(r.fare) : (rule.fare != null ? rp(rule.fare) : 'Tidak ada data');
  const fleet = routeActiveFleet(r, d, V.dir, c);

  let h = `<section class="summary"><div class="ptroute">${badge(r)}<div><b>${esc(r.name)}</b><span>${subline(r)}${r.op && r.op !== r.net ? ` · ${esc(r.op)}` : ''}</span></div></div>
    <dl class="ptfacts"><div><dt>Tarif</dt><dd>${esc(fareVal)}</dd></div>
    <div><dt>Jarak antar armada</dt><dd>${st ? (st.on ? `±${st.headway} menit` : st.next != null ? `Mulai ${clockTxt(st.next)}` : 'Tidak beroperasi') : 'Tidak ada data'}</dd></div>
    <div><dt>Armada aktif</dt><dd>${fleet.length ? `${fleet.length} unit` : 'Di luar jam'}</dd></div></dl>
    <div class="sum-acts"><button type="button" class="btn small primary" data-pt="fit">Lihat di peta</button>${fleet.length ? `<button type="button" class="btn small" data-pt-follow="${esc(fleet[0].id)}">Lihat 3D</button>` : ''}<button type="button" class="btn small" data-pt="source">Sumber</button></div></section>`;

  const dirName = (x, i) => x.label || (x.headsign ? `Arah ${x.headsign}` : `Arah ${i + 1}`);
  if (dirs.length > 1) h += `<div class="ptbar"><label><span>Arah &amp; pola layanan (${dirs.length})</span><select data-pt-dirsel>${dirs.map((x, i) => `<option value="${i}"${i === V.dir ? ' selected' : ''}>${esc(dirName(x, i))}</option>`).join('')}</select></label></div>`;

  if (fleet.length) {
    h += `<div class="sech"><h2>Armada di lintasan (${fleet.length})</h2><span>ketuk untuk 3D</span></div><div class="list">${fleet.slice(0, 6).map((v, idx) => {
      const posTxt = v.kind === 'dwell' && v.atStop ? `Berhenti di ${v.atStop.name}` : v.nextStop ? `Menuju ${v.nextStop.name} (±${minsTxt(v.etaSec)})` : `${Math.round(v.progress * 100)}% rute`;
      return `<button type="button" class="row slim" data-pt-follow="${esc(v.id)}">${badge(r)}<span class="main"><b>Unit #${idx + 1} · ${esc(v.prof.armada.split(' (')[0])}</b><span>${esc(posTxt)}</span></span><span class="side"><b>${v.speedKmh ? `≈${v.speedKmh} km/j` : 'Halte'}</b><span class="on">Ikuti 3D</span></span></button>`;
    }).join('')}</div>`;
  }

  const wins = d.windows?.length ? d.windows : rule.windows || [];
  if (wins.length)
    h += `<div class="sech"><h2>Jam operasi</h2><span>${d.windows?.length ? 'sesuai GTFS' : 'jadwal resmi/pola'}</span></div><div class="list">${wins.map(([days, a, b, hw]) => `<div class="row slim"><span class="main"><b>${a}–${b}</b><span>${dayText(days)}</span></span><span class="side"><b>±${hw} mnt</b></span></div>`).join('')}</div>`;
  if (d.stops.length)
    h += `<div class="sech"><h2>Pemberhentian</h2><span>${d.windows.length ? 'menit dari awal rute (jadwal)' : `${d.stops.length} titik`}</span></div><ol class="ptstops" style="--pt:${esc(r.color)}">${d.stops.map((s) => `<li><button type="button" data-open="halte:${esc(halteKey(r.region, s))}"><span>${esc(s[0] || 'Pemberhentian tanpa nama')}</span>${s.length > 3 ? `<em>+${s[3]} mnt</em>` : ''}</button></li>`).join('')}</ol>`;
  h += `<div id="pt-source" class="stamp">${r.src === 'gtfs'
    ? `Sumber: <a href="https://gtfs.transjakarta.co.id/files/file_gtfs.zip" target="_blank" rel="noopener">GTFS resmi PT Transportasi Jakarta</a> (${dateId(INDEX.updated.gtfs)})${st?.liveApi ? ' &amp; <a href="https://data.commute.shiorilabs.id/docs" target="_blank" rel="noopener">ShioriLabs Commute API</a> (headway terukur)' : ''}. Posisi dihitung real-time dari headway &amp; waktu tempuh antar halte.`
    : `Sumber lintasan: OpenStreetMap (ODbL), relasi ${dirs.map((x) => `<a href="https://www.openstreetmap.org/relation/${x.relation}" target="_blank" rel="noopener">#${x.relation}</a>`).join(', ')} (${dateId(r.edited)}). Pola operasi: ${esc(rule.source)}.`}</div>`;
  return h;
}

function parseHalte(key) {
  const [region, lng, lat, ...name] = String(key).split('~');
  return { key, region, p: [Number(lng), Number(lat)], name: name.join('~') };
}
function routesAt(h) {
  const j = loaded.get(h.region);
  if (!j) return [];
  const out = [];
  for (const r of INDEX.routes) {
    if (r.region !== h.region) continue;
    const dirs = j[r.id] || [];
    const here = dirs.filter((d) => d.stops.some((s) => { const m = metres(h.p, [s[1], s[2]]); return m < 60 || (h.name && s[0] === h.name && m < 250); }));
    if (here.length) out.push({ r, dirs: here });
  }
  return out;
}
export const halteName = (key) => parseHalte(key).name || 'Pemberhentian';
export const routeName = (id) => { const r = byId.get(id); return r ? `${r.net || LABEL[chipOf(r)]} ${r.code}`.trim() : 'Rute'; };

export function halteDetail(key) {
  const h = parseHalte(key);
  if (!loaded.has(h.region)) { loadRegion(h.region); return '<p class="hint">Memuat halte…</p>'; }
  const at = routesAt(h);
  return `<section class="summary"><div class="sum-top"><b>${esc(h.name || 'Pemberhentian')}</b><span>${at.length} rute</span></div></section>
    <div class="sech"><h2>Rute yang berhenti di sini</h2></div><div class="list">${at.map(({ r, dirs }) => routeRow(r, dirs)).join('') || '<div class="row">Tidak ada data rute.</div>'}</div>
    <p class="stamp">Estimasi kedatangan berdasarkan headway resmi GTFS / API ShioriLabs &amp; pola operasional koridor.</p>`;
}

function findStops(region, q) {
  const j = loaded.get(region);
  if (!j || q.length < 3) return [];
  const seen = new Map();
  for (const dirs of Object.values(j))
    for (const d of dirs)
      for (const s of d.stops) if (s[0] && !seen.has(s[0]) && norm(s[0]).includes(q)) seen.set(s[0], s);
  return [...seen.values()].slice(0, 8);
}

function nearBlock() {
  const { p, region } = V.near;
  const j = loaded.get(region);
  if (!j) return '<p class="hint">Mencari halte…</p>';
  const all = [];
  for (const dirs of Object.values(j)) for (const d of dirs) for (const s of d.stops) if (s[0]) all.push({ s, m: metres(p, [s[1], s[2]]) });
  all.sort((a, b) => a.m - b.m);
  const seen = new Set(), top = [];
  for (const x of all) { if (x.m > 2000 || top.length >= 5) break; if (!seen.has(x.s[0])) { seen.add(x.s[0]); top.push(x); } }
  return `<div class="sech"><h2>Halte terdekat</h2><button type="button" data-pt="near-off">Tutup</button></div>${top.length
    ? `<div class="list">${top.map(({ s, m }) => `<button type="button" class="row" data-open="halte:${esc(halteKey(region, s))}"><svg class="i"><use href="#i-pin"/></svg><span class="main"><b>${esc(s[0])}</b><span>${Math.round(m)} m (garis lurus)</span></span></button>`).join('')}</div>`
    : '<p class="hint">Tidak ada halte terpetakan dalam 2 km dari lokasimu.</p>'}`;
}

function findNear() {
  if (!navigator.geolocation) return H.toast('Perangkat ini tidak mendukung GPS.');
  H.toast('Mencari lokasimu…');
  navigator.geolocation.getCurrentPosition((pos) => {
    const p = [pos.coords.longitude, pos.coords.latitude];
    const reg = INDEX.regions.find(({ bbox: [w, s, e, n] }) => p[0] >= w && p[0] <= e && p[1] >= s && p[1] <= n);
    if (!reg) return H.toast('Belum ada data rute di sekitarmu.');
    V.near = { p, region: reg.id };
    V.region = reg.id;
    loadRegion(reg.id).then(() => H.rerender());
    H.rerender();
  }, () => H.toast('Lokasi tidak bisa diakses. Izinkan GPS lalu coba lagi.'), { enableHighAccuracy: true, timeout: 10000 });
}

/* ---------- events ---------- */
export function bindTransit() {
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-pt],[data-pt-mode],[data-pt-follow]');
    if (!t) return;
    if (t.dataset.ptFollow) {
      if (H.followTransitVehicle) H.followTransitVehicle(t.dataset.ptFollow);
      return;
    }
    if (t.dataset.ptMode !== undefined) { V.mode = t.dataset.ptMode; V.limit = 60; H.rerender(); }
    else if (t.dataset.pt === 'more') { V.limit += 200; H.rerender(); }
    else if (t.dataset.pt === 'near') findNear();
    else if (t.dataset.pt === 'near-off') { V.near = null; H.rerender(); }
    else if (t.dataset.pt === 'fit') { H.fit(); H.showMap(); }
    else if (t.dataset.pt === 'source') document.getElementById('pt-source')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  document.addEventListener('change', (e) => {
    if (e.target.matches?.('[data-pt-dirsel]')) {
      V.dir = Number(e.target.value);
      e.target.blur();
      H.rerender(); sync(); H.fit();
      return;
    }
    if (!e.target.matches?.('[data-pt-region]')) return;
    V.region = e.target.value;
    V.limit = 60;
    V.near = null;
    try { localStorage.setItem('pantau-kereta:region', V.region); } catch {}
    e.target.blur();
    H.rerender();
    const reg = INDEX.regions.find((r) => r.id === V.region);
    if (reg && map) {
      map.flyTo({ center: reg.center, zoom: 12.6, duration: 700 });
    }
  });
}
export const resetDir = () => { V.dir = 0; };
