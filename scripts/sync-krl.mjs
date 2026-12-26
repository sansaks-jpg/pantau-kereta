// Refresh the bundled KRL timetable: node scripts/sync-krl.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { fetchKrlTrips, mergeKrl } from '../src/lib/krl.mjs';

const network = JSON.parse(await readFile('public/data/network.json', 'utf8'));
const base = JSON.parse(await readFile('public/data/trips.json', 'utf8'));
const snapshot = await fetchKrlTrips(network);
snapshot.fetchedAt = new Date().toISOString();
await writeFile('public/data/trips.json', JSON.stringify(mergeKrl(base, snapshot)));
console.log(`KRL trips: ${snapshot.trips.length}, stations: ${snapshot.stations}, source updated ${snapshot.sourceUpdatedAt}`);
