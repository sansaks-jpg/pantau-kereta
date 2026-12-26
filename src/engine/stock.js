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
};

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

// ---------- compact sprite (low zoom), drawn pointing up (north) so icon-rotate = bearing ----------
const SPRITE_CARS = { krl12: 4, krl10: 4, krl8: 4, mrt: 4, lrtj: 2, jbdb: 3, whoosh: 4, ea203: 3, sky: 2, argo: 4, ka: 4, lokal: 3, fcargo: 5, ftanker: 5, fparcel: 4, fservice: 5, ftrans: 5 };
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }
/** Draw the sprite into a canvas at scale `px` (device pixels per CSS px). Returns { canvas, w, h } in CSS px. */
export function spriteCanvas(key, px = 2) {
  const st = STOCK[key], n = SPRITE_CARS[key] || 3, W = 11, CL = key === 'lrtj' || key === 'sky' ? 10 : 11, G = 1.4;
  const cars = st.cars.slice(0, n - 1).concat([st.cars[st.cars.length - 1]]).slice(0, n);
  if (n === 2 && st.cars.length === 2) cars.splice(0, cars.length, ...st.cars);
  const nose = key === 'whoosh' ? 7 : 0;
  const H = n * CL + (n - 1) * G + nose + 4, Wt = W + 4;
  const c = document.createElement('canvas'); c.width = Math.ceil(Wt * px); c.height = Math.ceil(H * px);
  const g = c.getContext('2d'); g.scale(px, px); g.lineJoin = 'round';
  let y = 2;
  cars.forEach((car, i) => {
    const v = C[car.liv], first = i === 0, last = i === n - 1;
    const top = y, len = CL + (first ? nose : 0);
    g.save();
    // body outline
    g.fillStyle = '#1d1d22';
    if (first && nose) { // pointed nose for Whoosh
      g.beginPath(); g.moveTo(2 + W / 2, top - 0.8); g.bezierCurveTo(2 + W + 0.8, top + nose * 0.55, 2 + W + 0.8, top + nose, 2 + W + 0.8, top + len + 0.8);
      g.lineTo(1.2, top + len + 0.8); g.bezierCurveTo(1.2, top + nose, 1.2, top + nose * 0.55, 2 + W / 2, top - 0.8); g.fill();
      g.fillStyle = v.b; g.beginPath(); g.moveTo(2 + W / 2, top); g.bezierCurveTo(2 + W, top + nose * 0.55, 2 + W, top + nose, 2 + W, top + len);
      g.lineTo(2, top + len); g.bezierCurveTo(2, top + nose, 2, top + nose * 0.55, 2 + W / 2, top); g.fill();
    } else {
      const tank = /^ketel/.test(car.liv);
      rr(g, 1.2, top - 0.8, W + 1.6, len + 1.6, car.end || car.kind === 'loco' ? 3.2 : tank ? 4.5 : 1.4); g.fill();
      g.fillStyle = v.b; rr(g, 2, top, W, len, car.end || car.kind === 'loco' ? 2.6 : tank ? 4 : 1); g.fill();
    }
    // livery bands (centre band + thin accent)
    const y0 = top + (first && nose ? nose * 0.7 : first && (car.end || car.kind === 'loco') ? 2.2 : 0.6), y1 = top + len - (last && car.end === 'rear' ? 2.2 : 0.6);
    g.fillStyle = v.s1; g.fillRect(2 + W * 0.28, y0, W * 0.44, y1 - y0);
    g.fillStyle = v.s2; g.fillRect(2 + W * 0.44, y0, W * 0.12, y1 - y0);
    if (car.kind === 'loco') { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(2 + W * 0.2, top + len * 0.45, W * 0.6, 1.2); }
    // cab front: windscreen + headlight; rear: tail lights
    if (car.end === 'front' || car.kind === 'loco') {
      const wy = top + (nose ? nose * 0.42 : 0.7);
      g.fillStyle = v.cab === '#FFFFFF' ? '#1d1d22' : v.cab; rr(g, 2 + W * 0.18, wy, W * 0.64, nose ? 2.4 : 2, 0.8); g.fill();
      g.fillStyle = '#1d1d22'; rr(g, 2 + W * 0.26, wy + 0.4, W * 0.48, 1.1, 0.4); g.fill();
      g.fillStyle = '#FFF6B0'; g.beginPath(); g.arc(2 + W / 2, top + (nose ? 1.6 : 0.7), 1.25, 0, 7); g.fill();
    }
    if (last) { g.fillStyle = '#E0161E'; g.fillRect(2 + 1.2, top + len - 1.4, 2, 1); g.fillRect(2 + W - 3.2, top + len - 1.4, 2, 1); }
    g.restore();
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

/** One point per car, placed and rotated along the track. Returns the middle of the train. */
export function carFeatures(key, tr, props, size, out) {
  const at = (d) => cut(tr, d, d + 0.1)[0];
  let off = 0;
  for (const car of STOCK[key].cars) {
    const h = at(off), t = at(off + car.len - 0.1);
    off += car.len;
    const b = (Math.atan2((h[0] - t[0]) * Math.cos((h[1] * Math.PI) / 180), h[1] - t[1]) * 180) / Math.PI;
    out.push({ type: 'Feature', properties: { ...props, r: 'car', ic: carImageId(car), b: Number.isFinite(b) ? b : 0, sz: size }, geometry: { type: 'Point', coordinates: [(h[0] + t[0]) / 2, (h[1] + t[1]) / 2] } });
  }
  out.push({ type: 'Feature', properties: { ...props, r: 'head' }, geometry: { type: 'Point', coordinates: at(0) } });
  if (props.sel) out.push({ type: 'Feature', properties: { ...props, r: 'glow' }, geometry: { type: 'LineString', coordinates: cut(tr, 0, off) } });
  return at(off / 2);
}

/* ---------- formation diagram (train card and detail): front of the train on the left ---------- */
const thumbs = new Map();
function carThumb(car) {
  const id = carImageId(car);
  if (!thumbs.has(id)) {
    const src = carCanvas(car, C[car.liv]), k = 0.5;
    const c = document.createElement('canvas');
    c.width = Math.round(src.height * k); c.height = Math.round(src.width * k);
    const g = c.getContext('2d');
    g.translate(0, c.height); g.rotate(-Math.PI / 2); g.scale(k, k); g.drawImage(src, 0, 0);
    thumbs.set(id, { url: c.toDataURL(), w: c.width, h: c.height });
  }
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
    return `<li${w ? ' class="w"' : ''}><img src="${t.url}" width="${Math.round(t.w / 1.4)}" height="${Math.round(t.h / 1.4)}" alt=""><b>${no || car.label}</b>${compact ? '' : `<span>${w ? 'Wanita' : no ? car.label : ''}</span>`}</li>`;
  }).join('');
  const head = `<div class="fhead"><b>${formationSummary(key)}</b><span>±${Math.round(st.len / 10) * 10} m</span></div>`;
  const note = compact ? '' : `<p class="fnote">${women ? 'Kereta paling depan dan belakang khusus wanita. ' : ''}${st.model}. Susunan yang umum dipakai, bisa berbeda pada hari tertentu.</p>`;
  return `<div class="form${compact ? ' compact' : ''}">${head}<ol aria-label="Susunan rangkaian, depan di kiri"><li class="dir" aria-hidden="true">◀ depan</li>${items}</ol>${note}</div>`;
}
