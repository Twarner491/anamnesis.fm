// Cloudflare Worker for anamnesis.fm API proxy
// Handles Archive.org API requests to avoid CORS issues

interface Env {
  CORS_ORIGIN: string;
  LISTENERS?: KVNamespace; // Optional KV namespace for listener tracking
}

import {MIN_RECORDING_SECONDS, matchingStations, parseEra, yearFromText, lengthSeconds, type Station, type Region, type Genre} from '../../shared/stations';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const allowed = new Set([env.CORS_ORIGIN || 'https://anamnesis.fm', 'https://www.anamnesis.fm']);
    const origin = request.headers.get('Origin');
    const corsOrigin = origin && allowed.has(origin) ? origin : (env.CORS_ORIGIN || 'https://anamnesis.fm');

    // Handle CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': corsOrigin,
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          'Vary': 'Origin',
          'Access-Control-Allow-Headers': 'Content-Type, Range',
          'Access-Control-Max-Age': '86400',
        },
      });
    }

    // Add CORS headers to all responses
    const corsHeaders = {
      'Access-Control-Allow-Origin': corsOrigin,
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Vary': 'Origin',
    };

    try {
      // Route requests
      if (url.pathname === '/api/search') {
        return await handleSearch(url, corsHeaders);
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
      } else if (url.pathname.startsWith('/api/stream/')) {
        const path = url.pathname.replace('/api/stream/', '');
        return await handleStream(path, request, corsHeaders);
      } else if (url.pathname === '/api/heartbeat') {
        return await handleHeartbeat(env, corsHeaders, request);
      } else if (url.pathname === '/api/listeners') {
        return await handleListenerCount(env, corsHeaders);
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

function textValue(value: unknown): string | undefined {
  if (Array.isArray(value)) return value.filter(v => typeof v === 'string').join(', ') || undefined;
  return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : undefined;
}

const REGION_ALIASES: Record<string, Region> = {
  'north america': 'north-america', 'south america': 'south-america', europe: 'europe', asia: 'asia',
  'middle east': 'middle-east', africa: 'africa', australia: 'australia',
};
const GENRE_IDS = new Set<Genre>(['folk', 'jazz-soul', 'hiphop', 'classical', 'country-blues', 'electronic', 'rock', 'reggae', 'drama-comedy', 'news-talk']);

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
}

/** The archive query for one station under the current dials, or null if it can't match. */
function stationQuery(station: Station, region: Region | null, genre: Genre | null, era: [number, number] | null): string | null {
  const parts = [`(collection:"${station.id}" OR identifier:"${station.id}")`, 'mediatype:audio'];
  if (station.only) parts.push(`(${station.only})`);
  if (region && !station.regions.includes(region)) {
    const regionQuery = station.regionQueries?.[region];
    if (!regionQuery) return null;
    parts.push(regionQuery);
  }
  if (genre && !station.genres.includes(genre)) {
    const showIds = Object.entries(station.shows || {}).filter(([, genres]) => genres.includes(genre)).map(([id]) => `"${id}"`);
    const genreQuery = station.genreQueries?.[genre];
    const options = [...(showIds.length ? [`collection:(${showIds.join(' OR ')})`] : []), ...(genreQuery ? [genreQuery] : [])];
    if (!options.length) return null;
    parts.push(options.length > 1 ? `(${options.join(' OR ')})` : options[0]);
  }
  if (era && station.yearField && station.years && !(station.years[0] >= era[0] && station.years[1] <= era[1])) {
    parts.push(`year:[${era[0]} TO ${era[1]}]`);
  }
  return parts.join(' AND ');
}

/** The broadcast year of a search result, using the station's rules. */
function broadcastYear(station: Station, doc: Record<string, unknown>): number | null {
  if (!station.years) return null;
  if (station.years[0] === station.years[1]) return station.years[0];
  if (station.yearField) {
    const year = Number(textValue(doc.year));
    if (year >= station.years[0] && year <= station.years[1]) return year;
  }
  const text = [textValue(doc.title), textValue(doc.identifier)].filter(Boolean).join(' ');
  return yearFromText(text, station.years);
}

async function searchStation(station: Station, query: string, era: [number, number] | null): Promise<SearchItem[]> {
  const fetchPage = async (page: number) => {
    const params = new URLSearchParams({q: query, rows: '50', page: String(page), output: 'json'});
    for (const field of ['identifier', 'title', 'date', 'year', 'creator']) params.append('fl[]', field);
    params.set('sort[]', 'downloads desc');
    const response = await fetch(`https://archive.org/advancedsearch.php?${params}`, {
      headers: {'User-Agent': 'anamnesis.fm/1.0'},
      signal: AbortSignal.timeout(12000),
      cf: {cacheTtl: 3600, cacheEverything: true},
    });
    if (!response.ok) throw new Error(`Archive search returned ${response.status}`);
    const data = await response.json() as {error?: string; response?: {docs?: Record<string, unknown>[]; numFound?: number}};
    if (data.error || !data.response) throw new Error('Invalid Archive search response');
    return data.response;
  };
  // A random page spreads plays across the archive rather than only its most-downloaded items.
  let result = await fetchPage(1 + Math.floor(Math.random() * 3));
  if (!result.docs?.length) result = await fetchPage(1);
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
    });
  }
  return items;
}

async function handleSearch(url: URL, corsHeaders: Record<string, string>): Promise<Response> {
  const eraParam = url.searchParams.get('era');
  if (eraParam && !/^\d{4}-\d{4}$/.test(eraParam)) {
    return Response.json({error: 'Invalid era'}, {status: 400, headers: corsHeaders});
  }
  const era = parseEra(eraParam);
  const region = toRegion(url.searchParams.get('location'));
  const genre = toGenre(url.searchParams.get('genre'));
  const empty = () => Response.json({items: [], count: 0, stations: 0}, {headers: corsHeaders});
  if (region === undefined || genre === undefined) return empty();

  const candidates = matchingStations(region, genre, era)
    .map(station => ({station, query: stationQuery(station, region, genre, era)}))
    .filter((c): c is {station: Station; query: string} => c.query !== null);
  if (!candidates.length) return empty();

  const chosen = shuffleArray(candidates).slice(0, STATIONS_PER_SEARCH);
  const results = await Promise.allSettled(chosen.map(c => searchStation(c.station, c.query, era)));
  if (!results.some(r => r.status === 'fulfilled')) throw new Error('Archive search unavailable');

  const excluded = new Set((url.searchParams.get('exclude') || '').split(','));
  const perStation = results.map(r => {
    if (r.status !== 'fulfilled') return [];
    const all = shuffleArray(r.value);
    const unseen = all.filter(item => !excluded.has(item.identifier));
    // Small stations can loop once all their recordings have been heard.
    return (unseen.length ? unseen : all).slice(0, ITEMS_PER_STATION);
  });
  // Interleave so consecutive recordings come from different stations.
  const items: SearchItem[] = [];
  for (let i = 0; i < ITEMS_PER_STATION; i++) for (const list of perStation) if (list[i]) items.push(list[i]);
  return Response.json({items, count: items.length, stations: candidates.length}, {
    headers: {...corsHeaders, 'Cache-Control': 'no-store'},
  });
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

  const data = await response.json() as {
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
    files?: Array<{
      name: string;
      format?: string;
      size?: string;
      length?: string;
      title?: string;
    }>;
  };

  const audioFiles = (data.files || [])
    .filter((f) => {
      const name = f.name?.toLowerCase() || '';
      const format = f.format?.toLowerCase() || '';
      const isAudio = (
        name.endsWith('.mp3') ||
        (name.endsWith('.ogg') && !name.endsWith('.ogv')) ||
        format.includes('mp3') ||
        format.includes('vbr mp3') ||
        (format.includes('ogg') && !format.includes('video'))
      );
      const isVideo = (
        name.endsWith('.ogv') ||
        name.endsWith('.mp4') ||
        name.endsWith('.avi') ||
        name.endsWith('.mkv') ||
        name.endsWith('.webm') ||
        format.includes('video')
      );
      return isAudio && !isVideo;
    })
    .map((f) => ({
      name: f.name,
      title: f.title || f.name,
      duration: f.length,
      size: f.size,
    }))
    // Whole broadcasts only: drop clips, idents, adverts and single tracks.
    // Files with no recorded length are kept, since there's no way to tell.
    .filter((f) => {
      const seconds = lengthSeconds(f.duration);
      return seconds === null || seconds >= (allowShort ? 5 * 60 : MIN_RECORDING_SECONDS);
    });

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

async function handleStream(
  path: string,
  request: Request,
  corsHeaders: Record<string, string>
): Promise<Response> {
  if (!path || !/^[a-zA-Z0-9_.-]+\//.test(path) || path.split('/').some(part => decodeURIComponent(part) === '..')) {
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

  const response = await fetch(archiveUrl, { headers, method: request.method === 'HEAD' ? 'HEAD' : 'GET', signal: AbortSignal.timeout(15000) });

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
    const clientId = `listener_${clientIp}`;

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
    const list = await env.LISTENERS.list();
    // Filter out cache key from count
    const count = list.keys.filter(k => !k.name.startsWith('_')).length;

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
    const streamResponse = await fetch(streamUrl, {
      headers: rangeHeader ? { Range: rangeHeader } : {},
      method: request.method === 'HEAD' ? 'HEAD' : 'GET',
      signal: AbortSignal.timeout(15000),
    });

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
