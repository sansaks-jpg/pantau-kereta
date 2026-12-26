import maplibregl from 'maplibre-gl';
import { Engine, jakartaClock, dayType, fmt, dur, addDays, VMAX } from './sched.js';
import { initReports, reportSection, reportsView, latestReports } from './laporan.js';
import FLEET from '../../public/data/fleet.json';
import { STOCK, stockKey, LEGEND_FREIGHT, spriteCanvas, carFeatures, carPoses, LIVERIES, carImages, formationHtml, formationSummary } from './stock.js';
import { PXM } from './art.js';
import { createTrainLayer, showroom } from './models3d.js';
import { LIVE_ENABLED, MIN_FORWARD_M, initLive, attachLive, liveOf, liveList, liveCount, flagLive, sharing, startShare, stopShare, retractShare, delayText, ageText } from './live.js';
import { matchTrip } from './match.js';
import { MODES, MODE_KEYS, modeOf, modeOn } from './modes.js';
import { TrackLaneResolver, offsetTrail } from './tracks.js';

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';
const IS_STATIC = process.env.NEXT_PUBLIC_STATIC_EXPORT === '1';
const REPO_URL = 'https://github.com/sansaks-jpg/pantau-kereta';
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app'), view = $('#view'), pbody = $('#pbody');
const DARK = document.documentElement.dataset.theme === 'dark';
const STYLE = `https://tiles.openfreemap.org/styles/${DARK ? 'dark' : 'positron'}`;
const INKC = DARK ? '#f0f3f6' : '#111418', HALO = DARK ? '#0e1116' : '#ffffff';
let train3d = null;
const SYS_LABEL = { krl: 'KRL', mrt: 'MRT', lrtj: 'LRT Jakarta', jbdb: 'LRT Jabodebek', bandara: 'Bandara', whoosh: 'Whoosh', regional: 'Commuter daerah', kai: 'KA jarak jauh', barang: 'KA barang' };
// KA barang categories as named in GAPEKA (suffix of the service name). GAPEKA does not list the commodity or shipper.
const FCAT = { cargo: ['Cargo', 'barang umum', '#D9631E'], tanker: ['Tanker', 'KA ketel', '#C8102E'], parcel: ['Parcel', 'paket & kiriman', '#0F7C8C'], service: ['Service', 'KA barang lain', '#6B5B4B'], trans: ['Trans', 'KA barang lain', '#5A7D2A'] };
const fcatName = (l) => { const c = FCAT[l.cat] || FCAT.service; return `${c[0]} (${c[1]})`; };
const QUICK = ['MRI', 'THB', 'SUD', 'JNG', 'DU', 'GMR', 'PSE', 'BD', 'YK', 'SGU'];
const LS = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('pantau-kereta:' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('pantau-kereta:' + k, JSON.stringify(v)); } catch {} } };
const A_SH = '<a href="https://github.com/ShioriLabs/commute" target="_blank" rel="noopener">ShioriLabs commute</a> (ODbL 1.0)';
const SRC = {
  krl: () => { const v = TRIPS?.meta?.krlLive; return v ? `Jadwal KRL Jabodetabek disusun dari papan keberangkatan ${A_SH}, data sumber per ${esc(dateLong(v.sourceUpdatedAt))}, ditarik ${esc(dateLong(v.fetchedAt))}. Lin Merak dari <a href="https://github.com/open-krl/pipeline" target="_blank" rel="noopener">Open-KRL</a> (CC-BY 4.0).` : `Jadwal KAI Commuter dihimpun Open-KRL (CC-BY 4.0).`; },
  gapeka: () => `GAPEKA 2026 (grafik perjalanan resmi KAI) wilayah Jawa, dibaca dengan <a href="https://github.com/transportforbandung/Gapeka-parser" target="_blank" rel="noopener">Gapeka-parser</a>. Hari operasi tidak tercantum, jadi kereta dianggap jalan setiap hari. Sebagian waktu lewat di stasiun tanpa berhenti ditaksir.`,
  'shiori-mrt': () => `Jadwal hari kerja MRT Jakarta dari data terbuka ${A_SH}, berasal dari feed MRT Jakarta. Akhir pekan &amp; libur: <b>perkiraan</b> dari pola frekuensi.`,
  'shiori-lrtj': () => `Jadwal LRT Jakarta dari ${A_SH}. Waktu tiba di stasiun akhir ditaksir.`,
  'shiori-jbdb': () => `Jadwal LRT Jabodebek hari kerja dan akhir pekan dari ${A_SH}. Waktu tiba di stasiun akhir ditaksir.`,
  'shiori-apcgk': () => `Jadwal Skytrain Bandara Soekarno-Hatta dari poster jadwal, via ${A_SH}.`,
  barang: () => `KA barang dari GAPEKA 2026 (grafik perjalanan resmi KAI) wilayah Jawa, dibaca dengan <a href="https://github.com/transportforbandung/Gapeka-parser" target="_blank" rel="noopener">Gapeka-parser</a>: nomor, nama, asal–tujuan, dan jam asli. Kategori (Cargo, Tanker, Parcel, Service, Trans) diambil dari nama perjalanan di GAPEKA; <b>jenis muatan dan pemilik barang tidak tercantum</b>. Hari operasi tidak tercantum, jadi dianggap jalan setiap hari; KA barang sering tidak jalan tiap hari. Tidak mengangkut penumpang.`,
  freq: (l) => `<b>Perkiraan.</b> Jadwal resmi per kereta belum tersedia sebagai data terbuka. Kereta dibuat dari pola frekuensi yang diumumkan operator (kira-kira tiap ${esc((l.freq?.weekday || []).map((b) => b[2]).filter((v, i, a) => a.indexOf(v) === i).join('/'))} menit) dan kecepatan rata-rata. Nomor perjalanan buatan Pantau Kereta.`,
};
const dateLong = (v) => { const d = new Date(String(v).includes('T') ? v : String(v).replace(' ', 'T') + 'Z'); return Number.isNaN(+d) ? String(v) : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }); };
const srcOf = (l) => (l.sys === 'barang' ? 'barang' : l.sched === 'frequency' ? 'freq' : l.src || (l.sys === 'krl' ? 'krl' : 'gapeka'));

let NET, TRIPS, E, map;
const S = {
  tab: 'peta', detail: null, modes: LS.get('modes', []).filter((k) => MODE_KEYS.includes(k)), onlyRun: false, allTrips: false, follow: false, threeD: false, ug: false,
  q: '', at: null, layers: { terminals: false, stations: true, net: true, labels: true, ...LS.get('layers', {}) },
  fcats: LS.get('fcats', Object.keys(FCAT)), frState: 'wait',
  fav: LS.get('fav', null), recent: LS.get('recent', []), me: null, places: [], placeQ: '',
  plan: LS.get('plan', { from: null, to: null }), planRes: null, pick: null, pickQ: '',
  ttDate: null, ttDir: 0, ttHour: null, showPass: false, kaiState: 'loading',
};
S.plan.date = null; S.plan.time = null;
let lastRunning = [];

/* ---------- time (Asia/Jakarta); #t=HHMM&d=YYYY-MM-DD time travel, &x=60 simulation speed ---------- */
function clock() {
  if (!S.at) return jakartaClock();
  const el = ((performance.now() - S.at.wall) / 1000) * (S.at.speed || 1);
  let sec = S.at.sec + el, date = S.at.date;
  while (sec >= 86400) { sec -= 86400; date = addDays(date, 1); }
  return { date, sec, dow: new Date(date + 'T00:00:00Z').getUTCDay() };
}
function setClock(date, sec, speed = 1) { while (sec < 0) { sec += 86400; date = addDays(date, -1); } S.at = { date, sec, wall: performance.now(), speed }; actT = 0; }
const mins = (s) => { const m = Math.max(0, Math.round(s / 60)); return m < 1 ? 'sekarang' : m < 60 ? `${m} mnt` : `${Math.floor(m / 60)} j ${m % 60} mnt`; };
const lineOf = (id) => E.lines.get(id);
const stOf = (id) => E.st.get(id);
const lb = (l, ring) => `<span class="lb${ring ? ' ring' : ''}" style="${ring ? 'border-color' : 'background'}:${esc(l.color)}">${esc(l.short)}</span>`;
const dots = (s) => `<span class="dots">${s.lines.map(lineOf).filter(Boolean).slice(0, 6).map((l) => `<i style="background:${esc(l.color)}"></i>`).join('')}</span>`;
const isKA = (l) => !!l && (l.sys === 'kai' || l.sys === 'regional' || l.sys === 'barang');
const isFr = (l) => !!l && l.sys === 'barang';
const FRTAG = '<em class="frt">KA barang</em>';
const shortId = (id) => id.replace(/^(KA|MRT|LRTJ|JBDB|SKY) /, '');
function trainName(t) {
  const l = lineOf(t.line);
  if (t.est) return `${SYS_LABEL[l.sys]} · perkiraan`;
  if (isKA(l) || l.id === 'kcic-f' || l.id === 'ka-bst') return `${t.id} ${l.name}`;
  return /^\d/.test(t.id) ? `KA ${t.id}` : t.id;
}
const TYPE = { krl: 'KRL Commuter Line', mrt: 'MRT (kereta perkotaan)', lrtj: 'LRT (kereta ringan)', jbdb: 'LRT (kereta ringan)', bandara: 'Kereta bandara', whoosh: 'Kereta cepat', regional: 'KA lokal / commuter daerah', kai: 'KA jarak jauh', barang: 'KA barang · tidak mengangkut penumpang' };
/** Name, number, type and class of a trip for cards and labels (names come from the timetable data). */
/* ---------- rolling stock illustration + speed ---------- */
function fleetKey(l) {
  if (l.sys === 'barang') return l.cat === 'trans' ? 'fservice' : 'f' + (l.cat || 'service');
  if (l.id === 'krl-lm') return 'lokal'; // Rangkasbitung–Merak is not electrified
  if (l.sys === 'krl' || l.id === 'g-commuter-line-yogyakarta') return 'krl';
  if (l.sys === 'mrt' || l.sys === 'lrtj' || l.sys === 'jbdb') return l.sys;
  if (l.id === 'kcic') return 'whoosh';
  if (l.id === 'ka-bst') return 'ea203';
  if (l.id === 'apcgk') return 'sky';
  if (l.sys === 'kai') return /^Argo /.test(l.name) ? 'argo' : 'ka';
  return 'lokal';
}
function fleetFig(l, cls = '') {
  const f = FLEET[fleetKey(l)]; if (!f) return '';
  return `<figure class="fleet ${cls}"><img src="${esc(BASE + '/' + f.img)}" alt="${esc(f.caption)}" loading="lazy" decoding="async" width="640" height="360"><figcaption><b>${esc(f.model)}</b><span class="form">Rangkaian umum: ${esc(STOCK[stockKey(l)].note)}</span><span>Ilustrasi: tipe armada yang umum dipakai, bukan unit yang sedang jalan · Foto <a href="${esc(f.source)}" target="_blank" rel="noopener">${esc(f.author)}</a>, <a href="${esc(f.licenseUrl || f.source)}" target="_blank" rel="noopener">${esc(f.license)}</a> via Wikimedia Commons</span></figcaption></figure>`;
}
const vcap = (l) => l.vmax || VMAX[l.sys] || 350; // freight: highest speed limit printed for the train in GAPEKA
const kmh = (v, l) => Math.round(Math.min(v * 3.6, vcap(l)));
/** Current estimated speed text for a trip at time t. */
function speedNow(trip, t) {
  const l = lineOf(trip.line), s = E.state(trip, t);
  if (!s || t < trip.start) return { v: null, txt: t < trip.start ? 'Belum berangkat' : 'Sudah tiba' };
  if (s.kind === 'dwell') return { v: 0, txt: 'Berhenti · 0 km/j' };
  const v = kmh(s.v, l);
  return { v, txt: `≈ ${v} km/j` };
}
const shortHead = (h) => h.replace(/ Bank Syariah Indonesia$/, ' BSI');
function trainInfo(t) {
  if (t._info) return t._info;
  const l = lineOf(t.line);
  const name = l.id === 'kcic' ? 'Whoosh' : l.name;
  const num = t.est ? 'Nomor buatan Pantau Kereta' : /^\d/.test(t.id) ? `KA ${t.id}` : t.id.replace(/^SKY /, 'Skytrain ').replace(/^JBDB /, 'LRT ').replace(/^LRTJ /, 'LRT ');
  const type = l.id === 'kcic-f' ? 'KA Feeder kereta cepat' : isFr(l) ? `KA barang · ${fcatName(l)}` : TYPE[l.sys] || 'Kereta';
  const cls = l.sys === 'kai' && /^Argo /.test(l.name) ? 'Eksekutif (kereta Argo)' : null;
  const short = isKA(l) || l.id === 'ka-bst' || l.id === 'kcic-f' ? name : t.est ? name : `${name.replace(/^Commuter Line /, 'CL ')}`;
  return (t._info = { name, num, type, cls, short, label: `${isKA(l) || t.est || l.id === 'ka-bst' || l.id === 'kcic-f' ? name : num.replace(/^KA /, short + ' ')} → ${shortHead(t.head)}` });
}
const sysName = (s) => s.sys.map((x) => SYS_LABEL[x]).filter((v, i, a) => a.indexOf(v) === i).join(' · ');
function dayLabel(date) { const dow = new Date(date + 'T00:00:00Z').getUTCDay(); return dayType(date, NET.holidays) === 'weekend' ? (dow === 0 || dow === 6 ? 'Akhir pekan' : 'Hari libur') : 'Hari kerja'; }
const DOW = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const dateNice = (d) => { const x = new Date(d + 'T00:00:00Z'); return `${DOW[x.getUTCDay()]}, ${x.getUTCDate()}/${x.getUTCMonth() + 1}`; };

/* ---------- boot ---------- */
async function getJSON(url) { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); }
function bar(p) { $('#load-bar').style.width = Math.round(p * 100) + '%'; }
const busyTyping = () => !!document.activeElement?.matches('input:not([type=radio]):not([type=checkbox])');

async function boot() {
  readHash(true);
  bar(0.1);
  try {
    let n = 0;
    const step = (j) => (bar(0.15 + 0.35 * ++n), j);
    [NET, TRIPS] = await Promise.all([getJSON(`${BASE}/data/network.json`).then(step), (IS_STATIC ? getJSON(`${BASE}/data/trips.json`) : getJSON(`${BASE}/api/jadwal`).catch(() => getJSON(`${BASE}/data/trips.json`))).then(step)]);
  } catch (e) {
    $('#load-t').textContent = 'Jadwal belum bisa dimuat';
    $('#load-s').textContent = 'Periksa koneksimu, lalu coba lagi.';
    $('#load-retry').hidden = false;
    $('#load-retry').onclick = () => location.reload();
    return;
  }
  for (const x of NET.systems) if (x.id === 'krl') x.src = 'ShioriLabs · Merak: Open-KRL';
  E = new Engine(NET, TRIPS);
  E.freightOn = (l) => modeOn(S.modes, 'barang') && S.fcats.includes(l?.cat);
  attachLive(E, () => !!S.at);
  bar(0.85);
  initLive((changed) => { drawShareBar(); updateLiveUi(changed); if (changed && !busyTyping()) render(true); });
  initMap();
  bindUI();
  render();
  updateLiveUi(false);
  setInterval(tick, 1000); tick();
  tryAutoGps();
  initReports(() => { if (!busyTyping() && (S.detail ? ['station', 'train'].includes(S.detail.type) : S.tab === 'lapor' || S.tab === 'peta') && !S.q) render(true); });
  setInterval(() => { if (!document.hidden && !busyTyping() && S.detail?.type !== 'train') render(true); }, 15000);
  addEventListener('online', netState); addEventListener('offline', netState); netState();
  // intercity and regional timetables (GAPEKA) load after first paint
  getJSON(`${BASE}/data/kai.json`).then((k) => {
    E.addKai(k); S.kaiState = 'ok'; act = E.active(clock()); actT = performance.now(); actKey = clock().date + 'k'; lastRunning = E.running(clock(), act);
    if (map?.getSource('lines')) { map.getSource('lines').setData(lineFeatures()); map.getSource('stations').setData(stationFeatures()); }
    if (S.planRes || (S.plan.from && S.plan.to && S.tab === 'rute')) runPlan(false);
    else if (!busyTyping()) render(true);
    if (S.detail) focusDetail(false);
    app.dataset.kai = 'ok';
    loadFreight();
  }).catch(() => { S.kaiState = 'fail'; render(true); });
}

/** KA barang (GAPEKA freight paths): loaded after the intercity bundle because they share its track sections. */
function loadFreight() {
  S.frState = 'loading';
  return getJSON(`${BASE}/data/freight.json`).then((fr) => {
    E.addFreight(fr); S.frState = 'ok';
    if (!NET.systems.some((x) => x.id === 'barang')) NET.systems.push({ id: 'barang', name: 'KA barang', operator: 'PT Kereta Api Indonesia (Persero)', sched: 'timetable', src: 'GAPEKA 2026 · tidak mengangkut penumpang' });
    act = E.active(clock()); actT = performance.now(); actKey = ''; lastRunning = E.running(clock(), act);
    if (map?.getSource('lines')) map.getSource('lines').setData(lineFeatures());
    if (!busyTyping()) render(true);
    if (S.detail) focusDetail(false);
    app.dataset.freight = 'ok';
  }).catch(() => { S.frState = 'fail'; });
}
const frOn = (l) => !isFr(l) || (modeOn(S.modes, 'barang') && S.fcats.includes(l.cat));
/** Is this line part of the train types the user picked? */
const lineOn = (l) => !!l && modeOn(S.modes, modeOf(l)) && frOn(l);
const stationOn = (s) => s.lines.some((id) => lineOn(lineOf(id)));

/* ---------- map ---------- */
function lineFeatures() {
  const f = [], pax = new Set();
  for (const l of E.allLines()) if (!isFr(l)) {
    if (l.pairs) l.pairs.forEach((k) => pax.add(k));
    for (const p of [l.stations, ...(l.branches || [])]) for (let i = 1; i < p.length; i++) pax.add(p[i - 1] < p[i] ? p[i - 1] + '>' + p[i] : p[i] + '>' + p[i - 1]);
  }
  for (const l of E.allLines()) {
    const done = new Set();
    // freight: only the sections no passenger line uses (port / yard / siding lines); elsewhere it shares their track
    if (isFr(l)) { for (const k of l.pairs || []) { if (pax.has(k)) continue; pax.add(k); const [a, b] = k.split('>'); f.push({ type: 'Feature', properties: { line: l.id, mode: modeOf(l), color: l.color, ka: 1 }, geometry: { type: 'LineString', coordinates: E.seg(a, b).coords } }); } continue; }
    // GAPEKA lines list every track section their trains use (including stations passed without stopping)
    if (l.pairs) { for (const k of l.pairs) { const [a, b] = k.split('>'); f.push({ type: 'Feature', properties: { line: l.id, mode: modeOf(l), color: l.color, ka: isKA(l) ? 1 : 0 }, geometry: { type: 'LineString', coordinates: E.seg(a, b).coords } }); } continue; }
    for (const p of [l.stations, ...(l.branches || [])])
      for (let i = 1; i < p.length; i++) {
        const k = p[i - 1] < p[i] ? p[i - 1] + '>' + p[i] : p[i] + '>' + p[i - 1];
        if (done.has(k)) continue; done.add(k);
        f.push({ type: 'Feature', properties: { line: l.id, mode: modeOf(l), color: l.color, ka: isKA(l) ? 1 : 0 }, geometry: { type: 'LineString', coordinates: E.seg(p[i - 1], p[i]).coords } });
      }
  }
  f.sort((a, b) => b.properties.ka - a.properties.ka); // intercity drawn under urban lines
  return { type: 'FeatureCollection', features: f };
}
function stationFeatures() {
  return { type: 'FeatureCollection', features: NET.stations.map((s) => {
    const ls = s.lines.map(lineOf).filter(Boolean);
    const main = ls.find((l) => !isKA(l)) || ls[0];
    const ka = s.sys.every((x) => x === 'kai' || x === 'regional') ? 1 : 0;
    return { type: 'Feature', properties: { id: s.id, name: s.name, sys: ka ? s.sys[0] : s.sys.find((x) => x !== 'kai' && x !== 'regional'), color: main ? main.color : '#9A9AA2', big: ls.length > 2 || s.xfer.length > 0 ? 1 : 0, ka, ...Object.fromEntries(ls.map((l) => ['m_' + modeOf(l), 1])) }, geometry: { type: 'Point', coordinates: [s.lng, s.lat] } };
  }) };
}
const FC = (features = []) => ({ type: 'FeatureCollection', features });
const CARZ = 14; // from this zoom trains are drawn car by car along the track
const CAR_PX = 16; // balanced screen length so crossing zoom 14 is natural and never spawns oversized trains
const MAX_3D_SCALE = 2.8;
const laneResolver = new TrackLaneResolver();
const lenOfTrip = (_t, l) => (STOCK[stockKey(l)]?.len || 160);

function zoomScale(z, lat) {
  const mpp = (78271.52 * Math.cos((lat * Math.PI) / 180)) / 2 ** z;
  return { mpp, sc: Math.min(MAX_3D_SCALE, Math.max(1, (CAR_PX * mpp) / 20)) };
}

// heading arrow drawn once into a canvas, tinted with an SDF icon
function arrowImage() {
  const W = 80, c = document.createElement('canvas'); c.width = c.height = W;
  const g = c.getContext('2d'); g.fillStyle = '#000';
  g.beginPath(); g.moveTo(W / 2, 2); g.lineTo(W / 2 + 10, 17); g.lineTo(W / 2 - 10, 17); g.closePath(); g.fill();
  return g.getImageData(0, 0, W, W);
}

// Google Maps-style soft directional heading beam cone for GPS compass mode
function coneImage() {
  const W = 96, c = document.createElement('canvas'); c.width = c.height = W;
  const g = c.getContext('2d');
  const cx = W / 2, cy = W / 2;
  const grad = g.createRadialGradient(cx, cy, 4, cx, cy, W * 0.48);
  grad.addColorStop(0, 'rgba(26,115,232,0.52)');
  grad.addColorStop(0.55, 'rgba(26,115,232,0.22)');
  grad.addColorStop(1, 'rgba(26,115,232,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(cx, cy);
  g.arc(cx, cy, W * 0.48, -Math.PI / 2 - 0.56, -Math.PI / 2 + 0.56);
  g.closePath();
  g.fill();
  return g.getImageData(0, 0, W, W);
}

let programmaticMove = false;
let hashTimer = 0;
let userInteracting = false;
let pendingFollowToken = 0;
let cardHovered = false;
let lastCardScreen = null;

function scheduleHash() {
  clearTimeout(hashTimer);
  hashTimer = setTimeout(() => writeHash(false), 550);
}

function syncCompassUi() {
  const btn = $('#b-compass'), needle = $('#compass-needle');
  if (!btn || !map) return;
  const b = map.getBearing();
  const rotated = Math.abs(((b % 360) + 540) % 360 - 180) < 178 && Math.abs(b) > 1.5;
  btn.hidden = !rotated;
  if (needle) needle.style.transform = `rotate(${-b}deg)`;
}

function collapseAttrib() {
  const el = document.querySelector('.maplibregl-ctrl-attrib');
  if (el) el.classList.remove('maplibregl-compact-show');
}

function initMap() {
  popups();
  const h = S.view || { lng: 106.83, lat: -6.24, z: window.innerWidth < 760 ? 9.6 : 10.4 };
  map = new maplibregl.Map({ container: 'map', style: STYLE, center: [h.lng, h.lat], zoom: h.z, attributionControl: false, maxPitch: 70, dragRotate: true, hash: false });
  map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
  collapseAttrib();
  map.on('error', (e) => { console.warn('map', e?.error?.message || e); (window.__mapErr ||= []).push(String(e?.error?.message || e)); });
  map.once('load', () => {
    collapseAttrib();
    setTimeout(collapseAttrib, 300);
    const before = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
    map.addImage('sepur-arrow', arrowImage(), { sdf: true, pixelRatio: 2 });
    map.addImage('me-cone-img', coneImage(), { pixelRatio: 2 });
    const dpr = Math.max(2, Math.min(3, Math.ceil(window.devicePixelRatio || 1)));
    for (const [id, img] of carImages()) map.addImage(id, img);
    for (const k of Object.keys(STOCK)) { const sp = spriteCanvas(k, dpr); map.addImage('tr-' + k, sp.canvas.getContext('2d').getImageData(0, 0, sp.canvas.width, sp.canvas.height), { pixelRatio: dpr }); }
    map.addSource('net', { type: 'geojson', data: FC(NET.net.map((n) => ({ type: 'Feature', properties: { m: n.m }, geometry: { type: 'LineString', coordinates: n.c } }))) });
    map.addLayer({ id: 'net', type: 'line', source: 'net', paint: { 'line-color': DARK ? '#4a4768' : '#B9B9C0', 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.6, 12, 1.6, 16, 3] } }, before);
    map.addSource('tun', { type: 'geojson', data: FC(NET.tunnels.map((c) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c } }))) });
    map.addLayer({ id: 'tun', type: 'line', source: 'tun', layout: { visibility: 'none' }, paint: { 'line-color': '#111', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2, 16, 7], 'line-dasharray': [1.2, 0.8], 'line-opacity': 0.75 } });
    map.addSource('lines', { type: 'geojson', data: lineFeatures() });
    const kaW = (a, b) => ['case', ['==', ['get', 'ka'], 1], a, b];
    map.addLayer({ id: 'lines-case', type: 'line', source: 'lines', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': HALO, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, kaW(1.5, 2.5), 14, kaW(6, 9)] } });
    map.addLayer({ id: 'lines', type: 'line', source: 'lines', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 6, kaW(1, 1.6), 14, kaW(3.5, 5.5)], 'line-opacity': kaW(0.55, 0.9) } });
    map.addSource('route', { type: 'geojson', data: FC() });
    map.addLayer({ id: 'route-case', type: 'line', source: 'route', filter: ['==', ['get', 'walk'], 0], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#111', 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 5, 14, 11], 'line-opacity': 0.8 } });
    map.addLayer({ id: 'route', type: 'line', source: 'route', filter: ['==', ['get', 'walk'], 0], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 3, 14, 7] } });
    map.addLayer({ id: 'route-walk', type: 'line', source: 'route', filter: ['==', ['get', 'walk'], 1], layout: { 'line-cap': 'round' }, paint: { 'line-color': '#333', 'line-width': 3, 'line-dasharray': [0.6, 1.6] } });
    map.addSource('stations', { type: 'geojson', data: stationFeatures() });
    map.addLayer({ id: 'st-c', type: 'circle', source: 'stations', minzoom: 7, paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, ['case', ['==', ['get', 'big'], 1], 3.5, 2.5], 14, ['case', ['==', ['get', 'big'], 1], 8, 6]],
      'circle-color': '#fff', 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 9, 1.4, 14, 2.6] } });
    map.addLayer({ id: 'st-l', type: 'symbol', source: 'stations', minzoom: 11.5, layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11.5, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-optional': true }, paint: { 'text-color': DARK ? '#cfcbe8' : '#3a3a40', 'text-halo-color': HALO, 'text-halo-width': 1.6 } });
    map.addSource('trains', { type: 'geojson', data: FC() });
    map.addSource('cars', { type: 'geojson', data: FC() });
    const op = (o) => ['case', ['==', ['get', 'dim'], 1], o * 0.3, o];
    const isR = (r) => ['==', ['get', 'r'], r];
    map.addLayer({ id: 'tr-halo', type: 'circle', source: 'trains', maxzoom: CARZ, filter: ['==', ['get', 'sel'], 1], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 13, 12, 22], 'circle-color': ['get', 'color'], 'circle-opacity': 0.28 } });
    map.addLayer({ id: 'tr-ring', type: 'circle', source: 'trains', maxzoom: 12, filter: ['==', ['get', 'dim'], 0], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 2.8, 9, 4.4, 12, 6.8], 'circle-color': ['get', 'color'], 'circle-stroke-color': '#111418', 'circle-stroke-width': 1.5 } });
    map.addLayer({ id: 'tr-live', type: 'circle', source: 'trains', maxzoom: CARZ, filter: ['==', ['get', 'live'], 1], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 9, 12, 20], 'circle-color': '#14c972', 'circle-opacity': 0.28, 'circle-stroke-color': '#14c972', 'circle-stroke-width': 2 } });
    map.addLayer({ id: 'tr-s', type: 'symbol', source: 'trains', minzoom: 12, maxzoom: CARZ, layout: { 'icon-image': ['concat', 'tr-', ['get', 'k']], 'icon-rotate': ['get', 'b'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['get', 'sk'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.72, CARZ, 0.96] }, paint: { 'icon-opacity': op(1) } });
    map.addLayer({ id: 'car-glow', type: 'line', source: 'cars', minzoom: CARZ, filter: isR('glow'), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 14, 12, 16, 16, 18, 34, 20, 120], 'line-opacity': 0.22 } });
    map.addLayer({ id: 'car-c', type: 'symbol', source: 'cars', minzoom: CARZ, filter: isR('car'), layout: { 'icon-image': ['get', 'ic'], 'icon-size': ['get', 'sz'], 'icon-rotate': ['get', 'b'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true }, paint: { 'icon-opacity': op(1) } });
    // Fixed text-anchor prevents symbol labels from flickering/jumping left-right-top-bottom during zoom/updates
    map.addLayer({ id: 'car-n', type: 'symbol', source: 'cars', minzoom: CARZ, filter: ['all', isR('head'), ['!=', ['get', 'nm'], '']], layout: { 'text-field': ['get', 'nm'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-offset': [1.2, -0.4], 'text-anchor': 'left', 'text-max-width': 16, 'text-optional': true, 'text-padding': 4, 'symbol-sort-key': ['get', 'sk'] }, paint: { 'text-color': INKC, 'text-halo-color': HALO, 'text-halo-width': 2 } });
    try {
      train3d = createTrainLayer(maplibregl, LIVERIES, sync3dFrame);
      map.addLayer(train3d, 'car-n');
      map.setPaintProperty('car-c', 'icon-opacity', 0); // flat cars stay as click targets
    } catch (e) { train3d = null; console.warn('3D trains unavailable', e); }
    // invisible hit target (click / hover), at the head at low zoom and the middle of the train at high zoom
    map.addLayer({ id: 'tr-c', type: 'circle', source: 'trains', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 7, 12, 12, 16, 20], 'circle-opacity': 0, 'circle-stroke-width': 0 } });
    map.addLayer({ id: 'tr-t', type: 'symbol', source: 'trains', minzoom: 10.5, maxzoom: CARZ, filter: ['==', ['get', 'dim'], 0], layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 10.5, 8.5, 14, 10], 'text-offset': [1.1, 0], 'text-anchor': 'left', 'text-optional': true, 'symbol-sort-key': ['get', 'sk'], 'text-padding': 2 }, paint: { 'text-color': ['get', 'tc'], 'text-halo-color': ['get', 'color'], 'text-halo-width': 2.4 } });
    map.addLayer({ id: 'tr-n', type: 'symbol', source: 'trains', maxzoom: CARZ, layout: { 'text-field': ['get', 'nm'], 'text-font': ['Noto Sans Bold'], 'text-size': 11.5, 'text-offset': [1.3, 0], 'text-anchor': 'left', 'text-max-width': 16, 'text-optional': true, 'text-padding': 4, 'symbol-sort-key': ['get', 'sk'] }, paint: { 'text-color': INKC, 'text-halo-color': HALO, 'text-halo-width': 2 } });
    jplLayers();
    if (S.layers.terminals) setTimeout(setTerminals, 0);
    map.addSource('me', { type: 'geojson', data: FC() });
    map.addLayer({ id: 'me-acc', type: 'circle', source: 'me', paint: { 'circle-radius': ['coalesce', ['get', 'accPx'], 18], 'circle-color': '#1A73E8', 'circle-opacity': 0.14, 'circle-stroke-color': '#1A73E8', 'circle-stroke-opacity': 0.32, 'circle-stroke-width': 1 } });
    map.addLayer({ id: 'me-cone', type: 'symbol', source: 'me', filter: ['==', ['get', 'showCone'], 1], layout: { 'icon-image': 'me-cone-img', 'icon-rotate': ['coalesce', ['get', 'heading'], 0], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-size': 1.15 } });
    map.addLayer({ id: 'me', type: 'circle', source: 'me', paint: { 'circle-radius': 7.5, 'circle-color': '#1A73E8', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.8 } });
    const vsrc = Object.entries(map.getStyle().sources).find(([, s]) => s.type === 'vector')?.[0];
    if (vsrc) map.addLayer({ id: 'b3d', type: 'fill-extrusion', source: vsrc, 'source-layer': 'building', minzoom: 13, layout: { visibility: 'none' }, paint: { 'fill-extrusion-color': DARK ? '#21262d' : '#DCDCE2', 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': 0.8 } }, 'net');
    for (const id of ['tr-c', 'car-c', 'st-c', 'lines']) {
      map.on('mouseenter', id, () => (map.getCanvas().style.cursor = 'pointer'));
      map.on('mouseleave', id, () => (map.getCanvas().style.cursor = ''));
    }
    map.on('click', (e) => {
      const bb = [[e.point.x - 8, e.point.y - 8], [e.point.x + 8, e.point.y + 8]];
      const f = map.queryRenderedFeatures(bb, { layers: ['tr-c', 'car-c', 'st-c', 'lines'].concat(S.layers.jpl ? ['jpl-p', 'jpl-cl'] : []) });
      const tr = f.find((x) => x.layer.id === 'tr-c' || x.layer.id === 'car-c'), st = f.find((x) => x.layer.id === 'st-c'), ln = f.find((x) => x.layer.id === 'lines');
      const jp = f.find((x) => x.layer.id === 'jpl-p'), jc = f.find((x) => x.layer.id === 'jpl-cl');
      if (S.tab === 'rute' && S.pick && st) { setPlace(S.pick, st.properties.id); return; }
      if (jc && !tr) { map.getSource('jpl').getClusterExpansionZoom(jc.properties.cluster_id).then((z) => map.easeTo({ center: jc.geometry.coordinates, zoom: z + 0.3 })).catch(() => {}); return; }
      if (tr) showCard(tr.properties.id, tr.properties.date);
      else if (jp && JPL) showJplCard(jp.properties.i);
      else if (st) { closeCard(); open('station', st.properties.id); if (innerWidth >= 760) stationPop(st.properties.id); }
      else if (ln) open('line', ln.properties.line);
      else closeCard();
    });
    if (matchMedia('(hover: hover)').matches) {
      const hov = (e) => {
        const f = e.features[0]; if (!f) return;
        const trip = E.day(f.properties.date).byId.get(f.properties.id); if (!trip) return;
        const i = trainInfo(trip);
        hoverPop.setLngLat(e.lngLat).setHTML(`<b>${esc(i.name)}</b><span>${esc(i.num)} · ke ${esc(trip.head)}</span><span>${esc(speedNow(trip, clock().sec + (trip.date === clock().date ? 0 : 86400)).txt)} <i>(perkiraan)</i></span>`).addTo(map);
      };
      for (const id of ['tr-c', 'car-c']) { map.on('mousemove', id, hov); map.on('mouseleave', id, () => hoverPop.remove()); }
    }
    // Dragging/panning unlocks train follow & GPS follow (just like Google Maps), while zooming preserves follow!
    map.on('dragstart', () => {
      userInteracting = true;
      pendingFollowToken++;
      if (S.follow) { setTrainFollow(false); toast('Berhenti mengikuti kereta'); render(true); }
      if (gpsState === 'locked' || gpsState === 'compass') {
        stopCompassListener();
        setGpsState('unlocked');
      }
    });
    map.on('dragend', () => { userInteracting = false; });
    map.on('zoomstart', () => { userInteracting = true; });
    map.on('zoomend', () => { userInteracting = false; updateMeMarker(map.getZoom(), true); });
    map.on('rotatestart', () => {
      userInteracting = true;
      if (gpsState === 'compass') { stopCompassListener(); setGpsState('locked'); }
    });
    map.on('rotateend', () => { userInteracting = false; });
    map.on('rotate', syncCompassUi);
    map.on('moveend', () => {
      syncCompassUi();
      if (!programmaticMove) scheduleHash();
    });
    applyLayers();
    syncCompassUi();
    if (S.detail) focusDetail(false);
    else if (S.tab === 'rute' && S.planRes?.length) drawJourney(S.planRes[0], false);
    tick();
    window.__map = map; window.__sepurDebug = { E, S, clock, showCard, jplShown: () => (JPL ? JPL.x.filter(jpass).map((r) => r[3]) : []), gpsState: () => gpsState };
    requestAnimationFrame(frame);
    app.removeAttribute('data-loading');
  });
  setTimeout(() => app.removeAttribute('data-loading'), 12000); // never trap the user behind the loader
}

function applyLayers() {
  if (!map?.getLayer('lines')) return;
  const on = MODE_KEYS.filter((k) => modeOn(S.modes, k));
  const sel = S.detail?.type === 'line' ? S.detail.id : '';
  const f = ['any', ['in', ['get', 'mode'], ['literal', on]], ['==', ['get', 'line'], sel]];
  map.setFilter('lines', f); map.setFilter('lines-case', f);
  const sf = ['any', ...on.map((k) => ['==', ['get', 'm_' + k], 1])];
  map.setFilter('st-c', sf); map.setFilter('st-l', sf);
  map.setLayoutProperty('st-c', 'visibility', S.layers.stations ? 'visible' : 'none');
  map.setLayoutProperty('st-l', 'visibility', S.layers.stations && S.layers.labels ? 'visible' : 'none');
  map.setLayoutProperty('net', 'visibility', S.layers.net ? 'visible' : 'none');
  map.setLayoutProperty('tr-t', 'visibility', S.layers.labels ? 'visible' : 'none');
  for (const id of ['jpl-cl', 'jpl-cn', 'jpl-p', 'jpl-x']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', S.layers.jpl ? 'visible' : 'none');
  LS.set('layers', S.layers);
}

/* train type chips floating over the map */
function renderModes() {
  const el = $('#modes'); if (!E || !el) return;
  const n = {};
  let mineTotal = 0;
  for (const r of lastRunning) {
    const l = lineOf(r.trip.line);
    const k = modeOf(l);
    n[k] = (n[k] || 0) + 1;
    if (lineOn(l)) mineTotal++;
  }
  const mc = $('#mob-count');
  if (mc) mc.textContent = String(mineTotal);
  const x = el.scrollLeft;
  el.innerHTML = `<button type="button" data-mode="all" aria-pressed="${!S.modes.length}">Semua</button>` + MODES.map((m) => `<button type="button" data-mode="${m.k}" aria-pressed="${S.modes.includes(m.k)}" title="${esc(m.long)}" style="--c:${m.c}"><i class="mdot" style="background:${m.c}" aria-hidden="true"></i>${m.t}${n[m.k] ? `<em>${n[m.k]}</em>` : ''}</button>`).join('');
  el.scrollLeft = x;
}
function setMode(k) {
  S.modes = k === 'all' ? [] : S.modes.includes(k) ? S.modes.filter((x) => x !== k) : [...S.modes, k];
  LS.set('modes', S.modes);
  applyLayers(); renderModes(); closeCard(); render(true);
  const names = MODES.filter((m) => S.modes.includes(m.k)).map((m) => m.t);
  toast(names.length ? `Menampilkan: ${names.join(', ')}` : 'Menampilkan semua kereta penumpang');
}

/* ---------- animation: 0-lag WebGL 3D sync + throttled non-blocking GeoJSON updates ---------- */
let act = [], actT = 0, actKey = '', lastGeoFrame = 0, last3dRepaint = 0, frames = 0;
let lastLanes = new Map();
let lastSelMid = null, lastSelHead = null;
const bearings = new Map();

function ensureActive(now, c) {
  const key = c.date + (E.kai ? 'k' : '') + (E.fr ? 'f' : '');
  if (now - actT > 1000 || key !== actKey) { act = E.active(c); actT = now; actKey = key; }
}

/**
 * Runs synchronously inside MapLibre's WebGL render() pass when zoom >= CARZ.
 * Guarantees 3D trains stay 100% locked to the rails with zero stutter during zoom, pan, pitch, or rotate!
 */
function sync3dFrame() {
  if (!E || !map || !train3d) return;
  const z = map.getZoom();
  if (z < CARZ) {
    train3d.syncCars([]);
    return;
  }
  const now = performance.now();
  const c = clock();
  ensureActive(now, c);
  lastRunning = E.running(c, act);

  const sel = S.card?.id || (S.detail?.type === 'train' ? S.detail.id : null);
  const selLine = S.detail?.type === 'line' ? S.detail.id : null;
  const b = map.getBounds(), pad = 0.04;
  const w = b.getWest() - pad, e = b.getEast() + pad, s = b.getSouth() - pad, n = b.getNorth() + pad;
  const { sc } = zoomScale(z, map.getCenter().lat);

  const visible = [];
  for (const r of lastRunning) {
    const l = lineOf(r.trip.line);
    if (!l) continue;
    const isSel = r.trip.id === sel;
    if (!isSel && r.trip.line !== selLine && !lineOn(l)) continue;
    const [x, y] = r.s.p;
    if (!isSel && (x < w || x > e || y < s || y > n)) continue;
    visible.push(r);
  }

  lastLanes = laneResolver.resolve(visible, E, lenOfTrip, sc, now);
  const models = [];
  for (const r of visible) {
    const l = lineOf(r.trip.line);
    const k = stockKey(l);
    const st = STOCK[k];
    const lane = lastLanes.get(r.trip.key);
    const rawTr = E.trail(r.trip, r.s, st.len * sc + 1);
    const tr = lane ? offsetTrail(rawTr, lane.laneM) : rawTr;
    if (sc > 1) { for (let i = 0; i < tr.cum.length; i++) tr.cum[i] /= sc; }
    const mid = carPoses(k, tr, sc, r.trip.key, models);
    if (r.trip.id === sel) {
      lastSelMid = mid;
      lastSelHead = lane ? lane.p : r.s.p;
    }
  }
  train3d.syncCars(models);
}

function frame(now) {
  requestAnimationFrame(frame);
  if (!E || !map?.getSource('trains') || document.hidden) return;
  const z = map.getZoom();
  const in3d = z >= CARZ && !!train3d;

  updateMeMarker(z, false);

  // When zoomed into 3D cars, let train3d.render() update WebGL natively at 60fps
  // while keeping GeoJSON click targets & labels updated calmly (~6 Hz) so the worker never chokes!
  if (in3d) {
    if (now - last3dRepaint >= 15) {
      last3dRepaint = now;
      applySmoothFollow();
      map.triggerRepaint();
    }
    if (now - lastGeoFrame < 165) return;
  } else {
    // Low/mid zoom 2D dots & sprites: smooth non-clogging rate
    const minInterval = map.isZooming() ? 45 : z < 7.5 ? 160 : z < 10 ? 50 : 28;
    if (now - lastGeoFrame < minInterval) return;
  }

  lastGeoFrame = now;
  const c = clock();
  ensureActive(now, c);
  lastRunning = E.running(c, act);
  drawTrains(lastRunning, now, in3d);
  frames++;
  window.__sepur = { frames, in3d, trains: lastRunning.length };
}

function applySmoothFollow() {
  if (!S.follow || gpsState === 'locked' || gpsState === 'compass' || !lastSelMid || !map) return;
  if (userInteracting || map.isZooming() || map.isRotating() || map.isEasing()) return;
  const cur = map.getCenter();
  const dx = lastSelMid[0] - cur.lng, dy = lastSelMid[1] - cur.lat;
  if (Math.abs(dx) < 1e-7 && Math.abs(dy) < 1e-7) return;
  const nextLng = cur.lng + dx * 0.22;
  const nextLat = cur.lat + dy * 0.22;
  programmaticMove = true;
  try { map.setCenter([nextLng, nextLat]); } finally { programmaticMove = false; }
}

function drawTrains(run, now, in3d) {
  const sel = S.card?.id || (S.detail?.type === 'train' ? S.detail.id : null);
  const selLine = S.detail?.type === 'line' ? S.detail.id : null;
  const jTrips = S.detail?.type === 'journey' && S.planRes ? new Set(S.planRes[S.detail.id]?.legs.filter((l) => !l.walk).map((l) => l.trip.id)) : null;
  const b = map.getBounds(), pad = 0.08;
  const w = b.getWest() - pad, e = b.getEast() + pad, s = b.getSouth() - pad, n = b.getNorth() + pad;
  const feats = [];
  const z = map.getZoom(), z13 = z >= 12.8, cars = z >= CARZ;
  const cfe = [], models = [];
  const { mpp, sc } = zoomScale(z, map.getCenter().lat);

  const visible = [];
  for (const r of run) {
    const l = lineOf(r.trip.line);
    if (!l) continue;
    const isSel = r.trip.id === sel;
    if (!isSel && r.trip.line !== selLine && !lineOn(l)) continue;
    const [x, y] = r.s.p;
    if (!isSel && (x < w || x > e || y < s || y > n)) continue;
    visible.push(r);
  }

  // Use zero-collision track lanes at zoom >= 11 (2D sprites & 3D cars both separate cleanly onto double/DDT tracks!)
  const lanes = z >= 11 ? (in3d && lastLanes.size ? lastLanes : laneResolver.resolve(visible, E, lenOfTrip, cars ? sc : 1, now)) : null;

  let selRun = null;
  for (const r of visible) {
    const l = lineOf(r.trip.line);
    const isSel = r.trip.id === sel;
    if (isSel) selRun = r;
    const mv = r.s.kind === 'run' ? 1 : 0;
    let br = r.s.bearing;
    if (Number.isFinite(br)) bearings.set(r.trip.key, br); else br = bearings.get(r.trip.key) ?? 0;
    const dim = (selLine && r.trip.line !== selLine) || (jTrips && !jTrips.has(r.trip.id)) ? 1 : 0;
    const k = stockKey(l);
    const lbl = isSel || (z13 && !dim) ? trainInfo(r.trip).label : '';
    const props = { id: r.trip.id, date: r.trip.date, color: l.color, sel: isSel ? 1 : 0, dim, live: !S.at && liveOf(r.trip.date, r.trip.id)?.confirmed ? 1 : 0 };
    const lane = lanes?.get(r.trip.key);
    let p = lane ? lane.p : r.s.p;
    if (cars) {
      const st = STOCK[k];
      const rawTr = E.trail(r.trip, r.s, st.len * sc + 1);
      const tr = lane ? offsetTrail(rawTr, lane.laneM) : rawTr;
      if (sc > 1) { for (let i = 0; i < tr.cum.length; i++) tr.cum[i] /= sc; }
      const from = cfe.length;
      p = carFeatures(k, tr, { ...props, nm: lbl, sk: isSel ? 0 : dim ? 2 : 1 }, sc / (mpp * PXM), cfe);
      if (!in3d && train3d) for (let n2 = 0; n2 < st.cars.length; n2++) { const f = cfe[from + n2]; models.push({ id: `${r.trip.key}#${n2}`, p: f.geometry.coordinates, b: f.properties.b, car: st.cars[n2], scale: sc }); }
    }
    feats.push({ type: 'Feature', properties: { ...props, k, tc: l.text || '#fff', label: l.short.length > 3 ? '' : l.short, nm: lbl, sk: isSel ? 0 : dim ? 2 : 1, mv, b: br }, geometry: { type: 'Point', coordinates: p } });
    if (isSel) {
      r.mid = p;
      lastSelMid = p;
      lastSelHead = lane ? lane.p : r.s.p;
    }
    r.lead = lane ? lane.p : r.s.p;
  }
  if (!selRun) { lastSelMid = null; lastSelHead = null; }
  feats.sort((a, b) => a.properties.sel - b.properties.sel || b.properties.dim - a.properties.dim);
  map.getSource('trains').setData(FC(feats));
  if (cars || drawTrains.hadCars) map.getSource('cars').setData(FC(cfe));
  drawTrains.hadCars = cars;
  if (!in3d && train3d) train3d.syncCars(models);
  if (!in3d) applySmoothFollow();
  if (S.card && selRun && selRun.trip.id === S.card.id && innerWidth >= 760 && !cardHovered) {
    const targetP = lastSelHead || selRun.s.p;
    const sp = map.project(targetP);
    if (!lastCardScreen || Math.hypot(sp.x - lastCardScreen.x, sp.y - lastCardScreen.y) > 8) {
      lastCardScreen = sp;
      cardPop.setLngLat(targetP);
    }
  }
}

/* once a second: text that changes with time */
function tick() {
  if (!E) return;
  const c = clock();
  const t = $('#tick-now'); if (t) t.textContent = fmt(c.sec);
  $('#hclock').textContent = fmt(c.sec);
  const st = $('#train-status'); if (st && S.detail?.type === 'train') st.innerHTML = trainStatus(S.detail.id, S.detail.date);
  if (S.detail?.type === 'train') updateEta();
  if (S.card) { const el = $('#tlive'); if (el) el.innerHTML = cardHtml(S.card.id, S.card.date, true); }
  if (S.jcard != null && JPL && c.sec % 5 === 0) { const el = $('#jlive'); if (el) el.innerHTML = jplCardHtml(S.jcard, true); }
  drawFollowBar();
  const sb = $('#simbar');
  if (S.at) {
    app.dataset.sim = '1'; sb.hidden = false; $('#sim-t').innerHTML = `${fmt(c.sec)} WIB<span class="dt"> · ${dateNice(c.date)}</span>`;
    sb.querySelectorAll('[data-speed]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.speed === (S.at.speed || 1))));
  } else { sb.hidden = true; delete app.dataset.sim; }
}

function drawFollowBar() {
  const el = $('#followbar');
  if (!el) return;
  const id = S.detail?.type === 'train' ? S.detail.id : S.card?.id;
  const date = S.detail?.type === 'train' ? S.detail.date : S.card?.date;
  const active = !!(S.follow && !S.at && id && E);
  el.hidden = !active;
  app.toggleAttribute('data-following', active);
  if (!active) return;
  const f = E.find(id, clock(), date);
  if (!f) { el.hidden = true; return; }
  const l = lineOf(f.trip.line), i = trainInfo(f.trip), vn = speedNow(f.trip, f.t);
  const s = E.state(f.trip, f.t);
  const where = !s ? '' : s.kind === 'dwell' ? `Berhenti di ${stOf(f.trip.sids[s.at]).name}` : `Menuju ${stOf(f.trip.sids[s.nextStop ?? s.next]).name}`;
  el.innerHTML = `${lb(l)}<div class="fb-info"><b>${esc(i.short)} · ${esc(f.trip.head)}</b><span>${esc(vn.txt)}${where ? ' · ' + esc(where) : ''}</span></div><div class="fb-acts"><button type="button" class="fb-det" data-act="follow-detail">Detail</button><button type="button" class="fb-x" data-act="follow-stop" aria-label="Berhenti mengikuti"><svg class="i"><use href="#i-x"/></svg></button></div>`;
}

/* ---------- train card (tap/click a train on the map) ---------- */
let cardPop, hoverPop;
function popups() {
  cardPop = new maplibregl.Popup({ closeButton: false, closeOnClick: false, maxWidth: 'none', offset: 18, className: 'tpop', focusAfterOpen: false });
  cardPop.on('close', () => { S.card = null; S.jcard = null; S.scard = null; cardHovered = false; lastCardScreen = null; delete app.dataset.card; });
  hoverPop = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 14, className: 'hpop' });
}
function prevStop(trip, s) {
  const from = s.kind === 'dwell' ? s.at - 1 : s.from;
  for (let k = from; k >= 0; k--) if (trip.flags[k] & 1) return k;
  return null;
}
const womenCars = (l) => modeOf(l) === 'krl' && stockKey(l).startsWith('krl');
function cardHtml(id, date, liveOnly = false) {
  const f = E.find(id, clock(), date); if (!f) return '<div id="tcard" class="tcard"><b>Kereta tidak ditemukan</b></div>';
  const { trip, t } = f; const dl = f.live?.confirmed ? f.live.delay : 0; const l = lineOf(trip.line), i = trainInfo(trip), s = E.state(trip, t);
  const st = (k) => esc(stOf(trip.sids[k]).name);
  let now = '', nxt = '';
  if (!s || t < trip.start) now = t < trip.start ? `Belum berangkat. Berangkat ${fmt(trip.start + dl)} dari <b>${st(0)}</b>` : `Sudah tiba di <b>${st(trip.sids.length - 1)}</b> (${fmt(trip.end + dl)})`;
  else if (s.kind === 'dwell') {
    now = s.next == null ? `Tiba di <b>${st(s.at)}</b>, stasiun terakhir` : `Berhenti di <b>${st(s.at)}</b> · berangkat ${fmt(trip.dep[s.at] + dl)}`;
    if (s.next != null) { const k = E.nextStopIdx(trip, s.at + 1); nxt = `<div class="kv"><span>Berikutnya</span><b>${st(k)} ${fmt(trip.arr[k] + dl)} <em>(${mins(trip.arr[k] - t)})</em></b></div>`; }
  } else {
    const p = prevStop(trip, s), k = s.nextStop;
    now = p != null ? `Antara <b>${st(p)}</b> dan <b>${st(k)}</b>` : `Menuju <b>${st(k)}</b>`;
    nxt = `<div class="kv"><span>Berikutnya</span><b>${st(k)} ${fmt(trip.arr[k] + dl)} <em>(${mins(trip.arr[k] - t)})</em></b></div>`;
  }
  const pct = Math.round((s ? s.progress : t > trip.end ? 1 : 0) * 100);
  const vn = speedNow(trip, t);
  const live = `<div class="nowl">${now}</div>${nxt}
    <div class="prog"><i style="width:${pct}%"></i></div>
    <div class="ends"><span>${fmt(trip.start + dl)} ${st(0)}</span><span>${esc(vn.txt)}</span><span>${fmt(trip.end + dl)} ${st(trip.sids.length - 1)}</span></div>`;
  if (liveOnly) return liveBadge(trip) + live;
  return `<div id="tcard" class="tcard" style="--c:${esc(l.color)}" role="dialog" aria-label="${esc(i.name)}">
    <div class="th">${lb(l)}<div class="tt2"><b>${esc(i.name)}</b><span>${esc(i.num)} ke ${esc(trip.head)}</span></div><button type="button" class="x" data-act="card-close" aria-label="Tutup"><svg class="i"><use href="#i-x"/></svg></button></div>
    <div id="tlive">${liveBadge(trip)}${live}</div>
    ${shareButton(trip)}
    ${formationHtml(stockKey(l), { women: womenCars(l), compact: true })}
    <div class="acts three"><button type="button" class="btn small primary" data-open="train:${esc(trip.id)}:${trip.date}">Detail</button><button type="button" class="btn small" data-act="card-top">Lihat 3D</button><button type="button" class="btn small" data-act="card-follow" aria-label="Ikuti kereta"><svg class="i"><use href="#i-follow"/></svg></button></div></div>`;
}

/** Zoom in on one train so every car is visible smoothly, and follow it until the user drags away. */
function topView(id, date) {
  const f = E.find(id, clock(), date); if (!f) return;
  const st = E.state(f.trip, f.t);
  if (!st) return toast('Kereta ini sedang tidak jalan. Coba "Putar cepat".');
  closeCard();
  S.detail = { type: 'train', id, date };
  setTrainFollow(false);
  render(); sheetTo('peek'); applyLayers();
  S.threeD = true;
  $('#b-3d').setAttribute('aria-pressed', 'true');
  if (map.getLayer('b3d')) map.setLayoutProperty('b3d', 'visibility', 'visible');
  const lane = lastLanes.get(f.trip.key);
  const center = lane ? lane.p : st.p;
  const tok = ++pendingFollowToken;
  map.easeTo({ center, zoom: 17.6, pitch: 58, bearing: (st.bearing || 0) + 38, padding: { top: 0, bottom: 0, left: 0, right: 0 }, offset: [0, innerWidth < 760 ? -40 : 0], duration: 1100 });
  map.once('moveend', () => {
    if (tok === pendingFollowToken && S.detail?.type === 'train' && S.detail.id === id) {
      setTrainFollow(true);
      drawFollowBar();
    }
  });
  writeHash(true);
}
function showCard(id, date) {
  S.card = { id, date }; S.jcard = null; S.scard = null;
  const f = E.find(id, clock(), date); if (!f) return;
  const s = E.state(f.trip, f.t);
  const lane = lastLanes.get(f.trip.key);
  placeCard(lane ? lane.p : s ? s.p : E.pos(f.trip.sids[0]), cardHtml(id, date));
}
function placeCard(p, html) {
  const mob = innerWidth < 760;
  // Reset any anchor override left behind by stationPop()
  delete cardPop.options.anchor;
  const keep = [S.card, S.jcard, S.scard];
  cardPop.setLngLat(p).setHTML(html).addTo(map);
  [S.card, S.jcard, S.scard] = keep;
  app.dataset.card = '1';
  lastCardScreen = null;
  hoverPop.remove();
  requestAnimationFrame(() => {
    const el = cardPop.getElement(); if (!el) return;
    el.onmouseenter = () => { cardHovered = true; };
    el.onmouseleave = () => { cardHovered = false; };
    if (mob) { map.easeTo({ center: p, offset: [0, -Math.min(el.offsetHeight, map.getContainer().clientHeight * 0.56) / 2], duration: 420 }); return; }
    const q = map.project(p), H = map.getContainer().clientHeight;
    if (q.y < el.offsetHeight + 90 || q.y > H - 60) map.easeTo({ center: p, offset: [0, Math.min(el.offsetHeight / 2, H / 2 - 30)], duration: 420 });
  });
}
function closeCard() { S.card = null; S.jcard = null; S.scard = null; cardHovered = false; lastCardScreen = null; cardPop?.remove(); delete app.dataset.card; }

/* ---------- freight places from OpenStreetMap: yards, fuel terminals, container terminals / dry ports ---------- */
const TCAT = { fuel: ['Terminal / depo BBM', '#C8102E'], cargo: ['Terminal peti kemas / barang', '#D9631E'], yard: ['Emplasemen / area rel', '#8B5A2B'] };
let TERM = null;
function setTerminals() {
  if (!map?.getStyle()) return;
  if (!S.layers.terminals) { for (const id of ['term-c', 'term-l']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none'); return; }
  if (map.getLayer('term-c')) { for (const id of ['term-c', 'term-l']) map.setLayoutProperty(id, 'visibility', 'visible'); return; }
  (TERM ? Promise.resolve(TERM) : getJSON(`${BASE}/data/terminals.json`)).then((d) => {
    TERM = d; if (map.getLayer('term-c')) return;
    map.addSource('term', { type: 'geojson', data: FC(d.x.map((r, i) => ({ type: 'Feature', properties: { i, k: r[2], n: r[3] || '' }, geometry: { type: 'Point', coordinates: [r[0], r[1]] } }))) });
    const col = ['match', ['get', 'k'], ...Object.entries(TCAT).flatMap(([k, v]) => [k, v[1]]), '#888'];
    map.addLayer({ id: 'term-c', type: 'circle', source: 'term', minzoom: 8, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 3, 14, 7], 'circle-color': '#fff', 'circle-stroke-color': col, 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 8, 2, 14, 3.5] } }, 'tr-halo');
    map.addLayer({ id: 'term-l', type: 'symbol', source: 'term', minzoom: 12, filter: ['!=', ['get', 'n'], ''], layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, 1], 'text-anchor': 'top', 'text-optional': true }, paint: { 'text-color': col, 'text-halo-color': '#fff', 'text-halo-width': 1.6 } }, 'tr-halo');
    map.on('click', 'term-c', (e) => { const f = e.features[0]; if (f) termPop(f.properties.i, e.lngLat); });
    map.on('mouseenter', 'term-c', () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', 'term-c', () => (map.getCanvas().style.cursor = ''));
  }).catch(() => toast('Data terminal barang belum bisa dimuat'));
}
function termPop(i, ll) {
  const r = TERM.x[i], [t, c] = TCAT[r[2]] || ['Tempat barang', '#888'], id = r[5];
  const url = `https://www.openstreetmap.org/${id[0] === 'n' ? 'node' : id[0] === 'w' ? 'way' : 'relation'}/${id.slice(1)}`;
  setTimeout(() => { S.card = null; setTimeout(() => (app.dataset.card = '1'), 0); cardPop.setLngLat(ll).setHTML(`<div class="tcard tterm" style="--c:${c}"><div class="th"><span class="lb" style="background:${c}">▣</span><div class="tt2"><b>${esc(r[3] || t)}</b><span>${esc(t)}${r[4] ? ' · ' + esc(r[4]) : ''}</span></div><button type="button" class="x" data-act="card-close" aria-label="Tutup"><svg class="i"><use href="#i-x"/></svg></button></div>${r[6] ? `<div class="kv"><span>Stasiun terdekat</span><b>${esc(r[6])}</b></div>` : ''}<span class="credit">Dari tag OpenStreetMap (<a href="${url}" target="_blank" rel="noopener">lihat di OSM</a>), © kontributor OpenStreetMap, ODbL. Nama &amp; operator sesuai tag OSM; bisa tidak lengkap.</span></div>`).addTo(map); }, 0);
}

/* ---------- level crossings (JPL) from OpenStreetMap ---------- */
// status names follow the categories used by DJKA / 168railway, but are only set where the OSM tags say so
const JCAT = {
  jaga: ['Dijaga petugas', '#1E9E4A'], oto: ['Berpalang otomatis', '#12A39A'], palang: ['Berpalang · penjagaan belum terdata', '#7CB342'],
  sinyal: ['Tidak dijaga · ada lampu/bel', '#E8A317'], tdk: ['Tidak dijaga · tanpa palang & sinyal', '#D63B3B'], liar: ['Liar (tidak resmi)', '#8B1A1A'],
  tutup: ['Ditutup', '#3A3A40'], ped: ['Pejalan kaki', '#2D7FF9'], unk: ['Pengaman belum terdata', '#8A8F98'],
  fly: ['Flyover (jalan di atas rel)', '#7B4FE0'], under: ['Underpass (jalan di bawah rel)', '#A0612D'],
};
const GSEP = new Set(['fly', 'under']);
const CONF = { 3: ['Tinggi', 'status & nama jalan terdata di OSM'], 2: ['Sedang', 'sebagian atribut terdata'], 1: ['Rendah', 'baru lokasi & jalan; pengaman belum terdata'] };
const BARRIER = { full: 'Palang penuh', half: 'Palang setengah', double_half: 'Palang setengah ganda', yes: 'Ada palang', gate: 'Pintu geser', chain: 'Rantai', no: 'Tidak ada' };
const HW = { motorway: 'jalan tol', trunk: 'jalan nasional', primary: 'jalan utama', secondary: 'jalan sekunder', tertiary: 'jalan penghubung', unclassified: 'jalan lokal', residential: 'jalan permukiman', service: 'jalan layanan', track: 'jalan tanah', footway: 'jalan setapak', path: 'jalan setapak', pedestrian: 'jalur pejalan kaki', living_street: 'jalan lingkungan', cycleway: 'jalur sepeda', steps: 'tangga', road: 'jalan', motorway_link: 'akses tol', trunk_link: 'jalan nasional', primary_link: 'jalan utama', secondary_link: 'jalan sekunder', tertiary_link: 'jalan penghubung' };
let JPL = null, jplLoading = null;
S.jf = LS.get('jf', { cats: [], daop: '' }); // empty cats = all
const jrow = (i) => { const r = JPL.x[i]; return { i, osm: r[0], p: [r[1], r[2]], cat: r[3], light: r[4] & 1, bell: r[4] & 2, sup: r[4] & 4, noLight: r[4] & 8, noBell: r[4] & 16, dInf: r[4] & 32, barrier: r[5], road: r[6], ref: r[7], a: r[8], b: r[9], dA: r[10], L: r[11], km: r[12], hw: r[13], name: r[14], daop: r[15], tracks: r[16], conf: r[17], src: r[18], ph: r[19] >= 0 ? JPL.photos[r[19]] : null, mly: r[20], nodes: r[21] }; };
const jroad = (x) => x.road || (x.hw ? (HW[x.hw] || 'jalan') + ' tanpa nama' : 'Jalan belum terdata');
const jtitle = (x) => GSEP.has(x.cat) ? `${x.cat === 'fly' ? 'Flyover' : 'Underpass'} ${x.road || ''}`.trim() : x.name || (x.ref ? 'Perlintasan ' + x.ref : x.road ? 'Perlintasan ' + x.road : 'Perlintasan sebidang');
const jpass = (r) => (!S.jf.cats.length || S.jf.cats.includes(r[3])) && (!S.jf.daop || r[15] === S.jf.daop);
function jplData() {
  const fs = []; JPL.x.forEach((r, i) => { if (jpass(r)) fs.push({ type: 'Feature', id: i, properties: { i, c: r[3] }, geometry: { type: 'Point', coordinates: [r[1], r[2]] } }); });
  return FC(fs);
}
function jplRefresh() { if (JPL && map?.getSource('jpl')) map.getSource('jpl').setData(jplData()); }
function loadJPL() {
  if (JPL) return Promise.resolve(JPL);
  return (jplLoading ||= getJSON(`${BASE}/data/jpl.json`).then((d) => {
    JPL = d;
    S.jf.cats = S.jf.cats.filter((k) => JCAT[k]); if (S.jf.daop && !d.daop[S.jf.daop]) S.jf.daop = '';
    jplRefresh(); jplLegend();
    if (S.q) render();
    if (!$('#layers').hidden) layersPanel();
    return d;
  }).catch((e) => { jplLoading = null; toast('Data perlintasan belum bisa dimuat'); throw e; }));
}
function jplLayers() {
  map.addSource('jpl', { type: 'geojson', data: JPL ? jplData() : FC(), cluster: true, clusterRadius: 42, clusterMaxZoom: 12 });
  const vis = S.layers.jpl ? 'visible' : 'none';
  const col = ['match', ['get', 'c'], ...Object.entries(JCAT).flatMap(([k, v]) => [k, v[1]]), '#8A8F98'];
  map.addLayer({ id: 'jpl-cl', type: 'circle', source: 'jpl', filter: ['has', 'point_count'], layout: { visibility: vis }, paint: { 'circle-color': '#FFD21F', 'circle-opacity': 0.95, 'circle-stroke-color': '#1d1d22', 'circle-stroke-width': 1.5, 'circle-radius': ['step', ['get', 'point_count'], 11, 20, 14, 100, 18, 500, 22] } }, 'tr-halo');
  map.addLayer({ id: 'jpl-cn', type: 'symbol', source: 'jpl', filter: ['has', 'point_count'], layout: { visibility: vis, 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 11, 'text-allow-overlap': true }, paint: { 'text-color': '#1d1d22' } }, 'tr-halo');
  map.addLayer({ id: 'jpl-p', type: 'circle', source: 'jpl', filter: ['!', ['has', 'point_count']], layout: { visibility: vis }, paint: { 'circle-color': col, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 3.5, 14, 6, 17, 9], 'circle-stroke-color': ['match', ['get', 'c'], ['fly', 'under'], '#FFD21F', '#fff'], 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 15, 2] } }, 'tr-halo');
  map.addLayer({ id: 'jpl-x', type: 'symbol', source: 'jpl', minzoom: 14, filter: ['!', ['has', 'point_count']], layout: { visibility: vis, 'text-field': ['match', ['get', 'c'], 'fly', '▲', 'under', '▼', 'tutup', '–', '×'], 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 14, 9, 17, 14], 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#fff' } }, 'tr-halo');
  for (const id of ['jpl-p', 'jpl-cl']) {
    map.on('mouseenter', id, () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', id, () => (map.getCanvas().style.cursor = ''));
  }
  if (S.layers.jpl) loadJPL();
}
const jcount = (k) => (JPL ? (S.jf.daop ? JPL.daop[S.jf.daop]?.[k] || 0 : JPL.stats[k] || 0) : 0);
function jplFilterHtml(compact) {
  if (!JPL) return '<p class="jsrc">Memuat data perlintasan…</p>';
  const cats = Object.keys(JCAT).filter((k) => JPL.stats[k]);
  const on = (k) => !S.jf.cats.length || S.jf.cats.includes(k);
  const shown = JPL.x.reduce((n, r) => n + (jpass(r) ? 1 : 0), 0);
  const dk = Object.keys(JPL.daop).filter((k) => k !== '-').sort((a, b) => (a[0] === b[0] ? parseInt(a.replace(/\D/g, '')) - parseInt(b.replace(/\D/g, '')) : a < b ? -1 : 1));
  return `<div class="jfil" id="jfil">
    <div class="jfh"><b>Status</b><span>${shown.toLocaleString('id-ID')} dari ${JPL.x.length.toLocaleString('id-ID')} titik</span>${S.jf.cats.length || S.jf.daop ? '<button type="button" class="lnk" data-jf="reset">Reset</button>' : ''}</div>
    <div class="jchips">${cats.map((k) => `<button type="button" class="jchip" data-jf="cat:${k}" aria-pressed="${on(k)}"><i style="background:${JCAT[k][1]}"></i>${esc(JCAT[k][0])}<em>${jcount(k).toLocaleString('id-ID')}</em></button>`).join('')}</div>
    <div class="jfh"><b>Daop / Divre</b><span>dari stasiun terdekat</span></div>
    <div class="jchips">${[['', 'Semua'], ...dk.map((k) => [k, k])].map(([k, t]) => `<button type="button" class="jchip d" data-jf="daop:${esc(k)}" aria-pressed="${S.jf.daop === k}">${esc(t)}${k ? `<em>${JPL.daop[k].all.toLocaleString('id-ID')}</em>` : ''}</button>`).join('')}</div>
    ${compact ? '' : `<p class="jsrc">Status hanya diisi bila tag OpenStreetMap menyebutnya. "Belum terdata" bukan berarti tidak aman. Daop diambil dari stasiun di kedua ujung petak (infobox Wikipedia).</p>`}</div>`;
}
function jfAct(v) {
  if (v === 'reset') S.jf = { cats: [], daop: '' };
  else if (v.startsWith('cat:')) {
    const k = v.slice(4), all = Object.keys(JCAT).filter((c) => JPL.stats[c]);
    let cur = S.jf.cats.length ? [...S.jf.cats] : [...all];
    // first tap while showing everything = show only this status; later taps toggle
    if (!S.jf.cats.length) cur = [k]; else cur = cur.includes(k) ? cur.filter((c) => c !== k) : [...cur, k];
    S.jf.cats = cur.length === all.length ? [] : cur;
  } else if (v.startsWith('daop:')) S.jf.daop = v.slice(5);
  LS.set('jf', S.jf); jplRefresh(); jplLegend(); writeHash();
  if (S.jcard != null && !jpass(JPL.x[S.jcard])) closeCard();
  if (!$('#layers').hidden) layersPanel();
}
function jplLegend() {
  const el = $('#jlegf'); if (!el) return;
  const cats = Object.keys(JCAT).filter((k) => !JPL || JPL.stats[k]);
  const on = (k) => !S.jf.cats.length || S.jf.cats.includes(k);
  el.innerHTML = `<b>Perlintasan sebidang${S.jf.daop ? ' · ' + esc(S.jf.daop) : ''}</b>${cats.map((k) => `<button type="button" class="jlg${on(k) ? '' : ' off'}" data-jf="cat:${k}" aria-pressed="${on(k)}"><i style="background:${JCAT[k][1]}"></i>${JCAT[k][0]}</button>`).join('')}<span><i class="cl"></i>Kelompok titik (ketuk untuk perbesar)</span>${S.jf.cats.length || S.jf.daop ? '<button type="button" class="lnk" data-jf="reset">Tampilkan semua</button>' : ''}<small>© OpenStreetMap · filter lengkap di <svg class="i"><use href="#i-layers"/></svg></small>`;
}
function setJPL(on, quiet) {
  S.layers.jpl = !!on; applyLayers();
  $('#b-jpl')?.setAttribute('aria-pressed', String(!!on));
  app.toggleAttribute('data-jpl', !!on); jplLegend();
  if (on) loadJPL().then(() => { if (!quiet) toast(`Perlintasan: ${JPL.x.length.toLocaleString('id-ID')} titik dari OpenStreetMap${map.getZoom() < 9 ? ' · perbesar peta untuk detail' : ''}`); }).catch(() => {});
  else if (S.jcard != null) closeCard();
  if (!$('#layers').hidden) layersPanel();
  writeHash();
}
function jplNext(x) {
  if (!x.a) return '<div class="jnone">Titik ini tidak berada di jalur yang punya jadwal di Pantau Kereta, jadi kereta yang lewat belum bisa diperkirakan.</div>';
  const ps = E.passes(x.a, x.b, x.dA, clock(), 3 * 3600, innerWidth < 760 ? 2 : 5);
  if (!ps.length) return '<div class="jnone">Tidak ada kereta terjadwal lewat dalam 3 jam ke depan.</div>';
  return `<div class="jnext">${ps.map((q) => { const l = lineOf(q.trip.line), i = trainInfo(q.trip); return `<button type="button" class="jn" data-open="train:${esc(q.trip.id)}:${q.trip.date}">${lb(l)}<span class="main"><b>${esc(i.short)} · ${esc(i.num)}</b><span>${isFr(l) ? FRTAG + ' · ' : ''}ke ${esc(q.trip.head)} · ≈ ${kmh(q.v, l)} km/j</span></span><span class="side"><b>≈ ${fmt(Math.round(q.at) % 86400)}</b><span>${q.dt < 30 ? 'sedang lewat' : mins(q.dt)}</span></span></button>`; }).join('')}</div>`;
}
const viewers = (p) => `<a href="https://www.mapillary.com/app/?lat=${p[1].toFixed(6)}&lng=${p[0].toFixed(6)}&z=18" target="_blank" rel="noopener">Mapillary</a><a href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p[1].toFixed(6)},${p[0].toFixed(6)}" target="_blank" rel="noopener">Street View</a><a href="https://commons.wikimedia.org/wiki/Special:Nearby#/coord/${p[1].toFixed(5)},${p[0].toFixed(5)}" target="_blank" rel="noopener">Commons sekitar</a>`;
function jplPhoto(x) {
  const ph = x.ph;
  if (!ph) return `<div class="jph none"><div class="noph"><svg class="i"><use href="#i-cam"/></svg><b>Belum ada foto</b><span>Lihat kondisi lapangan di:</span></div><div class="vw">${x.mly ? `<a href="https://www.mapillary.com/app/?pKey=${esc(x.mly)}" target="_blank" rel="noopener">Foto Mapillary (tag OSM)</a>` : ''}${viewers(x.p)}</div></div>`;
  const [f, t, w, h, au, lic, lu, page, d, via] = ph;
  const near = via === 'osm' ? 'foto yang ditautkan di OSM' : via === 'geo1' ? `foto perlintasan ±${d} m dari titik` : `foto di sekitar titik (±${d} m) · mungkin tidak tepat di perlintasan`;
  return `<figure class="jph"><a href="${esc(page)}" target="_blank" rel="noopener"><img src="${esc(t)}" alt="${esc(f.replace(/\.[a-z]+$/i, ''))}" width="${w}" height="${h}" loading="lazy" decoding="async"></a>
    <figcaption>${esc(near)} · <a href="${esc(page)}" target="_blank" rel="noopener">${esc(au)}</a>, ${lu ? `<a href="${esc(lu)}" target="_blank" rel="noopener">${esc(lic)}</a>` : esc(lic)} · Wikimedia Commons<span class="vw">${viewers(x.p)}</span></figcaption></figure>`;
}
function jplCardHtml(i, liveOnly) {
  const x = jrow(i), [cl, color] = JCAT[x.cat] || JCAT.unk, gs = GSEP.has(x.cat);
  const live = gs ? '' : `<div class="kv"><span>Kereta berikutnya lewat</span><b>perkiraan dari jadwal</b></div>${jplNext(x)}`;
  if (liveOnly) return live;
  const yn = (v, no) => (v ? 'Ada' : no ? 'Tidak ada' : 'Belum terdata');
  const sa = x.a && stOf(x.a), sb = x.b && stOf(x.b);
  const lines = x.a ? E.allLines().filter((l) => (JPL.lines[l.id] && (l.stations.concat(...(l.branches || [])).includes(x.a) && l.stations.concat(...(l.branches || [])).includes(x.b) || (l.pairs || []).includes(x.a + '>' + x.b) || (l.pairs || []).includes(x.b + '>' + x.a)))) : [];
  const cf = CONF[x.conf] || CONF[1];
  const sub = gs ? 'bukan perlintasan sebidang · terdeteksi dari geometri OSM' : x.cat === 'jaga' ? 'menurut tag OSM' : x.cat === 'unk' ? 'palang/lampu/penjaga belum ada di OSM' : '';
  return `<div id="tcard" class="tcard jcard" style="--c:${color}" role="dialog" aria-label="${esc(jtitle(x))}">
    <div class="th"><span class="jic" style="background:${color}">${x.cat === 'fly' ? '▲' : x.cat === 'under' ? '▼' : '×'}</span><div class="tt2"><b>${esc(jtitle(x))}</b><span>${esc(cl)}${sub ? ' · ' + esc(sub) : ''}</span></div><button type="button" class="x" data-act="card-close" aria-label="Tutup"><svg class="i"><use href="#i-x"/></svg></button></div>
    ${jplPhoto(x)}
    <div class="dest"><span>Jalan</span><b>${esc(jroad(x))}</b>${x.road && x.hw ? `<small>${esc(HW[x.hw] || x.hw)}</small>` : ''}</div>
    ${gs ? '' : `<div class="jgrid"><div><span>Palang</span><b>${esc(x.barrier ? BARRIER[x.barrier] || x.barrier : x.cat === 'tdk' || x.cat === 'sinyal' ? 'Tidak ada' : 'Belum terdata')}</b></div><div><span>Lampu</span><b>${yn(x.light, x.noLight || x.cat === 'tdk')}</b></div><div class="jbel"><span>Bel</span><b>${yn(x.bell, x.noBell || x.cat === 'tdk')}</b></div><div><span>Penjaga</span><b>${x.sup ? 'Ada (tag OSM)' : x.cat === 'tdk' || x.cat === 'sinyal' || x.cat === 'liar' ? 'Tidak dijaga' : x.cat === 'oto' ? 'Otomatis' : 'Belum terdata'}</b></div></div>`}
    <div class="jgrid g2"><div><span>Daop</span><b>${x.daop ? esc(x.daop) + (x.dInf ? '<em> perkiraan</em>' : '') : '—'}</b></div><div><span>KM</span><b>${x.km ? (x.src.includes('wp') ? '± ' : '') + esc(x.km) + (x.src.includes('wp') ? '<em> perkiraan</em>' : '') : '—'}</b></div><div><span>Jalur rel</span><b>${x.tracks ? x.tracks + ' jalur' : '—'}</b></div><div class="jno"><span>Nomor JPL</span><b>${x.ref ? esc(x.ref) + '<em> tag OSM</em>' : 'Belum ada di data terbuka'}</b></div></div>
    ${sa && sb ? `<div class="kv"><span>Antara</span><b>${esc(sa.name)} – ${esc(sb.name)}</b></div><div class="kv jpos"><span>Posisi</span><b>± ${(x.dA / 1000).toFixed(1).replace('.', ',')} km dari ${esc(sa.name)}</b></div>` : '<div class="kv"><span>Jalur</span><b>Di luar jalur berjadwal Pantau Kereta</b></div>'}
    ${lines.length ? `<div class="jlines">${lines.slice(0, 8).map((l) => lb(l)).join('')}${lines.length > 8 ? `<span class="more">+${lines.length - 8}</span>` : ''}</div>` : ''}
    ${gs ? '' : `<div id="jlive">${live}</div>`}
    <div class="kv small jconf"><span>Kelengkapan data</span><b class="cf c${x.conf}" title="${esc(cf[1])}">${cf[0]} · ${esc(cf[1])}</b></div>
    <div class="tags"><span class="badge">Sumber: OpenStreetMap (ODbL)${x.src.includes('wp') ? ' · KM dari km stasiun Wikipedia' : ''}</span>${gs ? '' : '<span class="badge">Waktu lewat: perkiraan, bukan GPS</span>'}</div>
    <div class="kv small jco"><span>${x.p[1].toFixed(5)}, ${x.p[0].toFixed(5)}</span><b><a href="https://www.openstreetmap.org/${gs ? 'way' : 'node'}/${x.osm}" target="_blank" rel="noopener">Lihat / perbaiki di OSM</a></b></div></div>`;
}
function showJplCard(i) {
  S.card = null; S.jcard = i;
  placeCard(jrow(i).p, jplCardHtml(i));
}
function jplStatsHtml(lineId) {
  if (!JPL) return '';
  const st = lineId ? JPL.lines[lineId] : { ...JPL.stats, all: JPL.x.length };
  if (!st) return '';
  const bars = Object.keys(JCAT).filter((k) => st[k]).map((k) => `<div class="jst"><i style="background:${JCAT[k][1]}"></i><span>${JCAT[k][0]}</span><b>${st[k].toLocaleString('id-ID')}</b></div>`).join('');
  const lc = st.all - (st.fly || 0) - (st.under || 0);
  return `<div class="jstats"><div class="jstot"><b>${lc.toLocaleString('id-ID')}</b> perlintasan sebidang${st.fly || st.under ? ` + ${((st.fly || 0) + (st.under || 0)).toLocaleString('id-ID')} flyover/underpass` : ''}${lineId ? ' di rute ini' : ' di Jawa'} (OpenStreetMap)</div>${bars}</div>`;
}

/* ---------- station photos & extras (Wikidata P18 / Commons, Daop & km from id.wikipedia) ---------- */
let SX = null, sxLoading = null;
function loadSX() { if (SX) return Promise.resolve(SX); return (sxLoading ||= getJSON(`${BASE}/data/stations_x.json`).then((d) => { SX = d.s; return SX; }).catch((e) => { sxLoading = null; throw e; })); }
function stPhoto(id, cls = '') {
  const x = SX?.[id];
  if (!SX) return `<div class="sph ${cls} loading" data-sph="${esc(id)}"></div>`;
  if (!x?.img) return `<div class="sph ${cls} none"><svg class="i"><use href="#i-cam"/></svg><span>Belum ada foto stasiun di Wikimedia Commons</span></div>`;
  const m = x.img;
  return `<figure class="sph ${cls}"><a href="${esc(m.p)}" target="_blank" rel="noopener"><img src="${esc(m.t)}" alt="Stasiun ${esc(stOf(id)?.name || id)}" width="${m.w}" height="${m.h}" loading="lazy" decoding="async"></a><figcaption>Foto <a href="${esc(m.p)}" target="_blank" rel="noopener">${esc(m.a)}</a>, ${m.lu ? `<a href="${esc(m.lu)}" target="_blank" rel="noopener">${esc(m.l)}</a>` : esc(m.l)} · Wikimedia Commons</figcaption></figure>`;
}
function stFacts(id) {
  const x = SX?.[id]; if (!x) return '';
  const km = (x.km || [])[0];
  const f = [x.daop && `<span><b>${esc(x.daop)}</b></span>`, km && `<span>km <b>${Math.floor(km[0])}+${String(Math.round((km[0] % 1) * 1000)).padStart(3, '0')}</b>${km[1]?.length ? ' lintas ' + esc(km[1][0]) + '–' + esc(km[1][km[1].length - 1]) : ''}</span>`, x.wp && `<a href="https://id.wikipedia.org/wiki/${encodeURIComponent(x.wp.replace(/ /g, '_'))}" target="_blank" rel="noopener">Wikipedia</a>`].filter(Boolean);
  return f.length ? `<div class="sfacts">${f.join('')}</div>` : '';
}
function stationPop(id) {
  const s = stOf(id); if (!s) return;
  const html = () => `<div id="scard" class="tcard scard" role="dialog" aria-label="Stasiun ${esc(s.name)}"><div class="th"><div class="tt2"><b>${esc(s.name)}</b><span>${esc(s.id)} · ${esc(sysName(s))}</span></div><button type="button" class="x" data-act="card-close" aria-label="Tutup"><svg class="i"><use href="#i-x"/></svg></button></div>${stPhoto(id, 'pop')}${stFacts(id)}</div>`;
  S.card = null; S.jcard = null; S.scard = id;
  cardPop.options.anchor = 'bottom';
  cardPop.setLngLat([s.lng, s.lat]).setHTML(html()).addTo(map); hoverPop.remove();
  if (!SX) loadSX().then(() => { if (S.scard === id) cardPop.setHTML(html()); }).catch(() => {});
}

function ossCard() {
  return `<section class="oss-card" aria-label="Proyek Open Source Pantau Kereta">
    <div class="oss-head"><span class="oss-ic" aria-hidden="true"><svg class="i"><use href="#i-gh"/></svg></span><div><b>Proyek Open Source · Terbuka untuk Kontribusi</b><span>Lisensi MIT · Siapa saja boleh berkontribusi</span></div></div>
    <p>Pantau Kereta dibangun terbuka untuk publik. Siapa saja boleh ikut memperbaiki jadwal, geometri rel, livery 3D, anti-cheat GPS, UI/UX, atau melaporkan bug &amp; ide baru.</p>
    <div class="oss-acts"><a class="oss-pri" href="${REPO_URL}" target="_blank" rel="noopener"><svg class="i"><use href="#i-gh"/></svg>Repositori GitHub</a><a href="${REPO_URL}/blob/main/CONTRIBUTING.md" target="_blank" rel="noopener">Panduan Kontribusi</a><a href="${REPO_URL}/issues" target="_blank" rel="noopener">Lapor Bug / Ide</a></div>
  </section>`;
}

let prevLiveCount = 0;
function updateLiveUi(notify = false) {
  const n = S.at ? 0 : liveCount();
  const pill = $('#live-pill');
  const cnt = $('#live-pill-count');
  const sub = $('#live-pill-sub');
  if (pill && cnt && sub) {
    pill.dataset.active = n > 0 ? '1' : '0';
    cnt.textContent = n > 0 ? `${n} Kereta Live GPS` : '0 Live GPS';
    sub.textContent = n > 0 ? 'Ketuk untuk lihat' : 'Bantu lapor posisi';
    pill.setAttribute('aria-label', n > 0 ? `${n} kereta aktif dengan posisi live GPS, ketuk untuk melihat` : 'Belum ada kereta live GPS, ketuk untuk mulai melapor');
  }
  const badge = $('#live-badge');
  if (badge) {
    badge.textContent = navigator.onLine === false
      ? 'Offline · pakai jadwal'
      : n > 0 ? `● ${n} kereta Live GPS aktif` : '0 Live GPS · jadwal resmi';
  }
  if (notify && n > prevLiveCount && !sharing()) {
    toast(`● Live GPS aktif di ${n} kereta`);
  }
  prevLiveCount = n;
}

function openLiveTrainsSheet() {
  if (!E) return;
  const c = clock();
  const active = liveList().filter((x) => x.confirmed);
  if (!active.length) return ride();
  const items = [];
  for (const x of active) {
    const f = E.find(x.id, c, x.date);
    if (!f) continue;
    const s = E.state(f.trip, f.t);
    items.push({ trip: f.trip, s, live: x });
  }
  if (items.length === 1) {
    const it = items[0];
    open('train', it.trip.id, { date: it.trip.date });
    if (it.s) topView(it.trip.id, it.trip.date);
    return;
  }
  const listHtml = items.length
    ? `<div class="list">${items.map((it) => trainRow(it.trip, it.s || { kind: 'dwell', at: 0, progress: 0 })).join('')}</div>`
    : `<p class="hint">Semua kereta live GPS hari ini sudah menyelesaikan perjalanan.</p>`;
  modal(
    `Kereta Live GPS aktif (${items.length})`,
    `<p>Posisi kereta berikut dikalibrasi langsung dari GPS penumpang di dalam kereta (dilindungi verifikasi gerak &amp; anti-cheat).</p>${listHtml}<div class="acts" style="margin-top:8px"><button type="button" class="btn primary wide" data-act="ride"><svg class="i"><use href="#i-live"/></svg>Saya juga naik kereta (Lapor Live GPS)</button></div>`,
  );
}

/* ---------- views ---------- */
function homeView() {
  const c = clock(); lastRunning = E.running(c);
  const mine = lastRunning.filter((r) => lineOn(lineOf(r.trip.line)));
  const hour = Math.floor(c.sec / 3600);
  const greet = hour < 4 ? 'Dini hari' : hour < 11 ? 'Pagi' : hour < 15 ? 'Siang' : hour < 19 ? 'Sore' : 'Malam';
  const nLive = S.at ? 0 : liveCount();
  let h = `<section class="hero"><p class="hi">${greet} · Pantau Kereta</p><p class="count"><b>${mine.length}</b><span>kereta berjalan<br><i id="tick-now">${fmt(c.sec)}</i> WIB${S.at ? ' · simulasi' : ''}</span></p>
    <div class="hero-pills"><button type="button" class="hpill${nLive ? ' on' : ''}" data-act="live-pill"><i></i>${nLive ? `${nLive} kereta Live GPS` : '0 Live GPS · Bantu lapor'}</button><button type="button" class="hpill" data-act="surprise">Lihat kereta 3D</button></div></section>`;
  h += `<div class="tiles">
    <button type="button" class="tile t1" data-act="ride"><span class="tic"><svg class="i"><use href="#i-live"/></svg></span><b>Lapor Live GPS</b><span>1 penumpang cukup, anti-cheat</span></button>
    <button type="button" class="tile t2" data-act="locate"><span class="tic"><svg class="i"><use href="#i-locate"/></svg></span><b>Stasiun dekatku</b><span>Jadwal paling dekat</span></button>
    <button type="button" class="tile t3" data-tab="rute"><span class="tic"><svg class="i"><use href="#i-route"/></svg></span><b>Cari rute</b><span>Dari mana ke mana</span></button>
    <button type="button" class="tile t4" data-tab="jalur"><span class="tic"><svg class="i"><use href="#i-train"/></svg></span><b>Cari kereta</b><span>Nama atau nomor KA</span></button></div>`;
  if (!mine.length) {
    const nx = E.nextService(c);
    h += `<p class="hint"><b>Tidak ada kereta pilihanmu yang sedang jalan.</b> ${nx && lineOn(lineOf(nx.trip.line)) ? `Berikutnya ${esc(trainName(nx.trip))} pukul ${fmt(nx.trip.start)} dari ${esc(stOf(nx.trip.sids[0]).name)}.` : 'Ubah pilihan jenis kereta di atas peta.'}</p>`;
  }
  const lv = lastRunning.filter((r) => !S.at && liveOf(r.trip.date, r.trip.id)?.confirmed);
  if (lv.length) h += `<div class="sech"><h2>Live GPS penumpang (${lv.length})</h2><span>terverifikasi</span></div><div class="list">${lv.slice(0, 6).map((r) => trainRow(r.trip, r.s)).join('')}</div>`;
  h += favCard(c);
  const rep = latestReports(3);
  if (rep) h += `<div class="sech"><h2>Laporan penumpang</h2><button type="button" data-tab="lapor">Semua</button></div><div class="list">${rep}</div>`;
  if (S.recent.length) h += `<div class="sech"><h2>Terakhir dibuka</h2></div><div class="list">${S.recent.slice(0, 3).map((r) => recentRow(r)).join('')}</div>`;
  const runningNow = mine.map((r) => ({ r, nt: nextTime(r.trip, r.s) })).filter((x) => x.nt >= c.sec + (x.r.trip.date === c.date ? 0 : 86400) - 45).sort((a, b) => a.nt - b.nt).slice(0, 14).map((x) => x.r);
  if (runningNow.length) h += `<div class="sech"><h2>Sedang berjalan</h2><span>henti terdekat dulu</span></div><div class="list">${runningNow.map((r) => trainRow(r.trip, r.s)).join('')}</div>`;
  if (S.kaiState === 'loading') h += `<p class="hint">Memuat jadwal KA jarak jauh…</p>`;
  if (S.kaiState === 'fail') h += `<p class="hint">Jadwal KA jarak jauh belum bisa dimuat. KRL, MRT, LRT, dan Bandara tetap tampil.</p>`;
  h += ossCard();
  return h;
}

/* ---------- verified anti-cheat live GPS calibration ---------- */
function liveDelay(t) {
  const l = !S.at && liveOf(t.date, t.id);
  return l && l.confirmed ? l.delay : 0;
}
function liveTag(t) {
  const l = !S.at && liveOf(t.date, t.id);
  return l && l.confirmed ? `<em class="livetag${l.delay >= 120 ? ' late' : ''}">● ${esc(delayText(l.delay))}</em> ` : '';
}
function liveBadge(trip) {
  const l = !S.at && liveOf(trip.date, trip.id);
  if (!l) return `<div class="livebox"><svg class="i"><use href="#i-clock"/></svg><div><b>Posisi sesuai jadwal</b><span>belum ada laporan live GPS penumpang</span></div></div>`;
  const ageSec = Math.round(l.age + (Date.now() - l.got) / 1000);
  const s = sharing();
  const isMine = s?.id === trip.id && s?.date === trip.date;
  const flagBtn = !IS_STATIC && l.confirmed && l.riders === 1 && !isMine
    ? `<button type="button" class="flag-link" data-act="flag-live" data-id="${esc(trip.id)}" data-date="${trip.date}">Posisi terasa meleset? Laporkan (anti-cheat)</button>`
    : '';
  return `<div class="livebox on"><span class="pulse"></span><div><b>Live GPS · ${esc(delayText(l.delay))}</b><span>${l.riders} pelapor · diperbarui ${esc(ageText(ageSec))}${l.local ? ' (lokal)' : ' · tampil ke semua'}</span></div></div>${flagBtn}`;
}
function shareButton(trip) {
  if (!LIVE_ENABLED || trip.est || isFr(lineOf(trip.line))) return '';
  const s = sharing();
  const on = s?.id === trip.id && s?.date === trip.date;
  if (on) {
    const pct = Math.min(100, Math.round(((s.progressM || 0) / MIN_FORWARD_M) * 100));
    if (!s.verified) {
      return `<div class="vbox"><div class="vh"><span class="pulse ${s.status}"></span><b>Verifikasi posisi di kereta</b><span>${s.progressM || 0}/${MIN_FORWARD_M} m</span></div><div class="vprog"><i style="width:${pct}%"></i></div><p>${esc(s.message)}</p><button type="button" class="btn small wide" data-act="share-retract">Batalkan verifikasi</button></div>`;
    }
    return `<div class="vbox ok"><div class="vh"><span class="pulse"></span><b>Live GPS aktif untuk semua pengguna</b></div><p>${esc(s.message)}</p><div class="acts grid"><button type="button" class="btn small primary" data-act="share-stop">Selesai (simpan)</button><button type="button" class="btn small danger-soft" data-act="share-retract">Batalkan laporan</button></div></div>`;
  }
  return `<div class="vwrap"><button type="button" class="btn wide live" data-act="share-start" data-id="${esc(trip.id)}" data-date="${trip.date}"><svg class="i"><use href="#i-live"/></svg>Saya di kereta ini (Live GPS)</button><span class="vnote">Cukup 1 penumpang terverifikasi (gerak maju ≥ ${MIN_FORWARD_M} m searah rel + cek kecepatan fisik &amp; anti-cheat GPS) — langsung tampil ke semua pengguna.</span></div>`;
}
function drawShareBar() {
  const el = $('#sharebar'), s = sharing();
  el.hidden = !s; app.toggleAttribute('data-sharing', !!s);
  if (!s) return;
  const pct = Math.min(100, Math.round(((s.progressM || 0) / MIN_FORWARD_M) * 100));
  const prog = !s.verified ? `<div class="vprog"><i style="width:${pct}%"></i></div>` : '';
  const btns = s.verified
    ? `<button type="button" class="sb-done" data-act="share-stop">Selesai</button><button type="button" data-act="share-retract">Batal</button>`
    : `<button type="button" data-act="share-retract">Batal</button>`;
  el.innerHTML = `<span class="pulse ${s.status}"></span><div class="sb-info"><b>${esc(s.label)}</b><span>${esc(s.message)}</span>${prog}</div><div class="sb-acts">${btns}</div>`;
}
function modal(title, body) {
  const el = $('#about');
  el.innerHTML = `<div class="in"><div class="top"><h2>${title}</h2><button type="button" class="round" data-act="about-close" aria-label="Tutup"><svg class="i"><use href="#i-x"/></svg></button></div>${body}</div>`;
  el.hidden = false;
}
function beginShare(id, date) {
  const f = E.find(id, clock(), date); if (!f) return;
  const err = startShare(id, f.trip.date, `${trainInfo(f.trip).short} → ${f.trip.head}`);
  $('#about').hidden = true;
  if (err) return toast(err);
  if (S.at) { S.at = null; S.simJ = null; }
  if (gpsState === 'locked' || gpsState === 'compass') { stopCompassListener(); setGpsState('unlocked'); }
  setTrainFollow(false);
  closeCard(); open('train', id, { date: f.trip.date }); sheetTo('peek'); drawShareBar();
}
/** "I'm on a train": match GPS fix against active trains within 120 m of track before starting 2-point motion verification. */
function ride() {
  if (!navigator.geolocation) return toast('Perangkat ini tidak mendukung GPS');
  const intro = `<p>Cukup <b>1 penumpang terverifikasi</b> (≤ 120 m dari rel &amp; melaju ≥ ${MIN_FORWARD_M} m searah rute), posisi live kereta langsung tampil ke <b>seluruh pengguna</b>. Koordinatmu tidak disimpan — hanya selisih waktunya yang aktif hingga 3 jam.</p>`;
  modal('Lapor Live GPS kereta', `${intro}<div class="finding"><span class="pulse"></span>Mencari kereta di sekitar rel…</div>`);
  startGpsWatch({ lock: false, silent: true });
  navigator.geolocation.getCurrentPosition((pos) => {
    if ($('#about').hidden) return;
    const p = [pos.coords.longitude, pos.coords.latitude];
    applyGpsFix(pos);
    const c = jakartaClock(), found = [];
    for (const a of E.active(c)) {
      const l = lineOf(a.trip.line); if (!l || isFr(l) || a.trip.est) continue;
      const m = matchTrip(E, a.trip, c.sec + a.off, p);
      if (m && m.dist <= 120 && m.delay >= -480 && m.delay <= 7200) found.push({ trip: a.trip, l, m, score: Math.abs(m.delay) + m.dist * 2 });
    }
    found.sort((a, b) => a.score - b.score);
    modal('Pilih kereta yang kamu naiki', found.length
      ? `${intro}<div class="list">${found.slice(0, 6).map(({ trip, l, m }) => `<button type="button" class="row" data-act="share-start" data-id="${esc(trip.id)}" data-date="${trip.date}">${lb(l)}<span class="main"><b>ke ${esc(trip.head)}</b><span>${esc(trainInfo(trip).short)} · ${esc(trainInfo(trip).num)} · ${Math.round(m.dist)} m dari rel</span></span><svg class="i chev"><use href="#i-chev"/></svg></button>`).join('')}</div>`
      : `<div class="empty"><div class="art"><svg class="i"><use href="#i-train"/></svg></div><b>Posisimu belum berada di jalur kereta aktif</b>Lapor live GPS hanya bisa dimulai saat GPS berada ≤ 120 m dari rel dan kereta sedang melaju agar tetap akurat bagi semua pengguna.</div><button type="button" class="btn wide primary" data-act="ride">Cek GPS lagi</button>`);
  }, (e) => modal('Lokasi belum terbaca', `<p>${e.code === 1 ? 'Izin lokasi ditolak. Aktifkan izin lokasi di pengaturan browser untuk verifikasi posisi kereta.' : 'GPS belum dapat sinyal. Coba dekat jendela lalu ulangi.'}</p><button type="button" class="btn wide primary" data-act="ride">Coba lagi</button>`), { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 });
}
function surprise() {
  const pool = E.running(clock()).filter((r) => { const l = lineOf(r.trip.line); return l && lineOn(l) && r.s.kind === 'run'; });
  if (!pool.length) return toast('Belum ada kereta yang jalan sekarang');
  const r = pool[Math.floor(Math.random() * pool.length)];
  topView(r.trip.id, r.trip.date);
}
function nextTime(t, s) { if (s.kind === 'dwell') return t.dep[s.at]; const k = s.nextStop ?? s.next; return t.arr[k]; }
function favCard(c) {
  if (S.fav && stOf(S.fav)) {
    const s = stOf(S.fav), deps = E.departures(s.id, c, 5);
    return `<div class="sech"><h2>${esc(s.name)}</h2><button type="button" data-open="station:${esc(s.id)}">Papan lengkap</button></div>${deps.length ? `<div class="list board">${deps.map(depRow).join('')}</div>` : `<p class="hint">Tidak ada keberangkatan dalam 6 jam ke depan.</p>`}`;
  }
  return `<div class="sech"><h2>Papan stasiun</h2><button type="button" data-act="locate">Terdekat dariku</button></div>
    <div class="quick">${QUICK.filter(stOf).map((id) => `<button type="button" data-open="station:${id}"><span>${esc(stOf(id).name)}</span><code>${id}</code></button>`).join('')}</div>`;
}
function recentRow(r) {
  if (r.type === 'station' && stOf(r.id)) { const s = stOf(r.id); return `<button type="button" class="row" data-open="station:${esc(s.id)}">${dots(s)}<span class="main"><b>${esc(s.name)}</b><span>Stasiun</span></span><svg class="i chev"><use href="#i-chev"/></svg></button>`; }
  if (r.type === 'line' && lineOf(r.id)) { const l = lineOf(r.id); return `<button type="button" class="row" data-open="line:${esc(l.id)}">${lb(l)}<span class="main"><b>${esc(l.name)}</b><span>Jalur</span></span><svg class="i chev"><use href="#i-chev"/></svg></button>`; }
  return '';
}
function trainRow(t, s) {
  const l = lineOf(t.line), dl = liveDelay(t);
  const nx = s.kind === 'dwell' ? s.at : s.nextStop ?? s.next;
  const where = s.kind === 'dwell' ? `berhenti di ${stOf(t.sids[s.at]).name}` : `menuju ${stOf(t.sids[nx]).name}`;
  const tm = (s.kind === 'dwell' ? t.dep[nx] : t.arr[nx]) + dl;
  return `<button type="button" class="row dep" style="--line:${esc(l.color)}" data-open="train:${esc(t.id)}:${t.date}"><span class="when"><b>${fmt(tm)}</b><span class="${s.kind === 'dwell' ? 'soon' : ''}">${s.kind === 'dwell' ? 'berhenti' : 'tiba'}</span></span>${lb(l)}<span class="main"><b>${esc(t.head)}</b><span>${liveTag(t)}${isFr(l) ? FRTAG + ' · ' : ''}${esc(where)} · ${esc(trainInfo(t).num)}</span></span></button>`;
}
function depRow(d) {
  const t = d.trip, l = lineOf(t.line);
  const shifted = Math.abs(d.delay || 0) >= 60;
  const subWait = d.atStation ? '<span class="soon">Berhenti</span>' : `<span class="${d.wait < 300 ? 'soon' : ''}">${mins(d.wait)}</span>`;
  return `<button type="button" class="row dep" style="--line:${esc(l.color)}" data-open="train:${esc(t.id)}:${t.date}"><span class="when"><b>${fmt(d.dep)}</b>${shifted ? `<s class="orig">${fmt(d.schedDep)}</s>` : ''}${subWait}</span>${lb(l)}<span class="main"><b>${esc(t.head)}</b><span>${liveTag(t)}${isFr(l) ? FRTAG + ' · ' : ''}${esc(trainInfo(t).short)} · ${esc(trainInfo(t).num)}</span></span></button>`;
}
const tag = (l) => (l.sched === 'frequency' ? '<span class="badge est">Perkiraan</span>' : l.freqDays ? '<span class="badge real">Jadwal hari kerja</span><span class="badge est">Akhir pekan perkiraan</span>' : '<span class="badge real">Jadwal resmi</span>');

/** Today's trips of one line, plus overnight trains that left yesterday and are still running. */
function todayTrips(id) {
  const c = clock();
  const item = (trip, now) => {
    const vnow = now - liveDelay(trip);
    return { trip, st: vnow > trip.end ? 'done' : vnow >= trip.start ? 'run' : 'wait', now: vnow };
  };
  const prev = E.day(addDays(c.date, -1)).trips.filter((t) => t.line === id && t.end + liveDelay(t) >= c.sec + 86400).map((t) => item(t, c.sec + 86400));
  return prev.concat(E.day(c.date).trips.filter((t) => t.line === id).map((t) => item(t, c.sec)));
}
const ST_LABEL = { run: 'Jalan', wait: 'Nanti', done: 'Tiba' };
function tripRow({ trip, st, now }) {
  const num = trip.est ? 'Perkiraan' : trainInfo(trip).num;
  const sub = st === 'run' ? trainStatus(trip.id, trip.date) : st === 'wait' ? `Berangkat ${mins(trip.start - now)} lagi` : 'Perjalanan selesai';
  return `<button type="button" class="row trip ${st}" data-open="train:${esc(trip.id)}:${trip.date}"><span class="when"><b>${fmt(trip.start)}</b><span>${fmt(trip.end)}</span></span><span class="main"><b>${esc(stOf(trip.sids[0]).name)} → ${esc(shortHead(trip.head))}</b><span>${esc(num)} · ${sub}</span></span><span class="st">${ST_LABEL[st]}</span></button>`;
}

function linesView() {
  const c = clock();
  const stat = new Map();
  const add = (t, now) => {
    const vnow = now - liveDelay(t);
    const x = stat.get(t.line) || { run: 0, total: 0, next: null };
    x.total++;
    if (vnow >= t.start && vnow <= t.end) x.run++; else if (vnow < t.start && (x.next == null || t.start < x.next)) x.next = t.start;
    stat.set(t.line, x);
  };
  for (const t of E.day(c.date).trips) add(t, c.sec);
  for (const t of E.day(addDays(c.date, -1)).trips) if (t.end + liveDelay(t) >= c.sec + 86400) add(t, c.sec + 86400);
  let h = `<div class="daybar"><b>Jadwal hari ini, ${dateNice(c.date)}</b><div class="seg mini" role="tablist"><button type="button" role="tab" data-act="run-all" aria-selected="${!S.onlyRun}">Semua</button><button type="button" role="tab" data-act="run-only" aria-selected="${S.onlyRun}">Sedang jalan</button></div></div>`;
  let any = false;
  const q = S.q.trim();
  const lv = !q && !S.at ? lastRunning.filter((r) => liveOf(r.trip.date, r.trip.id)?.confirmed) : [];
  if (lv.length) {
    any = true;
    h += `<div class="sech"><h2>● Aktif Live GPS (${lv.length})</h2><span>dari penumpang</span></div><div class="list">${lv.map((r) => trainRow(r.trip, r.s)).join('')}</div>`;
  }
  if (/\d/.test(q)) {
    const qn = nrm(q).replace(/^(ka|mrt|lrt|sky) /, '').replace(/ /g, '');
    const hits = E.day(c.date).trips.filter((t) => !t.est && nrm(shortId(t.id)).replace(/ /g, '').startsWith(qn)).slice(0, 20);
    if (hits.length) { any = true; h += `<div class="sech"><h2>Nomor kereta</h2></div><div class="list">${hits.map((t) => { const vnow = c.sec - liveDelay(t); return tripRow({ trip: t, st: vnow > t.end ? 'done' : vnow >= t.start ? 'run' : 'wait', now: vnow }); }).join('')}</div>`; }
  }
  // searching looks through every type, so a name is found even if its type is not selected
  for (const k of ['kjj', 'lokal', 'krl', 'mrt', 'lrt', 'bandara', 'whoosh', 'barang']) {
    if (!q && !modeOn(S.modes, k)) continue;
    const ls = E.allLines().filter((l) => modeOf(l) === k && stat.has(l.id) && (k !== 'barang' || S.fcats.includes(l.cat))
      && (!S.onlyRun || stat.get(l.id).run) && (!q || matches(`${l.name} ${l.short} ${stOf(l.stations[0]).name} ${stOf(l.stations.at(-1)).name}`, q)))
      .sort((a, b) => a.name.localeCompare(b.name));
    if (!ls.length) continue;
    any = true;
    const m = MODES.find((x) => x.k === k);
    h += `<div class="sech"><h2>${esc(m.long)}</h2><span>${ls.length} nama</span></div><div class="list">${ls.map((l) => {
      const x = stat.get(l.id);
      const side = x.run ? `<b class="on">${x.run} jalan</b>` : x.next != null ? `<b>${fmt(x.next)}</b>` : '<b class="off">Selesai</b>';
      return `<button type="button" class="row" data-open="line:${esc(l.id)}">${lb(l)}<span class="main"><b>${esc(l.name)}</b><span>${esc(stOf(l.stations[0]).name)} – ${esc(stOf(l.stations.at(-1)).name)}</span></span><span class="side">${side}<span>${x.total} hari ini</span></span></button>`;
    }).join('')}</div>`;
  }
  if (S.kaiState === 'loading') h += `<p class="hint">Memuat jadwal KA jarak jauh…</p>`;
  if (!any && S.kaiState !== 'loading') h += `<div class="empty"><b>Tidak ada kereta yang cocok</b>${S.onlyRun ? 'Coba pilih "Semua" atau ubah jenis kereta.' : 'Coba nama lain, misalnya Argo Bromo Anggrek, Taksaka, atau Bogor.'}</div>`;
  return h;
}

function stationsView() {
  // searching looks through every station; otherwise only those served by the picked train types
  const list = NET.stations.filter((s) => (S.q ? matches(s.name + ' ' + s.id, S.q) : !S.modes.length || stationOn(s))).sort((a, b) => a.name.localeCompare(b.name));
  const urban = (s) => s.sys.some((x) => x !== 'kai' && x !== 'regional');
  const groups = [['Stasiun perkotaan & bandara', list.filter(urban)], ['Stasiun KA jarak jauh & lokal', list.filter((s) => !urban(s))]];
  let h = '';
  for (const [t, arr] of groups) {
    if (!arr.length) continue;
    h += `<div class="sech"><h2>${t}</h2><span>${arr.length}</span></div><div class="list">${arr.slice(0, 400).map((s) => `<button type="button" class="row" data-open="station:${esc(s.id)}">${dots(s)}<span class="main"><b>${esc(s.name)}</b><span>${/^[A-Z]{2,5}$/.test(s.id) ? `${esc(s.id)} · ` : ''}${esc(sysName(s))}</span></span><svg class="i chev"><use href="#i-chev"/></svg></button>`).join('')}</div>`;
  }
  return h || `<div class="empty"><b>Stasiun tidak ditemukan</b>Coba cari namanya, misalnya Manggarai atau Gambir.</div>`;
}

function srcNote(l) { const k = srcOf(l); return `<div class="note${k === 'freq' ? ' est' : ''}">${SRC[k](l)} Posisi di peta dihitung dari jadwal di atas rel OpenStreetMap. Keterlambatan hanya terlihat bila ada penumpang yang membagikan GPS.</div>`; }

function datePicker(date) {
  const c = clock();
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(c.date, i));
  return `<div class="dpick"><div class="chips">${days.map((d, i) => `<button type="button" class="chip" data-ttdate="${d}" aria-pressed="${d === date}">${i === 0 ? 'Hari ini' : i === 1 ? 'Besok' : dateNice(d)}</button>`).join('')}</div>
    <div class="drow"><label class="dfield"><span>Tanggal</span><input type="date" data-ttdate-input value="${date}"></label><span class="badge ${dayType(date, NET.holidays) === 'weekend' ? 'est' : 'real'}">${dayLabel(date)}</span></div></div>`;
}

function lineDetail(id) {
  const l = lineOf(id); if (!l) return notFound(S.kaiState === 'loading' ? 'Memuat jalur…' : 'Jalur ini tidak ada di data');
  const c = clock(); const date = S.ttDate || c.date; const span = E.lineSpan(l.id, date);
  const run = lastRunning.filter((r) => r.trip.line === l.id);
  const sys = NET.systems.find((s) => s.id === l.sys);
  let h = `<div class="dhead">${lb(l)}<div class="t"><b>${esc(l.name)}</b><span>${esc(sys?.name || '')} · ${esc(sys?.operator || '')}</span></div></div>`;
  h += `<div class="facts"><div class="fact"><span>Jalan sekarang</span><b>${run.length}</b></div><div class="fact"><span>Perjalanan</span><b>${span ? span.count : '–'}</b></div><div class="fact"><span>Pertama–terakhir</span><b>${span ? fmt(span.first) + '–' + fmt(span.last) : '–'}</b></div></div>`;
  h += `<div class="acts"><button type="button" class="btn small" data-act="fit"><svg class="i"><use href="#i-pin"/></svg>Lihat di peta</button><button type="button" class="btn small" data-act="share"><svg class="i"><use href="#i-share"/></svg>Bagikan</button>${tag(l)}${l.fak ? '<span class="badge est">Fakultatif: tidak setiap hari</span>' : ''}</div>`;
  const today = todayTrips(l.id);
  const live = today.filter((x) => x.st !== 'done');
  const list = S.allTrips || today.length <= 12 ? today : (live.length ? live : today).slice(0, 10);
  h += `<div class="sech"><h2>Perjalanan hari ini</h2><span>${dateNice(c.date)}</span></div>`;
  h += today.length ? `<div class="list">${list.map(tripRow).join('')}</div>` : '<p class="hint">Tidak ada perjalanan hari ini.</p>';
  if (today.length > 12) h += `<button type="button" class="btn small" data-act="all-trips">${S.allTrips ? 'Ringkas' : `Tampilkan semua ${today.length} perjalanan`}</button>`;
  h += `<div class="sech"><h2>Susunan rangkaian</h2></div>${formationHtml(stockKey(l), { women: womenCars(l) })}`;
  if (JPL?.lines[l.id]) h += `<div class="sech"><h2>Perlintasan sebidang</h2><span>OpenStreetMap</span></div>` + jplStatsHtml(l.id);
  else if (!JPL && E.allLines().length > 20) h += `<button type="button" class="btn small jbtn" data-act="jpl-on"><svg class="i"><use href="#i-jpl"/></svg>Lihat perlintasan sebidang di jalur ini</button>`;
  h += lineGridHtml(l, date);
  [l.stations, ...(l.branches || [])].forEach((p, i) => {
    h += `<div class="sech"><h2>${i ? 'Cabang' : 'Stasiun'}</h2><span>${esc(stOf(p[0]).name)} – ${esc(stOf(p[p.length - 1]).name)}</span></div><div class="stops" style="--c:${esc(l.color)}">${p.map((sid) => { const s = stOf(sid); const other = s.lines.filter((x) => x !== l.id); return `<button type="button" class="stop" data-open="station:${esc(sid)}"><span class="nm">${esc(s.name)}${other.length ? dots({ lines: other }) : ''}</span></button>`; }).join('')}</div>`;
  });
  return h + srcNote(l);
}
function lineGridHtml(l, date) {
  const g = E.lineGrid(l.id, date, S.ttDir);
  const other = E.lineGrid(l.id, date, 1 - S.ttDir).trips.length;
  const a = stOf(l.stations[0]).name, b = stOf(l.stations.at(-1)).name;
  const c = clock();
  const hours = [...new Set(g.trips.map((t) => Math.floor(t.start / 3600)))].sort((x, y) => x - y);
  const many = g.trips.length > 24;
  let hour = S.ttHour;
  if (hour == null || !hours.includes(hour)) { const want = Math.floor((date === c.date ? c.sec : 5 * 3600) / 3600); hour = hours.find((x) => x >= want) ?? hours.at(-1); }
  const cols = g.trips.map((t, i) => [t, i]).filter(([t]) => !many || (t.start >= hour * 3600 && t.start < (hour + 2) * 3600));
  let h = `<div class="sech" id="tt"><h2>Tabel jadwal</h2><span>${g.trips.length + other} perjalanan · ${dayLabel(date)}</span></div>${datePicker(date)}`;
  h += `<div class="seg mini" role="tablist" aria-label="Arah"><button type="button" role="tab" data-ttdir="0" aria-selected="${S.ttDir === 0}">ke ${esc(b)}</button><button type="button" role="tab" data-ttdir="1" aria-selected="${S.ttDir === 1}">ke ${esc(a)}</button></div>`;
  if (many) h += `<div class="chips" aria-label="Jam berangkat">${hours.map((x) => `<button type="button" class="chip" data-tthour="${x}" aria-pressed="${x === hour}">${String(x % 24).padStart(2, '0')}.00${x >= 24 ? '+' : ''}</button>`).join('')}</div>`;
  if (!cols.length) return h + `<div class="empty">Tidak ada perjalanan ke arah ini pada tanggal ini.</div>`;
  h += `<div class="ttwrap"><table class="tt"><thead><tr><th class="st">Stasiun</th>${cols.map(([t]) => `<th><button type="button" data-open="train:${esc(t.id)}:${t.date}" title="${esc(trainName(t))}">${esc(t.est ? '~' : shortId(t.id))}</button></th>`).join('')}</tr></thead><tbody>`;
  for (const r of g.rows) {
    if (!cols.some(([, i]) => r.cells[i] !== undefined)) continue;
    h += `<tr><th class="st"><button type="button" data-open="station:${esc(r.sid)}">${esc(stOf(r.sid).name)}</button></th>${cols.map(([t, i]) => { const v = r.cells[i]; return `<td${t.est ? ' class="e"' : ''}>${v === undefined ? '' : v === -1 ? '<span class="pass">|</span>' : fmt(v)}</td>`; }).join('')}</tr>`;
  }
  h += `</tbody></table></div><span class="credit">${many ? 'Menampilkan keberangkatan 2 jam mulai jam terpilih. ' : ''}${g.trips.some((t) => t.est) ? '~ = perkiraan. ' : ''}${isKA(l) || l.id === 'ka-bst' ? '| = lewat tanpa berhenti. ' : ''}Waktu = berangkat. Nomor peron belum tersedia di data terbuka.</span>`;
  return h;
}

function stationDetail(id) {
  const s = stOf(id); if (!s) return notFound('Stasiun ini tidak ada di data');
  if (S.detail.full) return stationFull(s);
  const c = clock(); const deps = E.departures(id, c, 80, 12 * 3600);
  const ls = s.lines.map(lineOf).filter(Boolean);
  const filt = S.detail.line && ls.some((l) => l.id === S.detail.line) ? S.detail.line : null;
  const shown = deps.filter((d) => !filt || d.trip.line === filt).slice(0, 24);
  let h = `<div class="sign"><b>${esc(s.name)}</b><span>${/^[A-Z]{2,5}$/.test(s.id) ? `<code>${esc(s.id)}</code>` : ''}${esc(sysName(s))}</span><i>${ls.slice(0, 6).map((l) => `<em style="background:${esc(l.color)}"></em>`).join('')}</i></div>`;
  if (!SX) loadSX().then(() => { if (S.detail?.type === 'station' && S.detail.id === id) render(true); }).catch(() => {});
  h += `<div class="acts"><button type="button" class="btn small" data-act="fav"><svg class="i"><use href="#i-star"/></svg>${S.fav === id ? 'Stasiunku ✓' : 'Jadikan stasiunku'}</button><button type="button" class="btn small" data-act="plan-from"><svg class="i"><use href="#i-route"/></svg>Rute dari sini</button><button type="button" class="btn small" data-act="plan-to">Rute ke sini</button><button type="button" class="btn small" data-act="fit"><svg class="i"><use href="#i-pin"/></svg>Peta</button></div>`;
  h += `<div class="sech"><h2>Keberangkatan</h2><span>${fmt(c.sec)} WIB · ${dayLabel(c.date)}</span></div>`;
  if (ls.length > 1) h += lineChips(ls, filt);
  h += shown.length ? `<div class="list board">${shown.map(depRow).join('')}</div>` : `<div class="empty"><b>Tidak ada keberangkatan dalam 12 jam ke depan</b>Buka jadwal lengkap untuk tanggal lain.</div>`;
  h += `<button type="button" class="btn wide" data-act="full"><svg class="i"><use href="#i-clock"/></svg>Jadwal lengkap sehari</button>`;
  h += reportSection('station', id, s.name);
  h += `<div class="sbox">${stPhoto(id, 'panel')}${stFacts(id)}</div>`;
  const xf = (s.xfer || []).map(stOf).filter(Boolean);
  if (xf.length) h += `<div class="sech"><h2>Pindah ke</h2></div><div class="pills">${xf.map((x) => `<button type="button" class="pill" data-open="station:${esc(x.id)}">${esc(x.name)} · ${esc(sysName(x))}</button>`).join('')}</div>`;
  h += `<div class="sech"><h2>Jalur</h2><span>${ls.length}</span></div><div class="list">${ls.slice(0, 40).map((l) => `<button type="button" class="row" data-open="line:${esc(l.id)}">${lb(l)}<span class="main"><b>${esc(l.name)}</b><span>${l.sched === 'frequency' ? 'Perkiraan frekuensi' : l.freqDays ? 'Jadwal · akhir pekan perkiraan' : 'Jadwal resmi'}</span></span><svg class="i chev"><use href="#i-chev"/></svg></button>`).join('')}</div>`;
  if (s.lines.some((x) => !lineOf(x)) && S.kaiState === 'loading') h += `<div class="note">Memuat jadwal KA jarak jauh untuk stasiun ini…</div>`;
  h += `<div class="note">${[...new Set(ls.map(srcOf))].map((k) => SRC[k](ls.find((l) => srcOf(l) === k))).join(' ')} Nomor peron tidak tersedia di data terbuka.</div>`;
  return h;
}
const lineChips = (ls, filt) => `<div class="chips">${[['', 'Semua'], ...ls.map((l) => [l.id, isKA(l) || l.short.length > 4 ? l.name : l.short, l.color])].map(([k, t, c]) => `<button type="button" class="chip" data-sline="${esc(k)}" aria-pressed="${(filt || '') === k}"${c ? ` style="--c:${esc(c)}"` : ''}>${esc(t)}</button>`).join('')}</div>`;
function stationFull(s) {
  const c = clock(); const date = S.ttDate || c.date;
  const day = E.stationDay(s.id, date);
  const ls = s.lines.map(lineOf).filter(Boolean);
  const filt = S.detail.line && ls.some((l) => l.id === S.detail.line) ? S.detail.line : null;
  let h = `<div class="dhead"><span class="lb" style="background:${esc(ls[0]?.color || '#888')}"><svg class="i" style="fill:#fff"><use href="#i-clock"/></svg></span><div class="t"><b>${esc(s.name)}</b><span>Jadwal lengkap · ${day.rows.length} kereta berhenti</span></div></div>`;
  h += `<div class="acts"><button type="button" class="btn small" data-act="full-off">Papan keberangkatan</button></div>`;
  h += datePicker(date);
  if (ls.length > 1) h += lineChips(ls, filt);
  const nowSec = date === c.date ? c.sec : -1;
  let any = false;
  for (const [head, rows] of day.groups) {
    const rs = rows.filter((r) => !filt || r.trip.line === filt);
    if (!rs.length) continue; any = true;
    const byLine = [...new Set(rs.map((r) => r.trip.line))].map(lineOf);
    h += `<div class="sech"><h2>${head.startsWith('Tiba') ? esc(head) : 'ke ' + esc(head)}</h2><span>${rs.length} · ${byLine.map((l) => esc(l.short)).slice(0, 4).join(' ')}</span></div>`;
    h += `<div class="times">${rs.map((r) => { const l = lineOf(r.trip.line); const dl = liveDelay(r.trip); const tm = (r.terminates ? r.arr : r.dep) + dl; const past = nowSec >= 0 && tm < nowSec; return `<button type="button" class="tbtn${past ? ' past' : ''}${r.trip.est ? ' e' : ''}${isFr(l) ? ' f' : ''}${dl ? ' live' : ''}" data-open="train:${esc(r.trip.id)}:${r.trip.date}" style="--c:${esc(l.color)}" title="${esc(trainName(r.trip))}${dl ? ' · ' + delayText(dl) : ''}${isFr(l) ? ' · KA barang' : ''}"><b>${fmt(tm)}</b><span>${esc(r.trip.est ? '~' : shortId(r.trip.id))}</span></button>`; }).join('')}</div>`;
  }
  if (!any) h += `<div class="empty"><b>Tidak ada kereta berhenti</b>Coba tanggal atau jalur lain.</div>`;
  h += `<span class="credit">Waktu berangkat (stasiun akhir: waktu tiba). Di bawah waktu: nomor kereta. ~ = perkiraan.${modeOn(S.modes, 'barang') && E.fr ? ' Kotak bergaris miring = KA barang (tidak mengangkut penumpang; sembunyikan lewat tombol Barang).' : ''} Nomor peron belum tersedia di data terbuka.</span>`;
  return h;
}

function trainStatus(id, date) {
  const f = E.find(id, clock(), date); if (!f) return '';
  const { trip, t } = f; const dl = f.live?.confirmed ? f.live.delay : 0; const s = E.state(trip, t);
  if (!s) return t < trip.start ? `Berangkat ${fmt(trip.start + dl)} dari ${esc(stOf(trip.sids[0]).name)}, ${mins(trip.start - t)} lagi` : `Perjalanan selesai (${fmt(trip.end + dl)})`;
  if (t < trip.start) return `Siap berangkat dari ${esc(stOf(trip.sids[0]).name)} ${fmt(trip.start + dl)}`;
  if (s.kind === 'dwell') return s.next == null ? `Tiba di ${esc(stOf(trip.sids[s.at]).name)}, stasiun terakhir` : `Berhenti di ${esc(stOf(trip.sids[s.at]).name)} · berangkat ${fmt(trip.dep[s.at] + dl)} (${mins(trip.dep[s.at] - t)})`;
  const k = s.nextStop;
  return `Menuju ${esc(stOf(trip.sids[k]).name)}, prediksi tiba ${fmt(trip.arr[k] + dl)} (${mins(trip.arr[k] - t)})`;
}
function legMax(trip, i, l) {
  const sp = E.speedProfile(trip); let k = i - 1, v = 0;
  while (k >= 0) { v = Math.max(v, sp.legs[k].vmax); if (trip.flags[k] & 1) break; k--; }
  return kmh(v, l);
}
function speedSection(trip, t, l) {
  const sp = E.speedProfile(trip), vn = speedNow(trip, t);
  const cap = vcap(l), top = Math.min(sp.vmax * 3.6, cap);
  const ymax = Math.max(40, Math.ceil((top * 1.1) / 20) * 20);
  const W = 320, H = 120, L = 30, B = 18, T0 = sp.pts[0][0], T1 = sp.pts.at(-1)[0] || T0 + 1;
  const X = (tt) => L + ((tt - T0) / (T1 - T0)) * (W - L - 4), Y = (v) => 4 + (H - B - 4) * (1 - Math.min(v * 3.6, cap) / ymax);
  const line = sp.pts.map(([tt, v]) => `${X(tt).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  const grid = [0, ymax / 2, ymax].map((g) => `<line x1="${L}" x2="${W - 4}" y1="${Y(g / 3.6)}" y2="${Y(g / 3.6)}" class="g"/><text x="${L - 4}" y="${Y(g / 3.6) + 3}" text-anchor="end">${g}</text>`).join('');
  const V = E.vtimes(trip);
  const ticks = trip.sids.map((_, i) => (trip.flags[i] & 1 && i > 0 && i < trip.sids.length - 1 ? `<line x1="${X(V.arr[i]).toFixed(1)}" x2="${X(V.arr[i]).toFixed(1)}" y1="${H - B}" y2="${H - B + 4}" class="tk"/>` : '')).join('');
  const mid = T0 + (T1 - T0) / 2;
  const xl = [[T0, 'start'], [mid, 'middle'], [T1, 'end']].map(([tt, a]) => `<text x="${X(tt)}" y="${H - 3}" text-anchor="${a}">${fmt(Math.round(tt))}</text>`).join('');
  const cx = t >= T0 && t <= T1 ? X(t).toFixed(1) : -10;
  let h = `<div class="sech"><h2>Kecepatan</h2><span>perkiraan dari jadwal</span></div>`;
  h += `<div class="facts f3 spdf"><div class="fact"><span>Sekarang</span><b id="spd-now">${esc(vn.txt)}</b></div><div class="fact"><span>Rata-rata (dengan berhenti)</span><b>${kmh(sp.avg, l)} km/j</b></div><div class="fact"><span>Rata-rata saat jalan</span><b>${kmh(sp.runAvg, l)} km/j</b></div><div class="fact"><span>Puncak perkiraan</span><b>≈ ${kmh(sp.vmax, l)} km/j</b></div><div class="fact"><span>Jarak di rel</span><b>${(sp.D / 1000).toFixed(sp.D < 1e4 ? 1 : 0)} km</b></div><div class="fact"><span>Waktu tempuh</span><b>${dur(sp.T)}</b></div></div>`;
  h += `<figure class="spchart" style="--c:${esc(l.color)}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik perkiraan kecepatan ${esc(trainInfo(trip).name)} sepanjang perjalanan">${grid}<polygon points="${X(T0)},${Y(0)} ${line} ${X(T1)},${Y(0)}" class="ar"/><polyline points="${line}" class="ln"/>${ticks}${xl}<line id="spd-cur" x1="${cx}" x2="${cx}" y1="4" y2="${H - B}" class="cur"/></svg>
  <figcaption>km/j menurut waktu · garis kecil = stasiun berhenti · garis putus = sekarang. Dihitung dari jarak rel OpenStreetMap dan waktu jadwal dengan profil percepatan/pengereman khas ${esc(SYS_LABEL[l.sys] || 'kereta')}${isFr(l) && l.vmax ? `, dibatasi ${l.vmax} km/j (batas kecepatan tertinggi kereta ini di GAPEKA)` : ''}; jadwal dibulatkan per menit, jadi angka per segmen bisa meleset.</figcaption></figure>`;
  return h;
}
function trainDetail(id) {
  const f = E.find(id, clock(), S.detail.date); if (!f) return notFound(S.kaiState === 'loading' ? 'Memuat jadwal…' : 'Kereta ini tidak ada di jadwal');
  const { trip, t } = f; const l = lineOf(trip.line); const s = E.state(trip, t);
  const hasPass = trip.flags.some((x) => !(x & 1));
  const info = trainInfo(trip);
  let h = `<div class="dhead">${lb(l)}<div class="t"><b>${esc(info.name)}</b><span>${esc(info.num)} · ${esc(info.type)}</span></div></div>`;
  h += `<div class="showroom" id="showroom" data-k="${stockKey(l)}"><span>Geser untuk memutar · ${esc(STOCK[stockKey(l)].model)}</span></div>`;
  h += `<div id="livebox">${liveBadge(trip)}</div>${shareButton(trip)}`;
  const dl = f.live?.confirmed ? f.live.delay : 0;
  const shifted = Math.abs(dl) >= 60;
  h += `<div class="card white"><b id="train-status">${trainStatus(id, S.detail.date)}</b><div class="prog" style="--c:${esc(l.color)}"><i id="train-prog" style="width:${Math.round((s ? s.progress : t > trip.end ? 1 : 0) * 100)}%"></i></div><span class="credit">${f.live?.confirmed ? `<span class="badge real">Disesuaikan GPS · ${esc(delayText(dl))}</span>` : trip.est ? '<span class="badge est">Perkiraan</span>' : '<span class="badge real">Jadwal resmi</span>'} ${dateNice(trip.date)} · ${dayLabel(trip.date)} · ${fmt(trip.start + dl)}–${fmt(trip.end + dl)} (${dur(trip.end - trip.start)})</span></div>`;
  h += `<div class="acts grid"><button type="button" class="btn small primary" data-act="top-view"><svg class="i"><use href="#i-train"/></svg>Lihat 3D di peta</button><button type="button" class="btn small" data-act="follow"><svg class="i"><use href="#i-follow"/></svg>${S.follow ? 'Mengikuti' : 'Ikuti di peta'}</button><button type="button" class="btn small" data-act="sim-train"><svg class="i"><use href="#i-play"/></svg>Putar cepat</button><button type="button" class="btn small" data-act="share"><svg class="i"><use href="#i-share"/></svg>Bagikan</button></div>`;
  h += `<div class="sech"><h2>Susunan rangkaian</h2></div>${formationHtml(stockKey(l), { women: womenCars(l) })}`;
  const stops = trip.sids.map((sid, i) => ({ sid, i })).filter(({ i }) => S.showPass || trip.flags[i] & 1);
  h += `<div class="sech"><h2>Jadwal &amp; prediksi tiba</h2><span>${trip.flags.filter((x) => x & 1).length} berhenti${hasPass ? ` · ${trip.flags.filter((x) => !(x & 1)).length} dilewati` : ''}</span></div>`;
  if (hasPass) h += `<label class="tog"><input type="checkbox" data-act="pass" ${S.showPass ? 'checked' : ''}> Tampilkan stasiun yang dilewati</label>`;
  h += `<div class="stops" id="train-stops" style="--c:${esc(l.color)}">${stops.map(({ sid, i }) => {
    const stop = trip.flags[i] & 1, est = trip.flags[i] & 2;
    const a = trip.arr[i] + dl, d = trip.dep[i] + dl, first = i === 0, last = i === trip.sids.length - 1;
    const orig = (v) => (shifted ? `<s class="orig">${fmt(v)}</s>` : '');
    const tm = !stop ? `<span class="tm pass">${est ? '~' : ''}${fmt(d)}</span>` : first ? `<span class="tm">${fmt(d)}${orig(trip.dep[i])}<small>berangkat</small></span>` : last ? `<span class="tm">${est ? '~' : ''}${fmt(a)}${orig(trip.arr[i])}<small>tiba</small></span>` : `<span class="tm">${fmt(a)}${orig(trip.arr[i])}${d - a >= 60 ? `<small>berangkat ${fmt(d)}</small>` : ''}</span>`;
    const vl = i > 0 && stop ? legMax(trip, i, l) : '';
    return `<button type="button" class="stop${stop ? '' : ' passing'}" data-i="${i}" data-open="station:${esc(sid)}"><span class="nm">${esc(stOf(sid).name)}<small class="eta"></small>${vl ? `<small class="vleg">maks. ≈ ${vl} km/j dari stasiun sebelumnya</small>` : ''}</span>${tm}</button>`;
  }).join('')}</div>`;
  h += `<span class="credit">Prediksi tiba dihitung dari jadwal${f.live ? ', digeser sesuai GPS penumpang' : ''}. ${hasPass ? 'Waktu bertanda ~ ditaksir dari jarak. ' : ''}Nomor peron belum tersedia di data terbuka.</span>`;
  h += `<div class="facts f2"><div class="fact wide"><span>Tujuan</span><b>${esc(trip.head)}</b></div><div class="fact"><span>Dari</span><b>${esc(stOf(trip.sids[0]).name)}</b></div><div class="fact"><span>Berangkat → tiba</span><b>${fmt(trip.start)} → ${fmt(trip.end)}</b></div>${info.cls ? `<div class="fact"><span>Kelas</span><b>${esc(info.cls)}</b></div>` : ''}<div class="fact"><span>Berhenti</span><b>${trip.flags.filter((x) => x & 1).length} stasiun</b></div></div>`;
  if (isFr(l)) h += `<div class="card frinfo"><b>KA barang · tidak mengangkut penumpang</b><div class="facts f2"><div class="fact"><span>Kategori (GAPEKA)</span><b>${esc(fcatName(l))}</b></div><div class="fact"><span>Muatan &amp; pemilik barang</span><b>Tidak tercantum di GAPEKA</b></div>${l.vmax ? `<div class="fact"><span>Batas kecepatan di GAPEKA</span><b>≤ ${l.vmax} km/j</b></div>` : ''}${l.near?.length ? `<div class="fact wide"><span>Dekat ujung rute, menurut OpenStreetMap</span><b>${l.near.map((n) => `${esc(n[1])}${n[2] && !n[1].includes(n[2]) ? ' · ' + esc(n[2]) : ''} <small>(${(n[4] / 1000).toFixed(1).replace('.', ',')} km dari St. ${esc(n[3])})</small>`).join('<br>')}</b></div>` : ''}</div><span class="credit">Nomor, nama, asal–tujuan, dan jam dari GAPEKA 2026. Bentuk rangkaian, warna gerbong, dan foto hanya ilustrasi tipe yang umum dipakai. ${l.near?.length ? ' Tempat di dekat ujung rute diambil dari tag OSM dan hanya petunjuk, bukan bukti jenis muatan.' : ''} KA barang tidak bisa dipilih di perencana perjalanan.</span></div>`;
  h += speedSection(trip, t, l);
  h += fleetFig(l, 'big');
  h += reportSection('train', trip.id, `KA ${info.num.replace(/^KA /, '')} ke ${trip.head}`);
  h += srcNote(l);
  return h;
}
function updateEta() {
  const box = $('#train-stops'); if (!box) return;
  const f = E.find(S.detail.id, clock(), S.detail.date); if (!f) return;
  const { trip, t } = f; const dl = f.live?.confirmed ? f.live.delay : 0; const s = E.state(trip, t);
  const isDwell = !!s && s.kind === 'dwell';
  const cur = s && t >= trip.start ? (isDwell ? s.at : (S.showPass ? s.next : (s.nextStop ?? s.next))) : t < trip.start ? 0 : trip.sids.length;
  const sn = $('#spd-now'); if (sn) sn.textContent = speedNow(trip, t).txt;
  const sc = $('#spd-cur'); if (sc) { const sp = E.speedProfile(trip), T0 = sp.pts[0][0], T1 = sp.pts.at(-1)[0] || T0 + 1; const x = t >= T0 && t <= T1 ? (30 + ((t - T0) / (T1 - T0)) * 286).toFixed(1) : -10; sc.setAttribute('x1', x); sc.setAttribute('x2', x); }
  const pg = $('#train-prog'); if (pg) pg.style.width = Math.round((s ? s.progress : t > trip.end ? 1 : 0) * 100) + '%';
  for (const el of box.children) {
    const i = +el.dataset.i;
    const atNow = isDwell && i === s.at;
    el.classList.toggle('past', i < cur);
    el.classList.toggle('cur', !!s && t >= trip.start && i === cur);
    el.classList.toggle('dwell', atNow);
    const tm = i === 0 ? trip.dep[0] : trip.arr[i];
    const eta = el.querySelector('.eta');
    if (atNow) {
      eta.textContent = s.next == null ? 'Tiba di stasiun terakhir' : `Berhenti di sini · berangkat ${fmt(trip.dep[i] + dl)} (${mins(trip.dep[i] - t)})`;
    } else {
      eta.textContent = i >= cur && tm >= t ? (i === 0 ? `berangkat dalam ${mins(tm - t)}` : trip.flags[i] & 1 ? `tiba dalam ${mins(tm - t)}` : `lewat dalam ${mins(tm - t)}`) : '';
    }
  }
}

/* ---------- journey planner (CSA in sched.js) ---------- */
function setPlace(which, sid) {
  S.plan[which] = sid; S.pick = null; S.pickQ = ''; LS.set('plan', { from: S.plan.from, to: S.plan.to });
  if (S.plan.from && S.plan.to) runPlan(true); else { if (!S.plan.from) S.pick = 'from'; else if (!S.plan.to) S.pick = 'to'; render(true); }
}
function planTime() { const c = clock(); return { date: S.plan.date || c.date, sec: S.plan.time != null ? S.plan.time : Math.floor(c.sec) }; }
function runPlan(fly) {
  const { from, to } = S.plan; if (!from || !to || !E) return;
  const { date, sec } = planTime();
  const t0 = performance.now();
  S.planRes = from === to ? [] : E.plan(from, to, date, sec, 5);
  S.planMs = Math.round(performance.now() - t0);
  S.planAt = { date, sec };
  if (S.detail?.type === 'journey') S.detail = null;
  render(true); writeHash(false);
  if (S.planRes.length) drawJourney(S.planRes[0], fly);
  else map?.getSource('route')?.setData(FC());
}
function legStops(l) { const out = []; for (let k = l.i; k <= l.j; k++) if (l.trip.flags[k] & 1) out.push(k); return out; }
const plus1 = (t, base) => (Math.floor(t / 86400) > Math.floor(base / 86400) ? ' <small>+1</small>' : t < 0 ? ' <small>−1</small>' : '');
function planView() {
  const P = S.plan, { date, sec } = planTime();
  const field = (k, label) => {
    const s = P[k] && stOf(P[k]);
    return `<div class="pfield${S.pick === k ? ' on' : ''}"><span class="pl">${label}</span>${S.pick === k ? `<input id="pick-q" type="search" placeholder="Nama stasiun" value="${esc(S.pickQ)}" autocomplete="off" spellcheck="false" enterkeyhint="search" aria-label="${label}">` : `<button type="button" class="pv" data-pick="${k}">${s ? `${dots(s)}<span>${esc(s.name)}</span>` : '<span class="ph">Pilih stasiun</span>'}</button>`}</div>`;
  };
  let h = `<div class="planner"><div class="pfields">${field('from', 'Dari')}${field('to', 'Ke')}<button type="button" class="round swap" data-act="swap" aria-label="Tukar asal dan tujuan"><svg class="i"><use href="#i-swap"/></svg></button></div>`;
  if (S.pick) {
    const q = nrm(S.pickQ);
    const list = (q ? NET.stations.filter((s) => nrm(s.name).includes(q) || s.id.toLowerCase() === q).sort((a, b) => nrm(a.name).indexOf(q) - nrm(b.name).indexOf(q) || a.name.length - b.name.length) : QUICK.map(stOf).filter(Boolean)).slice(0, 8);
    h += `<div class="list" id="pick-list">${list.map((s) => `<button type="button" class="row" data-setplace="${esc(s.id)}">${dots(s)}<span class="main"><b>${esc(s.name)}</b><span>${esc(s.id)} · ${esc(sysName(s))}</span></span></button>`).join('') || '<div class="empty">Stasiun tidak ditemukan</div>'}</div>`;
    if (P.from && P.to) h += `<button type="button" class="btn small" data-act="pick-cancel">Batal</button>`;
    return h + '</div>';
  }
  h += `<div class="pwhen"><button type="button" class="chip" data-act="when-now" aria-pressed="${P.time == null}">Berangkat sekarang</button><label class="dfield"><span>Tanggal</span><input type="date" data-plan="date" value="${date}"></label><label class="dfield"><span>Jam</span><input type="time" data-plan="time" value="${fmt(sec).replace('.', ':')}"></label></div></div>`;
  if (!P.from || !P.to) return h + `<div class="note">Pilih stasiun asal dan tujuan, atau ketuk stasiun di peta setelah memilih kolom. Kami cariin kereta yang paling cepat sampai menurut jadwal, termasuk pindah antara KRL, MRT, LRT, KA Bandara, Skytrain, Whoosh, dan KA antarkota.</div>`;
  if (!S.planRes) return h;
  if (!S.planRes.length) return h + `<div class="empty"><b>Belum ada perjalanan yang cocok</b>Tidak ada rangkaian kereta dalam 36 jam setelah waktu ini${S.kaiState !== 'ok' ? ' (jadwal antarkota masih dimuat)' : ''}. Coba waktu lain.</div>`;
  h += `<div class="sech"><h2>Pilihan perjalanan</h2><span>${dateNice(S.planAt.date)} · mulai ${fmt(S.planAt.sec)}</span></div><div class="list" id="plan-res">`;
  h += S.planRes.map((j, k) => `<button type="button" class="row jrow" data-journey="${k}"><span class="main"><b>${fmt(j.dep)}${plus1(j.dep, 0)} → ${fmt(j.arr)}${plus1(j.arr, Math.max(0, j.dep))}</b><span class="jl">${j.legs.filter((l) => !l.walk).map((l) => lb(lineOf(l.trip.line))).join('<i class="ar">›</i>')}<em>${esc(stOf(j.legs.find((l) => !l.walk).from).name)}</em></span></span><span class="side"><b>${dur(j.arr - j.dep)}</b><span>${j.transfers ? j.transfers + '× pindah' : 'langsung'}</span></span></button>`).join('');
  h += `</div><span class="credit">Prediksi menurut jadwal${S.planRes.some((j) => j.legs.some((l) => l.trip?.est)) ? ', sebagian memakai perkiraan frekuensi' : ''}. Pindah kereta minimal 3 menit; jalan kaki antarstasiun dihitung dari jarak. Dihitung di perangkatmu dalam ${S.planMs} ms.</span>`;
  return h;
}
function journeyDetail(k) {
  const j = S.planRes?.[k]; if (!j) return notFound('Perjalanan tidak ditemukan');
  const A = stOf(S.plan.from), B = stOf(S.plan.to);
  let h = `<div class="dhead"><span class="lb" style="background:#171717"><svg class="i" style="fill:#fff"><use href="#i-route"/></svg></span><div class="t"><b>${esc(A.name)} → ${esc(B.name)}</b><span>${dateNice(j.date)} · ${fmt(j.dep)}–${fmt(j.arr)} · ${dur(j.arr - j.dep)} · ${j.transfers ? j.transfers + '× pindah' : 'langsung'}</span></div></div>`;
  h += `<div class="acts"><button type="button" class="btn small" data-act="j-fit"><svg class="i"><use href="#i-pin"/></svg>Lihat rute</button><button type="button" class="btn small primary" data-act="j-sim"><svg class="i"><use href="#i-play"/></svg>Simulasikan</button><button type="button" class="btn small" data-act="share"><svg class="i"><use href="#i-share"/></svg>Bagikan</button></div>`;
  h += `<div class="legs">`;
  j.legs.forEach((l, n) => {
    const prev = j.legs[n - 1];
    if (l.walk) { h += `<div class="walk"><svg class="i"><use href="#i-walk"/></svg>Jalan kaki ke ${esc(stOf(l.to).name)} · sekitar ${mins(l.dur)}</div>`; return; }
    if (prev) { const wait = l.dep - prev.arr; if (!prev.walk) h += `<div class="walk"><svg class="i"><use href="#i-clock"/></svg>Pindah di ${esc(stOf(l.from).name)} · tunggu ${mins(wait)}</div>`; else if (wait > 60) h += `<div class="walk"><svg class="i"><use href="#i-clock"/></svg>Tunggu ${mins(wait)} di ${esc(stOf(l.from).name)}</div>`; }
    const line = lineOf(l.trip.line), st = legStops(l);
    h += `<div class="leg" style="--c:${esc(line.color)}"><div class="lh">${lb(line)}<div><b>${esc(trainName(l.trip))}</b><span>arah ${esc(l.trip.head)} · ${st.length - 1} stasiun · ${dur(l.arr - l.dep)}${l.trip.est ? ' · <span class="badge est">Perkiraan</span>' : ''}</span></div><button type="button" class="chip" data-open="train:${esc(l.trip.id)}:${l.trip.date}">Kereta</button></div>
      <div class="stops">${st.map((i, q) => { const a = l.trip.arr[i] + l.off, d = l.trip.dep[i] + l.off; const end = q === 0 || q === st.length - 1; return `<button type="button" class="stop${end ? ' end' : ' mid'}" data-open="station:${esc(l.trip.sids[i])}"><span class="nm">${esc(stOf(l.trip.sids[i]).name)}${q === 0 ? '<small>Naik</small>' : q === st.length - 1 ? '<small>Turun</small>' : ''}</span><span class="tm">${fmt(q === 0 ? d : a)}</span></button>`; }).join('')}</div></div>`;
  });
  h += `</div><div class="note">Ini prediksi menurut jadwal${j.legs.some((l) => l.trip?.est) ? ' (bagian bertanda Perkiraan memakai pola frekuensi)' : ''}. Keterlambatan dan pembatalan tidak terlihat. Nomor peron belum tersedia di data terbuka. Cek tiket dan info resmi operator sebelum berangkat.</div>`;
  return h;
}
function journeyFeatures(j) {
  const f = [];
  for (const l of j.legs) {
    if (l.walk) { f.push({ type: 'Feature', properties: { color: '#555', walk: 1 }, geometry: { type: 'LineString', coordinates: [E.pos(l.from), E.pos(l.to)] } }); continue; }
    const c = []; for (let k = l.i; k < l.j; k++) c.push(...E.seg(l.trip.sids[k], l.trip.sids[k + 1]).coords);
    f.push({ type: 'Feature', properties: { color: lineOf(l.trip.line).color, walk: 0 }, geometry: { type: 'LineString', coordinates: c } });
  }
  return f;
}
function drawJourney(j, fit) {
  if (!map?.getSource('route') || !j) return;
  const f = journeyFeatures(j); map.getSource('route').setData(FC(f));
  if (fit) { const cs = f.flatMap((x) => x.geometry.coordinates); const b = cs.reduce((b, p) => b.extend(p), new maplibregl.LngLatBounds(cs[0], cs[0])); map.fitBounds(b, { padding: padding(), duration: 900, maxZoom: 14 }); }
}
function simulateJourney(j) {
  setClock(j.date, j.dep - 90, 60);
  setTrainFollow(true); S.simJ = j;
  drawJourney(j, false);
  const first = j.legs.find((l) => !l.walk);
  map.flyTo({ center: E.pos(first.from), zoom: Math.max(map.getZoom(), 13), padding: padding(), duration: 900 });
  toast('Simulasi 60× lebih cepat · peta ikut kereta');
  writeHash(false); tick();
}
// during a journey simulation, follow whichever leg is running
setInterval(() => {
  if (!S.simJ || !S.at || !E || !map) return;
  const c = clock(), j = S.simJ;
  const days = Math.round((Date.parse(c.date) - Date.parse(j.date)) / 864e5);
  const tAbs = days * 86400 + c.sec;
  const leg = j.legs.filter((l) => !l.walk).find((l) => tAbs <= l.arr);
  if (!leg) { S.simJ = null; S.follow = false; setClock(c.date, c.sec, 1); toast('Simulasi selesai: kamu tiba di tujuan'); tick(); return; }
  if (S.follow && !map.isMoving()) { const p = E.state(leg.trip, tAbs - leg.off); map.easeTo({ center: p && tAbs >= leg.dep ? p.p : E.pos(leg.from), duration: 240, easing: (x) => x }); }
}, 250);

function nearView() {
  const p = S.detail.p; if (!p) return notFound('Lokasi belum ketemu');
  const near = NET.stations.map((s) => ({ s, d: dist(p, [s.lng, s.lat]) })).sort((a, b) => a.d - b.d).slice(0, 10);
  let h = `<div class="dhead"><span class="lb" style="background:#2F7BF6"><svg class="i" style="fill:#fff"><use href="#i-pin"/></svg></span><div class="t"><b>${esc(S.detail.label || 'Di dekatmu')}</b><span>Stasiun terdekat</span></div></div>`;
  if (near[0].d > 15000) h += `<div class="note">Stasiun terdekat lebih dari 15 km dari sini.</div>`;
  h += `<div class="list">${near.map(({ s, d }) => { const nx = E.departures(s.id, clock(), 1)[0]; return `<button type="button" class="row" data-open="station:${esc(s.id)}">${dots(s)}<span class="main"><b>${esc(s.name)}</b><span>${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km'} · ${esc(sysName(s))}</span></span><span class="side">${nx ? `<b>${fmt(nx.dep)}</b><span>${esc(nx.trip.head)}</span>` : ''}</span></button>`; }).join('')}</div>`;
  return h;
}
function dist(a, b) { const R = 6371000, r = Math.PI / 180; const h = Math.sin((b[1] - a[1]) * r / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin((b[0] - a[0]) * r / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }
function notFound(t) { return `<div class="empty"><span class="art"><svg class="i"><use href="#i-warn"/></svg></span><b>${esc(t)}</b>Coba cari lagi di kolom pencarian.</div>`; }

/* ---------- search ---------- */
const nrm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const matches = (hay, q) => nrm(hay).includes(nrm(q));
function searchView() {
  const q = S.q.trim(); const nq = nrm(q);
  const st = NET.stations.filter((s) => nrm(s.name).includes(nq) || s.id.toLowerCase() === nq).sort((a, b) => nrm(a.name).indexOf(nq) - nrm(b.name).indexOf(nq) || a.name.length - b.name.length).slice(0, 8);
  const ls = E.allLines().filter((l) => matches(l.name + ' ' + l.short + ' ' + (SYS_LABEL[l.sys] || ''), q)).slice(0, 8);
  const d = E.day(clock().date);
  const qn = nq.replace(/^(ka|mrt|lrt|lrtj|jbdb|sky) /, '').replace(/ /g, '');
  const tr = /\d/.test(q) ? d.trips.filter((t) => !t.est && nrm(shortId(t.id)).replace(/ /g, '') === qn).concat(d.trips.filter((t) => !t.est && qn.length >= 2 && nrm(shortId(t.id)).replace(/ /g, '').startsWith(qn) && nrm(shortId(t.id)).replace(/ /g, '') !== qn)).slice(0, 8) : [];
  const byName = nq.length >= 3 ? d.trips.filter((t) => !t.est && ls.some((l) => l.id === t.line) && isKA(lineOf(t.line))) : [];
  if (!tr.length && byName.length) { const c = clock(); tr.push(...byName.filter((t) => t.end >= c.sec).concat(byName.filter((t) => t.end < c.sec)).slice(0, 10)); }
  let h = '';
  if (st.length) h += `<div class="sech"><h2>Stasiun</h2></div><div class="list">${st.map((s) => `<button type="button" class="row" data-open="station:${esc(s.id)}">${dots(s)}<span class="main"><b>${esc(s.name)}</b><span>${esc(s.id)} · ${esc(sysName(s))}</span></span></button>`).join('')}</div>`;
  if (ls.length) h += `<div class="sech"><h2>Jalur &amp; kereta</h2></div><div class="list">${ls.map((l) => `<button type="button" class="row" data-open="line:${esc(l.id)}">${lb(l)}<span class="main"><b>${esc(l.name)}</b><span>${esc(SYS_LABEL[l.sys])}${isKA(l) ? ` · ${esc(stOf(l.stations[0]).name)} – ${esc(stOf(l.stations.at(-1)).name)}` : ''}</span></span></button>`).join('')}</div>`;
  if (tr.length) h += `<div class="sech"><h2>Perjalanan hari ini</h2></div><div class="list">${tr.map((t) => `<button type="button" class="row" data-open="train:${esc(t.id)}:${t.date}">${lb(lineOf(t.line))}<span class="main"><b>${esc(trainInfo(t).name)} · ${esc(trainInfo(t).num)}</b><span>ke ${esc(t.head)} · ${esc(stOf(t.sids[0]).name)} ${fmt(t.start)} → ${fmt(t.end)}</span></span></button>`).join('')}</div>`;
  if (nq.length >= 3) {
    if (!JPL) loadJPL().catch(() => {});
    else {
      const jm = []; for (let i = 0; i < JPL.x.length && jm.length < 6; i++) { const r = JPL.x[i]; if ((r[6] && nrm(r[6]).includes(nq)) || (r[7] && nrm(r[7]) === nq.replace(/^jpl ?/, '')) || (r[14] && nrm(r[14]).includes(nq))) jm.push(i); }
      if (jm.length) h += `<div class="sech"><h2>Perlintasan sebidang</h2><span>© OpenStreetMap</span></div><div class="list">${jm.map((i) => { const x = jrow(i); return `<button type="button" class="row" data-jpl="${i}"><span class="lb" style="background:${JCAT[x.cat][1]}">×</span><span class="main"><b>${esc(jtitle(x))}</b><span>${esc(JCAT[x.cat][0])}${x.a ? ' · ' + esc(stOf(x.a).name) + ' – ' + esc(stOf(x.b).name) : ''}</span></span></button>`; }).join('')}</div>`;
    }
  }
  if (S.placeQ === q && S.places.length) h += `<div class="sech"><h2>Tempat</h2><span>© OpenStreetMap · Photon</span></div><div class="list">${S.places.map((p, i) => `<button type="button" class="row" data-place="${i}"><span class="lb" style="background:#2F7BF6"><svg class="i" style="fill:#fff;width:16px;height:16px"><use href="#i-pin"/></svg></span><span class="main"><b>${esc(p.name)}</b><span>${esc(p.sub)}</span></span></button>`).join('')}</div>`;
  if (!h) h = q.length > 2 && S.placeQ !== q ? `<div class="empty">Mencari…</div>` : `<div class="empty"><b>Tidak ketemu</b>Coba nama stasiun (Manggarai), jalur (Bogor, Argo), nomor KA (1000, KA 5), atau tempat.</div>`;
  return h;
}
let placeTimer = 0, placeAbort;
function searchPlaces(q) {
  clearTimeout(placeTimer);
  if (q.length < 3) return;
  placeTimer = setTimeout(async () => {
    placeAbort?.abort(); placeAbort = new AbortController();
    try {
      const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lang=default&bbox=95,-11,141.5,6.5&lat=-6.2&lon=106.8`, { signal: placeAbort.signal });
      const j = await r.json();
      S.places = (j.features || []).map((f) => ({ name: f.properties.name || f.properties.street || q, sub: [f.properties.city || f.properties.county, f.properties.state].filter(Boolean).join(', '), p: f.geometry.coordinates }));
    } catch { S.places = []; }
    S.placeQ = q;
    if (S.q.trim() === q) render(true);
  }, 350);
}

/* ---------- render / navigation ---------- */
function infoTabView() {
  const nLive = S.at ? 0 : liveCount();
  const liveCard = `<div class="livebox${nLive ? ' on' : ''}"><span class="pulse${nLive ? '' : ' wait'}"></span><div><b>${nLive ? `${nLive} kereta aktif Live GPS` : '0 kereta aktif Live GPS saat ini'}</b><span>Cukup 1 penumpang terverifikasi · dilindungi anti-cheat (cek rel, arah, kecepatan fisik, anti-teleport)</span></div></div>
    <div class="acts"><button type="button" class="btn small primary" data-act="ride"><svg class="i"><use href="#i-live"/></svg>Lapor Live GPS</button>${nLive ? '<button type="button" class="btn small" data-act="live-pill">Lihat kereta Live</button>' : ''}<button type="button" class="btn small" data-act="about">Tentang &amp; Sumber</button></div>`;
  return liveCard + reportsView() + ossCard();
}

function title() {
  const d = S.detail; if (!d) return { peta: 'Pantau Kereta', jalur: 'Kereta hari ini', stasiun: 'Stasiun', rute: 'Cari rute', lapor: 'Laporan' }[S.tab];
  if (d.type === 'station') return stOf(d.id)?.name || 'Stasiun';
  if (d.type === 'line') return lineOf(d.id)?.name || 'Jalur';
  if (d.type === 'train') return 'Detail kereta';
  if (d.type === 'journey') return 'Rute perjalanan';
  return 'Di dekatmu';
}
function render(keep) {
  if (!E) return;
  const top = pbody.scrollTop;
  const tts = $('.ttwrap')?.scrollLeft;
  const fx = $('#view .form ol')?.scrollLeft;
  app.dataset.screen = S.detail ? 'detail' : 'home';
  app.dataset.tab = S.tab;
  $('#ptitle').textContent = title();
  $('#q').placeholder = S.tab === 'jalur' ? 'Nama atau nomor kereta' : S.tab === 'stasiun' ? 'Nama stasiun' : 'Cari kereta, stasiun, tempat';
  document.querySelectorAll('.tabs [data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === S.tab)));
  let h;
  if (S.detail) h = { station: stationDetail, line: lineDetail, train: trainDetail, near: nearView, journey: journeyDetail }[S.detail.type](S.detail.id);
  else if (S.q.trim() && S.tab === 'peta') h = searchView();
  else h = S.tab === 'lapor' ? infoTabView() : S.tab === 'jalur' ? linesView() : S.tab === 'stasiun' ? stationsView() : S.tab === 'rute' ? planView() : homeView();
  view.innerHTML = h;
  renderModes();
  updateLiveUi(false);
  if (keep) { const fo = $('#view .form ol'); if (fo && fx) fo.scrollLeft = fx; pbody.scrollTop = top; const w = $('.ttwrap'); if (w && tts) w.scrollLeft = tts; } else pbody.scrollTop = 0;
  document.title = S.detail ? `${title()} · Pantau Kereta` : 'Pantau Kereta · Peta & Jadwal Kereta Indonesia';
  if (S.detail?.type === 'train') updateEta();
  const sr = $('#showroom');
  if (sr) showroom(sr, sr.dataset.k, STOCK[sr.dataset.k], LIVERIES);
  const pq = $('#pick-q');
  if (pq) { pq.focus({ preventScroll: true }); pq.setSelectionRange(pq.value.length, pq.value.length); }
}

function open(type, id, extra = {}, push = true) {
  $('#about').hidden = true;
  if (S.card) { const keep = S.follow && type === 'train'; closeCard(); S.follow = keep; }
  if (type === 'train' && String(id).includes(':')) { const k = id.lastIndexOf(':'); extra.date = id.slice(k + 1); id = id.slice(0, k); }
  if (type === 'journey') id = +id;
  S.detail = { type, id, ...extra };
  S.allTrips = false;
  if (type !== 'train' && type !== 'journey') S.follow = false;
  if (type === 'station' || type === 'line') { S.recent = [{ type, id }, ...S.recent.filter((r) => !(r.type === type && r.id === id))].slice(0, 8); LS.set('recent', S.recent); S.ttDate = null; S.ttHour = null; S.ttDir = 0; }
  render();
  applyLayers();
  focusDetail(true);
  writeHash(push);
  sheetTo('half');
}
function back(push = true) {
  if (S.detail?.type === 'station' && S.detail.full) { S.detail.full = false; render(); return; }
  S.detail = null; S.follow = false;
  if (map?.getSource('route')) map.getSource('route').setData(FC());
  if (S.tab === 'rute' && S.planRes?.length) drawJourney(S.planRes[0], false);
  render(); applyLayers(); writeHash(push); if (S.tab === 'peta') sheetTo('peek');
}
function focusDetail(animate) {
  if (!map?.getSource('route')) return;
  const d = S.detail; map.getSource('route').setData(FC());
  const pad = padding(), duration = animate ? 900 : 0;
  if (!d) return;
  if (d.type === 'station') { const s = stOf(d.id); if (s) map.flyTo({ center: [s.lng, s.lat], zoom: Math.max(map.getZoom(), 13.5), padding: pad, duration }); }
  if (d.type === 'train') {
    const f = E.find(d.id, clock(), d.date); if (!f) return;
    const l = lineOf(f.trip.line), c = [];
    for (let k = 0; k < f.trip.sids.length - 1; k++) c.push(...E.seg(f.trip.sids[k], f.trip.sids[k + 1]).coords);
    map.getSource('route').setData(FC([{ type: 'Feature', properties: { color: l.color, walk: 0 }, geometry: { type: 'LineString', coordinates: c } }]));
    const s = E.state(f.trip, f.t);
    if (!s) { const b = c.reduce((b, x) => b.extend(x), new maplibregl.LngLatBounds(c[0], c[0])); map.fitBounds(b, { padding: pad, duration, maxZoom: 13 }); }
    else map.flyTo({ center: s.p, zoom: Math.max(map.getZoom(), isKA(l) ? 10.5 : 12.5), padding: pad, duration });
  }
  if (d.type === 'journey' && S.planRes?.[d.id]) drawJourney(S.planRes[d.id], animate);
  if (d.type === 'near' && d.p) map.flyTo({ center: d.p, zoom: 13.5, padding: pad, duration });
  if (d.type === 'line') {
    const l = lineOf(d.id); if (!l) return;
    const coords = [l.stations, ...(l.branches || [])].flat().map((sid) => E.pos(sid));
    const b = coords.reduce((b, p) => b.extend(p), new maplibregl.LngLatBounds(coords[0], coords[0]));
    map.fitBounds(b, { padding: pad, duration, maxZoom: 14 });
  }
}
function padding() {
  if (innerWidth >= 760) return { top: 60, bottom: 60, left: 60, right: 80 };
  return { top: 70, bottom: 90, left: 24, right: 60 };
}

/* ---------- URL hash ---------- */
function writeHash(push) {
  if (S.hashLock) return; // applying a view from the URL: do not rewrite the URL meanwhile
  const f = [];
  const d = S.detail;
  if (d?.type === 'train') f.push('train=' + encodeURIComponent(d.id) + (d.date ? '&td=' + d.date : ''));
  else if (d?.type === 'station') f.push('station=' + encodeURIComponent(d.id));
  else if (d?.type === 'line') f.push('line=' + encodeURIComponent(d.id));
  if ((!d || d.type === 'journey') && S.tab !== 'peta') f.push('tab=' + S.tab);
  if (S.tab === 'rute' && S.plan.from && S.plan.to && (!d || d.type === 'journey')) { f.push('from=' + S.plan.from, 'to=' + S.plan.to); if (S.plan.date) f.push('pd=' + S.plan.date); if (S.plan.time != null) f.push('pt=' + fmt(S.plan.time).replace('.', '')); }
  if (S.at) { const c = clock(); f.push('t=' + fmt(c.sec).replace('.', '') + '&d=' + c.date + ((S.at.speed || 1) !== 1 ? '&x=' + S.at.speed : '')); }
  if (S.layers.jpl) { f.push('jpl=1'); if (S.jf.cats.length) f.push('js=' + S.jf.cats.join(',')); if (S.jf.daop) f.push('jd=' + encodeURIComponent(S.jf.daop.replace(' ', ''))); }
  if (map) { const c = map.getCenter(); f.push(`@${c.lat.toFixed(5)},${c.lng.toFixed(5)},${map.getZoom().toFixed(1)}`); }
  const url = location.pathname + (f.length ? '#' + f.join('&') : '');
  try { push ? history.pushState(null, '', url) : history.replaceState(null, '', url); } catch {}
}
function readHash(initial) {
  const h = decodeURIComponent(location.hash.slice(1));
  const kv = Object.fromEntries(h.split('&').filter((x) => x.includes('=')).map((x) => x.split('=')));
  const at = h.match(/@(-?[\d.]+),(-?[\d.]+),([\d.]+)/);
  if (at && initial) S.view = { lat: +at[1], lng: +at[2], z: +at[3] };
  else if (at && map) { const c = map.getCenter(); if (Math.abs(c.lat - at[1]) > 1e-4 || Math.abs(c.lng - at[2]) > 1e-4 || Math.abs(map.getZoom() - at[3]) > 0.01) { S.hashLock = true; try { map.jumpTo({ center: [+at[2], +at[1]], zoom: +at[3] }); } finally { S.hashLock = false; } } }
  if (kv.t && /^\d{3,4}$/.test(kv.t) && (initial || !S.at)) {
    const t = kv.t.padStart(4, '0'); const date = /^\d{4}-\d\d-\d\d$/.test(kv.d || '') ? kv.d : jakartaClock().date;
    setClock(date, +t.slice(0, 2) * 3600 + +t.slice(2) * 60, Math.min(600, Math.max(1, +kv.x || 1)));
  }
  if (['jalur', 'stasiun', 'rute', 'lapor'].includes(kv.tab)) S.tab = kv.tab;
  if (kv.js || kv.jd) { S.jf = { cats: (kv.js || '').split(',').filter((k) => JCAT[k]), daop: kv.jd ? decodeURIComponent(kv.jd).replace(/^(Daop|Divre)(\d)/, '$1 $2') : '' }; LS.set('jf', S.jf); if (!initial) { jplRefresh(); jplLegend(); } }
  if (kv.jpl === '1' || kv.jpl === '0') { S.layers.jpl = kv.jpl === '1'; if (!initial && map) setJPL(S.layers.jpl, true); }
  if (kv.from && kv.to) { S.plan = { from: kv.from, to: kv.to, date: kv.pd || null, time: kv.pt ? +kv.pt.slice(0, 2) * 3600 + +kv.pt.slice(2) * 60 : null }; S.planPending = true; }
  S.detail = kv.train ? { type: 'train', id: kv.train, date: kv.td } : kv.station ? { type: 'station', id: kv.station } : kv.line ? { type: 'line', id: kv.line } : null;
}
addEventListener('popstate', () => { readHash(false); closeCard(); render(); applyLayers(); focusDetail(true); });

/* ---------- simple mobile panel (no drag sheet needed) ---------- */
let sheetState = 'peek';
function sheetTo(st) {
  if (innerWidth >= 760) return;
  sheetState = st;
  app.dataset.sheet = st;
  app.dataset.panel = st === 'peek' ? 'closed' : 'open';
}
function bindSheet() {
  const sync = () => {
    if (innerWidth >= 760) { delete app.dataset.panel; return; }
    sheetTo(S.detail ? 'full' : S.tab === 'peta' ? 'peek' : 'full');
  };
  addEventListener('resize', sync);
  sync();
}

/* ---------- UI bindings & Google Maps-style GPS controller ---------- */
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 2600); }
function netState() { const off = navigator.onLine === false; $('#banner').hidden = !off; updateLiveUi(false); }

// GPS state machine matching Google Maps:
// 'off' -> click -> 'locating' -> fix -> 'locked' (blue dot + centered north-up)
// 'locked' -> pan away -> 'unlocked' (blue dot stays, outline icon) -> click -> re-center 'locked'
// 'locked' (centered) -> click again -> 'compass' (tilted 3D + heading cone + rotating view) -> click again -> 'locked' (north-up)
let gpsWatchId = null;
let gpsState = 'off';
let meTarget = null, meDisplay = null, meAcc = 25, meHeading = null;
let meLastPush = { lng: 0, lat: 0, z: -1, heading: null, cone: 0, acc: 0 };
let compassBound = false;

function setGpsState(next) {
  gpsState = next;
  if (next === 'locked' || next === 'compass') {
    if (S.follow) { S.follow = false; S.simJ = null; drawFollowBar(); }
  }
  const bl = $('#b-locate');
  if (bl) {
    bl.dataset.gps = next;
    bl.setAttribute('aria-pressed', String(next === 'locked' || next === 'compass'));
    bl.setAttribute(
      'aria-label',
      next === 'compass' ? 'Mode kompas aktif · ketuk untuk kembali ke utara'
        : next === 'locked' ? 'Terpusat di lokasimu · ketuk lagi untuk mode kompas'
          : 'Pusatkan ke lokasiku (GPS)',
    );
  }
  if (map) updateMeMarker(map.getZoom(), true);
}

function setTrainFollow(on) {
  S.follow = !!on;
  if (S.follow && (gpsState === 'locked' || gpsState === 'compass')) {
    stopCompassListener();
    setGpsState('unlocked');
  }
  drawFollowBar();
}

function onDeviceOrientation(e) {
  let h = null;
  if (typeof e.webkitCompassHeading === 'number' && Number.isFinite(e.webkitCompassHeading)) {
    h = e.webkitCompassHeading;
  } else if (typeof e.alpha === 'number' && Number.isFinite(e.alpha)) {
    h = (360 - e.alpha) % 360;
  }
  if (h !== null) {
    meHeading = ((h % 360) + 360) % 360;
  }
}

function startCompassListener() {
  if (compassBound || typeof window === 'undefined') return;
  const attach = () => {
    if (compassBound) return;
    compassBound = true;
    window.addEventListener('deviceorientationabsolute', onDeviceOrientation, true);
    window.addEventListener('deviceorientation', onDeviceOrientation, true);
  };
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    DeviceOrientationEvent.requestPermission().then((res) => { if (res === 'granted') attach(); }).catch(() => {});
  } else {
    attach();
  }
}

function stopCompassListener() {
  if (!compassBound) return;
  compassBound = false;
  window.removeEventListener('deviceorientationabsolute', onDeviceOrientation, true);
  window.removeEventListener('deviceorientation', onDeviceOrientation, true);
}

function applyGpsFix(pos) {
  const p = [pos.coords.longitude, pos.coords.latitude];
  S.me = p;
  meTarget = p;
  meAcc = Number.isFinite(pos.coords.accuracy) ? Math.min(pos.coords.accuracy, 500) : 25;
  if (Number.isFinite(pos.coords.heading) && pos.coords.heading >= 0 && (!pos.coords.speed || pos.coords.speed > 0.8)) {
    meHeading = pos.coords.heading;
  }
  if (!meDisplay) {
    meDisplay = [...p];
    updateMeMarker(map?.getZoom() ?? 14, true);
  }
}

function pushMeGeo(z) {
  if (!meDisplay || !map?.getSource('me')) return;
  const mpp = (78271.52 * Math.cos((meDisplay[1] * Math.PI) / 180)) / Math.pow(2, z);
  const accPx = Math.max(12, Math.min(90, meAcc / Math.max(0.1, mpp)));
  const showCone = (gpsState === 'compass' || meHeading !== null) ? 1 : 0;
  const heading = meHeading ?? 0;
  meLastPush = { lng: meDisplay[0], lat: meDisplay[1], z, heading, cone: showCone, acc: meAcc };
  map.getSource('me').setData(FC([{
    type: 'Feature',
    properties: { accPx, showCone, heading },
    geometry: { type: 'Point', coordinates: meDisplay },
  }]));
}

function updateMeMarker(z, force = false) {
  if (!meTarget || !meDisplay) return;
  const dx = meTarget[0] - meDisplay[0], dy = meTarget[1] - meDisplay[1];
  let moved = false;
  if (Math.abs(dx) > 1e-7 || Math.abs(dy) > 1e-7) {
    meDisplay = [meDisplay[0] + dx * 0.22, meDisplay[1] + dy * 0.22];
    moved = true;
  }
  if ((gpsState === 'locked' || gpsState === 'compass') && !S.follow && map && !userInteracting && !map.isZooming() && !map.isRotating() && !map.isEasing()) {
    const cur = map.getCenter();
    const cdx = meDisplay[0] - cur.lng, cdy = meDisplay[1] - cur.lat;
    const needCenter = Math.abs(cdx) > 2e-6 || Math.abs(cdy) > 2e-6;
    let nextBearing = null;
    if (gpsState === 'compass' && meHeading !== null) {
      const curB = map.getBearing();
      let diff = ((meHeading - curB + 540) % 360) - 180;
      if (Math.abs(diff) > 1.2) nextBearing = curB + diff * 0.14;
    }
    if (needCenter || nextBearing !== null) {
      programmaticMove = true;
      try {
        if (needCenter) map.setCenter([cur.lng + cdx * 0.25, cur.lat + cdy * 0.25]);
        if (nextBearing !== null) map.setBearing(nextBearing);
      } finally { programmaticMove = false; }
      if (nextBearing !== null) syncCompassUi();
    }
  }
  const showCone = (gpsState === 'compass' || meHeading !== null) ? 1 : 0;
  const heading = meHeading ?? 0;
  const dirty = force || moved || Math.abs(z - meLastPush.z) > 0.08 || Math.abs(meAcc - meLastPush.acc) > 2 || showCone !== meLastPush.cone || Math.abs(heading - (meLastPush.heading ?? 0)) > 2;
  if (dirty) pushMeGeo(z);
}

function centerOnMe({ compass = false, openNear = false } = {}) {
  if (!meTarget || !map) return;
  const p = meDisplay || meTarget;
  if (compass) {
    startCompassListener();
    setGpsState('compass');
    const targetBearing = meHeading !== null ? meHeading : map.getBearing();
    map.easeTo({ center: p, zoom: Math.max(map.getZoom(), 16), pitch: 45, bearing: targetBearing, duration: 550 });
    toast('Mode kompas aktif · arah peta mengikuti hadapanmu');
  } else {
    stopCompassListener();
    setGpsState('locked');
    map.easeTo({ center: p, zoom: Math.max(map.getZoom(), 15.5), pitch: 0, bearing: 0, duration: 550 });
  }
  if (openNear) open('near', 'me', { p: meTarget, label: 'Di dekatmu' });
}

function startGpsWatch({ lock = true, openNear = false, silent = false } = {}) {
  if (!navigator.geolocation) {
    if (!silent) toast('Perangkat atau browser ini tidak mendukung GPS');
    return;
  }
  if (gpsWatchId != null) {
    if (meTarget) {
      if (lock) centerOnMe({ compass: false, openNear });
      else if (openNear) open('near', 'me', { p: meTarget, label: 'Di dekatmu' });
    } else if (lock) {
      setGpsState('locating');
      if (!silent) toast('Sedang mencari sinyal GPS…');
    }
    return;
  }
  let wantLock = lock;
  let wantNear = openNear;
  let first = true;
  if (lock) setGpsState('locating');
  if (!silent) toast('Mencari lokasimu…');
  gpsWatchId = navigator.geolocation.watchPosition(
    (pos) => {
      applyGpsFix(pos);
      if (first) {
        first = false;
        if (wantLock) {
          centerOnMe({ compass: false, openNear: wantNear });
        } else {
          if (gpsState === 'off' || gpsState === 'locating') setGpsState('unlocked');
          if (wantNear) open('near', 'me', { p: meTarget, label: 'Di dekatmu' });
        }
      }
    },
    (e) => {
      if (e.code === 1) {
        if (gpsWatchId != null) { navigator.geolocation.clearWatch(gpsWatchId); gpsWatchId = null; }
        stopCompassListener();
        setGpsState('off');
        if (!silent) toast('Izin lokasi ditolak. Aktifkan izin lokasi di pengaturan browser.');
      } else if (first) {
        if (gpsWatchId != null) { navigator.geolocation.clearWatch(gpsWatchId); gpsWatchId = null; }
        if (gpsState === 'locating') setGpsState('off');
        if (!silent) toast(e.code === 3 ? 'Sinyal GPS timeout. Coba lagi di tempat terbuka.' : 'Lokasi belum terbaca. Pastikan GPS aktif.');
      }
    },
    { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 },
  );
}

function handleGpsClick() {
  if (gpsState === 'off') {
    startGpsWatch({ lock: true, openNear: false, silent: false });
    return;
  }
  if (gpsState === 'locating') {
    if (meTarget) centerOnMe({ compass: false });
    else toast('Sedang mencari sinyal GPS…');
    return;
  }
  if (gpsState === 'unlocked') {
    if (meTarget) centerOnMe({ compass: false });
    else startGpsWatch({ lock: true, openNear: false, silent: false });
    return;
  }
  if (gpsState === 'locked') {
    // If user drifted off-center slightly, re-center first; otherwise toggle Google Maps compass mode!
    if (meDisplay && map) {
      const sp = map.project(meDisplay);
      const cw = map.getContainer().clientWidth / 2, ch = map.getContainer().clientHeight / 2;
      if (Math.hypot(sp.x - cw, sp.y - ch) > 36) {
        centerOnMe({ compass: false });
        return;
      }
    }
    centerOnMe({ compass: true });
    return;
  }
  if (gpsState === 'compass') {
    centerOnMe({ compass: false });
    toast('Kembali ke utara di atas');
  }
}

function tryAutoGps() {
  if (!navigator.geolocation || !navigator.permissions?.query) return;
  navigator.permissions.query({ name: 'geolocation' }).then((st) => {
    if (st.state === 'granted') startGpsWatch({ lock: false, silent: true });
  }).catch(() => {});
}

function locate(openNear = true) {
  startGpsWatch({ lock: true, openNear });
}

function share() {
  writeHash(false);
  const url = location.href;
  const text = `${title()} · Pantau Kereta`;
  if (navigator.share) {
    navigator.share({ title: text, url }).catch(() => {});
    return;
  }
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(url).then(() => toast('Tautan disalin ke clipboard')).catch(() => toast('Salin tautan dari address bar browser'));
  } else {
    toast('Salin tautan dari address bar browser');
  }
}

const LEGIMG = {};
/** Sprite turned to face right, as a data URL for the freight legend. */
function legendImg(k) {
  if (LEGIMG[k]) return LEGIMG[k];
  const sp = spriteCanvas(k, 3), c = document.createElement('canvas');
  c.width = sp.canvas.height; c.height = sp.canvas.width;
  const g = c.getContext('2d'); g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(sp.canvas, 0, 0);
  return (LEGIMG[k] = c.toDataURL());
}
function layersPanel() {
  const el = $('#layers');
  const row = (k, t) => `<label><input type="checkbox" data-layer="${k}" ${S.layers[k] ? 'checked' : ''}>${t}</label>`;
  const toggle = (id, t, on) => `<button type="button" class="btn small${on ? ' primary' : ''}" data-proxy="${id}">${t}</button>`;
  let h = `<h3>Pengaturan peta <button type="button" data-act="layers-close" aria-label="Tutup"><svg class="i"><use href="#i-x"/></svg></button></h3>
    <div class="acts">${toggle('b-3d', 'Tampilan 3D', S.threeD)}${toggle('b-ug', 'Bawah tanah', S.ug)}</div>
    ${row('stations', 'Stasiun')}${row('labels', 'Nama kereta &amp; stasiun')}${row('net', 'Semua rel')}${row('jpl', 'Perlintasan sebidang (JPL)')}${row('terminals', 'Terminal barang &amp; depo')}`;
  if (S.layers.jpl) h += jplFilterHtml(true);
  if (modeOn(S.modes, 'barang')) {
    h += `<div class="grp">Kategori KA barang</div>${Object.entries(FCAT).map(([k, [t, d]]) => `<label><input type="checkbox" data-fcat="${k}" ${S.fcats.includes(k) ? 'checked' : ''}>${t} <small>${d}</small></label>`).join('')}
    <div class="tleg">${LEGEND_FREIGHT.map((k) => `<span><img src="${legendImg(k)}" alt="" height="12">${esc(STOCK[k].name)}<small>${formationSummary(k)}</small></span>`).join('')}</div>`;
  }
  el.innerHTML = h + '<p class="jsrc">Jenis kereta dipilih lewat tombol di atas peta.</p>';
}

function aboutSheet() {
  const el = $('#about');
  el.innerHTML = `<div class="in"><div class="top"><h2>Tentang Pantau Kereta</h2><button type="button" class="round" data-act="about-close" aria-label="Tutup"><svg class="i"><use href="#i-x"/></svg></button></div>
  <p><a href="${BASE}/sumber/">Cek status sumber data sekarang →</a></p>
  <p><b>Pantau Kereta adalah proyek Open Source (MIT) — siapa saja boleh ikut berkontribusi!</b> Turunan dari <a href="https://github.com/podsni/sepur-live" target="_blank" rel="noopener">podsni/sepur-live</a> (MIT). Peta langsung dan perencana perjalanan kereta api Indonesia: KRL Commuter Line, MRT Jakarta, LRT Jakarta, LRT Jabodebek, KA Bandara &amp; Skytrain Soekarno-Hatta, Whoosh, KA Feeder, serta KA antarkota, lokal, dan barang di Jawa.</p>
  <h3>Open Source &amp; Kontribusi</h3>
  <p>Kode sumber terbuka di <a href="${REPO_URL}" target="_blank" rel="noopener">github.com/sansaks-jpg/pantau-kereta</a>. Kamu bisa ikut menyumbang perbaikan jadwal, geometri rel, model/livery 3D, fitur UI/UX, anti-cheat GPS, dokumentasi, atau melaporkan bug lewat <a href="${REPO_URL}/issues" target="_blank" rel="noopener">GitHub Issues</a> dan <a href="${REPO_URL}/blob/main/CONTRIBUTING.md" target="_blank" rel="noopener">Panduan Kontribusi</a>.</p>
  <h3>Live GPS 1 Penumpang &amp; Anti-Cheat</h3>
  <ul><li>Cukup <b>1 penumpang terverifikasi</b> di dalam kereta agar posisi live langsung tampil ke seluruh pengguna lain hingga 3 jam.</li>
  <li><b>Perlindungan anti-cheat:</b> sistem memvalidasi akurasi GPS (≤ 80 m), jarak ke jalur rel (≤ 120 m), arah &amp; gerak fisik maju ≥ ${MIN_FORWARD_M} m, batas kecepatan fisik per jenis kereta (KRL/MRT/LRT ≤ 115 km/j, KAJJ ≤ 145 km/j, Whoosh ≤ 365 km/j), konsistensi sensor kecepatan &amp; jam server, anti-teleport, anti-lonjakan delay, rate limit per jaringan, serta tombol lapor kejanggalan oleh komunitas.</li></ul>
  <h3>Dari mana jadwal &amp; petanya?</h3>
  <ul><li><b>KRL Commuter Line:</b> ${SRC.krl()}</li>
  <li><b>KA antarkota, commuter daerah, KA Bandara, KA Feeder:</b> ${SRC.gapeka()}</li>
  <li><b>KA barang:</b> ${SRC.barang()}</li>
  <li><b>MRT Jakarta:</b> ${SRC['shiori-mrt']()}</li>
  <li><b>LRT Jakarta, LRT Jabodebek, Skytrain:</b> data terbuka ${A_SH}. Waktu tiba di stasiun akhir ditaksir.</li>
  <li><b>Whoosh:</b> <span class="badge est">Perkiraan</span> dari pola frekuensi yang diumumkan KCIC. Jadwal resminya belum tersedia sebagai data terbuka.</li>
  <li>Posisi dasar dihitung presisi dari jadwal resmi di atas geometri rel OpenStreetMap dengan pemisahan jalur ganda kanan (<i>sepur kanan</i>) &amp; jalur DDT agar bebas tabrakan.</li></ul>
  <h3>Perencana perjalanan &amp; Privasi</h3><p>Rute dihitung di perangkatmu dengan Connection Scan Algorithm. Tidak ada akun — koordinat GPS hanya dipakai untuk mencocokkan rel lalu langsung dibuang; hanya selisih waktu kereta yang disimpan sementara.</p>
  <p class="credit">Tidak berafiliasi dengan KAI, KAI Commuter, MRT Jakarta, LRT Jakarta, KCIC, atau InJourney. Repositori: <a href="${REPO_URL}" target="_blank" rel="noopener">github.com/sansaks-jpg/pantau-kereta</a> (MIT).</p></div>`;
  el.hidden = false;
}

function bindUI() {
  bindSheet();
  if (S.planPending) { S.planPending = false; runPlan(false); }
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-jf],[data-jpl],[data-open],[data-act],[data-tab],[data-mode],[data-proxy],[data-place],[data-sline],[data-pick],[data-setplace],[data-journey],[data-ttdate],[data-ttdir],[data-tthour],[data-speed]');
    if (!t || t === app) { if (e.target.id === 'about') $('#about').hidden = true; return; } // #app carries data-tab for CSS only
    if (t.matches('input') && t.dataset.act !== 'pass') return;
    if (t.dataset.jf) { if (JPL) jfAct(t.dataset.jf); return; }
    if (t.dataset.jpl) { const i = +t.dataset.jpl; if (!S.layers.jpl) setJPL(true, true); map.jumpTo({ center: jrow(i).p, zoom: Math.max(map.getZoom(), 15.5) }); showJplCard(i); return; }
    if (t.dataset.place !== undefined) {
      const pl = S.places[+t.dataset.place];
      if (pl) { S.q = ''; $('#q').value = ''; $('#qx').hidden = true; open('near', 'place', { p: pl.p, label: pl.name }); }
      return;
    }
    if (t.dataset.open) { const [type, ...rest] = t.dataset.open.split(':'); open(type, rest.join(':')); return; }
    if (t.dataset.tab) {
      S.tab = t.dataset.tab; S.detail = null; S.q = ''; $('#q').value = ''; $('#qx').hidden = true;
      if (map?.getSource('route')) map.getSource('route').setData(FC());
      setTrainFollow(false); closeCard(); $('#layers').hidden = true; applyLayers();
      if (S.tab === 'rute') { if (!S.plan.from) S.pick = 'from'; else if (!S.plan.to) S.pick = 'to'; else if (!S.planRes) runPlan(false); if (S.planRes?.length) drawJourney(S.planRes[0], false); }
      render(); writeHash(true); sheetTo(S.tab === 'peta' ? 'peek' : 'full'); return;
    }
    if (t.dataset.mode) { setMode(t.dataset.mode); return; }
    if (t.dataset.proxy) { $('#' + t.dataset.proxy).click(); layersPanel(); return; }
    if (t.dataset.sline !== undefined) { S.detail.line = t.dataset.sline || null; render(true); return; }
    if (t.dataset.pick) { S.pick = t.dataset.pick; S.pickQ = ''; render(true); sheetTo('full'); return; }
    if (t.dataset.setplace) { setPlace(S.pick, t.dataset.setplace); sheetTo('half'); return; }
    if (t.dataset.journey) { open('journey', t.dataset.journey); return; }
    if (t.dataset.ttdate) { S.ttDate = t.dataset.ttdate; S.ttHour = null; render(true); return; }
    if (t.dataset.ttdir) { S.ttDir = +t.dataset.ttdir; S.ttHour = null; render(true); return; }
    if (t.dataset.tthour) { S.ttHour = +t.dataset.tthour; render(true); return; }
    if (t.dataset.speed) { const c = clock(); setClock(c.date, c.sec, +t.dataset.speed); tick(); writeHash(false); return; }
    const a = t.dataset.act;
    if (a === 'card-close') closeCard();
    else if (a === 'card-top') topView(S.card.id, S.card.date);
    else if (a === 'top-view') topView(S.detail.id, S.detail.date);
    else if (a === 'mob-search') { S.tab = 'peta'; S.detail = null; closeCard(); render(); sheetTo('full'); setTimeout(() => $('#q')?.focus(), 40); }
    else if (a === 'mob-home') { S.tab = 'peta'; S.detail = null; closeCard(); render(); sheetTo('full'); }
    else if (a === 'show-map') { sheetTo('peek'); }
    else if (a === 'follow-detail') {
      if (S.detail?.type === 'train') { sheetTo('full'); delete app.dataset.collapsed; map?.resize(); }
      else if (S.card) open('train', S.card.id, { date: S.card.date });
    }
    else if (a === 'follow-stop') { setTrainFollow(false); toast('Berhenti mengikuti kereta'); render(true); }
    else if (a === 'run-all' || a === 'run-only') { S.onlyRun = a === 'run-only'; render(true); }
    else if (a === 'all-trips') { S.allTrips = !S.allTrips; render(true); }
    else if (a === 'card-follow') {
      const id = S.card?.id, date = S.card?.date;
      if (!id) return;
      const next = !S.follow;
      S.detail = { type: 'train', id, date };
      closeCard();
      setTrainFollow(next);
      if (next) {
        const f = E.find(id, clock(), date);
        const st = f && E.state(f.trip, f.t);
        const lane = f && lastLanes.get(f.trip.key);
        if (st) map.easeTo({ center: lane ? lane.p : st.p, zoom: Math.max(map.getZoom(), 14.5), duration: 600 });
        sheetTo('peek');
      }
      toast(next ? 'Peta ikut bergerak bersama kereta ini' : 'Berhenti mengikuti');
      render(true); tick();
    }
    else if (a === 'back') back();
    else if (a === 'ride') ride();
    else if (a === 'live-pill') openLiveTrainsSheet();
    else if (a === 'flag-live') {
      const id = t.dataset.id, date = t.dataset.date;
      if (!id || !date) return;
      flagLive(id, date).then((res) => { toast(res.message || 'Laporan anti-cheat dicatat.'); updateLiveUi(false); render(true); });
    }
    else if (a === 'surprise') surprise();
    else if (a === 'share-start') beginShare(t.dataset.id, t.dataset.date);
    else if (a === 'share-stop') { const ok = !!sharing()?.verified; stopShare(); setTrainFollow(false); drawShareBar(); toast(ok ? 'GPS dimatikan · live GPS tetap aktif hingga 3 jam.' : 'Verifikasi posisi dihentikan.'); }
    else if (a === 'share-retract') { retractShare(); setTrainFollow(false); drawShareBar(); toast('Laporan posisi dibatalkan.'); }
    else if (a === 'theme') { writeHash(false); try { localStorage.setItem('pantau-kereta:theme', DARK ? 'light' : 'dark'); } catch {} location.reload(); }
    else if (a === 'about') aboutSheet();
    else if (a === 'about-close') $('#about').hidden = true;
    else if (a === 'locate') locate(true);
    else if (a === 'share') share();
    else if (a === 'fit') { focusDetail(true); sheetTo('peek'); }
    else if (a === 'full') { S.detail.full = true; S.ttDate = null; render(); }
    else if (a === 'full-off') { S.detail.full = false; render(); }
    else if (a === 'pass') { S.showPass = t.checked; render(true); }
    else if (a === 'plan-from' || a === 'plan-to') {
      S.plan[a === 'plan-from' ? 'from' : 'to'] = S.detail.id; LS.set('plan', { from: S.plan.from, to: S.plan.to });
      S.tab = 'rute'; S.detail = null; S.pick = !S.plan.from ? 'from' : !S.plan.to || S.plan.to === S.plan.from ? (a === 'plan-from' ? 'to' : 'from') : null;
      if (!S.pick) runPlan(true); else render(); writeHash(true); sheetTo('half');
    }
    else if (a === 'swap') { [S.plan.from, S.plan.to] = [S.plan.to, S.plan.from]; LS.set('plan', { from: S.plan.from, to: S.plan.to }); if (S.plan.from && S.plan.to) runPlan(true); else render(true); }
    else if (a === 'pick-cancel') { S.pick = null; render(true); }
    else if (a === 'when-now') { S.plan.time = null; S.plan.date = null; runPlan(false); }
    else if (a === 'j-fit') drawJourney(S.planRes[S.detail.id], true);
    else if (a === 'j-sim') simulateJourney(S.planRes[S.detail.id]);
    else if (a === 'sim-train') {
      const f = E.find(S.detail.id, clock(), S.detail.date); if (!f) return;
      const st = E.state(f.trip, f.t);
      setClock(f.trip.date, st && f.t >= f.trip.start ? f.t : f.trip.start - 60, isKA(lineOf(f.trip.line)) ? 120 : 30);
      setTrainFollow(true); toast(`Diputar ${S.at.speed}× lebih cepat · peta ikut kereta`); render(true); tick(); writeHash(false);
    }
    else if (a === 'sim-stop') { S.at = null; S.simJ = null; setTrainFollow(false); actT = 0; toast('Kembali ke waktu sekarang'); writeHash(false); render(true); tick(); }
    else if (a === 'jpl-on') { setJPL(true); loadJPL().then(() => render()).catch(() => {}); }
    else if (a === 'layers-close') { $('#layers').hidden = true; $('#b-layers').setAttribute('aria-pressed', 'false'); }
    else if (a === 'fav') { S.fav = S.fav === S.detail.id ? null : S.detail.id; LS.set('fav', S.fav); toast(S.fav ? 'Disimpan sebagai stasiunku' : 'Stasiunku dilepas'); render(true); }
    else if (a === 'follow') { setTrainFollow(!S.follow); toast(S.follow ? 'Peta ikut bergerak bersama kereta ini' : 'Berhenti mengikuti'); render(true); if (S.follow) sheetTo('peek'); }
  });
  document.addEventListener('change', (e) => {
    const k = e.target.dataset?.layer; if (k === 'jpl') { setJPL(e.target.checked); return; } if (k === 'terminals') { S.layers.terminals = e.target.checked; setTerminals(); applyLayers(); return; }
    if (k) { S.layers[k] = e.target.checked; applyLayers(); return; }
    const fc = e.target.dataset?.fcat; if (fc) { S.fcats = e.target.checked ? [...new Set([...S.fcats, fc])] : S.fcats.filter((x) => x !== fc); LS.set('fcats', S.fcats); applyLayers(); render(true); return; }
    if (e.target.matches('[data-ttdate-input]') && e.target.value) { S.ttDate = e.target.value; S.ttHour = null; render(true); return; }
    const p = e.target.dataset?.plan;
    if (p === 'date' && e.target.value) { S.plan.date = e.target.value; if (S.plan.time == null) S.plan.time = Math.floor(clock().sec / 60) * 60; runPlan(false); }
    if (p === 'time' && e.target.value) { const [hh, mm] = e.target.value.split(':'); S.plan.time = +hh * 3600 + +mm * 60; if (!S.plan.date) S.plan.date = clock().date; runPlan(false); }
  });
  document.addEventListener('input', (e) => { if (e.target.id === 'pick-q') { S.pickQ = e.target.value; render(true); } });
  document.addEventListener('keydown', (e) => {
    if (e.target.id === 'pick-q' && e.key === 'Enter') { e.preventDefault(); view.querySelector('[data-setplace]')?.click(); return; }
    if (e.key === 'Escape') { if (S.card || S.jcard != null) closeCard(); else if (!$('#about').hidden) $('#about').hidden = true; else if (!$('#layers').hidden) $('#layers').hidden = true; else if (S.pick && S.plan.from && S.plan.to) { S.pick = null; render(true); } else if (S.detail) back(); }
  });
  const q = $('#q');
  q.addEventListener('input', () => { S.q = q.value; $('#qx').hidden = !q.value; if (S.detail) S.detail = null; render(); if (S.tab === 'peta') searchPlaces(q.value.trim()); });
  q.addEventListener('focus', () => sheetTo('full'));
  $('#search').addEventListener('submit', (e) => { e.preventDefault(); const first = view.querySelector('[data-open],[data-place]'); first?.click(); q.blur(); });
  $('#qx').onclick = () => { q.value = ''; S.q = ''; $('#qx').hidden = true; render(); q.focus(); };
  $('#b-zin').onclick = () => map.zoomIn({ duration: 240 });
  $('#b-zout').onclick = () => map.zoomOut({ duration: 240 });
  $('#b-locate').onclick = () => handleGpsClick();
  $('#b-compass').onclick = () => {
    if (gpsState === 'compass') { stopCompassListener(); setGpsState('locked'); }
    map.easeTo({ bearing: 0, pitch: 0, duration: 450 });
  };
  $('#b-pane').onclick = () => {
    const collapsed = app.dataset.collapsed === '1';
    if (collapsed) delete app.dataset.collapsed;
    else app.dataset.collapsed = '1';
    setTimeout(() => map?.resize(), 220);
  };
  $('#b-3d').onclick = (e) => {
    S.threeD = !S.threeD; e.currentTarget.setAttribute('aria-pressed', String(S.threeD));
    if (map.getLayer('b3d')) map.setLayoutProperty('b3d', 'visibility', S.threeD ? 'visible' : 'none');
    map.easeTo({ pitch: S.threeD ? 58 : 0, bearing: S.threeD ? -18 : 0, zoom: S.threeD ? Math.max(map.getZoom(), 14.2) : map.getZoom(), duration: 800 });
  };
  $('#b-ug').onclick = (e) => {
    S.ug = !S.ug; e.currentTarget.setAttribute('aria-pressed', String(S.ug));
    app.toggleAttribute('data-ug', S.ug);
    map.setLayoutProperty('tun', 'visibility', S.ug ? 'visible' : 'none');
    for (const l of map.getStyle().layers) {
      if (['net', 'tun', 'route', 'route-case', 'route-walk', 'lines-case', 'lines', 'st-c', 'st-l', 'tr-halo', 'tr-ring', 'tr-live', 'tr-s', 'tr-c', 'tr-t', 'tr-n', 'car-glow', 'car-c', 'car-n', 'me-acc', 'me-cone', 'me', 'b3d'].includes(l.id)) continue;
      const prop = { fill: 'fill-opacity', line: 'line-opacity', symbol: 'text-opacity', background: 'background-opacity', 'fill-extrusion': 'fill-extrusion-opacity' }[l.type];
      if (!prop) continue;
      if (S.ug) { l.__o = map.getPaintProperty(l.id, prop); map.setPaintProperty(l.id, prop, 0.25); } else map.setPaintProperty(l.id, prop, l.__o ?? (prop === 'background-opacity' ? 1 : undefined));
    }
    if (S.ug) { toast('Bawah tanah: terowongan rel ditandai garis putus-putus'); if (!S.detail) map.flyTo({ center: [106.8225, -6.205], zoom: 13 }); }
  };
  $('#b-jpl').onclick = () => setJPL(!S.layers.jpl);
  $('#b-jpl').setAttribute('aria-pressed', String(!!S.layers.jpl)); app.toggleAttribute('data-jpl', !!S.layers.jpl); jplLegend();
  $('#b-layers').onclick = (e) => { const el = $('#layers'); const show = el.hidden; if (show) layersPanel(); el.hidden = !show; e.currentTarget.setAttribute('aria-pressed', String(show)); };
}

boot();
