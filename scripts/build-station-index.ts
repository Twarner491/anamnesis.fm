// Measures, on archive.org, how many recordings every station has for each genre and decade,
// and writes shared/station-index.json. The dials use it to show only positions that have
// something to play, and the API uses it to skip stations with nothing for the current dials.
//
// Run from the project folder (needs internet access to archive.org):
//   npm run stations:index
//
// Safe to re-run any time; it takes a few minutes.

import { writeFile } from 'node:fs/promises';
import { buildExternalLists } from './build-external-lists.ts';
import {
  STATIONS, DECADES, stationKey, stationGenres, stationQuery, broadcastYear,
  type Station, type Genre, type StationIndex,
} from '../shared/stations.ts';

const UA = { 'User-Agent': 'anamnesis.fm station index (https://anamnesis.fm)' };
const CONCURRENCY = 4;

async function get(url: string): Promise<any> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60000) });
      if (response.status === 429 || response.status >= 500) throw new Error(`HTTP ${response.status}`);
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      return await response.json();
    } catch (error) {
      if (attempt >= 4) throw error;
      await new Promise(r => setTimeout(r, 2000 * attempt));
    }
  }
}

/** Exact number of items matching a query. */
async function count(query: string): Promise<number> {
  const params = new URLSearchParams({ q: query, rows: '0', output: 'json' });
  const data = await get(`https://archive.org/advancedsearch.php?${params}`);
  return data.response?.numFound ?? 0;
}

/** Every item matching a query (identifier, title, year), via the scrape API. */
async function allItems(query: string): Promise<Record<string, unknown>[]> {
  const items: Record<string, unknown>[] = [];
  let cursor: string | undefined;
  do {
    const params = new URLSearchParams({ q: query, fields: 'identifier,title,year', count: '10000' });
    if (cursor) params.set('cursor', cursor);
    const data = await get(`https://archive.org/services/search/v1/scrape?${params}`);
    items.push(...(data.items || []));
    cursor = data.cursor;
  } while (cursor);
  return items;
}

const decadeOf = (year: number) => Math.floor(year / 10) * 10;

// Stations outside archive.org: make sure their lists exist, then load them (after writing).
await buildExternalLists();
const external = await import('../shared/external.ts');

/** Count an outside station's whole broadcasts, per decade where dated. */
async function measureExternal(station: Station): Promise<Record<string, number>> {
  const recordings = await external.externalRecordings(station, async url => {
    const response = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
    return response.text();
  });
  const bucket: Record<string, number> = { total: 0 };
  for (const recording of recordings) {
    if (!external.longEnough(station, recording)) continue;
    bucket.total++;
    const year = external.externalYear(station, recording);
    if (year === null) continue;
    const key = String(decadeOf(year));
    bucket[key] = (bucket[key] ?? 0) + 1;
  }
  return bucket;
}

async function measure(station: Station, genre: Genre | null): Promise<Record<string, number>> {
  const bucket: Record<string, number> = {};
  const base = stationQuery(station, null, genre, null);
  if (!base) return { total: 0 };
  if (!station.years) {
    // No reliable broadcast dates: plays only with the era dial on ALL.
    bucket.total = await count(base);
    return bucket;
  }
  if (station.yearField) {
    bucket.total = 0;
    for (const decade of DECADES) {
      const era: [number, number] = [decade, decade + 9];
      if (station.years[0] > era[1] || station.years[1] < era[0]) continue;
      const query = stationQuery(station, null, genre, era)!;
      const n = await count(query);
      if (n) bucket[String(decade)] = n;
      bucket.total += n;
    }
    // Recordings with no usable year still play with the era dial on ALL.
    bucket.total = Math.max(bucket.total, await count(base));
    return bucket;
  }
  // Dates live in titles and identifiers: read every item.
  const items = await allItems(base);
  bucket.total = items.length;
  for (const item of items) {
    const year = broadcastYear(station, item);
    if (year === null) continue;
    const key = String(decadeOf(year));
    bucket[key] = (bucket[key] ?? 0) + 1;
  }
  return bucket;
}

async function indexStation(station: Station): Promise<Record<string, Record<string, number>>> {
  if (station.source) return { all: await measureExternal(station) };
  const entry: Record<string, Record<string, number>> = { all: await measure(station, null) };
  for (const genre of stationGenres(station)) {
    if (station.genres.includes(genre)) continue; // same as 'all'
    entry[genre] = await measure(station, genre);
  }
  return entry;
}

const index: StationIndex = { generated: new Date().toISOString(), stations: {} };
// --only-missing: keep existing counts and measure only stations not in the index yet (quick, after adding stations).
const onlyMissing = process.argv.includes('--only-missing');
if (onlyMissing) {
  const current = (await import('../shared/station-index.json', { with: { type: 'json' } })).default as StationIndex;
  for (const station of STATIONS) {
    const key = stationKey(station);
    if (current.stations[key]) index.stations[key] = current.stations[key];
  }
}
const queue = STATIONS.filter(s => !index.stations[stationKey(s)]);
let done = 0;
const failed: string[] = [];

await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (queue.length) {
    const station = queue.shift()!;
    try {
      index.stations[stationKey(station)] = await indexStation(station);
      const all = index.stations[stationKey(station)].all;
      console.log(`[${++done}/${queue.length + done}] ${station.name}: ${all.total} recordings`);
    } catch (error) {
      failed.push(station.name);
      console.warn(`[${++done}] ${station.name}: FAILED (${(error as Error).message})`);
    }
  }
}));

// Keep a stable order so the file diffs cleanly.
const sorted: StationIndex = { generated: index.generated, stations: {} };
for (const station of STATIONS) {
  const key = stationKey(station);
  if (index.stations[key]) sorted.stations[key] = index.stations[key];
}
await writeFile(new URL('../shared/station-index.json', import.meta.url), JSON.stringify(sorted, null, 1) + '\n');

const empty = STATIONS.filter(s => sorted.stations[stationKey(s)]?.all.total === 0).map(s => s.name);
console.log(`\nWrote shared/station-index.json (${Object.keys(sorted.stations).length} stations).`);
if (empty.length) console.log(`No recordings found for: ${empty.join(', ')}`);
if (failed.length) console.log(`Could not reach archive.org for: ${failed.join(', ')} (they use their date ranges until re-run).`);
