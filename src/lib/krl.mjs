// Rebuilds KRL Jabodetabek trips from the live station boards of the public
// ShioriLabs commute API (ODbL 1.0). Shared by the server (auto refresh) and
// scripts/sync-krl.mjs (refreshes the bundled snapshot).

export const SHIORI = 'https://api.commute.shiorilabs.id';

// Line codes that are replaced by live data. Other KRL lines (Merak) keep the bundled timetable.
const LINE = { B: 'krl-b', C: 'krl-c', R: 'krl-r', T: 'krl-t', TP: 'krl-tp' };

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

async function getJSON(url) {
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'pantau-kereta-sync/1.0' }, signal: AbortSignal.timeout(30000), cache: 'no-store' });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return await r.json();
    } catch (e) {
      last = e;
      await new Promise((res) => setTimeout(res, 800 * (i + 1)));
    }
  }
  throw last;
}

const toSec = (hms) => {
  const [h, m] = hms.split(':').map(Number);
  return h * 3600 + m * 60;
};

/** Shortest station path over the line's track sections (for trains that pass stations without stopping). */
function pathBetween(adj, a, b) {
  const prev = new Map([[a, null]]);
  const queue = [a];
  while (queue.length) {
    const x = queue.shift();
    if (x === b) {
      const out = [];
      for (let c = b; c !== null; c = prev.get(c)) out.unshift(c);
      return out;
    }
    for (const y of adj.get(x) || []) if (!prev.has(y)) { prev.set(y, x); queue.push(y); }
  }
  return null;
}

/**
 * @param network public/data/network.json
 * @returns {{trips: any[], sourceUpdatedAt: string, stations: number}}
 */
export async function fetchKrlTrips(network) {
  const stations = (await getJSON(`${SHIORI}/stations`)).data.filter((s) => s.id.startsWith('KCI-'));
  const known = new Set(network.stations.map((s) => s.id));
  const byName = new Map();
  for (const s of network.stations) if (s.sys.includes('krl')) byName.set(norm(s.name), s.id);
  for (const s of stations) if (known.has(s.code)) { byName.set(norm(s.name), s.code); byName.set(norm(s.officialName), s.code); }

  const rows = [];
  let failed = 0;
  const queue = stations.filter((s) => known.has(s.code));
  const total = queue.length;
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let s; (s = queue.pop()); ) {
      try {
        const d = (await getJSON(`${SHIORI}/stations/KCI/${s.code}/timetable`)).data || [];
        for (const e of d) rows.push({ ...e, code: s.code });
      } catch {
        failed++;
      }
    }
  }));
  if (failed > 3) throw new Error(`${failed} of ${total} station boards failed`);

  const adj = new Map();
  for (const key of Object.keys(network.segs)) {
    const [a, b] = key.split('>');
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a).push(b);
    adj.get(b).push(a);
  }

  const groups = new Map();
  let sourceUpdatedAt = '';
  for (const r of rows) {
    if (!LINE[r.lineCode]) continue;
    if (r.updatedAt > sourceUpdatedAt) sourceUpdatedAt = r.updatedAt;
    if (!groups.has(r.tripNumber)) groups.set(r.tripNumber, []);
    groups.get(r.tripNumber).push(r);
  }

  const trips = [];
  for (const [num, list] of groups) {
    let stops = list.map((r) => ({ id: r.code, t: toSec(r.estimatedDeparture) }));
    const times = stops.map((s) => s.t);
    // a run that crosses midnight: early-morning stops belong to the same service day
    if (Math.max(...times) - Math.min(...times) > 43200) stops.forEach((s) => { if (s.t < 43200) s.t += 86400; });
    stops.sort((a, b) => a.t - b.t);
    const head = list[0].boundFor;
    const end = byName.get(norm(head));
    if (end && stops[stops.length - 1].id !== end) {
      let t = toSec(list[0].estimatedArrival);
      const last = stops[stops.length - 1];
      while (t <= last.t) t += 86400;
      if (t - last.t < 3600) stops.push({ id: end, t });
    }
    if (stops.length < 2) continue;

    const sids = [stops[0].id];
    const dep = [stops[0].t];
    const flags = [1];
    for (let i = 1; i < stops.length; i++) {
      const a = stops[i - 1];
      const b = stops[i];
      const path = pathBetween(adj, a.id, b.id);
      if (path && path.length > 2) {
        for (let k = 1; k < path.length - 1; k++) {
          sids.push(path[k]);
          dep.push(Math.round(a.t + ((b.t - a.t) * k) / (path.length - 1)));
          flags.push(0);
        }
      }
      sids.push(b.id);
      dep.push(b.t);
      flags.push(1);
    }
    trips.push([num, LINE[list[0].lineCode], head, sids, dep, null, flags.every(Boolean) ? null : flags]);
  }
  if (trips.length < 900) throw new Error(`Only ${trips.length} KRL trips, snapshot rejected`);
  trips.sort((a, b) => a[4][0] - b[4][0]);
  return { trips, sourceUpdatedAt, stations: total - failed };
}

/** Replace the KRL lines covered by the live snapshot inside a bundled trips file. */
export function mergeKrl(base, snapshot) {
  const live = new Set(Object.values(LINE));
  const keep = (list) => (list || []).filter((t) => !live.has(t[1]));
  return {
    ...base,
    weekday: [...keep(base.weekday), ...snapshot.trips],
    weekend: [...keep(base.weekend), ...snapshot.trips],
    meta: { ...base.meta, krlLive: { sourceUpdatedAt: snapshot.sourceUpdatedAt, fetchedAt: snapshot.fetchedAt, trips: snapshot.trips.length } },
  };
}
