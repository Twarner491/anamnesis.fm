// Cloudflare Worker for anamnesis.fm API proxy
// Handles Archive.org API requests to avoid CORS issues

interface Env {
  CORS_ORIGIN: string;
  LISTENERS?: KVNamespace; // Optional KV namespace for listener tracking
}

import {externalRecordings, longEnough, externalYear, externalIdentifier, allowedExternal} from '../../shared/external';
import {MIN_RECORDING_SECONDS, DECADES, stationRegions, stationGenres, matchingStations, parseEra, lengthSeconds, stationQuery, broadcastYear, indexedCount, type Station, type Region, type Genre} from '../../shared/stations';
import {playableAudio, type ArchiveItemData} from '../../shared/playable';
import {BACKUP_CODE, MAX_BACKUP_BYTES, cleanBackup, mergeBackups} from '../../shared/favourites-backup.ts';

export default {
  async fetch(request: Request, env: Env, ctx?: {waitUntil(promise: Promise<unknown>): void}): Promise<Response> {
    const url = new URL(request.url);
    const allowed = new Set([env.CORS_ORIGIN || 'https://anamnesis.fm', 'https://www.anamnesis.fm']);
    const origin = request.headers.get('Origin');
    const corsOrigin = origin && allowed.has(origin) ? origin : (env.CORS_ORIGIN || 'https://anamnesis.fm');

    // Handle CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': corsOrigin,
          'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
          'Vary': 'Origin',
          'Access-Control-Allow-Headers': 'Content-Type, Range',
          'Access-Control-Max-Age': '86400',
        },
      });
    }

    // Add CORS headers to all responses
    const corsHeaders = {
      'Access-Control-Allow-Origin': corsOrigin,
      'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
      'Vary': 'Origin',
    };

    try {
      // Route requests
      if (url.pathname === '/api/search') {
        return await handleSearch(url, corsHeaders, promise => ctx?.waitUntil(promise));
      } else if (url.pathname === '/api/penguin-radio') {
        // Easter egg: Antarctica's Penguin Radio - SoundCloud playlist
        return await handlePenguinRadio(corsHeaders);
      } else if (url.pathname.startsWith('/api/soundcloud-stream/')) {
        // Stream audio from SoundCloud
        const trackUrl = decodeURIComponent(url.pathname.replace('/api/soundcloud-stream/', ''));
        return await handleSoundCloudStream(trackUrl, request, corsHeaders);
      } else if (url.pathname.startsWith('/api/metadata/')) {
        const id = decodeURIComponent(url.pathname.replace('/api/metadata/', ''));
        return await handleMetadata(id, corsHeaders, url.searchParams.get('short') === '1');
      } else if (url.pathname === '/api/external') {
        return await handleExternalStream(url.searchParams.get('u') || '', request, corsHeaders);
      } else if (url.pathname.startsWith('/api/stream/')) {
        const path = url.pathname.replace('/api/stream/', '');
        return await handleStream(path, request, corsHeaders);
      } else if (url.pathname === '/api/heartbeat') {
        return await handleHeartbeat(env, corsHeaders, request);
      } else if (url.pathname === '/api/listeners') {
        return await handleListenerCount(env, corsHeaders);
      } else if (url.pathname.startsWith('/api/favourites/')) {
        return await handleFavouritesBackup(url.pathname.slice('/api/favourites/'.length), request, env, corsHeaders);
      } else if (url.pathname === '/api/favourites-backup') {
        return await handleAllFavourites(url, env, corsHeaders);
      } else {
        return new Response('Not found', {
          status: 404,
          headers: corsHeaders,
        });
      }
    } catch (error) {
      console.error('Worker error:', error);
      return new Response(
        JSON.stringify({ error: 'Internal server error' }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }
  },
};

/**
 * fetch with a time limit on the response starting, not on the whole body:
 * a broadcast can take an hour to stream, and aborting would cut it off mid-play.
 */
export async function fetchStarting(url: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, {...init, signal: controller.signal});
  } finally {
    clearTimeout(timer);
  }
}

/** Only audio files may be streamed through the proxy. */
export const STREAMABLE = /\.(mp3|ogg|oga|m4a|flac|wav)$/i;

function textValue(value: unknown): string | undefined {
  if (Array.isArray(value)) return value.filter(v => typeof v === 'string').join(', ') || undefined;
  return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : undefined;
}

const REGION_ALIASES: Record<string, Region> = {
  'north america': 'north-america', 'south america': 'south-america', europe: 'europe', uk: 'uk', 'united kingdom': 'uk', asia: 'asia',
  'middle east': 'middle-east', africa: 'africa', australia: 'australia', oceania: 'australia',
};
const GENRE_IDS = new Set<Genre>(['folk', 'jazz-soul', 'hiphop', 'classical', 'country-blues', 'electronic', 'rock', 'reggae', 'world', 'drama-comedy', 'news-talk', 'tango', 'folklore', 'samba', 'highlife', 'filmi', 'persian', 'pirate']);

function toRegion(value: string | null): Region | null | undefined {
  if (!value) return null;
  const key = value.toLowerCase();
  if ((Object.values(REGION_ALIASES) as string[]).includes(key)) return key as Region;
  return REGION_ALIASES[key];
}

function toGenre(value: string | null): Genre | null | undefined {
  if (!value) return null;
  return GENRE_IDS.has(value as Genre) ? value as Genre : undefined;
}

// How many stations one search draws from, and how many recordings each may contribute.
// Every matching station has the same chance, however big its archive is.
const STATIONS_PER_SEARCH = 8;
const ITEMS_PER_STATION = 4;

interface SearchItem {
  identifier: string;
  title: string;
  creator?: string;
  date?: string;
  station: string;
  shortEpisodes?: boolean;
  /** Where and what this recording is, so a favourite can be found again with the dials. */
  regions: Region[];
  genres: Genre[];
  /** Outside archive.org: play this address directly (through /api/external), no metadata lookup. */
  audioUrl?: string;
  /** Length in seconds, when the source gives it */
  seconds?: number;
}

const ROWS = 50;
// Answer as soon as this many stations have recordings, or after the deadline,
// rather than waiting for archive.org's slowest reply.
const ENOUGH_STATIONS = 3;
const SOFT_DEADLINE_MS = 2500;
const HARD_DEADLINE_MS = 7000;

// Archive search pages are remembered for a while, so turning back to a dial position
// asks archive.org nothing and keeps the radio working through its slow spells.
const SEARCH_CACHE_MS = 30 * 60 * 1000;
const SEARCH_CACHE_SIZE = 500;
const searchCache = new Map<string, {at: number; value: unknown}>();

/** Forget remembered searches (for tests). */
export function clearSearchCache() { searchCache.clear(); lastAnswer.clear(); }

/**
 * Answers remembered for a while, so repeated searches don't ask archive.org again.
 * Only finished answers are shared: a Worker can't wait on another visitor's request still in flight
 * (it may never resolve for this one), so two identical searches at once each fetch for themselves.
 */
export async function cachedJson<T>(url: string, load: () => Promise<T>, ttl = SEARCH_CACHE_MS): Promise<T> {
  const hit = searchCache.get(url);
  if (hit && Date.now() - hit.at < ttl) return hit.value as T;
  let value: T;
  try {
    value = await load();
  } catch (error) {
    // archive.org is having a slow or bad moment: an older answer beats none.
    if (hit) return hit.value as T;
    throw error;
  }
  searchCache.set(url, {at: Date.now(), value});
  if (searchCache.size > SEARCH_CACHE_SIZE) searchCache.delete(searchCache.keys().next().value!);
  return value;
}

/** The genres a single recording belongs to: the station's own, its show's, and the one searched for. */
export function recordingGenres(station: Station, doc: Record<string, unknown>, searched: Genre | null): Genre[] {
  const genres = new Set<Genre>(station.genres);
  const collections = Array.isArray(doc.collection) ? doc.collection : [doc.collection];
  for (const c of collections) if (typeof c === 'string') station.shows?.[c]?.forEach(g => genres.add(g));
  if (searched) genres.add(searched);
  return [...genres];
}

const FEED_CACHE_MS = 60 * 60 * 1000;

/** A podcast feed's text, remembered for an hour (feeds are large and change slowly). */
function feedText(feed: string): Promise<string> {
  return cachedJson(`feed:${feed}`, async () => {
    const response = await fetch(feed, {
      headers: {'User-Agent': 'anamnesis.fm/1.0 (+https://anamnesis.fm)'},
      // Big feeds (hundreds of episodes) can take a while; searches don't wait for them, and they're cached after.
      signal: AbortSignal.timeout(30000),
      cf: {cacheTtl: 3600, cacheEverything: true},
    });
    if (!response.ok) throw new Error(`Feed returned ${response.status}`);
    return await response.text();
  }, FEED_CACHE_MS);
}

/** Recordings from a station outside archive.org, matched to the era by their dates. */
export async function searchExternal(station: Station, genre: Genre | null, era: [number, number] | null, region: Region | null): Promise<SearchItem[]> {
  const recordings = await externalRecordings(station, feedText);
  const items: SearchItem[] = [];
  for (const recording of recordings) {
    if (!longEnough(station, recording)) continue;
    const year = externalYear(station, recording);
    if (era && (year === null || year < era[0] || year > era[1])) continue;
    // A station whose recordings differ (songs, talk, plays) says which each one is.
    if (genre && recording.genres && !recording.genres.includes(genre)) continue;
    items.push({
      identifier: externalIdentifier(station, recording), title: recording.title, creator: station.name,
      date: year ? String(year) : undefined, station: station.name,
      regions: [...new Set<Region>([...station.regions, ...(region ? [region] : [])])],
      genres: [...new Set<Genre>([...(recording.genres ?? station.genres), ...(genre ? [genre] : [])])],
      audioUrl: recording.url,
      ...(recording.seconds ? {seconds: recording.seconds} : {}),
    });
  }
  // A random handful, so big lists still play everything over time.
  return shuffleArray(items).slice(0, ROWS);
}

/** archive.org answers up to 10,000 results deep: big stations play from all of them, not just their most downloaded. */
const MAX_PAGES = 10000 / ROWS;

/**
 * How many result pages to pick from at random. Stations dated by their titles can't be searched by year,
 * so they're filtered after fetching: they still use every page when enough of each page is in the era
 * (otherwise the same top 50 would play every time), and only the first page when the era is a sliver of them.
 */
export function searchPages(station: Station, genre: Genre | null, era: [number, number] | null): number {
  const pagesFor = (n: number) => Math.max(1, Math.min(MAX_PAGES, Math.ceil(n / ROWS)));
  if (!era || station.yearField) return pagesFor(indexedCount(station, genre, era) ?? indexedCount(station, genre, null) ?? 0);
  const total = indexedCount(station, genre, null) ?? 0;
  const inEra = indexedCount(station, genre, era) ?? 0;
  return total && (inEra * ROWS) / total >= IN_ERA_PER_PAGE ? pagesFor(total) : 1;
}

/** Every page is used when a page should hold at least this many recordings from the era. */
const IN_ERA_PER_PAGE = 3;

/**
 * For a station dated by its titles where the era is only a sliver (Radio Ceylon's dozen 2010s
 * broadcasts among nearly two thousand), search the titles for the era's years directly, so the
 * few that fit are found instead of hoping one is on the first page.
 */
export function narrowToEra(station: Station, genre: Genre | null, era: [number, number] | null, query: string): string {
  if (!era || station.yearField || !station.years) return query;
  if (searchPages(station, genre, era) > 1 || (indexedCount(station, genre, null) ?? 0) <= WHOLE_LIST_MAX) return query;
  return yearsInTitles(station, era, query) ?? query;
}

/**
 * A title-dated station up to this size is fetched whole when the era is a sliver of it, and its
 * broadcasts picked by date exactly as the station index counted them (dates can be in the archive
 * address rather than the title, e.g. Armed Forces Radio Service).
 */
const WHOLE_LIST_MAX = 2500;

export function wholeListRows(station: Station, genre: Genre | null, era: [number, number] | null): number {
  if (!era || station.yearField || searchPages(station, genre, era) > 1) return 0;
  const total = indexedCount(station, genre, null) ?? 0;
  return total > ROWS && total <= WHOLE_LIST_MAX ? total + 50 : 0;
}

/** The query limited to titles naming one of the era's years (within the station's own years). */
function yearsInTitles(station: Station, era: [number, number], query: string): string | null {
  if (!station.years) return null;
  const from = Math.max(era[0], station.years[0]);
  const to = Math.min(era[1], station.years[1]);
  if (from > to) return null;
  const years = Array.from({length: to - from + 1}, (_, i) => String(from + i));
  return `(${query}) AND title:(${years.join(' OR ')})`;
}

/** The last search answer from each station (any page), for when archive.org doesn't answer. */
const lastAnswer = new Map<string, unknown>();

/** Lets a slow archive.org search finish after the answer has gone, so it's saved for the next try. */
type KeepGoing = (promise: Promise<unknown>) => void;

/**
 * A page archive.org was slow to answer, per search: the next try asks for the same page, which by then
 * has usually arrived and been saved, instead of starting another slow search on a different page.
 */
const slowPage = new Map<string, {page: number; at: number}>();
const SLOW_PAGE_MS = 2 * 60 * 1000;

async function searchStation(station: Station, query: string, genre: Genre | null, era: [number, number] | null, region: Region | null = null, keepGoing: KeepGoing = () => {}, narrowed = false): Promise<SearchItem[]> {
  const original = query;
  if (!narrowed) query = narrowToEra(station, genre, era, query);
  narrowed ||= query !== original;
  const rows = narrowed ? ROWS : wholeListRows(station, genre, era) || ROWS;
  const fetchPage = async (page: number) => {
    const params = new URLSearchParams({q: query, rows: String(rows), page: String(page), output: 'json'});
    for (const field of ['identifier', 'title', 'date', 'year', 'creator', 'collection']) params.append('fl[]', field);
    params.set('sort[]', 'downloads desc');
    const searchUrl = `https://archive.org/advancedsearch.php?${params}`;
    return cachedJson(searchUrl, async () => {
      const response = await fetch(searchUrl, {
        headers: {'User-Agent': 'anamnesis.fm/1.0'},
        // Generous: a slow answer still arrives and is saved for the next try (see slowPage).
        signal: AbortSignal.timeout(25000),
        cf: {cacheTtl: 3600, cacheEverything: true},
      });
      if (!response.ok) throw new Error(`Archive search returned ${response.status}`);
      const data = await response.json() as {error?: string; response?: {docs?: Record<string, unknown>[]; numFound?: number}};
      if (data.error || !data.response) throw new Error('Invalid Archive search response');
      return data.response;
    });
  };
  // A random page spreads plays across the whole archive, not just its most-downloaded items.
  // The index says how many recordings there are, so the page always exists: one request.
  // Stations whose year must be read from titles are filtered after fetching (see searchPages).
  // A title-year search is small and exact: its first page holds them all.
  const pages = narrowed || rows > ROWS ? 1 : searchPages(station, genre, era);
  let result: Awaited<ReturnType<typeof fetchPage>>;
  try {
    const slow = slowPage.get(query);
    const retry = !!slow && Date.now() - slow.at < SLOW_PAGE_MS && slow.page <= pages;
    const page = retry ? slow!.page : 1 + Math.floor(Math.random() * pages);
    const answer = fetchPage(page);
    // Finishes (and is saved) even after this answer has gone…
    keepGoing(answer.catch(() => {}));
    // …and if it misses the answer, the next try asks for this same page.
    const missed = setTimeout(() => slowPage.set(query, {page, at: Date.now()}), HARD_DEADLINE_MS - 500);
    try {
      result = await answer;
    } finally {
      clearTimeout(missed);
    }
    if (retry) slowPage.delete(query);
    lastAnswer.set(query, result);
  } catch (error) {
    // That page didn't come back: use the last page this station did answer with, if there is one.
    const earlier = lastAnswer.get(query);
    if (!earlier) throw error;
    result = earlier as typeof result;
  }
  const items: SearchItem[] = [];
  for (const doc of result.docs || []) {
    if (typeof doc.identifier !== 'string') continue;
    const year = broadcastYear(station, doc);
    if (era) {
      const wholeStationInEra = station.years && station.years[0] >= era[0] && station.years[1] <= era[1];
      if (!wholeStationInEra && (year === null || year < era[0] || year > era[1])) continue;
    }
    items.push({
      identifier: doc.identifier, title: textValue(doc.title) || doc.identifier, creator: textValue(doc.creator),
      date: year ? String(year) : undefined, station: station.name,
      ...(station.shortEpisodes ? {shortEpisodes: true} : {}),
      regions: [...new Set<Region>([...station.regions, ...(region ? [region] : [])])],
      genres: recordingGenres(station, doc, genre),
    });
  }
  // A station dated by its titles whose random page held nothing from the era (many of its items are
  // undated): look for the era's years in the titles instead, so the dial position still plays.
  if (!items.length && era && !station.yearField && !narrowed) {
    const byYear = yearsInTitles(station, era, original);
    if (byYear) return searchStation(station, byYear, genre, era, region, keepGoing, true);
  }
  return items;
}

async function handleSearch(url: URL, corsHeaders: Record<string, string>, keepGoing: KeepGoing = () => {}, anyDecade = false): Promise<Response> {
  const eraParam = url.searchParams.get('era');
  if (eraParam && !/^\d{4}-\d{4}$/.test(eraParam)) {
    return Response.json({error: 'Invalid era'}, {status: 400, headers: corsHeaders});
  }
  let era = parseEra(eraParam);
  const region = toRegion(url.searchParams.get('location'));
  const genre = toGenre(url.searchParams.get('genre'));
  const empty = () => Response.json({items: [], count: 0, stations: 0}, {headers: corsHeaders});
  if (region === undefined || genre === undefined) return empty();
  // With the timeline on every decade, each search picks a decade at random (from those with
  // something under the other dials), so the 1930s come up as often as the 1990s.
  const pickedDecade = !era && !anyDecade && evenDecades;
  if (pickedDecade) era = evenDecade(region, genre);

  const candidates = matchingStations(region, genre, era)
    .map(station => ({station, query: station.source ? '' : stationQuery(station, region, genre, era)}))
    .filter((c): c is {station: Station; query: string} => c.query !== null);
  // The decade picked had nothing after all: search every decade instead.
  if (!candidates.length) return pickedDecade ? handleSearch(url, corsHeaders, keepGoing, true) : empty();

  // Stations heard lately (sent by the player, most recent first) wait at the back of the line.
  const heard = (url.searchParams.get('heard') || '').split('|').filter(Boolean);
  const shuffled = stationOrder(candidates, heard, stationWeights(candidates.map(c => c.station), region, genre, era));
  const search = (batch: typeof candidates) => gatherFast(batch.map(c => c.station.source
    ? searchExternal(c.station, genre, era, region)
    : searchStation(c.station, c.query, genre, era, region, keepGoing)));
  let chosen = shuffled.slice(0, STATIONS_PER_SEARCH);
  let {results, failed} = await search(chosen);
  // If every station failed (archive.org stalling on those queries), try the next stations once.
  // Nothing back and some stations failed: they may well have had recordings, so look further.
  if (!results.length && failed && shuffled.length > chosen.length) {
    // Most likely archive.org isn't answering: stations outside it go first this time.
    const rest = shuffled.slice(STATIONS_PER_SEARCH);
    chosen = [...rest.filter(c => c.station.source), ...rest.filter(c => !c.station.source)].slice(0, STATIONS_PER_SEARCH);
    ({results, failed} = await search(chosen));
  }
  // Never say "nothing here" when the truth is "couldn't ask": the player keeps tuning and asks again.
  if (!results.length && failed) throw new Error('Archive search unavailable');
  if (!results.length && pickedDecade) return handleSearch(url, corsHeaders, keepGoing, true);

  const excluded = new Set((url.searchParams.get('exclude') || '').split(','));
  const lists = results.map(r => {
    const all = shuffleArray(r);
    return {all, unseen: all.filter(item => !excluded.has(item.identifier))};
  });
  // A station that's played everything it has steps aside while others still have something new;
  // once they've all been heard, they go round again.
  const anyUnseen = lists.some(l => l.unseen.length);
  const perStation = lists.map(l => (anyUnseen ? l.unseen : l.all).slice(0, ITEMS_PER_STATION)).filter(l => l.length);
  // One recording from each station, so one station can't fill the queue. Only when it's the only
  // station under these dials (not just the only one that answered in time) does it give several.
  const rounds = candidates.length > 1 ? 1 : ITEMS_PER_STATION;
  const items: SearchItem[] = [];
  for (let i = 0; i < rounds; i++) for (const list of perStation) if (list[i]) items.push(list[i]);
  return Response.json({items, count: items.length, stations: candidates.length}, {
    headers: {...corsHeaders, 'Cache-Control': 'no-store'},
  });
}

/**
 * Results from the stations that answer first: returns once ENOUGH_STATIONS have recordings,
 * or at the soft deadline if at least one has, or when every station has answered.
 */
function gatherFast(searches: Promise<SearchItem[]>[]): Promise<{results: SearchItem[][]; failed: number}> {
  return new Promise(resolve => {
    const results: SearchItem[][] = [];
    const order = new Map<SearchItem[], number>();
    let settled = 0;
    let failed = 0;
    let empty = 0;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      clearTimeout(hard);
      // In the order the stations were chosen, not the order they answered.
      resolve({results: [...results].sort((a, b) => order.get(a)! - order.get(b)!), failed});
    };
    const timer = setTimeout(() => { if (results.length) finish(); }, SOFT_DEADLINE_MS);
    // However slow archive.org is, answer by the hard deadline: stations still out count as failed.
    const hard = setTimeout(() => { failed = searches.length - results.length - empty; finish(); }, HARD_DEADLINE_MS);
    const started = Date.now();
    searches.forEach((search, index) => {
      search.then(items => { if (finished) return; if (items.length) { order.set(items, index); results.push(items); } else empty++; }, () => { if (!finished) failed++; }).finally(() => {
        settled++;
        if (results.length >= ENOUGH_STATIONS || settled === searches.length) finish();
        else if (results.length && Date.now() - started >= SOFT_DEADLINE_MS) finish();
      });
    });
  });
}

/** Searching every decade picks one evenly (see handleSearch). Tests of everything else turn it off. */
let evenDecades = true;
export function useEvenDecades(on: boolean) { evenDecades = on; }

/** A decade picked evenly from those with stations under these dials (none if none are counted). */
export function evenDecade(region: Region | null, genre: Genre | null): [number, number] | null {
  const decades = DECADES.filter(d => matchingStations(region, genre, [d, d + 9]).length > 0);
  if (!decades.length) return null;
  const d = decades[Math.floor(Math.random() * decades.length)];
  return [d, d + 9];
}

/** Recordings assumed for a station that hasn't been counted yet. */
const UNCOUNTED = 100;

/**
 * How likely each station is to come up. A middle ground between every station equal and every
 * recording equal: the square root of its recordings under these dials, so a station with 100 times
 * the recordings comes up 10 times as often. With the region dial on everything, each region gets an
 * even share between them; likewise each genre with the genre dial on everything.
 */
export function stationWeights(stations: Station[], region: Region | null, genre: Genre | null, era: [number, number] | null): Map<Station, number> {
  const weight = new Map(stations.map(s => [s, Math.sqrt(Math.max(1, indexedCount(s, genre, era) ?? UNCOUNTED))]));
  const dimensions = [region ? null : stationRegions, genre ? null : stationGenres].filter(Boolean) as ((s: Station) => Set<string>)[];
  // Evened out a few rounds at a time, by region and then by genre, until both are near even
  // (a station in several regions or genres counts in each).
  for (let round = 0; round < (dimensions.length ? 30 : 0); round++) {
    for (const groupsOf of dimensions) {
      const total = new Map<string, number>();
      for (const s of stations) for (const g of groupsOf(s)) total.set(g, (total.get(g) ?? 0) + weight.get(s)!);
      if (total.size < 2) continue;
      const target = [...total.values()].reduce((a, b) => a + b, 0) / total.size;
      for (const s of stations) {
        const mine = [...groupsOf(s)];
        if (!mine.length) continue;
        const factor = mine.reduce((sum, g) => sum + target / total.get(g)!, 0) / mine.length;
        weight.set(s, weight.get(s)! * factor);
      }
    }
  }
  // However small, a station keeps a fair turn: at least a fifth of the average.
  const floor = stations.length ? 0.2 * [...weight.values()].reduce((x, y) => x + y, 0) / stations.length : 0;
  for (const s of stations) weight.set(s, Math.max(floor, weight.get(s)!));
  return weight;
}

/** A random order where heavier ones tend to come first (each weight is its relative chance of being next). */
function weightedOrder<T>(items: T[], weight: (item: T) => number): T[] {
  return items
    .map(item => ({item, key: Math.pow(Math.random(), 1 / Math.max(1e-9, weight(item)))}))
    .sort((a, b) => b.key - a.key)
    .map(x => x.item);
}

/**
 * The order to try stations in: by weight (see stationWeights; equal when none are given), except
 * those among the last half (by count) heard: they go to the back, least recently heard first, so the
 * dial keeps moving round.
 */
export function stationOrder<T extends {station: Station}>(candidates: T[], heard: string[], weights?: Map<Station, number>): T[] {
  const recent = new Map<string, number>();
  for (const name of heard) {
    if (recent.size >= Math.max(1, Math.floor(candidates.length / 2))) break;
    if (!recent.has(name)) recent.set(name, recent.size);
  }
  const fresh = weightedOrder(candidates.filter(c => !recent.has(c.station.name)), c => weights?.get(c.station) ?? 1);
  const stale = candidates.filter(c => recent.has(c.station.name))
    .sort((a, b) => recent.get(b.station.name)! - recent.get(a.station.name)!);
  return [...fresh, ...stale];
}

// Fisher-Yates shuffle
function shuffleArray<T>(array: T[]): T[] {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

async function handleMetadata(
  id: string,
  corsHeaders: Record<string, string>,
  allowShort = false,
): Promise<Response> {
  if (!id) {
    return new Response(JSON.stringify({ error: 'Missing identifier' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const archiveUrl = `https://archive.org/metadata/${encodeURIComponent(id)}`;

    const response = await fetch(archiveUrl, {
      headers: { 'User-Agent': 'anamnesis.fm/1.0' },
      signal: AbortSignal.timeout(12000),
      cf: { cacheTtl: 3600, cacheEverything: true },
    });

    if (!response.ok) {
      throw new Error(`Archive.org API error: ${response.status}`);
    }

  const data = await response.json() as ArchiveItemData & {
    metadata?: {
      identifier?: string;
      title?: string;
      creator?: string;
      date?: string;
      year?: string | number;
      description?: string;
      coverage?: string;
      subject?: string | string[];
    };
  };
  // Whole broadcasts only (one file each, or one broadcast in parts), never locked items.
  const {audioFiles, parts} = playableAudio(data, allowShort);

  const year = data.metadata?.year;
  const date = textValue(data.metadata?.date);
  let effectiveDate = date;
  if (year) {
    const yearNum = typeof year === 'number' ? year : parseInt(String(year), 10);
    if (!isNaN(yearNum) && yearNum >= 1900 && yearNum <= 2030) {
      effectiveDate = String(yearNum);
    }
  }

    return new Response(
      JSON.stringify({
        identifier: id,
        title: textValue(data.metadata?.title) || id,
        creator: textValue(data.metadata?.creator),
        date: effectiveDate,
        description: data.metadata?.description,
        coverage: data.metadata?.coverage,
        subject: data.metadata?.subject,
        audioFiles,
        ...(parts.length ? {parts} : {}),
      }),
      {
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=3600',
        },
      }
    );
  } catch (error) {
    console.error('Metadata error:', error);
    return new Response(
      JSON.stringify({ error: 'Failed to fetch metadata', audioFiles: [] }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
}

/** Stream an outside recording. Only approved audio hosts; ranges pass through for seeking. */
/** An HLS playlist with every address made absolute and sent through /api/external. */
export function rewritePlaylist(text: string, base: string): string {
  const proxied = (address: string) => `external?u=${encodeURIComponent(new URL(address, base).toString())}`;
  return text.split('\n').map(line => {
    const trimmed = line.trim();
    if (!trimmed) return line;
    if (!trimmed.startsWith('#')) return proxied(trimmed);
    return line.replace(/URI="([^"]+)"/g, (_, address) => `URI="${proxied(address)}"`);
  }).join('\n');
}

async function handleExternalStream(target: string, request: Request, corsHeaders: Record<string, string>): Promise<Response> {
  if (!allowedExternal(target)) return new Response('Not an approved audio source', {status: 400, headers: corsHeaders});
  const headers: Record<string, string> = {'User-Agent': 'anamnesis.fm/1.0 (+https://anamnesis.fm)'};
  const range = request.headers.get('Range');
  if (range) headers.Range = range;
  const response = await fetchStarting(target, {headers, method: request.method === 'HEAD' ? 'HEAD' : 'GET', redirect: 'follow'}, 15000);
  if (!response.ok) return new Response(null, {status: response.status, headers: corsHeaders});
  // HLS (a playlist of short audio chunks): point every chunk and sub-playlist back through this proxy,
  // so the player only ever talks to this site.
  if (/\.m3u8($|\?)/i.test(new URL(target).pathname) || /mpegurl/i.test(response.headers.get('Content-Type') || '')) {
    return new Response(rewritePlaylist(await response.text(), response.url || target), {
      headers: {...corsHeaders, 'Content-Type': 'application/vnd.apple.mpegurl', 'Cache-Control': 'public, max-age=3600'},
    });
  }
  const out: Record<string, string> = {
    ...corsHeaders,
    'Content-Type': response.headers.get('Content-Type') || 'audio/mpeg',
    'Cache-Control': 'public, max-age=86400',
    'Accept-Ranges': response.headers.get('Accept-Ranges') || 'bytes',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
  };
  for (const name of ['Content-Length', 'Content-Range']) {
    const value = response.headers.get(name);
    if (value) out[name] = value;
  }
  return new Response(response.body, {status: response.status, headers: out});
}

async function handleStream(
  path: string,
  request: Request,
  corsHeaders: Record<string, string>
): Promise<Response> {
  if (!path || !/^[a-zA-Z0-9_.-]+\//.test(path) || path.split('/').some(part => decodeURIComponent(part) === '..') || !STREAMABLE.test(decodeURIComponent(path))) {
    return new Response('Missing path', {
      status: 400,
      headers: corsHeaders,
    });
  }

  const archiveUrl = `https://archive.org/download/${path}`;

  const headers: HeadersInit = {
    'User-Agent': 'anamnesis.fm/1.0',
  };

  const rangeHeader = request.headers.get('Range');
  if (rangeHeader) {
    headers['Range'] = rangeHeader;
  }

  const response = await fetchStarting(archiveUrl, { headers, method: request.method === 'HEAD' ? 'HEAD' : 'GET' }, 15000);

  if (!response.ok) return new Response(null, {status: response.status, headers: {...corsHeaders, ...(response.headers.has('Content-Range') ? {'Content-Range': response.headers.get('Content-Range')!} : {})}});

  const contentType = response.headers.get('Content-Type') || 'audio/mpeg';
  const contentLength = response.headers.get('Content-Length');
  const contentRange = response.headers.get('Content-Range');
  const acceptRanges = response.headers.get('Accept-Ranges');

  const responseHeaders: Record<string, string> = {
    ...corsHeaders,
    'Content-Type': contentType,
    'Cache-Control': 'public, max-age=86400',
    'Accept-Ranges': acceptRanges || 'bytes',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
  };

  if (contentLength) {
    responseHeaders['Content-Length'] = contentLength;
  }
  if (contentRange) {
    responseHeaders['Content-Range'] = contentRange;
  }

  return new Response(response.body, {
    status: response.status,
    headers: responseHeaders,
  });
}

// Listener tracking - heartbeat endpoint
// Clients call this every 90 seconds while playing
// NOTE: Does NOT return count to reduce KV list() operations
async function handleHeartbeat(
  env: Env,
  corsHeaders: Record<string, string>,
  request: Request
): Promise<Response> {
  if (!env.LISTENERS) {
    // KV not configured - return gracefully
    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    // Use client IP as unique identifier (Cloudflare provides this header)
    const clientIp = request.headers.get('CF-Connecting-IP') ||
                     request.headers.get('X-Forwarded-For')?.split(',')[0] ||
                     'unknown';
    // Keep a one-way hash, not the address itself.
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`anamnesis:${clientIp}`));
    const clientId = `listener_${[...new Uint8Array(digest)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('')}`;

    // Store heartbeat with 3 minute TTL (clients should ping every 90s)
    // This reduces KV writes while still tracking active listeners
    await env.LISTENERS.put(clientId, '1', { expirationTtl: 180 });

    // Just acknowledge - don't count (saves list() operations)
    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    console.error('Heartbeat error:', e);
    return new Response(JSON.stringify({ ok: false }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}

// Cache key for listener count (to reduce list() operations)
const LISTENER_COUNT_CACHE_KEY = '_listener_count_cache';
const LISTENER_COUNT_CACHE_TTL = 300; // 5 minutes - max ~288 list() ops/day

// Get current listener count (cached to reduce KV list() operations)
async function handleListenerCount(
  env: Env,
  corsHeaders: Record<string, string>
): Promise<Response> {
  if (!env.LISTENERS) {
    return new Response(JSON.stringify({ count: null }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    // Try to get cached count first
    const cached = await env.LISTENERS.get(LISTENER_COUNT_CACHE_KEY);
    if (cached) {
      const { count, updatedAt } = JSON.parse(cached);
      const age = Date.now() - updatedAt;

      // If cache is fresh (less than 5 minutes old), use it
      if (age < LISTENER_COUNT_CACHE_TTL * 1000) {
        return new Response(JSON.stringify({ count, cached: true }), {
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
            'Cache-Control': `max-age=${Math.floor((LISTENER_COUNT_CACHE_TTL * 1000 - age) / 1000)}`,
          },
        });
      }
    }

    // Cache is stale or missing - do the expensive list() operation
    // Only listeners (the same store also keeps favourites backups and this cache).
    const list = await env.LISTENERS.list({prefix: 'listener_'});
    const count = list.keys.length;

    // Store in cache (no TTL - we manage freshness via updatedAt)
    await env.LISTENERS.put(
      LISTENER_COUNT_CACHE_KEY,
      JSON.stringify({ count, updatedAt: Date.now() })
    );

    return new Response(JSON.stringify({ count, cached: false }), {
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json',
        'Cache-Control': `max-age=${LISTENER_COUNT_CACHE_TTL}`,
      },
    });
  } catch (e) {
    console.error('Listener count error:', e);
    return new Response(JSON.stringify({ count: null }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
}

// ============================================
// Favourites backups
// ============================================
// Each listener's favourites, saved under their private code (see shared/favourites-backup.ts) in the
// same store as the listener count. A save is merged with what's already saved, never written over it.
const FAVOURITES_PREFIX = 'favourites_';

async function handleFavouritesBackup(code: string, request: Request, env: Env, corsHeaders: Record<string, string>): Promise<Response> {
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status, headers: {...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store'},
  });
  if (!BACKUP_CODE.test(code)) return reply({error: 'Not a backup code'}, 400);
  if (!env.LISTENERS) return reply({error: 'Backups are not set up on this server'}, 503);
  const key = FAVOURITES_PREFIX + code;
  const saved = cleanBackup(JSON.parse(await env.LISTENERS.get(key) ?? '{}'));
  if (request.method === 'GET' || request.method === 'HEAD') return reply(saved);
  if (request.method !== 'POST') return reply({error: 'Use GET or POST'}, 405);
  const body = await request.text();
  if (body.length > MAX_BACKUP_BYTES) return reply({error: 'Too large'}, 413);
  let incoming: unknown;
  try { incoming = JSON.parse(body); } catch { return reply({error: 'Not JSON'}, 400); }
  const merged = mergeBackups(saved, cleanBackup(incoming));
  const text = JSON.stringify(merged);
  if (text.length > MAX_BACKUP_BYTES) return reply({error: 'Too large'}, 413);
  if (text !== JSON.stringify(saved)) await env.LISTENERS.put(key, text);
  return reply(merged);
}

/**
 * Every backup at once, for the radio running on your own computer only: its launcher copies them into
 * a file next to the project now and then, so they're safe even if the browser's storage is cleared.
 */
async function handleAllFavourites(url: URL, env: Env, corsHeaders: Record<string, string>): Promise<Response> {
  if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname)) return new Response('Not found', {status: 404, headers: corsHeaders});
  const backups: Record<string, unknown> = {};
  if (env.LISTENERS) {
    let cursor: string | undefined;
    do {
      const page = await env.LISTENERS.list({prefix: FAVOURITES_PREFIX, cursor});
      for (const {name} of page.keys) backups[name.slice(FAVOURITES_PREFIX.length)] = cleanBackup(JSON.parse(await env.LISTENERS.get(name) ?? '{}'));
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
  }
  return new Response(JSON.stringify(backups, null, 1), {headers: {...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store'}});
}

// ============================================
// EASTER EGG: Penguin Radio (Antarctica)
// SoundCloud playlist for the Antarctica location
// ============================================

// Use the playlist's stable ID: profile renames invalidate permalink resolution.
const PENGUIN_RADIO_PLAYLIST_ID = 2180699213;

// SoundCloud client_id - extracted from their public pages
// This may need to be updated if SoundCloud changes their public client_id
const SOUNDCLOUD_CLIENT_ID = 'nIjtjiYnjkOhMyh5xrbqEW12DxeJVnic';

interface SoundCloudTrack {
  id: number;
  title: string;
  user: { username: string };
  duration: number;
  stream_url?: string;
  media?: {
    transcodings: Array<{
      url: string;
      format: { protocol: string; mime_type: string };
    }>;
  };
}

interface SoundCloudPlaylist {
  tracks: SoundCloudTrack[];
  title: string;
}

// Fetch full track details from SoundCloud (for stub tracks missing titles)
async function fetchFullTrackDetails(trackId: number): Promise<SoundCloudTrack | null> {
  try {
    const trackUrl = `https://api-v2.soundcloud.com/tracks/${trackId}?client_id=${SOUNDCLOUD_CLIENT_ID}`;
    const response = await fetch(trackUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; anamnesis.fm/1.0)',
        'Accept': 'application/json',
      },
      signal: AbortSignal.timeout(10000),
      cf: {cacheTtl: 300, cacheEverything: true},
    });
    if (!response.ok) return null;
    return await response.json() as SoundCloudTrack;
  } catch {
    return null;
  }
}

// Fetch tracks from the Penguin Radio SoundCloud playlist
async function handlePenguinRadio(
  corsHeaders: Record<string, string>
): Promise<Response> {
  try {
    // Use SoundCloud's API v2 to resolve the playlist
    const resolveUrl = `https://api-v2.soundcloud.com/playlists/${PENGUIN_RADIO_PLAYLIST_ID}?client_id=${SOUNDCLOUD_CLIENT_ID}`;

    const response = await fetch(resolveUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; anamnesis.fm/1.0)',
        'Accept': 'application/json',
      },
      signal: AbortSignal.timeout(10000),
      cf: {cacheTtl: 300, cacheEverything: true},
    });

    if (!response.ok) {
      console.error('SoundCloud API error:', response.status, await response.text());
      throw new Error(`SoundCloud API error: ${response.status}`);
    }

    const playlist = await response.json() as SoundCloudPlaylist;

    // Transform tracks to our format
    // SoundCloud sometimes returns "stub" objects with only ID - fetch full details for those
    const trackPromises = playlist.tracks
      .filter((track: SoundCloudTrack) => track.id)
      .map(async (track: SoundCloudTrack, index: number) => {
        // If track is missing title, fetch full details
        let fullTrack = track;
        if (!track.title) {
          const fetched = await fetchFullTrackDetails(track.id);
          if (fetched) fullTrack = fetched;
        }

        return {
          identifier: `soundcloud-${fullTrack.id}`,
          title: fullTrack.title || `Penguin Track ${index + 1}`,
          creator: 'Penguins of Antarctica',
          duration: Math.floor((fullTrack.duration || 0) / 1000), // Convert ms to seconds
          // Store the track ID for streaming
          soundcloudId: fullTrack.id,
          isPenguinRadio: true,
        };
      });

    const tracks = await Promise.all(trackPromises);

    // Shuffle the tracks for variety
    const shuffledTracks = shuffleArray(tracks);

    return new Response(
      JSON.stringify({
        items: shuffledTracks,
        count: shuffledTracks.length,
        source: 'penguin-radio',
      }),
      {
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=300',
        },
      }
    );
  } catch (e) {
    console.error('Penguin Radio error:', e);
    return new Response(
      JSON.stringify({ error: 'Failed to fetch Penguin Radio tracks', items: [] }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
}

// Stream audio from SoundCloud
async function handleSoundCloudStream(
  trackId: string,
  request: Request,
  corsHeaders: Record<string, string>
): Promise<Response> {
  if (!/^\d+$/.test(trackId)) return new Response('Invalid track ID', {status: 400, headers: corsHeaders});
  try {
    // Get stream URL from SoundCloud API v2
    const trackUrl = `https://api-v2.soundcloud.com/tracks/${trackId}?client_id=${SOUNDCLOUD_CLIENT_ID}`;

    const trackResponse = await fetch(trackUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; anamnesis.fm/1.0)',
        'Accept': 'application/json',
      },
      signal: AbortSignal.timeout(10000),
      cf: {cacheTtl: 300, cacheEverything: true},
    });

    if (!trackResponse.ok) {
      throw new Error(`Failed to get track info: ${trackResponse.status}`);
    }

    const track = await trackResponse.json() as SoundCloudTrack;

    // Find the best transcoding (prefer progressive mp3)
    const transcodings = track.media?.transcodings || [];
    const progressive = transcodings.find(t => t.format.protocol === 'progressive');
    const transcoding = progressive;
    if (!transcoding) {
      throw new Error('No browser-compatible MP3 stream available for this track');
    }

    // Get the actual stream URL
    const streamUrlResponse = await fetch(`${transcoding.url}?client_id=${SOUNDCLOUD_CLIENT_ID}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; anamnesis.fm/1.0)',
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!streamUrlResponse.ok) {
      throw new Error(`Failed to get stream URL: ${streamUrlResponse.status}`);
    }

    const streamData = await streamUrlResponse.json() as { url: string };
    const streamUrl = streamData.url;

    // Proxy the stream
    const rangeHeader = request.headers.get('Range');
    const streamResponse = await fetchStarting(streamUrl, {
      headers: rangeHeader ? { Range: rangeHeader } : {},
      method: request.method === 'HEAD' ? 'HEAD' : 'GET',
    }, 15000);

    if (!streamResponse.ok && streamResponse.status !== 206) {
      throw new Error(`Stream error: ${streamResponse.status}`);
    }

    const contentType = streamResponse.headers.get('Content-Type') || 'audio/mpeg';
    const contentLength = streamResponse.headers.get('Content-Length');
    const contentRange = streamResponse.headers.get('Content-Range');

    const responseHeaders: Record<string, string> = {
      ...corsHeaders,
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=86400',
      'Accept-Ranges': 'bytes',
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
    };

    if (contentLength) {
      responseHeaders['Content-Length'] = contentLength;
    }
    if (contentRange) {
      responseHeaders['Content-Range'] = contentRange;
    }

    return new Response(streamResponse.body, {
      status: streamResponse.status,
      headers: responseHeaders,
    });
  } catch (e) {
    console.error('SoundCloud stream error:', e);
    return new Response(
      JSON.stringify({ error: 'Failed to stream audio' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
}
