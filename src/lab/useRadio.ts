// Everything a radio skin needs, in one place: what's playing, the dials, and the actions.
// The skins in src/lab are experiments in how the radio could look; they play exactly as the
// main radio does, through the same player, dials and favourites.
import { useStore } from '@nanostores/react';
import { useState } from 'react';
import {
  $currentTrack, $isPlaying, $isLoading, $isPaused, $isPoweredOn, $playbackError, $timeDisplay, $volume,
  powerOn, powerOff, setVolume,
} from '../stores/player';
import { $era, $location, $genre, setEra, setLocation, setGenre } from '../stores/filters';
import { $favouriteKeys, canFavourite, toggleFavourite } from '../stores/favourites';
import { isAvailable } from '../lib/availability';
import { ERA_RANGES, GENRES, LOCATIONS } from '../lib/constants';
import { getAudioManager } from '../lib/audio-manager';
import { canDownload, downloadBroadcast } from '../lib/download';

export function useRadio() {
  const track = useStore($currentTrack);
  const playing = useStore($isPlaying);
  const loading = useStore($isLoading);
  const paused = useStore($isPaused);
  const on = useStore($isPoweredOn);
  const error = useStore($playbackError);
  const time = useStore($timeDisplay);
  const volume = useStore($volume);
  const era = useStore($era);
  const location = useStore($location);
  const genre = useStore($genre);
  const favouriteKeys = useStore($favouriteKeys);
  const [downloading, setDownloading] = useState<number | null>(null);

  // The dials offer only what has broadcasts behind it, as on the main radio.
  const regions = LOCATIONS.filter(l => !l.query || isAvailable(null, l.query, null));
  const genres = GENRES.filter(g => !g.query
    || ((!g.regional || location) && (!g.home || location === g.home) && isAvailable(null, location, g.query)));
  const eras = ERA_RANGES.map(e => ({...e, available: !e.query || isAvailable(e.query, location, genre)}));

  const savable = on && canFavourite(track);
  const saved = savable && favouriteKeys.has(`${track!.identifier}/${track!.filename}`);
  const downloadable = on && canDownload(track);

  const step = <T extends {query: string | null}>(list: T[], current: string | null, by: number) =>
    list[(Math.max(0, list.findIndex(o => o.query === current)) + by + list.length) % list.length].query;

  return {
    track, playing, loading, paused, on, error, time, volume, era, location, genre, regions, genres, eras,
    savable, saved, downloadable, downloading,
    status: !on ? 'OFF' : error ? 'NO SIGNAL' : loading ? 'TUNING' : playing ? 'PLAYING' : paused ? 'PAUSED' : 'STANDBY',
    regionLabel: LOCATIONS.find(l => l.query === location)?.label ?? 'WORLD',
    genreLabel: GENRES.find(g => g.query === genre)?.label ?? 'ALL',
    eraLabel: ERA_RANGES.find(e => e.query === era)?.label ?? 'ALL',
    year: String(track?.date ?? '').slice(0, 4),

    power: async () => {
      if (on) powerOff();
      else { powerOn(); await getAudioManager().start(); }
    },
    playPause: () => on && getAudioManager().toggle(),
    next: () => on && !loading && getAudioManager().skip(),
    save: () => savable && toggleFavourite(track),
    download: async () => {
      if (!downloadable || downloading !== null) return;
      setDownloading(0);
      try { await downloadBroadcast(track!, setDownloading); } catch { /* try again */ } finally { setDownloading(null); }
    },
    setVolume,
    setEra,
    stepEra: (by: number) => {
      const usable = eras.filter(e => e.available);
      setEra(step(usable, era, by));
    },
    stepRegion: (by: number) => setLocation(step(regions, location, by)),
    stepGenre: (by: number) => setGenre(step(genres, genre, by)),
  };
}

export type Radio = ReturnType<typeof useRadio>;
