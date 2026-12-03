// Archive.org API types
export interface ArchiveSearchResult {
  items: ArchiveItem[];
  cursor?: string;
  count: number;
  total: number;
}

export interface ArchiveItem {
  identifier: string;
  title: string;
  date?: string;
  creator?: string;
  coverage?: string;
  subject?: string | string[];
  /** Name of the station it came from */
  station?: string;
  /** The station allows complete episodes shorter than 20 minutes */
  shortEpisodes?: boolean;
  /** Region and genre ids this recording belongs to */
  regions?: string[];
  genres?: string[];
  /** Outside archive.org: the audio address, played through the API's proxy */
  audioUrl?: string;
  seconds?: number;
}

export interface ArchiveMetadata {
  identifier: string;
  title: string;
  creator?: string;
  date?: string;
  description?: string;
  coverage?: string;
  subject?: string | string[];
  audioFiles: AudioFile[];
  /** A whole broadcast stored as several files, in playing order (when no single file is whole). */
  parts?: BroadcastPart[];
}

export interface BroadcastPart {
  name: string;
  duration?: string;
}

export interface AudioFile {
  name: string;
  title?: string;
  duration?: string;
  size?: string;
}

// Player types
export interface Track {
  identifier: string;
  title: string;
  creator?: string;
  date?: string;
  filename: string;
  duration?: string;
  station?: string;
  regions?: string[];
  genres?: string[];
  /** Outside archive.org: the audio address, played through the API's proxy */
  audioUrl?: string;
  /** A broadcast in several files, played one after another (filename is the first) */
  parts?: BroadcastPart[];
  // SoundCloud tracks (Penguin Radio easter egg)
  soundcloudId?: number;
  isPenguinRadio?: boolean;
}

export interface PlaybackState {
  isPlaying: boolean;
  isPaused: boolean;
  isLoading: boolean;
  progress: number;
  duration: number;
  currentTime: number;
  volume: number;
}

// Filter types
export interface FilterState {
  era: string | null;
  location: string | null;
  genre: string | null;
}

export interface EraOption {
  id: string;
  label: string;
  query: string | null;
  position: number; // degrees on dial (0-180)
}

export interface LocationOption {
  id: string;
  label: string;
  query: string | null;
}

export interface GenreOption {
  id: string;
  label: string;
  query: string | null;
  /** A genre of one part of the world: offered only once that region is chosen. */
  regional?: boolean;
  /** The one region it's offered under, when its stations also count elsewhere (Pirate: UK, not Europe). */
  home?: string;
}
