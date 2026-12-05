import {
  $currentTrack, $isPlaying, $isPaused, $isLoading, $volume, $isPoweredOn,
  setPlaybackState, setLoading, setProgress, setCurrentTrack,
  setPlaybackError, clearPlaybackError,
} from '../stores/player';
import { $queue, $recentPlays, skipToNext, addToHistory, clearQueue, notePlayed, queueApart } from '../stores/queue';
import { $era, $location, $genre, loosenFilters } from '../stores/filters';
import { favouriteToTrack, $sharedBroadcast, type Favourite } from '../stores/favourites';
import { apiUrl } from './config';
import { isAntarctica, LOCATIONS, GENRES, ERA_RANGES } from './constants';
import { getTuningSound } from './tuning-sound';
import { parseEra } from '../../shared/stations';
import type { Track, ArchiveItem, ArchiveMetadata } from '../types';

/** One second of silent 8 kHz audio, looped to keep the audio session open between broadcasts. */
const SILENCE = (() => {
  const rate = 8000;
  const bytes = new Uint8Array(44 + rate);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string) => [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + rate, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
  text(36, 'data'); view.setUint32(40, rate, true);
  bytes.fill(128, 44); // 8-bit audio: 128 is silence
  let binary = '';
  bytes.forEach(b => { binary += String.fromCharCode(b); });
  return `data:audio/wav;base64,${btoa(binary)}`;
})();
const MAX_ERRORS = 4;
/** Once a broadcast is playing, how many times to reconnect to it after it stalls or drops before moving on. */
const MAX_RECONNECTS = 24; // every 5 seconds: about two minutes in all
/** How long a playing broadcast may sit buffering before reconnecting to it. */
const STALL_MS = 5000;
/** A pause longer than this and the connection is picked up afresh on resuming. */
const STALE_PAUSE_MS = 30000;

/**
 * Where to start a broadcast, in seconds: somewhere in its first ten minutes, as if tuning in
 * part-way through. Short recordings start within their first 40%, so there's always plenty left.
 */
/** Seconds of sound to have downloaded before the static gives way to a broadcast. */
const TUNE_IN_BUFFER = 4;

export function startOffset(duration: number, random: () => number = Math.random): number {
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  return Math.floor(random() * Math.min(600, duration * 0.4));
}

/**
 * How a station slips away: over `seconds` it fades from `from` (its level now) and closes down to a
 * muffled, drifting signal, while the static rises over it. Returns gain and lowpass curves.
 */
export function tuneOutCurves(seconds: number, nyquist: number, from = 1, random: () => number = Math.random) {
  const steps = Math.max(16, Math.round(seconds * 60));
  const gain = new Float32Array(steps);
  const frequency = new Float32Array(steps);
  const to = 350 + random() * 900;                // how muffled it ends
  const phase = random() * Math.PI * 2;
  const flutterRate = 2 + random() * 4;
  const flutterDepth = 0.15 + random() * 0.3;
  const shape = 0.7 + random() * 0.5;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const flutter = 1 - flutterDepth * t * (0.5 + 0.5 * Math.sin(phase + t * flutterRate * Math.PI * 2));
    gain[i] = from * Math.max(0.03, Math.cos(t * Math.PI / 2) ** 0.8) * flutter;
    frequency[i] = nyquist * (to / nyquist) ** (t ** shape);
  }
  return {gain, frequency};
}

/** A broadcast's length in seconds from its file details ("3600.5", "61:05", "1:01:05"). */
export function trackSeconds(duration: string | undefined): number | null {
  if (!duration) return null;
  if (/^\d+(\.\d+)?$/.test(duration)) return Number(duration);
  const parts = duration.split(':').map(Number);
  return parts.some(n => Number.isNaN(n)) ? null : parts.reduce((total, n) => total * 60 + n, 0);
}

/** Start fading this long before the end: a streamed file's length is only an estimate. */
const END_MARGIN = 3;

/**
 * How a station comes in: over `seconds`, the recording rises out of a muffled, fluttering
 * signal to full sound. Every tune-in is a little different. Returns gain and lowpass curves.
 */
export function tuneInCurves(seconds: number, nyquist: number, random: () => number = Math.random) {
  const steps = Math.max(16, Math.round(seconds * 60));
  const gain = new Float32Array(steps);
  const frequency = new Float32Array(steps);
  const from = 350 + random() * 900;            // how muffled it starts
  const phase = random() * Math.PI * 2;
  const flutterRate = 2 + random() * 4;          // drifting in and out, 2-6 times
  const flutterDepth = 0.15 + random() * 0.3;
  const overshoot = random() < 0.4 ? 0.25 + random() * 0.35 : 0; // tuned just past it, then back
  const shape = 1.2 + random() * 1.3;            // how late the sound opens up
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const ease = t * t * (3 - 2 * t);
    const flutter = 1 - flutterDepth * (1 - t) * (0.5 + 0.5 * Math.sin(phase + t * flutterRate * Math.PI * 2));
    const dip = 1 - overshoot * Math.exp(-(((t - 0.55) / 0.12) ** 2));
    gain[i] = Math.max(0, (0.08 + 0.92 * ease) * flutter * dip);
    frequency[i] = Math.min(nyquist, from * (nyquist / from) ** (t ** shape) * dip);
  }
  gain[steps - 1] = 1;
  frequency[steps - 1] = nyquist;
  return {gain, frequency};
}
// Wait this long (ms) before each retry of a failed archive search, while still tuning.
// archive.org has slow spells: the radio keeps tuning (static on) and asks again, a little later each time.
/** Searches that find only clips before the radio says there's nothing to play here */
const CLIPS_ONLY_TRIES = 3;
const SEARCH_RETRIES = [1500, 4000, 8000, 15000, 20000];
const retryDelay = (attempt: number) => SEARCH_RETRIES[Math.min(attempt, SEARCH_RETRIES.length - 1)];
// Penguin Radio is one outside playlist: if it's down, say so rather than tune forever.
const PENGUIN_RETRIES = 2;

export class AudioManager {
  private audio: HTMLAudioElement;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserInitialized = false;
  private primed = false;
  private wanted = false;
  private waitingForTrack = false;
  private generation = 0;
  private playback = 0;
  private fetching: Promise<void> | null = null;
  private requests = new AbortController();
  private retuneTimer: ReturnType<typeof setTimeout> | undefined;
  private loadTimer: ReturnType<typeof setTimeout> | undefined;
  private consecutiveErrors = 0;
  /** Recordings that wouldn't play this session (no whole-broadcast file, or the stream failed): not offered again. */
  private unplayable = new Set<string>();
  private recent: string[] = [];
  /** The tuner the recording passes through (Web Audio only; not on iOS). */
  private tuner: {filter: BiquadFilterNode; gain: GainNode} | null = null;
  /** A new broadcast is loading: pick where it starts, and tune in when it plays. */
  private pickStart = false;
  /** Which file of a broadcast in parts is playing */
  private part = 0;
  /** Moving on to the next part: no tuning sound, it's the same broadcast */
  private changingPart = false;
  /** This broadcast has been heard: a stall now is a hiccup to wait out, not a sign it won't play. */
  private settled = false;
  private reconnects = 0;
  /** When it was last paused: after a long pause the connection is picked up afresh. */
  private pausedAt = 0;
  /** Searches under these dials that turned up only clips, no whole broadcast */
  private clipsOnly = 0;
  private tuneInPending = false;
  /** Playing silently under the static until it's steady enough to tune in. */
  private confirming: {from: number} | null = null;
  private tuneInUntil = 0;
  /** The fade into static under way (or the last one), for anything that should wait for it. */
  private tuneOutDone: Promise<void> = Promise.resolve();
  /** Counts dial turns, so only the last of a quick run of turns retunes. */
  private dialTurn = 0;
  /** Set while the radio moves the dials itself (to show a favourite), so that doesn't retune. */
  private movingDials = false;
  /** This broadcast has started fading back into static (it's ending, or being skipped). */
  private tunedOut = false;
  private fadeSeconds = 1.5;

  constructor() {
    this.audio = document.querySelector<HTMLAudioElement>('audio[data-radio-audio]') || new Audio();
    this.audio.crossOrigin = 'anonymous';
    this.audio.preload = 'auto';
    this.audio.setAttribute('playsinline', '');
    this.audio.setAttribute('data-radio-audio', '');
    this.audio.hidden = true;
    if (!this.audio.isConnected) document.body.append(this.audio);
    this.setupEvents();
    for (const store of [$era, $location, $genre]) {
      store.listen(() => this.filtersChanged());
    }
    $volume.subscribe(v => {
      this.audio.volume = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
    });
    $isPoweredOn.listen(on => {
      if (!on) {
        getTuningSound().stop();
        this.wanted = false;
        this.invalidate();
        setLoading(false);
        setPlaybackState(false, false);
      }
    });
    $isLoading.subscribe(loading => {
      const tuning = getTuningSound();
      if (loading && this.wanted && $isPoweredOn.get()) tuning.start();
      else tuning.stop();
    });
    this.setupMediaSession();
  }

  private setupEvents() {
    this.wireEvents();
    this.audio.addEventListener('loadedmetadata', () => {
      if (!this.pickStart || this.audio.src === SILENCE || !$currentTrack.get()) return;
      this.pickStart = false;
      const offset = startOffset(this.audio.duration);
      if (offset > 0) this.audio.currentTime = offset;
    });
    this.audio.addEventListener('playing', () => {
      if (!$currentTrack.get() || !this.wanted) return;
      if (this.tuneInPending && this.audio.src !== SILENCE) {
        // Don't fade the static away yet: wait until the recording is really moving, with sound
        // ready ahead of it. Until then it plays silently under the static (see 'timeupdate').
        if (this.soundInHand()) this.tuneInNow();
        else this.confirming = {from: this.audio.currentTime};
        return;
      }
      this.arrived();
    });
    this.audio.addEventListener('timeupdate', () => {
      if (!this.confirming || !$currentTrack.get() || !this.wanted || this.audio.src === SILENCE) return;
      const moved = this.audio.currentTime - this.confirming.from;
      // Steady for a moment and with sound in hand, or clearly flowing for a while: tune in.
      if ((moved >= 0.5 && this.soundInHand()) || moved >= 4) this.tuneInNow();
    });
  }

  /** Enough of the recording downloaded ahead that it won't stall the moment the static clears. */
  private soundInHand(): boolean {
    return this.audio.readyState >= 4 /* HAVE_ENOUGH_DATA */ && this.bufferedAhead() >= TUNE_IN_BUFFER;
  }

  private tuneInNow() {
    this.confirming = null;
    this.tuneInPending = false;
    this.tuneIn();
    this.tuneInUntil = performance.now() + 2500;
    this.arrived();
  }

  /** Seconds of the recording already downloaded ahead of where it's playing. */
  private bufferedAhead(): number {
    const {buffered, currentTime} = this.audio;
    for (let i = 0; i < buffered.length; i++) {
      if (buffered.start(i) <= currentTime + 0.1 && buffered.end(i) >= currentTime) return buffered.end(i) - currentTime;
    }
    return 0;
  }

  /** The recording is playing and audible. */
  private arrived() {
    clearTimeout(this.loadTimer);
    this.settled = true;
    this.changingPart = false;
    this.consecutiveErrors = 0;
    setLoading(false);
    clearPlaybackError();
    setPlaybackState(true, false);
  }

  private wireEvents() {
    this.audio.addEventListener('pause', () => {
      if ($currentTrack.get() && !this.audio.ended && !$isLoading.get() && !this.changingPart) {
        setPlaybackState(false, true);
      }
    });
    this.audio.addEventListener('waiting', () => {
      if ($currentTrack.get() && this.wanted && !this.changingPart &&
          (this.confirming || performance.now() < this.tuneInUntil) && this.audio.src !== SILENCE) {
        // It stalled just as it was arriving: back under the static, and tune in again once it's flowing.
        this.confirming = null;
        this.tuneInUntil = 0;
        this.tuneInPending = true;
        this.muteTuner();
      }
      if ($currentTrack.get() && this.wanted && !this.changingPart) {
        setLoading(true);
        // A broadcast already playing is waited for (and reconnected to), not swapped for another.
        if (this.settled) this.armStall(this.playback);
        else this.armLoadTimeout(this.playback);
      }
    });
    this.audio.addEventListener('timeupdate', () => {
      if (!$currentTrack.get()) return;
      const { currentTime, duration } = this.audio;
      const track = $currentTrack.get()!;
      const parts = track.parts;
      const lastPart = !parts || this.part >= parts.length - 1;
      // Near the end, the station drifts back into static, the way it came in, then the next one tunes in.
      // The file's own length (when known) is surer than the browser's estimate from a stream.
      const known = trackSeconds(parts ? parts[this.part]?.duration : track.duration);
      const end = known && Number.isFinite(duration) ? Math.min(known, duration) : known ?? duration;
      if (parts) {
        // A broadcast in parts shows its whole length and where it's got to across all of them.
        const before = parts.slice(0, this.part).reduce((sum, p) => sum + (trackSeconds(p.duration) ?? 0), 0);
        const total = parts.reduce((sum, p) => sum + (trackSeconds(p.duration) ?? 0), 0);
        if (total > 0) setProgress(Math.min(1, (before + currentTime) / total), before + currentTime, total);
      }
      if (lastPart && this.wanted && !this.tunedOut && $isPlaying.get() && this.audio.src !== SILENCE &&
          Number.isFinite(end) && end > 30 && end - currentTime <= this.fadeSeconds + END_MARGIN) {
        const playback = this.playback;
        void this.tuneOut().then(() => {
          if (playback === this.playback && this.wanted && $isPoweredOn.get()) void this.playNext();
        });
      }
      if (!parts && Number.isFinite(duration) && duration > 0) {
        setProgress(currentTime / duration, currentTime, duration);
      }
    });
    this.audio.addEventListener('ended', () => {
      const track = $currentTrack.get();
      if (!track || !this.wanted) return;
      // The next part of the same broadcast follows straight on.
      if (track.parts && this.part < track.parts.length - 1) {
        this.part++;
        this.changingPart = true;
        this.audio.src = this.source(track, track.parts[this.part].name);
        this.armLoadTimeout(this.playback);
        this.audio.play().catch(error => this.playbackFailed(this.playback, error));
        return;
      }
      void this.playNext();
    });
    this.audio.addEventListener('error', () => {
      if (!$currentTrack.get() || !this.wanted) return;
      // The connection dropped mid-broadcast: pick it up again where it was, rather than move on.
      if (this.settled && this.reconnects < MAX_RECONNECTS) this.reconnect(this.playback);
      else this.playbackFailed(this.playback);
    });
  }

  private setupMediaSession() {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.setActionHandler('play', () => void this.resume());
    navigator.mediaSession.setActionHandler('pause', () => this.pause());
    navigator.mediaSession.setActionHandler('nexttrack', () => void this.skip());
    navigator.mediaSession.setActionHandler('stop', () => this.pause());
    $isPlaying.subscribe(playing => {
      navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
    });
  }

  initializeAnalyser(): AnalyserNode | null {
    if (this.analyserInitialized) return this.analyser;
    this.analyserInitialized = true;
    // Keep iOS media outside Web Audio so locking the screen doesn't stop it.
    if (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) return null;
    try {
      this.audioContext = new AudioContext();
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.8;
      // Recording -> tuner (lowpass + gain, wide open except while tuning in) -> analyser -> speakers.
      const filter = this.audioContext.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = this.audioContext.sampleRate / 2;
      filter.Q.value = 0.707;
      const gain = this.audioContext.createGain();
      this.audioContext.createMediaElementSource(this.audio).connect(filter);
      filter.connect(gain);
      gain.connect(this.analyser);
      this.tuner = {filter, gain};
      this.analyser.connect(this.audioContext.destination);
      // The radio's sound runs through this context, so it must never stay suspended while playing
      // (some systems suspend it when the screen turns off or another app takes the audio).
      const keepRunning = () => {
        if (this.wanted && this.audioContext && this.audioContext.state !== 'running') void this.audioContext.resume().catch(() => {});
      };
      this.audioContext.addEventListener('statechange', keepRunning);
      document.addEventListener('visibilitychange', keepRunning);
      this.audio.addEventListener('play', keepRunning);
    } catch (error) {
      console.warn('Audio visualization unavailable:', error);
    }
    return this.analyser;
  }

  getAnalyser() { return this.analyser; }

  /** The station slips away into the static: tuning in, in reverse. Resolves once it's gone. */
  private tuneOut(): Promise<void> {
    if (this.tunedOut) return this.tuneOutDone; // already drifting away: wait for that same fade
    this.tunedOut = true;
    const seconds = this.fadeSeconds;
    getTuningSound().start(seconds);
    const context = this.audioContext;
    if (context && this.tuner) {
      // Fade from wherever the sound is now (it may still be tuning in).
      const level = Math.max(0, Math.min(1, this.tuner.gain.gain.value));
      const curves = tuneOutCurves(seconds, context.sampleRate / 2, level);
      this.shapeTuner(curves.gain, curves.frequency, seconds);
    }
    this.tuneOutDone = new Promise(resolve => setTimeout(resolve, seconds * 1000));
    return this.tuneOutDone;
  }

  /**
   * Run gain and lowpass curves on the tuner, taking over from whatever it was doing.
   * A new curve may not overlap one still running, so every scheduled change is dropped first.
   */
  private shapeTuner(gainCurve: Float32Array, frequencyCurve: Float32Array, seconds: number) {
    const context = this.audioContext;
    if (!context || !this.tuner) return;
    const {gain, filter} = this.tuner;
    const now = context.currentTime;
    gain.gain.cancelScheduledValues(0);
    filter.frequency.cancelScheduledValues(0);
    try {
      gain.gain.setValueCurveAtTime(gainCurve, now, seconds);
      filter.frequency.setValueCurveAtTime(frequencyCurve, now, seconds);
    } catch {
      gain.gain.value = gainCurve[gainCurve.length - 1];
      filter.frequency.value = frequencyCurve[frequencyCurve.length - 1];
    }
  }

  /** Hold the recording silent until it tunes in. */
  private muteTuner() {
    const context = this.audioContext;
    if (!context || !this.tuner) return;
    const {gain} = this.tuner;
    gain.gain.cancelScheduledValues(0);
    try {
      gain.gain.setValueAtTime(0, context.currentTime);
    } catch {
      gain.gain.value = 0;
    }
  }

  /** The station comes in out of the static, over a second or two, never quite the same way twice. */
  private tuneIn() {
    const seconds = 1 + Math.random() * 1.2;
    getTuningSound().tuneIn(seconds);
    const context = this.audioContext;
    if (!context || !this.tuner) return; // iOS keeps the recording outside Web Audio: only the static fades
    const curves = tuneInCurves(seconds, context.sampleRate / 2);
    this.shapeTuner(curves.gain, curves.frequency, seconds);
  }

  /**
   * Between broadcasts, play silence rather than stopping: a phone with its screen off
   * suspends a page whose audio has stopped, and the next broadcast would never start.
   */
  private holdSession() {
    if (this.audio.src === SILENCE && !this.audio.paused) return;
    this.audio.src = SILENCE;
    this.audio.loop = true;
    void this.audio.play().catch(() => {});
  }

  /** Give up holding the session (nothing more to play). */
  private releaseSession() {
    if (this.audio.src === SILENCE) this.audio.pause();
  }

  private unlock() {
    this.initializeAnalyser();
    if (this.audioContext?.state === 'suspended') void this.audioContext.resume();
    if (this.primed || $currentTrack.get()) return;
    this.primed = true;
    // Invoke play inside the gesture. Never pause from its asynchronous callback:
    // by then this element may already be playing the requested recording.
    this.audio.src = SILENCE;
    this.audio.loop = true;
    void this.audio.play().catch(() => {});
  }

  private invalidate() {
    this.generation++;
    this.playback++;
    this.requests.abort();
    this.requests = new AbortController();
    this.fetching = null;
    this.waitingForTrack = false;
    this.confirming = null;
    clearTimeout(this.retuneTimer);
    clearTimeout(this.loadTimer);
    setCurrentTrack(null);
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    clearQueue();
    setProgress(0, 0, 0);
  }

  private filtersChanged() {
    if (this.movingDials) return; // the radio itself is showing where a favourite is from
    const turn = ++this.dialTurn;
    // Whatever was found for the dials as they were is dropped at once...
    this.generation++;
    this.requests.abort();
    this.requests = new AbortController();
    this.fetching = null;
    this.waitingForTrack = false;
    clearTimeout(this.retuneTimer);
    clearQueue();
    this.clipsOnly = 0;
    this.consecutiveErrors = 0;
    this.recent = [];
    clearPlaybackError();
    // ...but the broadcast playing now drifts away into static, as when pressing next, rather
    // than cutting off. Turning on through several positions fades it only once; the new
    // station tunes in after the last turn, once the fade has finished.
    const fading = this.wanted && $isPlaying.get() && $currentTrack.get() ? this.tuneOut() : Promise.resolve();
    setLoading(this.wanted && $isPoweredOn.get());
    this.retuneTimer = setTimeout(() => void fading.then(() => {
      if (turn !== this.dialTurn || !$isPoweredOn.get()) return;
      this.invalidate();
      setPlaybackState(false, false);
      setLoading(this.wanted);
      if (this.wanted) void this.playNext();
      else void this.fetchMoreTracks();
    }), 250);
  }

  async retune() {
    this.invalidate();
    if (!$isPoweredOn.get()) return;
    this.wanted = true;
    this.consecutiveErrors = 0;
    await this.playNext();
  }

  async toggle() {
    if (!$isPoweredOn.get()) return;
    if (this.wanted && ($isPlaying.get() || $isLoading.get())) {
      this.pause();
      return;
    }
    const shared = this.takeShared();
    if (shared) return this.playFavourite(shared);
    this.unlock();
    this.consecutiveErrors = 0;
    this.wanted = true;
    clearPlaybackError();
    if ($currentTrack.get() && $isPaused.get()) await this.resume();
    else await this.playNext();
  }

  /** Switching off: the broadcast and the static fade away together as the lights flicker off. */
  fadeForPowerOff(seconds: number) {
    getTuningSound().stop(seconds);
    const context = this.audioContext;
    if (context && this.tuner) {
      const {gain} = this.tuner;
      const now = context.currentTime;
      const value = gain.gain.value;
      gain.gain.cancelScheduledValues(0);
      try {
        gain.gain.setValueAtTime(value, now);
        gain.gain.linearRampToValueAtTime(0, now + seconds);
      } catch {
        gain.gain.value = 0;
      }
    } else {
      // No Web Audio (iOS): turn the recording itself down step by step
      const from = this.audio.volume;
      const start = performance.now();
      const step = () => {
        const t = Math.min(1, (performance.now() - start) / (seconds * 1000));
        this.audio.volume = from * (1 - t);
        if (t < 1) requestAnimationFrame(step);
        else setTimeout(() => { this.audio.volume = $volume.get(); }, 300); // back up, once it's stopped
      };
      requestAnimationFrame(step);
    }
  }

  pause() {
    this.wanted = false;
    this.waitingForTrack = false;
    this.playback++;
    clearTimeout(this.loadTimer);
    this.pausedAt = Date.now();
    this.audio.pause();
    getTuningSound().stop();
    setLoading(false);
    setPlaybackState(false, Boolean($currentTrack.get()));
  }

  async resume() {
    if (!$isPoweredOn.get()) return;
    this.unlock();
    this.wanted = true;
    clearPlaybackError();
    if (!$currentTrack.get()) return this.playNext();
    // Carry straight on with the same broadcast, faded up quickly so it doesn't click, with no static.
    // After a long pause the connection has usually gone stale, with only a scrap left in hand, so it's
    // picked up afresh at the same point first (silently), rather than playing that scrap and stalling.
    this.tunedOut = false;
    this.tuneInPending = false;
    this.confirming = null;
    this.tuneInUntil = 0;
    getTuningSound().stop();
    const context = this.audioContext;
    if (context && this.tuner) {
      const {gain, filter} = this.tuner;
      const now = context.currentTime;
      gain.gain.cancelScheduledValues(0);
      filter.frequency.cancelScheduledValues(0);
      try {
        filter.frequency.setValueAtTime(context.sampleRate / 2, now);
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(1, now + 0.25);
      } catch {
        filter.frequency.value = context.sampleRate / 2;
        gain.gain.value = 1;
      }
    }
    const token = ++this.playback;
    const track = $currentTrack.get()!;
    if (Date.now() - this.pausedAt > STALE_PAUSE_MS && this.audio.src !== SILENCE) {
      const at = this.audio.currentTime;
      this.pickStart = false;
      this.audio.src = this.source(track, track.parts?.[this.part]?.name ?? track.filename);
      this.audio.addEventListener('loadedmetadata', () => {
        if (token === this.playback && at > 0) {
          try { this.audio.currentTime = at; } catch { /* starts where it can */ }
        }
      }, {once: true});
    }
    this.armStall(token);
    try {
      await this.audio.play();
    } catch (error) {
      this.playbackFailed(token, error);
    }
  }

  async play(track: Track) {
    if (!$isPoweredOn.get() || !this.wanted) return;
    const token = ++this.playback;
    clearTimeout(this.loadTimer);
    const previous = $currentTrack.get();
    if (previous) addToHistory(previous);
    setCurrentTrack(track);
    setProgress(0, 0, 0);
    setPlaybackState(false, false);
    setLoading(true);
    clearPlaybackError();
    this.recent = [...this.recent.filter(id => id !== track.identifier), track.identifier].slice(-30);
    this.pickStart = !track.isPenguinRadio;
    this.part = 0;
    this.changingPart = false;
    this.settled = false;
    this.reconnects = 0;
    this.tuneInPending = true;
    this.confirming = null;
    this.tuneInUntil = 0;
    this.tunedOut = false;
    this.fadeSeconds = 1 + Math.random() * 1.2;
    notePlayed(track);
    if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title, artist: track.station || track.creator || 'Internet Archive',
        album: track.isPenguinRadio ? 'Penguin Radio • anamnesis.fm' : 'anamnesis.fm',
      });
    }
    // Every broadcast tunes in the same way: out of static, from silence. The recording is held
    // silent (it may still be up after a dial change or an error) and the static is made sure of
    // (starting it twice does nothing), so the fade-in never starts with a jump or without static.
    this.muteTuner();
    if ($volume.get() > 0) getTuningSound().start();
    this.audio.loop = false;
    this.audio.src = this.source(track, track.parts?.[0]?.name ?? track.filename);
    this.armLoadTimeout(token);
    try {
      // Do not wait for canplay: play() itself waits while retaining gesture intent.
      await this.audio.play();
    } catch (error) {
      this.playbackFailed(token, error);
    }
  }

  /** Whether a broadcast belongs under the dials as they are now (unknown details aren't held against it). */
  fitsDials(track: Track): boolean {
    if (track.isPenguinRadio || track.soundcloudId) return true;
    const range = parseEra($era.get());
    const year = Number(String(track.date ?? '').slice(0, 4));
    if (range && year && (year < range[0] || year > range[1])) return false;
    const region = LOCATIONS.find(l => l.query === $location.get())?.id;
    if (region && region !== 'all' && track.regions?.length && !track.regions.includes(region)) return false;
    const genre = $genre.get();
    if (genre && track.genres?.length && !track.genres.includes(genre)) return false;
    return true;
  }

  private source(track: Track, filename: string): string {
    return track.soundcloudId
      ? apiUrl(`api/soundcloud-stream/${track.soundcloudId}`)
      : track.audioUrl
      ? apiUrl(`api/external?u=${encodeURIComponent(track.audioUrl)}`)
      : apiUrl(`api/stream/${encodeURIComponent(track.identifier)}/${encodeURIComponent(filename)}`);
  }

  /** A playing broadcast has stalled: give it a while, then reconnect to it where it was. */
  private armStall(token: number) {
    clearTimeout(this.loadTimer);
    this.loadTimer = setTimeout(() => this.reconnect(token), STALL_MS);
  }

  /** Reconnect to the broadcast playing now, at the same point. Only after several tries does it move on. */
  private reconnect(token: number) {
    if (token !== this.playback || !this.wanted || !$isPoweredOn.get()) return;
    const track = $currentTrack.get();
    if (!track) return;
    if (++this.reconnects > MAX_RECONNECTS) return this.playbackFailed(token);
    const at = this.audio.currentTime;
    this.pickStart = false;
    setLoading(true);
    this.audio.src = this.source(track, track.parts?.[this.part]?.name ?? track.filename);
    this.audio.addEventListener('loadedmetadata', () => {
      if (token === this.playback && at > 0) {
        try { this.audio.currentTime = at; } catch { /* starts where it can */ }
      }
    }, {once: true});
    this.armStall(token);
    this.audio.play().catch(error => {
      if (error instanceof Error && error.name === 'NotAllowedError') this.playbackFailed(token, error);
    });
  }

  private armLoadTimeout(token: number) {
    clearTimeout(this.loadTimer);
    this.loadTimer = setTimeout(() => this.playbackFailed(token), 20000);
  }

  private playbackFailed(token: number, error?: unknown) {
    if (token !== this.playback || !this.wanted || !$isPoweredOn.get()) return;
    this.playback++; // Both the media error event and play rejection can fire.
    clearTimeout(this.loadTimer);
    if (error instanceof Error && error.name === 'NotAllowedError') {
      this.pause();
      setPlaybackError('Your browser paused audio. Press play to continue.');
      return;
    }
    const failed = $currentTrack.get();
    if (failed) this.unplayable.add(failed.identifier);
    if (++this.consecutiveErrors >= MAX_ERRORS) {
      // Several in a row won't play: archive.org is struggling. Keep tuning, and try again shortly
      // (sooner at first, then every 20 seconds) rather than giving up with an error.
      setCurrentTrack(null);
      this.holdSession();
      setPlaybackState(false, false);
      setLoading(true);
      clearTimeout(this.retuneTimer);
      const delay = Math.min(20000, 2000 * 2 ** (this.consecutiveErrors - MAX_ERRORS));
      this.retuneTimer = setTimeout(() => {
        if (this.wanted && $isPoweredOn.get()) void this.playNext();
      }, delay);
      return;
    }
    void this.playNext();
  }

  /** Play one chosen favourite now, then carry on through the rest under the dials. */
  async playFavourite(favourite: Favourite) {
    if (!$isPoweredOn.get()) return;
    this.unlock();
    // The broadcast playing now drifts into static first, as when pressing next.
    if ($isPlaying.get() && $currentTrack.get()) {
      const playback = this.playback;
      const fading = this.tuneOut(); // the static rises as the broadcast fades
      setLoading(true);
      await fading;
      if (playback !== this.playback || !$isPoweredOn.get()) return;
    }
    this.invalidate();
    clearTimeout(this.retuneTimer);
    this.dialTurn++; // a dial turn still waiting to retune gives way to the favourite
    this.wanted = true;
    this.consecutiveErrors = 0;
    clearPlaybackError();
    const track = favouriteToTrack(favourite);
    this.showDialsFor(track);
    // Afterwards the radio carries on by the dials, now set to this broadcast's place, genre and decade.
    const playing = this.play(track);
    void this.fetchMoreTracks();
    await playing;
  }

  /**
   * Turn the dials (and the globe with them) to where a broadcast is from, what kind it is and its decade,
   * without retuning. Positions the radio doesn't offer give way, as when turning the dials by hand.
   */
  showDialsFor(track: Track) {
    const year = Number(String(track.date ?? '').slice(0, 4));
    const era = ERA_RANGES.find(e => {
      const range = parseEra(e.query);
      return range && year >= range[0] && year <= range[1];
    })?.query ?? null;
    const location = LOCATIONS.find(l => l.id !== 'all' && l.id === track.regions?.[0])?.query ?? null;
    const genre = GENRES.find(g => g.id === track.genres?.[0])?.query ?? null;
    this.movingDials = true;
    try {
      $era.set(era);
      $location.set(location);
      $genre.set(genre);
      loosenFilters();
    } finally {
      this.movingDials = false;
    }
  }

  async playNext() {
    if (!$isPoweredOn.get()) return;
    clearTimeout(this.retuneTimer);
    this.wanted = true;
    this.waitingForTrack = false;
    // Last check: never play something that doesn't fit the dials as they are now.
    let next = skipToNext();
    while (next && !this.fitsDials(next)) next = skipToNext();
    if (next) {
      const playing = this.play(next);
      if ($queue.get().length < 3) void this.fetchMoreTracks();
      await playing;
      return;
    }
    this.playback++;
    clearTimeout(this.loadTimer);
    setCurrentTrack(null);
    this.holdSession();
    setPlaybackState(false, false);
    setLoading(true);
    this.waitingForTrack = true;
    await this.fetchMoreTracks();
  }

  private async json<T>(path: string, signal: AbortSignal): Promise<T> {
    const response = await fetch(apiUrl(path), {
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    if (!response.ok) throw new Error(`Radio API returned ${response.status}`);
    return response.json();
  }

  fetchMoreTracks(attempt = 0): Promise<void> {
    if (this.fetching) return this.fetching;
    const generation = this.generation;
    const signal = this.requests.signal;
    const era = $era.get();
    const location = $location.get();
    const genre = $genre.get();
    const active = () => generation === this.generation && !signal.aborted;
    // Last check before anything is queued: a recording from another region never plays under this one.
    const region = LOCATIONS.find(l => l.query === location)?.id;
    const enqueue = (track: Track) => {
      if (!active()) return;
      if (region && region !== 'all' && !isAntarctica(location) && !track.regions?.includes(region)) return;
      if ($queue.get().some(t => t.identifier === track.identifier && t.filename === track.filename)) return;
      // Not straight after another broadcast from the same station, if that can be helped.
      queueApart(track, $currentTrack.get()?.station);
      if (this.waitingForTrack && this.wanted && $isPoweredOn.get()) {
        this.waitingForTrack = false;
        void this.playNext();
      }
    };
    // How many recordings the search offered: if some were offered but none would play,
    // archive.org is struggling (not "nothing matches"), so keep tuning and ask again.
    let offered = 0;
    // Offered recordings found to have no whole broadcast to play (only short pieces): that's a real
    // "nothing here", not archive.org struggling, so it doesn't keep tuning for them.
    let tried = 0;
    let noBroadcast = 0;
    const fetchTracks = async () => {
      await Promise.resolve();
      try {
        if (isAntarctica(location)) {
          const data = await this.json<{items: Track[]}>('api/penguin-radio', signal);
          for (const track of this.shuffle(data.items)) enqueue({...track, filename: track.filename || ''});
        } else {
          const params = new URLSearchParams();
          if (era) params.set('era', era);
          if (location) params.set('location', location);
          if (genre) params.set('genre', genre);
          // Steer away from repeats, remembered between visits: broadcasts heard lately aren't sent again
          // while there's anything else, and stations heard lately (or already queued) go to the back.
          const recentPlays = $recentPlays.get();
          const excluded = [...new Set([...this.recent, ...$queue.get().map(t => t.identifier), ...this.unplayable, ...recentPlays.slice(0, 120).map(p => p.id)])];
          if (excluded.length) params.set('exclude', excluded.join(','));
          const heard = [...new Set([...$queue.get().map(t => t.station), ...recentPlays.map(p => p.station)]
            .filter((s): s is string => Boolean(s)))].slice(0, 40);
          if (heard.length) params.set('heard', heard.join('|'));
          const data = await this.json<{items: ArchiveItem[]}>(`api/search?${params}`, signal);
          offered = data.items.length;
          const shuffled = this.shuffle(data.items);
          const items = shuffled.slice(0, 12);
          tried = items.length;
          // Only four metadata requests at a time. Enqueue each as it arrives,
          // so the first recording doesn't wait for the slowest archive item.
          const consume = async () => {
            while (items.length && active()) {
              const item = items.shift()!;
              if (item.audioUrl) {
                // HLS streams (Radio Rurale de Kayes) play only where the browser has HLS built in
                // (Safari, recent Chrome); elsewhere they're left out rather than failing.
                if (/\.m3u8($|\?)/i.test(item.audioUrl) && !this.audio.canPlayType('application/vnd.apple.mpegurl')) continue;
                // Outside archive.org: the search result already has everything needed to play.
                enqueue({
                  identifier: item.identifier, title: item.title, creator: item.station, date: item.date,
                  filename: 'external', audioUrl: item.audioUrl,
                  duration: item.seconds ? String(item.seconds) : undefined,
                  station: item.station, regions: item.regions, genres: item.genres,
                });
                continue;
              }
              try {
                // The API has already matched the era using each station's real broadcast dates,
                // and drops files too short to be whole broadcasts.
                const short = item.shortEpisodes ? '?short=1' : '';
                const meta = await this.json<ArchiveMetadata>(`api/metadata/${encodeURIComponent(item.identifier)}${short}`, signal);
                if (!active()) return;
                const files = meta.audioFiles.filter(f => /\.(mp3|ogg)$/i.test(f.name));
                const mp3 = files.filter(f => /\.mp3$/i.test(f.name));
                const candidates = mp3.length ? mp3 : files;
                const file = candidates[Math.floor(Math.random() * candidates.length)];
                // No single whole file, but the broadcast is there in parts: play them in order.
                const parts = !file && meta.parts && meta.parts.length > 1 ? meta.parts : null;
                if (parts) {
                  const total = parts.reduce((sum, p) => sum + (trackSeconds(p.duration) ?? 0), 0);
                  enqueue({
                    identifier: item.identifier, title: meta.title || item.title,
                    creator: meta.creator || item.creator, date: item.date,
                    filename: parts[0].name, duration: String(total), parts,
                    station: item.station, regions: item.regions, genres: item.genres,
                  });
                } else if (!file) {
                  this.unplayable.add(item.identifier);
                  noBroadcast++;
                }
                if (file) enqueue({
                  identifier: item.identifier, title: meta.title || item.title,
                  creator: meta.creator || item.creator, date: item.date,
                  filename: file.name, duration: file.duration,
                  station: item.station, regions: item.regions, genres: item.genres,
                });
              } catch (error) {
                if (active()) console.warn(`Recording unavailable: ${item.identifier}`, error);
              }
            }
          };
          await Promise.all(Array.from({length: Math.min(4, items.length)}, consume));
          // All clips so far: the rest of this search may still hold the one whole broadcast
          // (Radio Moscow's 1978 broadcast among dozens of short bulletins).
          const rest = shuffled.slice(12);
          if (active() && this.waitingForTrack && rest.length && noBroadcast === tried) {
            items.push(...rest);
            tried += rest.length;
            await Promise.all(Array.from({length: Math.min(4, items.length)}, consume));
          }
        }
        // Some stations are mostly short clips: a few more searches usually find a whole broadcast,
        // and only after that is it really "nothing here".
        const nothingWhole = tried > 0 && noBroadcast === tried && ++this.clipsOnly >= CLIPS_ONLY_TRIES;
        if (active() && this.waitingForTrack && offered > 0 && !nothingWhole) throw new Error('None of the recordings offered would play');
        if (active() && this.waitingForTrack) {
          this.waitingForTrack = false;
          this.wanted = false;
          this.releaseSession();
          setLoading(false);
          setPlaybackError(isAntarctica(location)
            ? 'Penguin Radio is unavailable. Please try again later.'
            : 'No recordings match. Try another era, region, or genre.');
        }
      } catch (error) {
        if (!active()) return;
        // archive.org has slow spells: keep tuning and try again, as long as the radio is on and playing.
        if (this.waitingForTrack && (!isAntarctica(location) || attempt < PENGUIN_RETRIES)) {
          await new Promise(r => setTimeout(r, retryDelay(attempt)));
          if (!active() || !this.waitingForTrack) return;
          this.fetching = null;
          await this.fetchMoreTracks(attempt + 1);
          return;
        }
        if (this.waitingForTrack) {
          this.waitingForTrack = false;
          this.wanted = false;
          this.releaseSession();
          setLoading(false);
          setPlaybackError('Penguin Radio is unavailable. Please try again later.');
        }
      } finally {
        if (active()) this.fetching = null;
      }
    };
    this.fetching = fetchTracks();
    return this.fetching;
  }

  private shuffle<T>(items: T[]): T[] {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  seek(position: number) {
    if (Number.isFinite(this.audio.duration)) this.audio.currentTime = Math.max(0, Math.min(1, position)) * this.audio.duration;
  }
  setVolume(level: number) { $volume.set(Math.max(0, Math.min(1, level))); }
  async skip() {
    this.unlock();
    this.consecutiveErrors = 0;
    if ($isPlaying.get() && $currentTrack.get()) {
      // Let the station fade into static first, unless something else happens meanwhile.
      // The display says it's tuning straight away, so the button feels instant.
      const playback = this.playback;
      const generation = this.generation;
      // The fade starts first, so the static rises with it rather than jumping in when it says TUNING
      const fading = this.tuneOut();
      setLoading(true);
      await fading;
      if (playback !== this.playback || generation !== this.generation || !$isPoweredOn.get()) return;
    }
    await this.playNext();
  }
  /** A broadcast someone shared, if one is waiting: pressing play or power plays it first. */
  private takeShared(): Favourite | null {
    const shared = $sharedBroadcast.get();
    if (!shared || $currentTrack.get() || !$isPoweredOn.get()) return null;
    $sharedBroadcast.set(null);
    return shared;
  }

  async start() {
    const shared = this.takeShared();
    if (shared) return this.playFavourite(shared);
    this.unlock();
    this.wanted = true;
    this.consecutiveErrors = 0;
    await this.playNext();
  }
}

let audioManagerInstance: AudioManager | null = null;
export function getAudioManager(): AudioManager {
  if (typeof window === 'undefined') throw new Error('AudioManager requires a browser');
  return audioManagerInstance ??= new AudioManager();
}

// While developing: when this file changes, reload the page rather than swapping it in under a
// playing radio (which could leave an old player running beside the new one).
import.meta.hot?.accept(() => window.location.reload());
