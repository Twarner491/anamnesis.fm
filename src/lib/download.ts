import { apiUrl } from './config';
import type { Track } from '../types';

/** Broadcasts that are files (not live streams or SoundCloud). */
export function canDownload(track: Track | null): track is Track {
  return Boolean(track && !track.soundcloudId && !(track.audioUrl && /\.m3u8($|\?)/i.test(track.audioUrl)));
}

/** The broadcast's files: its parts, in order, or the one file. */
function filesOf(track: Track): string[] {
  return track.parts?.length ? track.parts.map(p => p.name) : [track.filename];
}

function sourceOf(track: Track, filename: string): string {
  return track.audioUrl
    ? apiUrl(`api/external?u=${encodeURIComponent(track.audioUrl)}`)
    : apiUrl(`api/stream/${encodeURIComponent(track.identifier)}/${encodeURIComponent(filename)}`);
}

/** A tidy file name: "Station – Title (1993).mp3", with a part number when there are several. */
function nameFor(track: Track, filename: string, part: number, parts: number): string {
  const year = String(track.date ?? '').slice(0, 4);
  const base = [track.station || track.creator, track.title].filter(Boolean).join(' – ') + (year && !track.title.includes(year) ? ` (${year})` : '');
  const extension = (filename.match(/\.(mp3|ogg|m4a|flac|wav|aac)$/i)?.[1] ?? 'mp3').toLowerCase();
  const safe = base.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150) || 'anamnesis broadcast';
  return `${safe}${parts > 1 ? ` – part ${part}` : ''}.${extension}`;
}

/**
 * Save the broadcast to the computer. In a browser the file is fetched and saved straight to Downloads.
 * The menu bar app can't save files itself yet, so there each file opens in the web browser to save.
 */
export async function downloadBroadcast(track: Track, progress: (share: number) => void) {
  const files = filesOf(track);
  const inMenuBarApp = typeof window !== 'undefined' && 'webkit' in window && !/Safari\//.test(navigator.userAgent);
  if (inMenuBarApp) {
    for (const file of files) {
      const url = track.audioUrl ?? `https://archive.org/download/${encodeURIComponent(track.identifier)}/${encodeURIComponent(file)}`;
      window.open(url, '_blank', 'noopener');
    }
    return;
  }
  for (const [index, file] of files.entries()) {
    const response = await fetch(sourceOf(track, file));
    if (!response.ok || !response.body) throw new Error(`download ${response.status}`);
    const total = Number(response.headers.get('content-length')) || 0;
    const reader = response.body.getReader();
    const chunks: BlobPart[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      if (total) progress((index + received / total) / files.length);
    }
    const blob = new Blob(chunks, { type: response.headers.get('content-type') ?? 'audio/mpeg' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = nameFor(track, file, index + 1, files.length);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  }
}
