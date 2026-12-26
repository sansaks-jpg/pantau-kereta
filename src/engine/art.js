// Top-down drawings of each car, used both on the map and in the formation diagram.
// Every image points up (front of train = top); the map rotates it to the track bearing.

export const PXM = 14;      // image pixels per metre of car length
export const WIDTH_M = 6.2; // drawn width in metres (wider than real so details stay readable)

const INK = '#15181d';
const box = (g, x, y, w, h, r, fill, stroke, lw = 2) => {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
};
const dot = (g, x, y, r, fill) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); };

/** Body outline. `front` / `back`: 'flat' | 'cab' | 'nose' | 'loco'. */
function outline(g, x, y, w, h, front, back, nose) {
  const rad = { flat: 7, cab: w * 0.3, loco: w * 0.16 };
  g.beginPath();
  if (front === 'nose') {
    g.moveTo(x, y + nose);
    g.bezierCurveTo(x, y + nose * 0.3, x + w * 0.25, y, x + w / 2, y);
    g.bezierCurveTo(x + w * 0.75, y, x + w, y + nose * 0.3, x + w, y + nose);
  } else {
    const r = rad[front];
    g.moveTo(x, y + r);
    g.quadraticCurveTo(x, y, x + r, y);
    g.lineTo(x + w - r, y);
    g.quadraticCurveTo(x + w, y, x + w, y + r);
  }
  if (back === 'nose') {
    g.lineTo(x + w, y + h - nose);
    g.bezierCurveTo(x + w, y + h - nose * 0.3, x + w * 0.75, y + h, x + w / 2, y + h);
    g.bezierCurveTo(x + w * 0.25, y + h, x, y + h - nose * 0.3, x, y + h - nose);
  } else {
    const r = rad[back];
    g.lineTo(x + w, y + h - r);
    g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - r);
  }
  g.closePath();
}

/** Soft roof shading so the body reads as a rounded roof. */
function shade(g, x, w) {
  const s = g.createLinearGradient(x, 0, x + w, 0);
  s.addColorStop(0, 'rgba(0,0,0,.28)');
  s.addColorStop(0.28, 'rgba(255,255,255,.14)');
  s.addColorStop(0.55, 'rgba(255,255,255,0)');
  s.addColorStop(1, 'rgba(0,0,0,.3)');
  return s;
}

function acUnit(g, cx, y, w, h) {
  box(g, cx - w / 2, y, w, h, 6, '#aeb4bc', '#5d646e', 2);
  const n = Math.max(1, Math.round(h / (w * 0.95)));
  for (let i = 0; i < n; i++) {
    const fy = y + (h * (i + 0.5)) / n, r = Math.min(w * 0.3, h / n / 2.6);
    dot(g, cx, fy, r, '#6d747e');
    g.strokeStyle = '#c9ced5'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(cx - r, fy); g.lineTo(cx + r, fy); g.moveTo(cx, fy - r); g.lineTo(cx, fy + r); g.stroke();
  }
}

function pantograph(g, cx, y, w) {
  g.strokeStyle = INK; g.lineWidth = 3.5; g.lineCap = 'round';
  g.beginPath();
  g.moveTo(cx - w * 0.2, y + 30); g.lineTo(cx, y); g.lineTo(cx + w * 0.2, y + 30);
  g.moveTo(cx - w * 0.2, y + 30); g.lineTo(cx + w * 0.2, y + 30);
  g.stroke();
  g.lineWidth = 5;
  g.beginPath(); g.moveTo(cx - w * 0.36, y); g.lineTo(cx + w * 0.36, y); g.stroke();
}

function lights(g, x, w, y, color) {
  for (const px of [x + w * 0.24, x + w * 0.76]) { dot(g, px, y, 4.6, INK); dot(g, px, y, 3.2, color); }
}

function windscreen(g, x, y, w, h) {
  g.beginPath();
  g.moveTo(x + w * 0.14, y + h);
  g.quadraticCurveTo(x + w * 0.16, y, x + w * 0.5, y);
  g.quadraticCurveTo(x + w * 0.84, y, x + w * 0.86, y + h);
  g.closePath();
  g.fillStyle = '#1f2c3a'; g.fill();
  g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(x + w * 0.27, y + h * 0.75); g.lineTo(x + w * 0.4, y + h * 0.25); g.stroke();
}

function loco(g, x, y, w, h, v) {
  outline(g, x, y, w, h, 'loco', 'loco', 0);
  g.fillStyle = '#4b5059'; g.fill();
  g.strokeStyle = INK; g.lineWidth = 3; g.stroke();
  // walkway rails along both sides
  g.fillStyle = v.s2;
  g.fillRect(x + 4, y + 8, 3, h - 16); g.fillRect(x + w - 7, y + 8, 3, h - 16);
  // driver cab
  const cabY = y + 6, cabH = h * 0.2;
  box(g, x + 3, cabY, w - 6, cabH, 10, v.b, INK, 2);
  windscreen(g, x + 6, cabY + 5, w - 12, 15);
  box(g, x + w * 0.2, cabY + cabH * 0.55, w * 0.6, cabH * 0.32, 4, v.s1);
  // long engine hood, narrower than the frame
  const hx = x + w * 0.16, hw = w * 0.68, hy = cabY + cabH + 5, hh = h - (hy - y) - 10;
  box(g, hx, hy, hw, hh, 6, v.b, INK, 2);
  g.fillStyle = v.s1; g.fillRect(hx + hw * 0.39, hy + 2, hw * 0.22, hh - 4);
  // exhaust, dynamic brake grille, radiator fans
  box(g, hx + hw * 0.3, hy + hh * 0.1, hw * 0.4, hh * 0.08, 4, '#2b2f36');
  g.fillStyle = '#59606b';
  for (let i = 0; i < 6; i++) g.fillRect(hx + 4, hy + hh * 0.26 + i * 7, hw - 8, 3.5);
  for (const f of [0.66, 0.84]) {
    const fy = hy + hh * f, r = hw * 0.3;
    dot(g, x + w / 2, fy, r, '#2b2f36'); dot(g, x + w / 2, fy, r * 0.72, '#656c76'); dot(g, x + w / 2, fy, r * 0.2, '#2b2f36');
  }
  lights(g, x, w, y + 6, '#fff3a0');
}

function wagon(g, x, y, w, h, kind, v) {
  // frame + bogies, common to all freight wagons
  box(g, x + 3, y, w - 6, h, 4, '#383c43', INK, 3);
  if (kind === 'tank') {
    box(g, x + 7, y + 8, w - 14, h - 16, (w - 14) / 2, v.b, INK, 2.5);
    g.fillStyle = v.s2; g.fillRect(x + 8, y + h * 0.3, w - 16, 6); g.fillRect(x + 8, y + h * 0.7, w - 16, 6);
    box(g, x + 7, y + 8, w - 14, h - 16, (w - 14) / 2, shade(g, x + 7, w - 14));
    g.fillStyle = '#5d646e'; g.fillRect(x + w / 2 - 3, y + 16, 6, h - 32);
    dot(g, x + w / 2, y + h / 2, w * 0.17, '#5d646e'); dot(g, x + w / 2, y + h / 2, w * 0.1, v.s1);
  } else if (kind === 'container') {
    const half = (h - 18) / 2;
    for (const cy of [y + 6, y + 12 + half]) {
      box(g, x + 1.5, cy, w - 3, half, 3, v.b, INK, 2);
      g.fillStyle = v.s1;
      for (let ry = cy + 7; ry < cy + half - 6; ry += 10) g.fillRect(x + 5, ry, w - 10, 4);
      g.strokeStyle = v.s2; g.lineWidth = 3; g.strokeRect(x + 4, cy + 3, w - 8, half - 6);
    }
  } else if (kind === 'flat') {
    g.fillStyle = '#62666d';
    for (let ry = y + 10; ry < y + h - 8; ry += 14) g.fillRect(x + 7, ry, w - 14, 5);
  } else if (kind === 'hopper') {
    box(g, x + 4, y + 6, w - 8, h - 12, 4, v.b, INK, 2);
    box(g, x + 10, y + 13, w - 20, h - 26, 3, '#4d4a46');
    for (let i = 0; i < 90; i++) {
      const px = x + 13 + ((i * 37) % (w - 27)), py = y + 16 + ((i * 53) % (h - 33));
      dot(g, px, py, 2.6 + (i % 3), ['#8d8579', '#a69d8f', '#6f685e'][i % 3]);
    }
  } else { // boxcar
    box(g, x + 4, y + 5, w - 8, h - 10, 5, v.b, INK, 2);
    g.fillStyle = v.s2;
    for (let ry = y + 18; ry < y + h - 14; ry += 18) g.fillRect(x + 6, ry, w - 12, 3);
    box(g, x + 4, y + 5, w - 8, h - 10, 5, shade(g, x + 4, w - 8));
  }
}

/**
 * Draw one car into a new canvas. `car` = { len, liv, kind, end, panto, tail }, `v` = its livery colours.
 * end: 'front' | 'rear' | '' for cab cars.
 */
export function carCanvas(car, v) {
  const W = Math.round(WIDTH_M * PXM), H = Math.round(car.len * PXM);
  const c = document.createElement('canvas');
  c.width = W + 8; c.height = H;
  const g = c.getContext('2d');
  const x = 4, w = W, y = 4, h = H - 8;
  // coupler between cars
  g.fillStyle = INK; g.fillRect(x + w / 2 - 5, 0, 10, H);

  if (car.kind === 'loco') { loco(g, x, y, w, h, v); return c; }
  if (['tank', 'container', 'flat', 'hopper', 'boxcar'].includes(car.kind)) { wagon(g, x, y, w, h, car.kind, v); return c; }

  // passenger cars: the rear cab car is the front one turned around
  if (car.end === 'rear') { g.translate(c.width, H); g.rotate(Math.PI); }
  const cab = !!car.end, nose = car.nose ? car.nose * PXM * 0.8 : 0;
  const front = nose ? 'nose' : cab ? 'cab' : 'flat';
  // gangway bellows
  box(g, x + w * 0.2, h - 1, w * 0.6, 8, 2, '#353a42');
  if (!cab) box(g, x + w * 0.2, 0, w * 0.6, 8, 2, '#353a42');

  outline(g, x, y, w, h, front, 'flat', nose);
  g.save();
  g.clip();
  g.fillStyle = v.b; g.fillRect(x, y, w, h);
  // livery stripes along both roof edges
  g.fillStyle = v.s1; g.fillRect(x, y, w * 0.16, h); g.fillRect(x + w * 0.84, y, w * 0.16, h);
  g.fillStyle = v.s2; g.fillRect(x + w * 0.16, y, w * 0.05, h); g.fillRect(x + w * 0.79, y, w * 0.05, h);
  g.fillStyle = shade(g, x, w); g.fillRect(x, y, w, h);
  if (cab) {
    const top = nose ? nose * 0.55 : 34;
    if (!nose) { g.fillStyle = v.cab || v.s1; g.fillRect(x, y, w, top); }
    else { g.fillStyle = v.s1; g.beginPath(); g.moveTo(x, nose); g.quadraticCurveTo(x + w / 2, nose * 0.7, x + w, nose); g.lineTo(x + w, nose + 12); g.quadraticCurveTo(x + w / 2, nose * 0.7 + 12, x, nose + 12); g.fill(); }
  }
  g.restore();
  outline(g, x, y, w, h, front, 'flat', nose);
  g.strokeStyle = INK; g.lineWidth = 3; g.stroke();

  const cx = x + w / 2;
  const top = y + (nose ? nose + 20 : cab ? 44 : 14), bottom = y + h - 14, len = bottom - top;

  if (cab) {
    if (nose) windscreen(g, x + w * 0.1, y + nose * 0.36, w * 0.8, 26);
    else windscreen(g, x, y + 8, w, 22);
    lights(g, x, w, y + (nose ? 20 : 8), car.end === 'rear' ? '#ff2a2a' : '#fff3a0');
  }

  if (car.kind === 'gen') { // generator car: grilles and fans
    for (const f of [0.14, 0.38]) {
      const fy = top + len * f;
      dot(g, cx, fy, w * 0.27, '#3b4049'); dot(g, cx, fy, w * 0.19, '#7b828c'); dot(g, cx, fy, w * 0.06, '#3b4049');
    }
    box(g, x + w * 0.24, top + len * 0.58, w * 0.52, len * 0.38, 5, '#59606b', INK, 2);
    g.fillStyle = '#aeb4bc';
    for (let ry = top + len * 0.6; ry < top + len * 0.94; ry += 10) g.fillRect(x + w * 0.29, ry, w * 0.42, 4);
  } else if (car.kind === 'dining') { // dining car: kitchen vents, amber band
    acUnit(g, cx, top + len * 0.04, w * 0.46, len * 0.26);
    box(g, x + w * 0.22, top + len * 0.4, w * 0.56, len * 0.2, 5, '#f2a900', INK, 2);
    for (const f of [0.7, 0.8, 0.9]) { dot(g, cx, top + len * f, w * 0.11, '#4b515b'); dot(g, cx, top + len * f, w * 0.06, '#aeb4bc'); }
  } else if (car.kind === 'bagasi') {
    g.fillStyle = 'rgba(0,0,0,.18)';
    for (let ry = top + 6; ry < bottom; ry += 26) g.fillRect(x + w * 0.24, ry, w * 0.52, 4);
  } else {
    // two roof air conditioners, pantograph between them on powered EMU cars
    const ah = len * (car.panto ? 0.27 : 0.36);
    acUnit(g, cx, top + len * 0.05, w * 0.46, ah);
    acUnit(g, cx, bottom - len * 0.05 - ah, w * 0.46, ah);
    if (car.panto) pantograph(g, cx, top + len * 0.5 - 15, w);
    else { g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(cx - 5, top + len * 0.45, 10, len * 0.1); }
  }
  if (car.tail) lights(g, x, w, y + h - 6, '#ff2a2a');
  return c;
}
