// Backing up favourites: the rules shared by the radio and its server.
//
// Each listener's favourites are saved on the server under a private code (a long random string kept in
// their browser). Opening the radio with ?favourites=<code> (the "backup link") brings them back on any
// device. Every copy (this browser, the server, another device) is merged rather than overwritten, so
// nothing is lost by syncing an empty or older copy. A removal is remembered (with when it happened), so
// a favourite removed on one device doesn't come back from another, but one hearted again afterwards does.

export interface BackedUpFavourite {
  identifier: string;
  filename: string;
  title: string;
  savedAt: number;
  [field: string]: unknown;
}

export interface FavouritesBackup {
  favourites: BackedUpFavourite[];
  /** key (identifier/filename) → when it was removed */
  removed: Record<string, number>;
}

export const BACKUP_CODE = /^[A-Za-z0-9_-]{20,64}$/;
export const MAX_FAVOURITES = 3000;
export const MAX_BACKUP_BYTES = 600_000;

export const favouriteKey = (f: {identifier: string; filename: string}) => `${f.identifier}/${f.filename}`;

/** A new private code: 128 random bits, as 22 URL-safe characters. */
export function newBackupCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const text = (value: unknown, max: number) => typeof value === 'string' && value.length <= max ? value : undefined;
const words = (value: unknown) => Array.isArray(value)
  ? value.filter((v): v is string => typeof v === 'string' && v.length <= 40).slice(0, 20) : [];

/** Keep only what a favourite is made of, within sensible sizes. Anything else is dropped. */
export function cleanFavourite(value: unknown): BackedUpFavourite | null {
  if (!value || typeof value !== 'object') return null;
  const f = value as Record<string, unknown>;
  const identifier = text(f.identifier, 300), filename = text(f.filename, 500), title = text(f.title, 1000);
  if (!identifier || !filename || title === undefined) return null;
  const savedAt = typeof f.savedAt === 'number' && Number.isFinite(f.savedAt) ? f.savedAt : 0;
  const out: BackedUpFavourite = {identifier, filename, title, savedAt, regions: words(f.regions), genres: words(f.genres)};
  for (const field of ['creator', 'date', 'duration', 'station'] as const) {
    const v = text(f[field], 500);
    if (v !== undefined) out[field] = v;
  }
  const audioUrl = text(f.audioUrl, 2000);
  if (audioUrl && /^https:\/\//.test(audioUrl)) out.audioUrl = audioUrl;
  if (Array.isArray(f.parts)) {
    const parts = f.parts.slice(0, 300).flatMap(p => {
      const name = text((p as Record<string, unknown>)?.name, 500), duration = text((p as Record<string, unknown>)?.duration, 40);
      return name ? [{name, ...(duration ? {duration} : {})}] : [];
    });
    if (parts.length) out.parts = parts;
  }
  return out;
}

export function cleanBackup(value: unknown): FavouritesBackup {
  const data = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const favourites = (Array.isArray(data.favourites) ? data.favourites : [])
    .map(cleanFavourite).filter((f): f is BackedUpFavourite => f !== null).slice(0, MAX_FAVOURITES);
  const removed: Record<string, number> = {};
  if (data.removed && typeof data.removed === 'object') {
    for (const [key, when] of Object.entries(data.removed as Record<string, unknown>).slice(0, MAX_FAVOURITES * 2)) {
      if (key.length <= 900 && typeof when === 'number' && Number.isFinite(when)) removed[key] = when;
    }
  }
  return {favourites, removed};
}

/**
 * Put copies together. A favourite is kept if any copy has it, unless it was removed after it was last
 * hearted. Newest first.
 */
export function mergeBackups(...copies: FavouritesBackup[]): FavouritesBackup {
  const removed: Record<string, number> = {};
  for (const copy of copies) {
    for (const [key, when] of Object.entries(copy.removed)) removed[key] = Math.max(removed[key] ?? 0, when);
  }
  const byKey = new Map<string, BackedUpFavourite>();
  for (const copy of copies) {
    for (const f of copy.favourites) {
      const key = favouriteKey(f);
      const have = byKey.get(key);
      if (!have || f.savedAt > have.savedAt) byKey.set(key, f);
    }
  }
  const favourites = [...byKey.values()]
    .filter(f => !(removed[favouriteKey(f)] > f.savedAt))
    .sort((a, b) => b.savedAt - a.savedAt);
  // A removal only needs remembering while some copy might still hold the favourite: trim the oldest.
  const keys = Object.keys(removed).sort((a, b) => removed[b] - removed[a]);
  for (const key of keys.slice(MAX_FAVOURITES)) delete removed[key];
  return {favourites, removed};
}

/** Whether two copies hold the same favourites and removals (order aside). */
export function sameBackup(a: FavouritesBackup, b: FavouritesBackup): boolean {
  const list = (x: FavouritesBackup) => x.favourites.map(f => `${favouriteKey(f)}@${f.savedAt}`).sort().join('\n');
  const gone = (x: FavouritesBackup) => Object.entries(x.removed).map(([k, v]) => `${k}@${v}`).sort().join('\n');
  return list(a) === list(b) && gone(a) === gone(b);
}
