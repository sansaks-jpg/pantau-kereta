import { carCanvas } from './art.js';
// Rolling stock drawn on the map: typical formation, car lengths (m) and a simplified livery per type.
// These are illustrations of the stock usually used on a service, not the exact unit on a given trip.

// colours: b = body, s1 = main band, s2 = thin accent, cab = cab front, nose = nose length (m), nw = nose width factor
const C = {
  krl: { b: '#D5D9DF', s1: '#E30A16', s2: '#FFC20E', cab: '#E30A16', nose: 1.6, nw: 0.9 },
  mrt: { b: '#D3D8DE', s1: '#0B3A82', s2: '#3FA9F5', cab: '#0B3A82', nose: 1.8, nw: 0.88 },
  lrtj: { b: '#FFFFFF', s1: '#E8412C', s2: '#F7A21B', cab: '#E8412C', nose: 1.6, nw: 0.85 },
  jbdb: { b: '#F2F4F7', s1: '#20409A', s2: '#E30A16', cab: '#20409A', nose: 2, nw: 0.85 },
  whoosh: { b: '#FFFFFF', s1: '#D7192D', s2: '#8E99A4', cab: '#FFFFFF', nose: 11, nw: 0.5 },
  ea203: { b: '#E6E9ED', s1: '#002B5C', s2: '#F39200', cab: '#002B5C', nose: 1.8, nw: 0.88 },
  sky: { b: '#FFFFFF', s1: '#1E88E5', s2: '#90CAF9', cab: '#1E88E5', nose: 1.5, nw: 0.8 },
  cc206: { b: '#F4F5F7', s1: '#24398F', s2: '#F7941D', cab: '#24398F', nose: 1.2, nw: 0.92 },
  cc201: { b: '#24398F', s1: '#F7941D', s2: '#F4F5F7', cab: '#F7941D', nose: 1.2, nw: 0.92 },
  argo: { b: '#C7CCD3', s1: '#5E6670', s2: '#E87722' },
  argoP: { b: '#A3AAB3', s1: '#5E6670', s2: '#E87722' },
  coach: { b: '#F4F5F7', s1: '#24398F', s2: '#F7941D' },
  coachP: { b: '#C9CDD3', s1: '#24398F', s2: '#F7941D' },
  lokal: { b: '#F4F5F7', s1: '#F7941D', s2: '#24398F' },
  // freight wagons, seen from above: tank barrel highlight, container roofs, covered / hopper roofs
  ketel: { b: '#D6DADF', s1: '#F3F4F6', s2: '#D7192D' },
  ketelB: { b: '#D6DADF', s1: '#F3F4F6', s2: '#0067B1' },
  ctrA: { b: '#1F5FA8', s1: '#1A528F', s2: '#123B66' },
  ctrB: { b: '#D9631E', s1: '#BF5519', s2: '#8C3D10' },
  ctrC: { b: '#2E7D4F', s1: '#266B43', s2: '#1A4A2E' },
  ctrD: { b: '#E4E6E9', s1: '#C9CDD2', s2: '#9AA0A7' },
  flat: { b: '#3B3E44', s1: '#55595F', s2: '#2A2C30' },
  bagasi: { b: '#E9EBEE', s1: '#24398F', s2: '#F7941D' },
  tertutup: { b: '#7A6A58', s1: '#6A5B4B', s2: '#55493C' },
  hopper: { b: '#8C9198', s1: '#6F747B', s2: '#A9AEB4' },
  // road & regional multi-modal transit liveries
  tj: { b: '#F5F7FA', s1: '#1E5AA8', s2: '#00AEEF', cab: '#1E5AA8' },
  tjbrt: { b: '#F5F7FA', s1: '#1B4F9C', s2: '#E1251B', cab: '#1B4F9C' },
  jaklingko: { b: '#F7FAFC', s1: '#00A0C6', s2: '#1E5AA8', cab: '#00A0C6' },
  brt: { b: '#F4F6F9', s1: '#0B7A75', s2: '#F59E0B', cab: '#0B7A75' },
  bus: { b: '#F4F6F9', s1: '#5B5F97', s2: '#A5B4FC', cab: '#5B5F97' },
  angkot: { b: '#C2571A', s1: '#E5E9F0', s2: '#1F2937', cab: '#C2571A' },
  lrtplm: { b: '#EEF1F6', s1: '#C8102E', s2: '#F2A900', cab: '#C8102E', nose: 1.7, nw: 0.86 },
};

export const LIVERIES = C;

const PANTO = new Set(['krl', 'mrt', 'ea203', 'whoosh']);
const emu = (n, len, liv, endLen = len) => Array.from({ length: n }, (_, i) => {
  const end = i === 0 ? 'front' : i === n - 1 ? 'rear' : '';
  return { len: end ? endLen : len, liv, end, kind: 'emu', panto: !end && PANTO.has(liv) && i % 3 === 1, nose: end && C[liv].nose > 5 ? C[liv].nose : 0, label: end ? 'Kabin' : 'Kereta' };
});
const KIND_LABEL = { gen: 'Pembangkit', dining: 'Makan', eko: 'Penumpang', eks: 'Eksekutif', bagasi: 'Bagasi', tank: 'Ketel', container: 'Peti kemas', flat: 'Datar', boxcar: 'Tertutup', hopper: 'Terbuka' };
const locoCar = (liv, len) => ({ len, liv, kind: 'loco', label: liv === 'cc201' ? 'Lok CC 201' : 'Lok CC 206' });
const hauled = (loco, locoLen, coaches) => [locoCar(loco, locoLen), ...coaches.map(([liv, kind], i) => ({ len: 20.9, liv, kind, label: KIND_LABEL[kind], tail: i === coaches.length - 1 }))];
const wagonKind = (liv) => (/^ketel/.test(liv) ? 'tank' : /^ctr/.test(liv) ? 'container' : liv === 'flat' ? 'flat' : liv === 'bagasi' ? 'bagasi' : liv === 'hopper' ? 'hopper' : 'boxcar');
const wagons = (loco, locoLen, livs, n, len) => [locoCar(loco, locoLen), ...Array.from({ length: n }, (_, i) => { const liv = livs[i % livs.length]; return { len, liv, kind: wagonKind(liv), label: KIND_LABEL[wagonKind(liv)] }; })];
const run = (n, liv, kind) => Array.from({ length: n }, () => [liv, kind]);
/** Typical formations. `n` text is shown in the legend and the train card. */
export const STOCK = {
  krl12: { name: 'KRL Commuter Line', model: 'JR 205 / CLI-125', note: '12 kereta', cars: emu(12, 20, 'krl') },
  krl10: { name: 'KRL Commuter Line', model: 'JR 205 / CLI-125', note: '10 kereta', cars: emu(10, 20, 'krl') },
  krl8: { name: 'KRL Commuter Line', model: 'JR 205 / CLI-125', note: '8 kereta', cars: emu(8, 20, 'krl') },
  mrt: { name: 'MRT Jakarta', model: 'Nippon Sharyo', note: '6 kereta', cars: emu(6, 20, 'mrt') },
  lrtj: { name: 'LRT Jakarta', model: 'Hyundai Rotem LRV', note: '2 kereta', cars: emu(2, 14.5, 'lrtj') },
  jbdb: { name: 'LRT Jabodebek', model: 'INKA, tanpa masinis', note: '6 kereta', cars: emu(6, 17.5, 'jbdb') },
  whoosh: { name: 'Whoosh', model: 'KCIC400AF', note: '8 kereta', cars: emu(8, 25, 'whoosh', 27.5) },
  ea203: { name: 'KA Bandara Soekarno-Hatta', model: 'EA203', note: '6 kereta', cars: emu(6, 20, 'ea203') },
  sky: { name: 'Skytrain Kalayang', model: 'Woojin / LEN', note: '2 kereta', cars: emu(2, 11.5, 'sky') },
  argo: { name: 'KA Argo (eksekutif)', model: 'CC 206 + stainless steel', note: 'lok + 9 kereta', cars: hauled('cc206', 15.8, [['argoP', 'gen'], ...run(4, 'argo', 'eks'), ['argo', 'dining'], ...run(3, 'argo', 'eks')]) },
  ka: { name: 'KA antarkota', model: 'CC 206 + kereta eksekutif/ekonomi', note: 'lok + 9 kereta', cars: hauled('cc206', 15.8, [['coachP', 'gen'], ...run(4, 'coach', 'eko'), ['coach', 'dining'], ...run(3, 'coach', 'eko')]) },
  lokal: { name: 'KA lokal / commuter daerah', model: 'CC 201 + kereta ekonomi', note: 'lok + 5 kereta', cars: hauled('cc201', 14.1, [['coachP', 'gen'], ...run(4, 'lokal', 'eko')]) },
  // KA barang (GAPEKA "Cargo", "Tanker", "Parcel", "Service", "Trans"): typical Java freight consists, illustration only
  fcargo: { name: 'KA barang peti kemas (Cargo)', model: 'CC 206 + gerbong datar peti kemas', note: 'lok + ±20 gerbong', freight: true, cars: wagons('cc206', 15.8, ['ctrA', 'ctrB', 'ctrD', 'ctrC', 'flat'], 20, 14) },
  ftanker: { name: 'KA ketel (Tanker)', model: 'CC 201 + gerbong ketel', note: 'lok + ±20 ketel', freight: true, cars: wagons('cc201', 14.1, ['ketel', 'ketel', 'ketelB'], 20, 12) },
  fparcel: { name: 'KA Parcel', model: 'CC 206 + kereta bagasi', note: 'lok + ±8 kereta bagasi', freight: true, cars: wagons('cc206', 15.8, ['bagasi'], 8, 20.9) },
  fservice: { name: 'KA barang lain (Service)', model: 'CC 201 + gerbong tertutup / hopper', note: 'lok + ±16 gerbong', freight: true, cars: wagons('cc201', 14.1, ['tertutup', 'tertutup', 'hopper'], 16, 13) },
  ftrans: { name: 'KA barang lain (Trans)', model: 'CC 201 + gerbong barang', note: 'lok + ±16 gerbong', freight: true, cars: wagons('cc201', 14.1, ['hopper', 'tertutup'], 16, 13) },
};
for (const st of Object.values(STOCK)) st.len = st.cars.reduce((a, c) => a + c.len, 0);

/** Which typical formation a line uses. Kept in step with the fleet photo shown on the train card. */
export function stockKey(l) {
  if (l.sys === 'barang') return 'f' + (l.cat || 'service');
  if (l.id === 'krl-lm') return 'lokal'; // Rangkasbitung–Merak is not electrified: diesel loco + coaches
  if (l.sys === 'krl' || l.id === 'g-commuter-line-yogyakarta') return l.id === 'krl-tp' || l.id === 'g-commuter-line-yogyakarta' ? 'krl8' : l.id === 'krl-t' ? 'krl10' : 'krl12';
  if (l.sys === 'mrt' || l.sys === 'lrtj' || l.sys === 'jbdb') return l.sys;
  if (l.id === 'kcic') return 'whoosh';
  if (l.id === 'ka-bst') return 'ea203';
  if (l.id === 'apcgk') return 'sky';
  if (l.sys === 'kai') return /^Argo /.test(l.name) ? 'argo' : 'ka';
  return 'lokal';
}
export const LEGEND = ['krl12', 'mrt', 'lrtj', 'jbdb', 'whoosh', 'ea203', 'sky', 'argo', 'ka', 'lokal'];
export const LEGEND_FREIGHT = ['fcargo', 'ftanker', 'fparcel', 'fservice'];

// ---------- map icon (low / mid zoom): a glossy little train pointing north, so icon-rotate = bearing ----------
const SPRITE_CARS = { krl12: 3, krl10: 3, krl8: 3, mrt: 3, lrtj: 2, jbdb: 3, whoosh: 3, ea203: 3, sky: 2, argo: 3, ka: 3, lokal: 3, fcargo: 4, ftanker: 4, fparcel: 3, fservice: 4, ftrans: 4 };
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }
/** Draw the sprite into a canvas at scale `px` (device pixels per CSS px). Returns { canvas, w, h } in CSS px. */
export function spriteCanvas(key, px = 2) {
  const st = STOCK[key], n = SPRITE_CARS[key] || 3, W = 14, CL = 17, G = 1.6, P = 6;
  const cars = st.cars.slice(0, n - 1).concat([st.cars[st.cars.length - 1]]);
  const nose = key === 'whoosh' ? 7 : 0;
  const H = n * CL + (n - 1) * G + nose + P * 2, Wt = W + P * 2;
  const c = document.createElement('canvas'); c.width = Math.ceil(Wt * px); c.height = Math.ceil(H * px);
  const g = c.getContext('2d'); g.scale(px, px);
  let y = P;
  cars.forEach((car, i) => {
    const v = C[car.liv], first = i === 0, last = i === n - 1, len = CL + (first ? nose : 0);
    const radius = [first ? (nose ? W / 2 : 6) : 2.5, first ? (nose ? W / 2 : 6) : 2.5, last ? 6 : 2.5, last ? 6 : 2.5];
    const shape = (grow) => {
      g.beginPath();
      if (first && nose) {
        g.moveTo(P + W / 2, y - grow);
        g.bezierCurveTo(P + W + grow, y + nose * 0.5, P + W + grow, y + nose, P + W + grow, y + len + grow);
        g.lineTo(P - grow, y + len + grow);
        g.bezierCurveTo(P - grow, y + nose, P - grow, y + nose * 0.5, P + W / 2, y - grow);
      } else if (g.roundRect) g.roundRect(P - grow, y - grow, W + grow * 2, len + grow * 2, radius.map((r) => r + grow));
      else g.rect(P - grow, y - grow, W + grow * 2, len + grow * 2);
    };
    g.save();
    g.shadowColor = 'rgba(12,10,35,.45)'; g.shadowBlur = 5 * px; g.shadowOffsetY = 1.5 * px;
    shape(1.8); g.fillStyle = '#fff'; g.fill();
    g.restore();
    shape(0); g.fillStyle = v.b; g.fill();
    g.save(); g.clip();
    g.fillStyle = v.s1; g.fillRect(P, y, 3.2, len); g.fillRect(P + W - 3.2, y, 3.2, len);
    g.fillStyle = v.s2; g.fillRect(P + 3.2, y, 1.1, len); g.fillRect(P + W - 4.3, y, 1.1, len);
    const sh = g.createLinearGradient(P, 0, P + W, 0);
    sh.addColorStop(0, 'rgba(0,0,0,.22)'); sh.addColorStop(0.38, 'rgba(255,255,255,.35)'); sh.addColorStop(1, 'rgba(0,0,0,.25)');
    g.fillStyle = sh; g.fillRect(P, y, W, len);
    g.restore();
    if (car.end !== 'front' && car.kind !== 'loco') { g.fillStyle = 'rgba(35,40,51,.35)'; rr(g, P + W / 2 - 3, y + len * 0.3, 6, len * 0.4, 2); g.fill(); }
    if (first) {
      const wy = y + (nose ? nose * 0.6 : 2.6);
      g.fillStyle = '#14243d'; rr(g, P + 2.6, wy, W - 5.2, 5, [4, 4, 1.5, 1.5]); g.fill();
      g.fillStyle = 'rgba(150,205,255,.8)'; g.fillRect(P + 4, wy + 1.2, W * 0.3, 1.1);
      g.fillStyle = '#ffe566';
      for (const x of [P + 3.6, P + W - 3.6]) { g.beginPath(); g.arc(x, y + (nose ? nose * 0.55 : 1.6), 1.1, 0, 7); g.fill(); }
    }
    if (car.kind === 'loco') { g.fillStyle = 'rgba(20,24,34,.55)'; for (let k = 0; k < 3; k++) g.fillRect(P + 4, y + 10 + k * 2.2, W - 8, 1); }
    if (last) { g.fillStyle = '#ff3b3b'; g.fillRect(P + 2.6, y + len - 1.8, 2.4, 1.2); g.fillRect(P + W - 5, y + len - 1.8, 2.4, 1.2); }
    y += len + G;
  });
  return { canvas: c, w: Wt, h: H, px };
}

// ---------- full-scale cars (high zoom) ----------
/** Cut [a, b] metres (from the head) out of a trail { pts, cum }. */
function cut(tr, a, b) {
  const { pts, cum } = tr, out = [];
  const at = (d) => {
    let lo = 0, hi = cum.length - 1;
    if (d <= 0) return [0, pts[0]];
    if (d >= cum[hi]) return [hi, pts[hi]];
    while (lo < hi - 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
    const t = (d - cum[lo]) / (cum[hi] - cum[lo] || 1), p = pts[lo], q = pts[hi];
    return [lo, [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]];
  };
  const [ia, pa] = at(a), [ib, pb] = at(b);
  out.push(pa);
  for (let i = ia + 1; i <= ib; i++) out.push(pts[i]);
  out.push(pb);
  return out;
}

/** Image id of one car; identical cars share an image. */
export const carImageId = (c) => `car-${c.liv}-${c.kind}-${c.len}-${c.end || ''}-${c.panto ? 1 : 0}-${c.tail ? 1 : 0}-${c.nose || 0}`;
export const colorsOf = (c) => C[c.liv];

/** Every distinct car image used by any formation, drawn once and registered on the map. */
export function carImages() {
  const out = new Map();
  for (const st of Object.values(STOCK)) for (const car of st.cars) {
    const id = carImageId(car);
    if (out.has(id)) continue;
    const c = carCanvas(car, C[car.liv]);
    out.set(id, c.getContext('2d').getImageData(0, 0, c.width, c.height));
  }
  return out;
}

function pointAt(tr, d) {
  const { pts, cum } = tr;
  const hi0 = cum.length - 1;
  if (d <= 0) return pts[0];
  if (d >= cum[hi0]) return pts[hi0];
  let lo = 0, hi = hi0;
  while (lo < hi - 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
  const t = (d - cum[lo]) / (cum[hi] - cum[lo] || 1), p = pts[lo], q = pts[hi];
  return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
}

/** Fast 3D car poses along an offset trail (no GeoJSON Feature allocations). Returns middle [lng, lat]. */
export function carPoses(key, tr, scale, tripKey, out) {
  let off = 0;
  const cars = STOCK[key].cars;
  for (let i = 0; i < cars.length; i++) {
    const car = cars[i];
    const h = pointAt(tr, off), t = pointAt(tr, off + car.len - 0.1);
    off += car.len;
    const b = (Math.atan2((h[0] - t[0]) * Math.cos((h[1] * Math.PI) / 180), h[1] - t[1]) * 180) / Math.PI;
    out.push({ id: `${tripKey}#${i}`, p: [(h[0] + t[0]) / 2, (h[1] + t[1]) / 2], b: Number.isFinite(b) ? b : 0, car, scale });
  }
  return pointAt(tr, off * 0.5);
}

/** One point per car, placed and rotated along the track. Returns the middle of the train. */
export function carFeatures(key, tr, props, size, out) {
  let off = 0;
  for (const car of STOCK[key].cars) {
    const h = pointAt(tr, off), t = pointAt(tr, off + car.len - 0.1);
    off += car.len;
    const b = (Math.atan2((h[0] - t[0]) * Math.cos((h[1] * Math.PI) / 180), h[1] - t[1]) * 180) / Math.PI;
    out.push({ type: 'Feature', properties: { ...props, r: 'car', ic: carImageId(car), b: Number.isFinite(b) ? b : 0, sz: size }, geometry: { type: 'Point', coordinates: [(h[0] + t[0]) / 2, (h[1] + t[1]) / 2] } });
  }
  out.push({ type: 'Feature', properties: { ...props, r: 'head' }, geometry: { type: 'Point', coordinates: pointAt(tr, 0) } });
  if (props.sel) out.push({ type: 'Feature', properties: { ...props, r: 'glow' }, geometry: { type: 'LineString', coordinates: cut(tr, 0, off) } });
  return pointAt(tr, off * 0.5);
}

/* ---------- formation diagram (train card and detail): front of the train on the left ---------- */
const thumbs = new Map();
const INK = '#232833';
/** Side view of one car, front to the left. 7 px per metre. */
function sideCanvas(car, v) {
  const K = 7, W = Math.round(car.len * K), H = 44;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const wheel = (x) => { g.fillStyle = INK; g.beginPath(); g.arc(x, 37, 5, 0, 7); g.fill(); g.fillStyle = '#cfd5e0'; g.beginPath(); g.arc(x, 37, 1.8, 0, 7); g.fill(); };
  const box = (x, y, w, h, r, fill) => { g.fillStyle = fill; g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); g.fill(); };
  const bogies = () => { for (const x of [W * 0.16, W * 0.84]) { box(x - 11, 31, 22, 5, 2, INK); wheel(x - 6); wheel(x + 6); } };
  const kind = car.kind;
  if (kind === 'loco') {
    box(1, 29, W - 2, 4, 1, INK);
    box(5, 6, W * 0.3, 24, [9, 5, 1, 1], v.b); box(W * 0.3, 11, W * 0.68, 19, 3, v.b);
    g.fillStyle = v.s1; g.fillRect(5, 21, W - 7, 5); g.fillStyle = v.s2; g.fillRect(5, 26, W - 7, 2);
    box(8, 10, W * 0.2, 8, [5, 2, 2, 2], '#14243d');
    g.fillStyle = 'rgba(20,24,34,.45)'; for (let x = W * 0.42; x < W * 0.72; x += 5) g.fillRect(x, 14, 2, 6);
    box(2, 19, 4, 4, 2, '#ffe566');
    bogies();
  } else if (['tank', 'container', 'flat', 'hopper'].includes(kind)) {
    box(1, 29, W - 2, 3, 1, INK);
    if (kind === 'tank') { box(4, 10, W - 8, 19, 10, v.b); g.fillStyle = v.s2; g.fillRect(4, 19, W - 8, 3); box(W / 2 - 6, 6, 12, 6, 2, '#8a93a3'); }
    else if (kind === 'container') { const w = (W - 9) / 2; [v.b, v.s1].forEach((col, i) => { box(3 + i * (w + 3), 8, w, 21, 2, col); g.fillStyle = v.s2; for (let x = 8 + i * (w + 3); x < i * (w + 3) + w; x += 6) g.fillRect(x, 11, 2, 15); }); }
    else if (kind === 'hopper') { g.fillStyle = '#8d8579'; g.beginPath(); g.moveTo(6, 16); g.quadraticCurveTo(W / 2, 4, W - 6, 16); g.fill(); box(3, 15, W - 6, 14, [1, 1, 8, 8], v.b); }
    else box(3, 25, W - 6, 4, 1, '#62666d');
    bogies();
  } else {
    const front = car.end === 'front', rear = car.end === 'rear';
    const nose = car.nose ? car.nose * K * 0.9 : 0;
    const body = () => {
      g.beginPath();
      const x0 = 1, x1 = W - 1, top = 6, bot = 32;
      if (front && nose) { g.moveTo(x0 + nose, top); g.bezierCurveTo(x0 + nose * 0.5, top + 2, x0, bot - 9, x0 + 2, bot); }
      else { const r = front ? 11 : 4; g.moveTo(x0 + r, top); g.quadraticCurveTo(x0, top, x0, top + r); g.lineTo(x0, bot); }
      if (rear && nose) { g.lineTo(x1 - 2, bot); g.bezierCurveTo(x1, bot - 9, x1 - nose * 0.5, top + 2, x1 - nose, top); }
      else { const r = rear ? 11 : 4; g.lineTo(x1, bot); g.lineTo(x1, top + r); g.quadraticCurveTo(x1, top, x1 - r, top); }
      g.closePath();
    };
    body(); g.fillStyle = v.b; g.fill();
    g.save(); g.clip();
    g.fillStyle = v.s1; g.fillRect(0, 23, W, 5); g.fillRect(0, 6, W, 3);
    g.fillStyle = v.s2; g.fillRect(0, 28, W, 2);
    const from = front ? Math.max(20, nose + 4) : 6, to = W - (rear ? Math.max(20, nose + 4) : 6);
    if (kind === 'gen' || kind === 'bagasi' || kind === 'boxcar') { g.fillStyle = 'rgba(20,24,34,.35)'; for (let x = from + 4; x < to - 4; x += kind === 'gen' ? 5 : 22) g.fillRect(x, 12, kind === 'gen' ? 2 : 14, 10); }
    else {
      box(from, 12, to - from, 9, 3, '#14243d');
      g.fillStyle = v.b; for (let x = from + 12; x < to; x += 13) g.fillRect(x, 12, 2, 9);
      const doors = kind === 'emu' ? [0.14, 0.38, 0.62, 0.86] : [0.04, 0.96];
      for (const f of doors) { const x = Math.min(to - 9, Math.max(from, from + (to - from) * f - 4)); box(x, 11, 9, 21, 2, v.b); g.strokeStyle = INK; g.lineWidth = 1; g.strokeRect(x + 0.5, 11.5, 8, 20); box(x + 2, 13, 5, 8, 1, '#14243d'); }
      if (kind === 'dining') { g.fillStyle = '#ffb000'; g.fillRect(from, 23, to - from, 5); }
    }
    if (front || rear) {
      const wx = nose ? nose * 0.45 : 3, ww = nose ? nose * 0.5 : 13;
      g.fillStyle = '#14243d'; g.beginPath();
      if (front) { g.moveTo(wx, 19); g.quadraticCurveTo(wx + 2, 9, wx + ww, 10); g.lineTo(wx + ww, 19); }
      else { g.moveTo(W - wx, 19); g.quadraticCurveTo(W - wx - 2, 9, W - wx - ww, 10); g.lineTo(W - wx - ww, 19); }
      g.fill();
      box(front ? 2 : W - 6, 25, 4, 3, 1.5, front ? '#ffe566' : '#ff3b3b');
    }
    const sh = g.createLinearGradient(0, 6, 0, 32);
    sh.addColorStop(0, 'rgba(255,255,255,.3)'); sh.addColorStop(0.5, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,.2)');
    g.fillStyle = sh; g.fillRect(0, 0, W, H);
    g.restore();
    body(); g.strokeStyle = 'rgba(35,40,51,.55)'; g.lineWidth = 1.2; g.stroke();
    if (car.panto) { g.strokeStyle = '#6b7385'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(W * 0.62, 6); g.lineTo(W * 0.68, 3); g.lineTo(W * 0.63, 1); g.moveTo(W * 0.57, 1); g.lineTo(W * 0.7, 1); g.stroke(); }
    bogies();
  }
  return c;
}
function carThumb(car) {
  const id = carImageId(car) + (car.panto ? 'p' : '') + car.kind;
  if (!thumbs.has(id)) { const c = sideCanvas(car, C[car.liv]); thumbs.set(id, { url: c.toDataURL(), w: c.width, h: c.height }); }
  return thumbs.get(id);
}

/** Summary like "1 lokomotif + 9 kereta". */
export function formationSummary(key) {
  const st = STOCK[key], locos = st.cars.filter((c) => c.kind === 'loco').length, rest = st.cars.length - locos;
  return `${locos ? `${locos} lokomotif + ` : ''}${rest} ${st.freight && key !== 'fparcel' ? 'gerbong' : 'kereta'}`;
}

export function formationHtml(key, { women = false, compact = false } = {}) {
  const st = STOCK[key], n = st.cars.length;
  let seat = 0;
  const items = st.cars.map((car, i) => {
    const t = carThumb(car), w = women && (i === 0 || i === n - 1);
    const no = car.kind === 'loco' ? '' : ++seat;
    return `<li${w ? ' class="w"' : ''}><img src="${t.url}" width="${Math.round(t.w * (compact ? 0.62 : 0.82))}" height="${Math.round(t.h * (compact ? 0.62 : 0.82))}" alt=""><b>${no || car.label}</b>${compact ? '' : `<span>${w ? 'Wanita' : no ? car.label : ''}</span>`}</li>`;
  }).join('');
  const head = `<div class="fhead"><b>${formationSummary(key)}</b><span>±${Math.round(st.len / 10) * 10} m</span></div>`;
  const note = compact ? '' : `<p class="fnote">${women ? 'Kereta paling depan dan belakang khusus wanita. ' : ''}${st.model}. Susunan yang umum dipakai, bisa berbeda pada hari tertentu.</p>`;
  return `<div class="form${compact ? ' compact' : ''}">${head}<ol aria-label="Susunan rangkaian, depan di kiri"><li class="dir" aria-hidden="true">◀ depan</li>${items}</ol>${note}</div>`;
}
