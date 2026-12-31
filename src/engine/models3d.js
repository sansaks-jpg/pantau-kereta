// Procedural 3D rolling stock (three.js): lofted bodies with painted liveries, bogies, roof gear.
// Units are metres. A car points to -Z (north); Y is up.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const W = 3.2;
const FLOOR = 1.05;
const HEIGHT = 2.9; // body height above the floor
const GLASS = '#14243d';
const DARK = '#232833';

const lambert = new THREE.MeshLambertMaterial({ vertexColors: true });
const glow = new THREE.MeshBasicMaterial({ vertexColors: true });

/* ---------- small geometry helpers (vertex coloured, merged per car) ---------- */
function paint(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
}
const box = (w, h, d, color, x, y, z) => paint(new THREE.BoxGeometry(w, h, d), color).translate(x, y, z);
function cyl(r, len, color, x, y, z, axis = 'y', seg = 16) {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  return paint(g, color).translate(x, y, z);
}
function beam(a, b, t, color) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const g = new THREE.BoxGeometry(t, t, va.distanceTo(vb));
  const m = new THREE.Matrix4().lookAt(va, vb, new THREE.Vector3(0, 1, 0));
  g.applyMatrix4(m);
  const mid = va.add(vb).multiplyScalar(0.5);
  return paint(g, color).translate(mid.x, mid.y, mid.z);
}

/* ---------- lofted body ---------- */
// half cross-section: [x (−1 = left wall), y (0..1 of body height), v (texture, by perimeter)]
const HALF = [
  [-0.9, 0, 0], [-0.98, 0.05, 0.02], [-1, 0.14, 0.055], [-1, 0.3, 0.115], [-1, 0.46, 0.17], [-1, 0.62, 0.225], [-1, 0.76, 0.275],
  [-0.97, 0.85, 0.31], [-0.89, 0.92, 0.345], [-0.74, 0.965, 0.385], [-0.45, 0.992, 0.43], [0, 1, 0.5],
];
const SECTION = HALF.concat(HALF.slice(0, -1).reverse().map(([x, y, v]) => [-x, y, 1 - v]));

/** Shape of one end: how wide and tall the body is `d` metres from the tip. */
function endShape(kind, len, d) {
  const f = len > 0 ? Math.min(1, Math.max(0, d / len)) : 1;
  if (kind === 'nose') return { w: 0.24 + 0.76 * Math.sin(f * Math.PI / 2) ** 0.62, h: 0.3 + 0.7 * Math.sin(f * Math.PI / 2) ** 0.8 };
  const e = Math.sqrt(1 - (1 - f) ** 2);
  if (kind === 'cab') return { w: 0.84 + 0.16 * e, h: 0.86 + 0.14 * e };
  return { w: 0.95 + 0.05 * e, h: 0.97 + 0.03 * e };
}

function loft(L, front, frontLen, back, backLen, width = W, height = HEIGHT, base = FLOOR) {
  const zs = new Set();
  const N = 12;
  for (let i = 0; i <= N; i++) { const q = (i / N) ** 1.7; zs.add(+(q * frontLen).toFixed(4)); zs.add(+(L - q * backLen).toFixed(4)); }
  const stations = [...zs].sort((a, b) => a - b);
  const pos = [], uv = [], idx = [];
  const K = SECTION.length;
  const rings = stations.map((d) => {
    const s = d < L / 2 ? endShape(front, frontLen, d) : endShape(back, backLen, L - d);
    return SECTION.map(([x, y, v]) => ({ p: [x * (width / 2) * s.w, base + y * height * s.h, d - L / 2], uv: [d / L, v] }));
  });
  for (const r of rings) for (const q of r) { pos.push(...q.p); uv.push(...q.uv); }
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < K - 1; k++) {
    const a = i * K + k, b = a + 1, c = a + K, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  body.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  body.setIndex(idx);
  body.computeVertexNormals();
  const cap = (ring, color, flip) => {
    const p = [];
    const c = [0, base + height * 0.4, ring[0].p[2]];
    for (let k = 0; k < K; k++) {
      const a = ring[k].p, b = ring[(k + 1) % K].p;
      p.push(...c, ...(flip ? b : a), ...(flip ? a : b));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.computeVertexNormals();
    return paint(g, color);
  };
  return { body, cap: (which, color) => (which === 'front' ? cap(rings[0], color, false) : cap(rings[rings.length - 1], color, true)) };
}

/* ---------- livery texture: x = along the car (front at 0), y = around the body (roof in the middle) ---------- */
function liveryTexture(car, v, endLen) {
  const TW = 1024, TH = 512, S = 0.5;
  const c = document.createElement('canvas'); c.width = TW * S; c.height = TH * S;
  const g = c.getContext('2d');
  g.scale(S, S);
  const L = car.len;
  const px = (m) => (m / L) * TW;
  // band on both walls between perimeter positions a..b (0 = floor edge, .5 = roof centre)
  const both = (x, w, a, b, color, r = 0) => {
    g.fillStyle = color;
    for (const y of [TH * (1 - b), TH * a]) {
      g.beginPath();
      if (g.roundRect) g.roundRect(x, y, w, TH * (b - a), r); else g.rect(x, y, w, TH * (b - a));
      g.fill();
    }
  };
  g.fillStyle = v.b; g.fillRect(0, 0, TW, TH);
  g.fillStyle = 'rgba(30,36,48,.20)'; g.fillRect(0, TH * 0.39, TW, TH * 0.22); // roof
  both(0, TW, 0, 0.035, DARK);
  both(0, TW, 0.075, 0.135, v.s1);
  both(0, TW, 0.14, 0.155, v.s2);
  both(0, TW, 0.295, 0.318, v.s1);

  const cab = car.end ? endLen : 0;
  const from = px(cab ? cab + 0.6 : 0.9), to = TW - px(0.9);
  const kind = car.kind;
  if (kind === 'gen' || kind === 'bagasi' || kind === 'boxcar') {
    for (let x = from + px(0.5); x < to - px(1); x += px(kind === 'gen' ? 0.45 : 3.2)) both(x, px(kind === 'gen' ? 0.16 : 1.9), 0.05, 0.27, kind === 'gen' ? DARK : 'rgba(0,0,0,.22)', 4);
  } else {
    const commuter = ['emu', 'cab', undefined].includes(kind) && L <= 24 && !car.long;
    const doors = commuter ? [0.14, 0.38, 0.62, 0.86] : [0.04, 0.96];
    const dw = px(commuter ? 1.4 : 1);
    const span = to - from;
    // windows: one dark ribbon with mullions and a sky reflection
    both(from, span, 0.172, 0.268, GLASS, 14);
    both(from + 6, span - 12, 0.235, 0.255, 'rgba(160,210,255,.5)');
    for (let x = from + px(1.5); x < to; x += px(1.5)) both(x, 7, 0.17, 0.27, v.b);
    for (const f of doors) {
      const x = Math.min(to - dw, Math.max(from, from + span * f - dw / 2));
      both(x - 4, dw + 8, 0.035, 0.285, DARK, 6);
      both(x, dw, 0.04, 0.28, v.door || v.b, 4);
      both(x + dw / 2 - 2, 4, 0.04, 0.28, DARK);
      both(x + dw * 0.12, dw * 0.3, 0.165, 0.255, GLASS, 5);
      both(x + dw * 0.58, dw * 0.3, 0.165, 0.255, GLASS, 5);
    }
    if (kind === 'dining') both(from, span, 0.075, 0.155, '#ffb000');
  }
  if (cab) {
    const nose = !!car.nose && car.nose > 2.5;
    if (!nose) { g.fillStyle = v.cab || v.s1; g.fillRect(0, 0, px(cab), TH); }
    else {
      g.fillStyle = v.s1;
      g.beginPath(); g.moveTo(0, TH * 0.82); g.lineTo(px(cab * 1.25), TH); g.lineTo(px(cab * 0.7), TH); g.lineTo(0, TH * 0.9); g.fill();
      g.beginPath(); g.moveTo(0, TH * 0.18); g.lineTo(px(cab * 1.25), 0); g.lineTo(px(cab * 0.7), 0); g.lineTo(0, TH * 0.1); g.fill();
    }
    // windscreen wraps over the upper body
    const x0 = px(nose ? cab * 0.38 : 0.12), x1 = px(nose ? cab * 0.82 : cab * 0.8);
    g.fillStyle = GLASS;
    g.beginPath();
    g.moveTo(x0, TH * 0.4); g.lineTo(x1, TH * 0.26); g.quadraticCurveTo(x1 + 18, TH * 0.5, x1, TH * 0.74); g.lineTo(x0, TH * 0.6); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(170,215,255,.65)'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(x0 + 10, TH * 0.44); g.lineTo(x1 - 8, TH * 0.34); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/* ---------- car assembly ---------- */
function bogie(parts, z) {
  parts.push(box(2.3, 0.35, 2.9, DARK, 0, 0.66, z));
  for (const dz of [-0.9, 0.9]) for (const x of [-1.05, 1.05]) {
    parts.push(cyl(0.46, 0.22, '#3b414d', x, 0.46, z + dz, 'x', 14));
    parts.push(cyl(0.17, 0.26, '#c3c9d4', x, 0.46, z + dz, 'x', 8));
  }
}
function pantograph(parts, z, y) {
  parts.push(box(1.8, 0.12, 1.5, '#3b414d', 0, y + 0.06, z));
  for (const x of [-0.5, 0.5]) {
    parts.push(beam([x, y + 0.1, z + 0.5], [x * 0.3, y + 0.8, z - 0.45], 0.09, DARK));
    parts.push(beam([x * 0.3, y + 0.8, z - 0.45], [x, y + 1.45, z + 0.2], 0.09, DARK));
  }
  parts.push(box(2.3, 0.08, 0.16, DARK, 0, y + 1.48, z + 0.2));
}
function headlights(lights, z, spread, y, color) {
  for (const x of [-spread, spread]) lights.push(cyl(0.16, 0.1, color, x, y, z, 'z', 10));
}

function passenger(car, v) {
  const L = car.len - 0.5;
  const nose = car.nose || 0;
  const front = car.end ? (nose > 2.5 ? 'nose' : 'cab') : 'flat';
  const frontLen = front === 'nose' ? Math.min(nose * 1.25, L * 0.45) : front === 'cab' ? 1.5 : 0.45;
  const { body, cap } = loft(L, front, frontLen, 'flat', 0.45);
  const parts = [], lights = [];
  const roof = FLOOR + HEIGHT;
  parts.push(cap('front', car.end ? (front === 'nose' ? v.s1 : v.cab || v.s1) : '#545b68'), cap('back', '#545b68'));
  parts.push(box(2.9, 0.22, L - 1, DARK, 0, FLOOR - 0.08, 0.2));
  parts.push(box(2.2, 0.55, L * 0.34, '#4a515e', 0, 0.68, 0));
  bogie(parts, -L / 2 + 3.2); bogie(parts, L / 2 - 3.2);
  if (!car.end) parts.push(box(1.9, 2.3, 0.3, DARK, 0, FLOOR + 1.2, -L / 2 - 0.12));
  parts.push(box(1.9, 2.3, 0.3, DARK, 0, FLOOR + 1.2, L / 2 + 0.12));
  for (const f of [-0.22, 0.24]) {
    if (car.panto && f > 0) continue;
    parts.push(box(2, 0.3, L * 0.24, '#aab2bf', 0, roof + 0.1, f * L));
    for (const d of [-0.06, 0.06]) parts.push(cyl(0.55, 0.08, '#596170', 0, roof + 0.28, f * L + d * L, 'y', 14));
  }
  if (car.panto) pantograph(parts, L * 0.22, roof);
  if (front === 'cab') {
    const z = -L / 2 - 0.04;
    parts.push(box(2.3, 1.15, 0.12, GLASS, 0, FLOOR + 1.6, z));
    parts.push(box(0.09, 1.15, 0.05, v.cab || v.s1, 0, FLOOR + 1.6, z - 0.06));
    parts.push(box(2.55, 0.2, 0.14, v.s2, 0, FLOOR + 0.8, z));
    parts.push(box(2.6, 0.4, 0.5, DARK, 0, FLOOR - 0.1, -L / 2 + 0.1));
    lights.push(box(1.1, 0.24, 0.06, '#ffd45c', 0, FLOOR + 2.4, z - 0.02));
  }
  if (car.end) {
    const color = car.end === 'rear' ? '#ff3b3b' : '#fff6b8';
    if (front === 'nose') headlights(lights, -L / 2 + 0.55, 0.62, FLOOR + 0.62, color);
    else headlights(lights, -L / 2 - 0.08, 0.95, FLOOR + 0.45, color);
  }
  return { body, texture: liveryTexture(car, v, front === 'nose' ? frontLen : 1.6), parts, lights, turn: car.end === 'rear' };
}

function locomotive(car, v) {
  const L = car.len - 0.5;
  const parts = [], lights = [];
  parts.push(box(3.2, 0.3, L, DARK, 0, FLOOR - 0.1, 0));
  parts.push(box(2.4, 0.75, L * 0.3, '#4a515e', 0, 0.55, 0));
  bogie(parts, -L / 2 + 3); bogie(parts, L / 2 - 3);
  const cabL = 3.8, cz = -L / 2 + cabL / 2 + 0.9;
  const { body, cap } = loft(cabL, 'cab', 0.8, 'flat', 0.2, 3.1, 3.05);
  body.translate(0, 0, cz);
  parts.push(cap('front', v.cab || v.s1).translate(0, 0, cz), cap('back', v.b).translate(0, 0, cz));
  parts.push(box(2.3, 0.9, 0.12, GLASS, 0, FLOOR + 2.05, cz - cabL / 2 - 0.05), box(0.12, 0.9, 0.05, v.b, 0, FLOOR + 2.05, cz - cabL / 2 - 0.12));
  // short nose in front of the cab
  parts.push(box(2.4, 1.1, 0.9, v.cab || v.s1, 0, FLOOR + 0.6, -L / 2 + 0.55));
  // long engine hood
  const hoodStart = cz + cabL / 2, hoodL = L / 2 - hoodStart - 0.2, hz = hoodStart + hoodL / 2;
  parts.push(box(2.5, 2.45, hoodL, v.b, 0, FLOOR + 1.28, hz));
  parts.push(box(2.56, 0.45, hoodL, v.s1, 0, FLOOR + 0.8, hz), box(2.57, 0.16, hoodL, v.s2, 0, FLOOR + 1.16, hz));
  for (let i = 0; i < 8; i++) parts.push(box(2.56, 1, 0.14, '#3b414d', 0, FLOOR + 1.9, hoodStart + 1 + i * 0.42));
  for (const f of [0.62, 0.84]) parts.push(cyl(0.9, 0.22, '#3b414d', 0, FLOOR + 2.55, hoodStart + hoodL * f), cyl(0.65, 0.26, '#8a93a3', 0, FLOOR + 2.56, hoodStart + hoodL * f));
  parts.push(box(1, 0.35, 1.2, DARK, 0, FLOOR + 2.65, hoodStart + hoodL * 0.3));
  // handrails
  for (const x of [-1.55, 1.55]) {
    parts.push(box(0.06, 0.06, hoodL, v.s2, x, FLOOR + 1.1, hz));
    for (let z = hoodStart + 0.3; z < L / 2; z += 1.6) parts.push(box(0.06, 1.05, 0.06, v.s2, x, FLOOR + 0.55, z));
  }
  headlights(lights, -L / 2 + 0.08, 0.7, FLOOR + 0.9, '#fff6b8');
  lights.push(box(0.9, 0.2, 0.06, '#fff6b8', 0, FLOOR + 2.85, cz - cabL / 2 - 0.08));
  const paintCab = { len: cabL, kind: 'lococab', end: '' };
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = v.b; g.fillRect(0, 0, 256, 512);
  for (const [a, b, col] of [[0.075, 0.135, v.s1], [0.14, 0.158, v.s2]]) { g.fillStyle = col; g.fillRect(0, 512 * (1 - b), 256, 512 * (b - a)); g.fillRect(0, 512 * a, 256, 512 * (b - a)); }
  g.fillStyle = GLASS;
  for (const y of [512 * (1 - 0.275), 512 * 0.185]) g.fillRect(40, y, 120, 512 * 0.09);
  const texture = new THREE.CanvasTexture(c); texture.colorSpace = THREE.SRGBColorSpace;
  return { body, texture, parts, lights, car: paintCab };
}

function wagon(car, v) {
  const L = car.len - 0.8;
  const parts = [box(2.7, 0.3, L, DARK, 0, FLOOR - 0.1, 0), box(0.3, 0.25, car.len, DARK, 0, FLOOR - 0.15, 0)];
  bogie(parts, -L / 2 + 2); bogie(parts, L / 2 - 2);
  const k = car.kind;
  if (k === 'tank') {
    parts.push(cyl(1.3, L - 1.4, v.b, 0, FLOOR + 1.35, 0, 'z', 24));
    for (const s of [-1, 1]) parts.push(paint(new THREE.SphereGeometry(1.3, 24, 10), v.b).scale(1, 1, 0.45).translate(0, FLOOR + 1.35, s * (L - 1.4) / 2));
    for (const z of [-L * 0.25, L * 0.25]) parts.push(cyl(1.34, 0.3, v.s2, 0, FLOOR + 1.35, z, 'z', 24));
    parts.push(cyl(0.55, 0.45, v.s1, 0, FLOOR + 2.75, 0));
  } else if (k === 'container') {
    const half = (L - 0.5) / 2;
    [-1, 1].forEach((s) => {
      const z = s * (half / 2 + 0.12);
      const color = s < 0 ? v.b : v.s1;
      parts.push(box(2.6, 2.6, half, color, 0, FLOOR + 1.35, z));
      for (let d = -half / 2 + 0.4; d < half / 2; d += 0.55) parts.push(box(2.68, 2.3, 0.12, v.s2, 0, FLOOR + 1.35, z + d));
    });
  } else if (k === 'hopper') {
    parts.push(box(2.9, 1.6, L - 0.6, v.b, 0, FLOOR + 0.85, 0), box(2.5, 0.2, L - 1, '#4d4a46', 0, FLOOR + 1.66, 0));
    for (let i = 0; i < 40; i++) parts.push(paint(new THREE.DodecahedronGeometry(0.35), ['#8d8579', '#a69d8f', '#6f685e'][i % 3]).translate(((i * 37) % 20) / 10 - 1, FLOOR + 1.75, ((i * 53) % 100) / 100 * (L - 2) - (L - 2) / 2));
  } else {
    parts.push(box(2.8, 0.14, L - 0.4, '#62666d', 0, FLOOR + 0.12, 0));
  }
  return { parts, lights: [] };
}

/* ---------- road vehicles: BRT, articulated bus, JakLingko Mikrotrans, city bus, angkot ---------- */
function roadWheels(parts, zs, halfTrack, r = 0.48, width = 0.26) {
  for (const z of zs) {
    for (const s of [-1, 1]) {
      const x = s * halfTrack;
      parts.push(cyl(r, width, '#1d222b', x, r, z, 'x', 14));
      parts.push(cyl(r * 0.56, width + 0.03, '#c4cbd6', x, r, z, 'x', 10));
      parts.push(cyl(r * 0.2, width + 0.05, '#555d6b', x, r, z, 'x', 8));
    }
  }
}

function busTexture(L, v, opts) {
  const TW = 512, TH = 256;
  const c = document.createElement('canvas'); c.width = TW; c.height = TH;
  const g = c.getContext('2d');
  const px = (m) => (m / L) * TW;
  const both = (x, w, a, b, col, r = 0) => {
    g.fillStyle = col;
    for (const y of [TH * (1 - b), TH * a]) {
      g.beginPath();
      if (g.roundRect) g.roundRect(x, y, w, TH * (b - a), r); else g.rect(x, y, w, TH * (b - a));
      g.fill();
    }
  };
  g.fillStyle = v.b || '#F5F7FA'; g.fillRect(0, 0, TW, TH);
  // Subtle roof panel tone
  g.fillStyle = 'rgba(30,36,48,0.10)'; g.fillRect(0, TH * 0.37, TW, TH * 0.26);
  // Dark lower skirt + bold side livery bands
  both(0, TW, 0, 0.045, DARK);
  both(0, TW, 0.045, opts.bandTop ?? 0.165, v.s1 || '#1E5AA8');
  if (v.s2) both(0, TW, (opts.bandTop ?? 0.165) + 0.005, (opts.bandTop ?? 0.165) + 0.025, v.s2);
  // Continuous tinted passenger windows
  const wx0 = px(opts.winFrom ?? 0.9), wx1 = TW - px(opts.winTo ?? 0.6);
  both(wx0, wx1 - wx0, 0.19, 0.31, GLASS, 6);
  both(wx0 + 4, wx1 - wx0 - 8, 0.275, 0.295, 'rgba(170,220,255,0.42)');
  // Window mullions
  const step = px(opts.mullion ?? 1.7);
  for (let x = wx0 + step; x < wx1 - 6; x += step) both(x, 4, 0.188, 0.312, v.b || '#F5F7FA');
  // Passenger doors
  for (const f of opts.doors || [0.16, 0.56]) {
    const dw = px(opts.doorW ?? 1.15);
    const x = Math.max(wx0, Math.min(wx1 - dw, wx0 + (wx1 - wx0) * f - dw / 2));
    both(x - 2, dw + 4, 0.03, 0.315, DARK, 3);
    both(x, dw, 0.04, 0.305, v.b || '#F5F7FA', 2);
    both(x + dw * 0.1, dw * 0.35, 0.14, 0.29, GLASS, 2);
    both(x + dw * 0.55, dw * 0.35, 0.14, 0.29, GLASS, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function busVehicle(car, v) {
  const k = car.kind;
  const isArticRear = k === 'bus_artic_r';
  const isArticFront = k === 'bus_artic_f';
  const isCity = k === 'bus_city';
  const L = car.len || (isArticFront ? 10.2 : isArticRear ? 7.4 : isCity ? 9.4 : 11.8);
  const Wb = isCity ? 2.38 : 2.58;
  const Hb = isCity ? 2.48 : 2.75;
  const base = 0.44;
  const roof = base + Hb;
  const parts = [], lights = [];

  const { body, cap } = loft(L, isArticRear ? 'flat' : 'cab', isArticRear ? 0.2 : 0.75, 'flat', 0.25, Wb, Hb, base);
  const frontCol = v.cab || v.s1 || '#1E5AA8';
  parts.push(cap('front', isArticRear ? DARK : v.b || '#F5F7FA'), cap('back', isArticFront ? DARK : v.s1 || '#1E5AA8'));

  // Underbody chassis & bumpers
  parts.push(box(Wb - 0.18, 0.26, L - 0.3, DARK, 0, base - 0.06, 0));
  if (!isArticRear) parts.push(box(Wb + 0.04, 0.32, 0.38, DARK, 0, base + 0.12, -L / 2 + 0.08));
  if (!isArticFront) parts.push(box(Wb + 0.04, 0.32, 0.34, DARK, 0, base + 0.12, L / 2 - 0.06));

  // Wheels
  const wheelZs = isArticRear ? [L / 2 - 2.3] : [-L / 2 + 2.25, L / 2 - (isArticFront ? 1.85 : 2.65)];
  roadWheels(parts, wheelZs, Wb / 2 - 0.14, 0.47, 0.26);

  // Rooftop AC fairing pod
  const acL = L * (isArticRear ? 0.42 : 0.44);
  parts.push(box(Wb * 0.68, 0.32, acL, '#d8dee8', 0, roof + 0.14, isArticRear ? 0 : 0.2));
  parts.push(box(Wb * 0.56, 0.08, acL * 0.7, '#4c5463', 0, roof + 0.31, isArticRear ? 0 : 0.2));

  // Articulation rubber bellows
  if (isArticFront) parts.push(box(Wb * 0.86, Hb * 0.88, 0.95, '#2b303a', 0, base + Hb * 0.46, L / 2 + 0.42));

  // Front windshield, LED destination board, side mirrors & headlights
  if (!isArticRear) {
    const zf = -L / 2 - 0.03;
    parts.push(box(Wb * 0.88, Hb * 0.52, 0.1, GLASS, 0, base + Hb * 0.62, zf));
    parts.push(box(Wb * 0.9, 0.34, 0.11, frontCol, 0, base + Hb * 0.26, zf));
    // Side mirrors
    for (const s of [-1, 1]) {
      parts.push(box(0.28, 0.06, 0.08, DARK, s * (Wb / 2 + 0.12), base + Hb * 0.72, zf + 0.25));
      parts.push(box(0.1, 0.34, 0.14, DARK, s * (Wb / 2 + 0.24), base + Hb * 0.62, zf + 0.18));
    }
    // Amber LED route number / destination sign
    lights.push(box(Wb * 0.66, 0.24, 0.06, '#ffbe2e', 0, base + Hb * 0.91, zf - 0.02));
    // Headlights
    headlights(lights, zf - 0.04, Wb * 0.36, base + 0.34, '#fff7c4');
  }
  // Rear window & taillights
  if (!isArticFront) {
    const zr = L / 2 + 0.03;
    parts.push(box(Wb * 0.78, Hb * 0.34, 0.08, GLASS, 0, base + Hb * 0.68, zr));
    headlights(lights, zr + 0.03, Wb * 0.38, base + 0.48, '#ff3535');
  }

  const texture = busTexture(L, v, {
    bandTop: k === 'bus_brt' || isArticFront || isArticRear ? 0.155 : 0.175,
    doors: isArticRear ? [0.5] : isCity ? [0.18, 0.72] : [0.16, 0.56],
    doorW: isCity ? 0.95 : 1.18,
    mullion: isCity ? 1.55 : 1.75,
  });
  return { body, texture, parts, lights };
}

function vanVehicle(car, v) {
  const isMikro = car.kind === 'mikrotrans';
  const L = car.len || (isMikro ? 5.2 : 4.5);
  const Wv = isMikro ? 1.88 : 1.74;
  const Hv = isMikro ? 1.78 : 1.66;
  const base = 0.35;
  const roof = base + Hv;
  const parts = [], lights = [];

  const bodyCol = isMikro ? (v.b || '#F7FAFC') : (v.s1 || v.b || '#C2571A');
  const stripeCol = isMikro ? (v.s1 || '#00A0C6') : (v.b || '#F1F5F9');
  const accentCol = isMikro ? (v.s2 || '#1E5AA8') : (v.s2 || '#1F2937');

  // Main cabin body + lower livery wrap
  parts.push(box(Wv, Hv * 0.52, L * 0.88, bodyCol, 0, base + Hv * 0.26, L * 0.04));
  parts.push(box(Wv + 0.03, Hv * 0.24, L * 0.88, stripeCol, 0, base + Hv * 0.14, L * 0.04));
  parts.push(box(Wv + 0.04, 0.1, L * 0.88, accentCol, 0, base + Hv * 0.28, L * 0.04));
  // Upper cabin & roof
  parts.push(box(Wv * 0.94, Hv * 0.46, L * 0.8, isMikro ? '#F7FAFC' : '#E8EDF2', 0, base + Hv * 0.74, L * 0.08));
  // Compact front hood/nose
  parts.push(box(Wv * 0.94, Hv * 0.46, L * 0.2, isMikro ? stripeCol : bodyCol, 0, base + Hv * 0.24, -L * 0.41));
  // Raked front windshield (rotate locally first, then translate into position)
  const wind = paint(new THREE.BoxGeometry(Wv * 0.86, Hv * 0.46, 0.09), GLASS);
  wind.rotateX(-0.28);
  wind.translate(0, base + Hv * 0.68, -L * 0.36);
  parts.push(wind);
  // Side wrap-around windows
  for (const s of [-1, 1]) {
    parts.push(box(0.06, Hv * 0.34, L * 0.68, GLASS, s * (Wv * 0.475), base + Hv * 0.72, L * 0.08));
  }
  // Rear window
  parts.push(box(Wv * 0.74, Hv * 0.34, 0.07, GLASS, 0, base + Hv * 0.72, L * 0.485));
  // Bumpers & grille
  parts.push(box(Wv + 0.05, 0.24, 0.22, DARK, 0, base + 0.08, -L * 0.49));
  parts.push(box(Wv + 0.05, 0.22, 0.18, DARK, 0, base + 0.08, L * 0.48));
  parts.push(box(Wv * 0.56, 0.18, 0.08, DARK, 0, base + 0.3, -L * 0.51));

  // Roof AC pod on Mikrotrans JakLingko, or classic angkot roof sign
  if (isMikro) {
    parts.push(box(Wv * 0.6, 0.22, L * 0.34, '#d9e0ea', 0, roof + 0.08, L * 0.08));
    lights.push(box(Wv * 0.52, 0.15, 0.06, '#38bdf8', 0, roof - 0.06, -L * 0.32));
  } else {
    parts.push(box(Wv * 0.52, 0.16, 0.24, '#ffffff', 0, roof + 0.06, -L * 0.22));
    lights.push(box(Wv * 0.46, 0.12, 0.05, '#fde047', 0, roof + 0.06, -L * 0.34));
  }

  // Wheels
  roadWheels(parts, [-L * 0.31, L * 0.3], Wv / 2 - 0.09, 0.34, 0.2);

  // Lights
  headlights(lights, -L * 0.51, Wv * 0.34, base + 0.34, '#fff7c4');
  headlights(lights, L * 0.49, Wv * 0.35, base + 0.36, '#ff3535');

  return { parts, lights };
}

const cache = new Map();
/** A ready-to-place group for one car or road vehicle; geometry and textures are shared between clones. */
export function buildCar(car, v) {
  const colSig = v ? `${v.b || ''}_${v.s1 || ''}_${v.s2 || ''}` : '';
  const id = `${car.liv}|${car.kind}|${car.len}|${car.end || ''}|${car.panto ? 1 : 0}|${car.nose || 0}|${colSig}`;
  let proto = cache.get(id);
  if (!proto) {
    const k = car.kind;
    let r;
    if (k === 'loco') r = locomotive(car, v);
    else if (['tank', 'container', 'flat', 'hopper'].includes(k)) r = wagon(car, v);
    else if (k === 'bus_brt' || k === 'bus_city' || k === 'bus_artic_f' || k === 'bus_artic_r') r = busVehicle(car, v);
    else if (k === 'mikrotrans' || k === 'angkot') r = vanVehicle(car, v);
    else r = passenger(car, v);
    const inner = new THREE.Group();
    if (r.body) inner.add(new THREE.Mesh(r.body, new THREE.MeshLambertMaterial({ map: r.texture })));
    if (r.parts.length) inner.add(new THREE.Mesh(mergeGeometries(r.parts.map((g) => (g.index ? g.toNonIndexed() : g))), lambert));
    if (r.lights.length) inner.add(new THREE.Mesh(mergeGeometries(r.lights), glow));
    if (r.turn) inner.rotation.y = Math.PI;
    proto = new THREE.Group();
    proto.add(inner);
    cache.set(id, proto);
  }
  return proto.clone();
}

function lightUp(scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6b7390, 2.3));
  const sun = new THREE.DirectionalLight(0xfff4e0, 1.7);
  sun.position.set(-40, 80, 30);
  scene.add(sun);
}

/* ---------- MapLibre custom layer ---------- */
export function createTrainLayer(maplibregl, liveries, onBeforeRender = null) {
  const scene = new THREE.Scene();
  const camera = new THREE.Camera();
  const pool = new Map();
  let renderer, map, origin = null;
  lightUp(scene);
  const applyList = (list) => {
    if (!map) return;
    if (!list.length) {
      if (pool.size) {
        for (const [, o] of pool) scene.remove(o);
        pool.clear();
      }
      return;
    }
    const c = map.getCenter();
    origin = maplibregl.MercatorCoordinate.fromLngLat(c, 0);
    const unit = origin.meterInMercatorCoordinateUnits();
    const seen = new Set();
    for (const it of list) {
      const v = it.car.v || liveries[it.car.liv] || liveries.tj;
      let o = pool.get(it.id);
      if (!o) { o = buildCar(it.car, v); pool.set(it.id, o); scene.add(o); }
      const mc = maplibregl.MercatorCoordinate.fromLngLat(it.p, 0);
      o.position.set((mc.x - origin.x) / unit, 0, (mc.y - origin.y) / unit);
      o.rotation.y = (-it.b * Math.PI) / 180;
      o.scale.setScalar(it.scale);
      seen.add(it.id);
    }
    for (const [id, o] of pool) if (!seen.has(id)) { scene.remove(o); pool.delete(id); }
  };
  return {
    id: 'train3d',
    type: 'custom',
    renderingMode: '3d',
    onAdd(m, gl) {
      map = m;
      renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true });
      renderer.autoClear = false;
    },
    /** Directly update cars (used inside onBeforeRender for 0-lag camera sync). */
    syncCars: applyList,
    /** Update cars and trigger repaint when called externally. */
    setCars(list) {
      applyList(list);
      if (map && list.length) map.triggerRepaint();
    },
    render(_gl, args) {
      if (onBeforeRender) onBeforeRender();
      if (!origin || !pool.size) return;
      const s = origin.meterInMercatorCoordinateUnits();
      const local = new THREE.Matrix4()
        .makeTranslation(origin.x, origin.y, origin.z)
        .scale(new THREE.Vector3(s, -s, s))
        .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
      camera.projectionMatrix = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix).multiply(local);
      renderer.resetState();
      renderer.render(scene, camera);
    },
  };
}
