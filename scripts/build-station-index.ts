// Measures, on archive.org, how many recordings every station has for each genre and decade,
// and writes shared/station-index.json. The dials use it to show only positions that have
// something to play, and the API uses it to skip stations with nothing for the current dials.
//
// Run from the project folder (needs internet access to archive.org):
//   npm run stations:index
//
// Safe to re-run any time; it takes a few minutes.
//
// Only recordings that will really play are counted (a whole broadcast in one file or in parts, not
// locked by archive.org), checked with the same rules the player uses (shared/playable.ts): every
// recording where there are only a few, a random sample where there are many. So the dials never
// offer a position with nothing behind it. Checks are remembered for a month (node_modules/.cache).

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { isPlayable } from '../shared/playable.ts';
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

/**
 * Every item matching a query (identifier, title, year). Up to 10,000 come in one ordinary search,
 * the same kind the radio itself uses; the scrape API, only for bigger stations, misreads some
 * queries (Rádio Tupi's came back as unrelated films).
 */
async function allItems(query: string): Promise<Record<string, unknown>[]> {
  const n = await count(query);
  if (n <= 10000) {
    if (!n) return [];
    const params = new URLSearchParams({ q: query, rows: String(n), output: 'json' });
    for (const field of ['identifier', 'title', 'year']) params.append('fl[]', field);
    const data = await get(`https://archive.org/advancedsearch.php?${params}`);
    return data.response?.docs || [];
  }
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

// ── Will it really play? ────────────────────────────────────────────
/** Positions with this many recordings or fewer are checked recording by recording (a lone whole
 * broadcast among dozens of clips still counts, and nothing is counted that isn't there)… */
const EXACT = 50;
/** …bigger ones by a random sample of this many… */
const SAMPLE = 8;
/** …and when none of those plays, this many more before deciding none do (some stations are mostly clips). */
const SAMPLE_MAX = 32;
const CACHE_FILE = new URL('../node_modules/.cache/anamnesis-playable.json', import.meta.url);
const CACHE_MS = 30 * 24 * 60 * 60 * 1000;
let playableCache: Record<string, { ok: boolean; at: number }> = {};
try { playableCache = JSON.parse(await readFile(CACHE_FILE, 'utf8')); } catch { /* first run */ }
const checking = new Map<string, Promise<boolean>>();
let checks = 0;

function playable(identifier: string, short: boolean): Promise<boolean> {
  const key = short ? `${identifier}#short` : identifier;
  const hit = playableCache[key];
  if (hit && Date.now() - hit.at < CACHE_MS) return Promise.resolve(hit.ok);
  if (!checking.has(key)) {
    checking.set(key, (async () => {
      checks++;
      try {
        const ok = isPlayable(await get(`https://archive.org/metadata/${encodeURIComponent(identifier)}`), short);
        playableCache[key] = { ok, at: Date.now() };
        return ok;
      } catch {
        return true; // couldn't check (archive.org busy): don't hide it
      }
    })());
  }
  return checking.get(key)!;
}

const shuffled = <T>(list: T[]) => list.map(v => [Math.random(), v] as const).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

/** How many of `total` recordings will play, from these identifiers: all checked when they're all of them and few. */
async function playableCount(station: Station, identifiers: string[], total = identifiers.length): Promise<number> {
  if (!total || !identifiers.length) return 0;
  const exact = identifiers.length >= total && total <= EXACT;
  const pick = exact ? identifiers : shuffled(identifiers).slice(0, SAMPLE_MAX);
  let ok = 0;
  let checked = 0;
  for (const id of pick) {
    if (!exact && checked >= SAMPLE && ok > 0) break;
    checked++;
    if (await playable(id, !!station.shortEpisodes)) ok++;
  }
  if (exact) return ok;
  return ok ? Math.max(1, Math.round(total * ok / checked)) : 0;
}

/** A random handful of a query's identifiers (all of them, when there are few). */
async function someIdentifiers(query: string, total: number): Promise<string[]> {
  if (!total) return [];
  const params = new URLSearchParams({ q: query, rows: String(total <= EXACT ? EXACT : SAMPLE_MAX), output: 'json' });
  params.append('fl[]', 'identifier');
  params.append('sort[]', 'random');
  const data = await get(`https://archive.org/advancedsearch.php?${params}`);
  return (data.response?.docs || []).map((d: { identifier?: string }) => d.identifier).filter(Boolean);
}

// Stations outside archive.org: make sure their lists exist, then load them (after writing).
await buildExternalLists();
const external = await import('../shared/external.ts');

/** Count an outside station's whole broadcasts, per decade where dated. */
async function measureExternal(station: Station): Promise<Record<string, Record<string, number>>> {
  const recordings = await external.externalRecordings(station, async url => {
    const response = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
    return response.text();
  });
  // A station whose recordings each say their genre (talk, songs, plays) is counted per genre too,
  // so a talk programme never makes the folk dial light up.
  const entry: Record<string, Record<string, number>> = { all: { total: 0 } };
  const add = (key: string, year: number | null) => {
    const bucket = (entry[key] ??= { total: 0 });
    bucket.total++;
    if (year !== null) bucket[String(decadeOf(year))] = (bucket[String(decadeOf(year))] ?? 0) + 1;
  };
  for (const recording of recordings) {
    if (!external.longEnough(station, recording)) continue;
    const year = external.externalYear(station, recording);
    add('all', year);
    for (const genre of recording.genres ?? []) add(genre, year);
  }
  return entry;
}

async function measure(station: Station, genre: Genre | null): Promise<Record<string, number>> {
  const bucket: Record<string, number> = {};
  const base = stationQuery(station, null, genre, null);
  if (!base) return { total: 0 };
  const verified = async (query: string) => {
    const n = await count(query);
    return playableCount(station, await someIdentifiers(query, n), n);
  };
  if (!station.years) {
    // No reliable broadcast dates: plays only with the era dial on ALL.
    bucket.total = await verified(base);
    return bucket;
  }
  if (station.yearField) {
    let sum = 0;
    for (const decade of DECADES) {
      const era: [number, number] = [decade, decade + 9];
      if (station.years[0] > era[1] || station.years[1] < era[0]) continue;
      const n = await verified(stationQuery(station, null, genre, era)!);
      if (n) bucket[String(decade)] = n;
      sum += n;
    }
    // Recordings with no usable year still play with the era dial on ALL.
    bucket.total = Math.max(sum, await verified(base));
    return bucket;
  }
  // Dates live in titles and identifiers: read every item.
  const items = await allItems(base);
  const byDecade = new Map<string, string[]>();
  for (const item of items) {
    const year = broadcastYear(station, item);
    if (year === null) continue;
    const key = String(decadeOf(year));
    byDecade.set(key, [...(byDecade.get(key) || []), String(item.identifier)]);
  }
  for (const [key, identifiers] of byDecade) {
    const n = await playableCount(station, identifiers);
    if (n) bucket[key] = n;
  }
  bucket.total = await playableCount(station, items.map(item => String(item.identifier)));
  return bucket;
}

async function indexStation(station: Station): Promise<Record<string, Record<string, number>>> {
  if (station.source) return measureExternal(station);
  const entry: Record<string, Record<string, number>> = { all: await measure(station, null) };
  const hasShows = Object.keys(station.genreQueries ?? {}).length > 0;
  for (const genre of stationGenres(station)) {
    // A station's own genre is the same as 'all', unless it also has shows filed under other
    // genres: then those are left out of it (Rádio Tupi's samba show isn't drama).
    if (station.genres.includes(genre) && !hasShows) continue;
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

await mkdir(new URL('../node_modules/.cache/', import.meta.url), { recursive: true });
await writeFile(CACHE_FILE, JSON.stringify(playableCache));
console.log(`Checked ${checks} recordings for whole, playable broadcasts.`);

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
