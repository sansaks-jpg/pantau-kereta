#!/usr/bin/env node
// Builds public/data/transit/*.json from two public sources:
//   1. Official TransJakarta GTFS (BRT, non-BRT, Mikrotrans/JakLingko, Transjabodetabek, …)
//   2. OpenStreetMap route relations (other cities' buses & angkot, LRT Palembang, rail outside Java)
// Nothing is invented: a value that a source does not publish stays empty.
// Usage: node scripts/build-transit.mjs   (needs `unzip` on PATH)
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const OUT = path.join(process.cwd(), "public", "data", "transit");
const GTFS_URL = "https://gtfs.transjakarta.co.id/files/file_gtfs.zip";
const OVERPASS = "https://overpass-api.de/api/interpreter";
const UA = "pantau-kereta-build/1.0 (+https://github.com/sansaks-jpg/pantau-kereta)";

// First match wins, so small city boxes come before the larger ones around them. [w, s, e, n]
const REGIONS = [
  ["jakarta", "Jabodetabek", [106.35, -6.75, 107.2, -5.9]],
  ["bandung", "Bandung Raya", [107.35, -7.2, 107.85, -6.75]],
  ["priangan", "Priangan (Sumedang–Ciamis)", [107.7, -7.8, 108.8, -6.75]],
  ["cirebon", "Cirebon & Majalengka", [108.0, -7.0, 108.85, -6.2]],
  ["karawang", "Karawang–Sukabumi", [106.35, -7.45, 107.7, -5.9]],
  ["banten", "Banten", [105.0, -7.1, 106.45, -5.8]],
  ["banyumas", "Banyumas–Cilacap", [108.7, -7.8, 109.45, -7.1]],
  ["pantura", "Tegal–Pekalongan", [108.8, -7.25, 109.95, -6.7]],
  ["semarang", "Semarang Raya", [110.15, -7.35, 110.65, -6.85]],
  ["yogya", "Yogyakarta", [110.0, -8.2, 110.58, -7.52]],
  ["solo", "Solo Raya", [110.58, -7.95, 111.15, -7.3]],
  ["surabaya", "Surabaya Raya (Gerbangkertosusila)", [112.3, -7.65, 112.95, -6.95]],
  ["malang", "Malang Raya", [112.35, -8.45, 112.95, -7.7]],
  ["jateng", "Jawa Tengah lainnya", [108.8, -8.2, 111.7, -6.2]],
  ["jatim", "Jawa Timur lainnya", [111.0, -8.9, 114.7, -6.7]],
  ["bali", "Bali", [114.4, -8.95, 115.75, -8.0]],
  ["nusra", "Nusa Tenggara", [115.75, -11.0, 127.0, -8.0]],
  ["medan", "Medan & Sumatera Utara", [97.0, 1.0, 100.5, 4.3]],
  ["aceh", "Aceh", [95.0, 2.0, 98.3, 6.1]],
  ["padang", "Sumatera Barat", [98.5, -2.5, 101.2, 0.9]],
  ["riau", "Riau & Pekanbaru", [100.0, -1.0, 103.5, 2.6]],
  ["batam", "Batam & Kepri", [103.5, -1.0, 109.0, 4.5]],
  ["palembang", "Palembang & Sumsel", [102.0, -5.0, 106.2, -1.6]],
  ["lampung", "Lampung", [103.5, -6.0, 106.0, -3.7]],
  ["sumatera", "Sumatera lainnya", [95.0, -6.0, 106.2, 6.1]],
  ["kalimantan", "Kalimantan", [108.5, -4.5, 119.2, 5.0]],
  ["sulawesi", "Sulawesi", [118.5, -6.5, 127.2, 2.5]],
  ["timur", "Maluku & Papua", [125.0, -11.0, 141.5, 3.0]],
];
const regionOf = (lng, lat) => REGIONS.find(([, , [w, s, e, n]]) => lng >= w && lng <= e && lat >= s && lat <= n)?.[0];
const onJava = (lng, lat) => lng > 105 && lng < 114.7 && lat > -8.9 && lat < -5.8;

const round = (v) => Math.round(v * 1e5) / 1e5;

/** Douglas-Peucker, tolerance in metres. */
function simplify(pts, tol = 7) {
  if (pts.length < 3) return pts;
  const kx = 111320 * Math.cos((pts[0][1] * Math.PI) / 180), ky = 110540;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const ax = pts[a][0] * kx, ay = pts[a][1] * ky, dx = pts[b][0] * kx - ax, dy = pts[b][1] * ky - ay, len = dx * dx + dy * dy;
    let max = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = pts[i][0] * kx - ax, py = pts[i][1] * ky - ay;
      const t = len ? Math.max(0, Math.min(1, (px * dx + py * dy) / len)) : 0;
      const d = Math.hypot(px - t * dx, py - t * dy);
      if (d > max) { max = d; at = i; }
    }
    if (max > tol) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/* ---------------- TransJakarta (official GTFS) ---------------- */
function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

const secs = (t) => t.split(":").reduce((a, v) => a * 60 + Number(v), 0);

async function transjakarta() {
  const dir = mkdtempSync(path.join(tmpdir(), "gtfs-"));
  const res = await fetch(GTFS_URL, { headers: { "user-agent": UA } });
  if (!res.ok) throw new Error(`GTFS ${res.status}`);
  writeFileSync(path.join(dir, "g.zip"), Buffer.from(await res.arrayBuffer()));
  execFileSync("unzip", ["-oq", "g.zip"], { cwd: dir });
  const read = (f) => parseCsv(readFileSync(path.join(dir, f), "utf8"));

  const stops = new Map(read("stops.txt").map((s) => [s.stop_id, s]));
  // Expired service calendars are dropped so old timetables are never shown as current.
  const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10).replaceAll("-", "");
  const days = new Map(read("calendar.txt").filter((c) => c.end_date >= today).map((c) => [c.service_id, ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((d) => c[d]).join("")]));
  const fares = new Map(read("fare_attributes.txt").map((f) => [f.fare_id, Number(f.price)]));
  const fareOf = new Map(read("fare_rules.txt").map((f) => [f.route_id, fares.get(f.fare_id)]));
  const freq = Map.groupBy(read("frequencies.txt"), (f) => f.trip_id);
  const times = Map.groupBy(read("stop_times.txt"), (t) => t.trip_id);
  const shapes = Map.groupBy(read("shapes.txt"), (p) => p.shape_id);
  const trips = Map.groupBy(read("trips.txt"), (t) => t.route_id);

  const routes = [];
  for (const r of read("routes.txt")) {
    const own = (trips.get(r.route_id) || []).filter((t) => days.has(t.service_id));
    // In this feed every trip is its own service pattern (full run, short turn, peak only, …) with its own
    // headways, so patterns are kept apart instead of being merged into one contradictory timetable.
    const dirs = [];
    for (const t of own) {
      const seq = (times.get(t.trip_id) || []).sort((a, b) => a.stop_sequence - b.stop_sequence);
      if (!seq.length) continue;
      const t0 = secs(seq[0].arrival_time);
      const windows = new Map();
      let daily = 0; // departures per week, to find the main pattern
      for (const f of freq.get(t.trip_id) || []) {
        const w = [days.get(t.service_id), f.start_time.slice(0, 5), f.end_time.slice(0, 5), Math.round(f.headway_secs / 60)];
        windows.set(w.join("|"), w);
        daily += ((secs(f.end_time) - secs(f.start_time)) / f.headway_secs) * w[0].replaceAll("0", "").length;
      }
      const line = (shapes.get(t.shape_id) || []).sort((a, b) => a.shape_pt_sequence - b.shape_pt_sequence).map((p) => [Number(p.shape_pt_lon), Number(p.shape_pt_lat)]);
      dirs.push({
        headsign: t.trip_headsign,
        label: t.trip_short_name || t.trip_headsign,
        way: t.direction_id,
        score: daily * seq.length,
        line: [simplify(line).map((p) => p.map(round))],
        stops: seq.map((x) => {
          const s = stops.get(x.stop_id);
          return [s.stop_name, round(Number(s.stop_lon)), round(Number(s.stop_lat)), Math.round((secs(x.arrival_time) - t0) / 60)];
        }),
        windows: [...windows.values()].sort((a, b) => b[0].localeCompare(a[0]) || a[1].localeCompare(b[1])),
      });
    }
    // Main pattern of each direction first, then the variants.
    dirs.sort((a, b) => b.score - a.score);
    const mains = ["0", "1"].map((w) => dirs.find((d) => d.way === w)).filter(Boolean);
    dirs.splice(0, dirs.length, ...mains, ...dirs.filter((d) => !mains.includes(d)));
    for (const d of dirs) { delete d.way; delete d.score; }
    if (!dirs.length) continue;
    routes.push({
      id: `tj-${r.route_id}`,
      region: "jakarta",
      mode: r.route_desc === "Mikrotrans" ? "jaklingko" : "tj",
      sub: r.route_desc === "Angkutan Umum Integrasi" ? "Non-BRT" : r.route_desc,
      code: r.route_short_name,
      name: r.route_long_name,
      color: `#${r.route_color || "1E5AA8"}`,
      net: "TransJakarta",
      op: "PT Transportasi Jakarta",
      fare: fareOf.get(r.route_id) ?? null,
      src: "gtfs",
      dirs,
    });
  }
  return { routes, updated: new Date(res.headers.get("last-modified") || Date.now()).toISOString() };
}

/* ---------------- OpenStreetMap ---------------- */
async function overpass(query, cacheName) {
  const cache = process.env.TRANSIT_CACHE && path.join(process.env.TRANSIT_CACHE, cacheName);
  if (cache && existsSync(cache)) return JSON.parse(readFileSync(cache, "utf8"));
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(OVERPASS, { method: "POST", headers: { "user-agent": UA, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ data: query }) });
    if (res.ok) {
      const json = await res.json();
      if (json.remark) throw new Error(json.remark);
      if (cache) writeFileSync(cache, JSON.stringify(json));
      return json;
    }
    if (attempt >= 4) throw new Error(`Overpass ${res.status}`);
    await new Promise((r) => setTimeout(r, 20000 * attempt));
  }
}

const AREA = `area["ISO3166-1"="ID"][admin_level=2]->.id;`;
const SELECT = `rel(area.id)["type"="route"]["route"~"^(bus|share_taxi|minibus|trolleybus|light_rail|tram|monorail|train)$"]->.r;`;

const CITY_BRT = /\btrans[ -]?[a-z]{3,}|teman bus|metro jabar|biskita|bis ?kita|suroboyo|bus tumpuk|wira ?wiri|\bbrt\b|bacitra|batik solo/i;

function modeOfOsm(t, text) {
  if (["light_rail", "tram", "monorail"].includes(t.route)) return "lrt";
  if (t.route === "train") return "rail";
  if (t.route === "share_taxi" || /angkot|angkutan|oplet|mikrolet|angkudes|bemo|pete-?pete/i.test(text)) return "angkot";
  if (/^(kabupaten|kota) /i.test(t.network || "")) return "angkot"; // regency-numbered angkot mapped as route=bus
  if (/gadjah mada|sekolah|shuttle/i.test(text)) return "bus"; // campus / school shuttles
  return CITY_BRT.test(text) ? "brt" : "bus";
}
const COLORS = { brt: "#0B7A75", bus: "#5B5F97", angkot: "#C2571A", lrt: "#8E24AA", rail: "#37474F" };

async function osm() {
  const main = await overpass(`[out:json][timeout:300];${AREA}${SELECT}.r out meta geom;`, "osm-routes.json");
  const nodes = await overpass(`[out:json][timeout:300];${AREA}${SELECT}node(r.r);out body;`, "osm-nodes.json");
  const nodeName = new Map(nodes.elements.map((n) => [n.id, n.tags?.name || ""]));
  const groups = new Map();

  for (const rel of main.elements) {
    const t = rel.tags || {};
    // Services only. route=railway is physical track (including long-closed lines), never a service.
    if (!["bus", "share_taxi", "minibus", "trolleybus", "light_rail", "tram", "monorail", "train"].includes(t.route)) continue;
    const text = `${t.network || ""} ${t.operator || ""} ${t.name || ""}`;
    if (/trans ?jakarta|mikrotrans|jaklingko/i.test(text)) continue; // official GTFS covers it
    // Only services that run today: skip plans and closed lines.
    if (/rencana|planned|proposed|usulan|non[ -]?aktif|tidak beroperasi/i.test(text) || t.state === "proposed" || t.disused === "yes" || t.abandoned === "yes") continue;
    const line = [], stops = [];
    let plats = [];
    for (const m of rel.members) {
      if (m.type === "way" && m.geometry && !/platform|stop/.test(m.role)) line.push(simplify(m.geometry.filter(Boolean).map((p) => [p.lon, p.lat])).map((p) => p.map(round)));
      else if (m.type === "node" && /stop|platform/.test(m.role)) (m.role.startsWith("stop") ? stops : plats).push([nodeName.get(m.ref) || "", round(m.lon), round(m.lat)]);
    }
    if (!line.length) continue;
    const list = (plats.length > stops.length ? plats : stops).filter((s, i, a) => !i || !s[0] || s[0] !== a[i - 1][0]);
    const all = line.flat();
    const mid = all[all.length >> 1];
    const region = regionOf(mid[0], mid[1]);
    if (!region) continue;
    let mode = modeOfOsm(t, text);
    // Rail on Java (and every Jabodetabek LRT/MRT) already comes with timetables elsewhere in the app.
    if (mode === "rail" && onJava(mid[0], mid[1])) continue;
    if (mode === "lrt" && onJava(mid[0], mid[1])) continue;
    if (t.route === "subway") continue;
    const ref = (t.ref || "").trim();
    const net = t.network || t.operator || "";
    // Both directions of one service share a group.
    const ends = (t.name || "").replace(/^[^:]*:/, "").split(/→|=>|->|<=>|⇒| - |–/).map((x) => x.trim().toLowerCase()).sort().join("|");
    const key = `${region}|${mode}|${net.toLowerCase()}|${ref ? ref.toLowerCase() : ends || rel.id}`;
    let g = groups.get(key);
    if (!g) {
      const name = (t.from && t.to && t.from !== t.to ? `${t.from} – ${t.to}` : (t.name || ref || "Rute tanpa nama").replace(/^(trans ?jogja|koridor)[^:]{0,12}:\s*/i, "").replace(/\s*[([].*(→|=>|->).*[)\]]\s*$/, "")).replace(/\s*(→|=>|->)\s*/g, " – ").slice(0, 90);
      g = {
        id: `osm-${rel.id}`, region, mode, sub: "", code: ref.slice(0, 14), name,
        color: /^#[0-9a-f]{6}$/i.test(t.colour || "") ? t.colour : COLORS[mode],
        net, op: t.operator || "", fare: null, src: "osm", edited: "", hours: "", dirs: [],
      };
      groups.set(key, g);
    }
    if (rel.timestamp > g.edited) g.edited = rel.timestamp.slice(0, 10);
    if (t.opening_hours && !g.hours) g.hours = t.opening_hours.slice(0, 60);
    const head = t.to || (t.name || "").split(/→|=>|->|⇒/).pop().replace(/[)\]]/g, "").trim();
    g.dirs.push({ headsign: head.slice(0, 80), line, stops: list, windows: [], relation: rel.id });
  }
  return { routes: [...groups.values()], updated: main.osm3s?.timestamp_osm_base || new Date().toISOString() };
}

/* ---------------- write ---------------- */
const tj = await transjakarta();
console.log("TransJakarta routes:", tj.routes.length);
const om = await osm();
console.log("OSM routes:", om.routes.length);
if (tj.routes.length < 200 || om.routes.length < 100) throw new Error("Suspiciously few routes; keeping the previous files.");

mkdirSync(OUT, { recursive: true });
const all = [...tj.routes, ...om.routes];
const index = {
  builtAt: new Date().toISOString(),
  updated: { gtfs: tj.updated, osm: om.updated },
  regions: [],
  routes: [],
};
for (const [id, name] of REGIONS) {
  const routes = all.filter((r) => r.region === id);
  if (!routes.length) continue;
  const bbox = [180, 90, -180, -90];
  const detail = {};
  for (const r of routes) {
    for (const d of r.dirs)
      for (const part of d.line)
        for (const [x, y] of part) { bbox[0] = Math.min(bbox[0], x); bbox[1] = Math.min(bbox[1], y); bbox[2] = Math.max(bbox[2], x); bbox[3] = Math.max(bbox[3], y); }
    const { dirs, ...meta } = r;
    detail[r.id] = dirs;
    const d0 = dirs[0];
    const hw = d0.windows.map((w) => w[3]);
    const wins = dirs.flatMap((d) => d.windows);
    index.routes.push({
      ...meta,
      stops: Math.max(...dirs.map((d) => d.stops.length)),
      headway: hw.length ? [Math.min(...hw), Math.max(...hw)] : null,
      first: wins.length ? wins.map((w) => w[1]).sort()[0] : "",
      last: wins.length ? wins.map((w) => w[2]).sort().at(-1) : "",
    });
  }
  const mids = routes.map((r) => { const l = r.dirs[0].line.flat(); return l[l.length >> 1]; });
  const median = (k) => mids.map((p) => p[k]).sort((a, b) => a - b)[mids.length >> 1];
  index.regions.push({ id, name, bbox: bbox.map(round), center: [median(0), median(1)], count: routes.length });
  writeFileSync(path.join(OUT, `${id}.json`), JSON.stringify(detail));
}
const collator = new Intl.Collator("id", { numeric: true });
const rank = (r) => (r.mode === "tj" ? (r.sub === "BRT" ? 0 : 2) : { brt: 1, jaklingko: 3, lrt: 4, rail: 5, bus: 6, angkot: 7 }[r.mode]);
index.routes.sort((a, b) => rank(a) - rank(b) || collator.compare(a.code || "~", b.code || "~") || collator.compare(a.name, b.name));
writeFileSync(path.join(OUT, "index.json"), JSON.stringify(index));
console.log(index.regions.map((r) => `${r.name}: ${r.count}`).join("\n"));
