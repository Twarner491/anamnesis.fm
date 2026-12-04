// Stations whose recordings live outside archive.org: lists of MP3 files and podcast feeds.
// Used by the API worker and the station index builder (not by the dials, which only need counts).
import mtia from './external/mtia.json' with { type: 'json' };
import kayes from './external/kayes.json' with { type: 'json' };
import type { Genre, Station } from './stations';

/** One recording from an outside source. */
export interface ExternalRecording {
  /** Stable id within the station */
  id: string;
  title: string;
  /** Broadcast or publication date, YYYY-MM-DD when known */
  date?: string;
  /** Direct audio address */
  url: string;
  /** Length in seconds, when known */
  seconds?: number;
  /** What this recording is, when a station's recordings differ (songs, talk, plays) */
  genres?: Genre[];
}

/**
 * Radio Rurale de Kayes (Mali), digitised by UCLA Library: HLS streams from UCLA's media server.
 * shared/external/kayes.json holds the programmes of 20 minutes or more (id, title, date, length, genre).
 */
function kayesStream(id: string): string {
  const key = `21198=${id}`;
  const pairs = key.match(/.{1,2}/g)!.join('/');
  return `https://wowza.library.ucla.edu/iiif_av_public/definst/mp4:MEAP/pairtree_root/${pairs}/${key}/ark%2B=${key}.mp4/playlist.m3u8`;
}

/** Ready-made recording lists, written by scripts/build-external-lists.ts. */
export const LISTS: Record<string, ExternalRecording[]> = {
  mtia: mtia as ExternalRecording[],
  kayes: (kayes as Omit<ExternalRecording, 'url'>[]).map(r => ({...r, url: kayesStream(r.id)})),
};

/**
 * Audio hosts the stream proxy may fetch from. Feeds often redirect to a CDN;
 * only the first address is checked, as for archive.org.
 */
export const EXTERNAL_HOSTS = [
  'tigris.dev', 'ivoox.com', 'omny.fm', 'omnycontent.com', 'rtve.es', 'iono.fm', 'rfi.fr', 'sedici.unlp.edu.ar', 'anchor.fm', 'audiomeans.fr', 'wowza.library.ucla.edu', 'buzzsprout.com',
];

export function allowedExternal(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    if (protocol !== 'https:' && protocol !== 'http:') return false;
    return EXTERNAL_HOSTS.some(h => hostname === h || hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

const decode = (s: string) => s
  .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/&amp;/g, '&')
  .trim();

const tag = (xml: string, name: string) => {
  const match = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return match ? decode(match[1]) : undefined;
};

/** "3600", "61:05" or "1:01:05" → seconds. */
export function durationSeconds(value: string | undefined): number | undefined {
  if (!value) return undefined;
  if (/^\d+(\.\d+)?$/.test(value)) return Math.round(Number(value));
  const parts = value.split(':').map(Number);
  if (parts.some(n => Number.isNaN(n))) return undefined;
  return parts.reduce((total, n) => total * 60 + n, 0);
}

function hash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

/** Episodes of a podcast feed that have audio. */
export function parseFeed(xml: string): ExternalRecording[] {
  const items: ExternalRecording[] = [];
  for (const [, item] of xml.matchAll(/<item[\s>]([\s\S]*?)<\/item>/gi)) {
    const enclosure = item.match(/<enclosure\b[^>]*\burl=["']([^"']+)["']/i)?.[1];
    if (!enclosure) continue;
    const url = decode(enclosure);
    const published = tag(item, 'pubDate');
    const time = published ? Date.parse(published) : NaN;
    items.push({
      id: hash(tag(item, 'guid') || url),
      title: tag(item, 'title') || 'Untitled',
      date: Number.isNaN(time) ? undefined : new Date(time).toISOString().slice(0, 10),
      url,
      seconds: durationSeconds(tag(item, 'itunes:duration')),
    });
  }
  return items;
}

/** A station's recordings. `fetchText` is injected so the worker can cache and tests can fake it. */
export async function externalRecordings(station: Station, fetchText: (url: string) => Promise<string>): Promise<ExternalRecording[]> {
  const source = station.source;
  if (!source) return [];
  if (source.kind === 'list') return LISTS[source.list] ?? [];
  return parseFeed(await fetchText(source.feed));
}

/** Whole broadcasts only, as for archive.org: 20 minutes or more unless the station allows shorter episodes. */
export function longEnough(station: Station, recording: ExternalRecording): boolean {
  if (recording.seconds === undefined) return true;
  return recording.seconds >= (station.shortEpisodes ? 5 * 60 : 20 * 60);
}

/** The broadcast year, when the station's dates can be trusted (within its known years). */
export function externalYear(station: Station, recording: ExternalRecording): number | null {
  if (!station.years || !recording.date) return null;
  const year = Number(recording.date.slice(0, 4));
  return year >= station.years[0] && year <= station.years[1] ? year : null;
}

/** The id the player and favourites use for an outside recording. */
export const externalIdentifier = (station: Station, recording: ExternalRecording) =>
  `x-${station.key ?? station.id}-${recording.id}`;
