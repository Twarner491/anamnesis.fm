import { $volume } from '../stores/player';

/** How loud the static is overall (1 = as first made). Turned down 20% on 4 Dec 2026. */
const STATIC_LOUDNESS = 0.8;
// Radio static/tuning sound generator using Web Audio API

class TuningSound {
  private audioContext: AudioContext | null = null;
  private noiseNode: AudioBufferSourceNode | null = null;
  private gainNode: GainNode | null = null;
  /** One overall level for everything the static makes (hiss, fades and whistles alike). */
  private masterNode: GainNode | null = null;

  /** The static's overall level: 80%, so it sits under the broadcasts rather than over them. */
  private master(context: AudioContext): GainNode {
    if (!this.masterNode || this.masterNode.context !== context) {
      this.masterNode = context.createGain();
      this.masterNode.gain.value = STATIC_LOUDNESS;
      this.masterNode.connect(context.destination);
    }
    return this.masterNode;
  }
  private filterNode: BiquadFilterNode | null = null;
  private isPlaying = false;
  private sweepInterval: number | null = null;
  private session = 0;

  // Create white noise buffer
  private createNoiseBuffer(): AudioBuffer {
    if (!this.audioContext) throw new Error('AudioContext not initialized');

    const bufferSize = this.audioContext.sampleRate * 2; // 2 seconds of noise
    const buffer = this.audioContext.createBuffer(1, bufferSize, this.audioContext.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < bufferSize; i++) {
      // White noise with some character (slightly colored)
      data[i] = (Math.random() * 2 - 1) * 0.8;
    }

    return buffer;
  }

  // Initialize audio context (must be called after user interaction)
  private initAudio() {
    if (this.audioContext) return;

    try {
      this.audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    } catch (e) {
      console.error('Failed to create AudioContext:', e);
    }
  }

  // Start playing radio static; with fadeSeconds, it rises out of the station fading away.
  start(fadeSeconds = 0) {
    if (typeof window === 'undefined') return;
    if (this.isPlaying) return;

    this.initAudio();
    if (!this.audioContext) return;
    if (this.audioContext.state === 'suspended') void this.audioContext.resume();

    try {
      // Create noise source
      this.noiseNode = this.audioContext.createBufferSource();
      this.noiseNode.buffer = this.createNoiseBuffer();
      this.noiseNode.loop = true;

      // Create filter to shape the noise (make it sound more like radio static)
      this.filterNode = this.audioContext.createBiquadFilter();
      this.filterNode.type = 'bandpass';
      this.filterNode.frequency.value = 2000;
      this.filterNode.Q.value = 0.5;

      // Create gain node for volume control
      this.gainNode = this.audioContext.createGain();
      const level = 0.06 * $volume.get(); // Very subtle background static
      if (fadeSeconds > 0) {
        // The static rises from the first moment as the station falls away (a crossfade, no gap),
        // louder than the background hiss at first, then settling down to it.
        const now = this.audioContext.currentTime;
        const peak = level * (2 + Math.random());
        this.gainNode.gain.setValueCurveAtTime(curve(32, t => peak * Math.sin(t * Math.PI / 2)), now, fadeSeconds);
        this.gainNode.gain.linearRampToValueAtTime(level, now + fadeSeconds + 1.2);
        this.filterNode.frequency.setValueAtTime(300 + Math.random() * 900, now);
        this.filterNode.frequency.exponentialRampToValueAtTime(2000, now + fadeSeconds);
      } else {
        // Even with nothing fading out, the static comes up smoothly rather than switching on
        const now = this.audioContext.currentTime;
        this.gainNode.gain.setValueAtTime(0, now);
        this.gainNode.gain.linearRampToValueAtTime(level, now + 1.2); // rises as the lights flicker on
      }

      // Connect nodes
      this.noiseNode.connect(this.filterNode);
      this.filterNode.connect(this.gainNode);
      this.gainNode.connect(this.master(this.audioContext));

      // Start the noise
      this.noiseNode.start();
      this.isPlaying = true;

      if (fadeSeconds > 0) {
        // Sometimes a whistle rises as the station slips away.
        if (Math.random() < 0.4) this.whistle(30 + Math.random() * 40, 900 + Math.random() * 1800, fadeSeconds);
        const session = ++this.session;
        setTimeout(() => { if (session === this.session) this.startSweeps(); }, (fadeSeconds + 1.2) * 1000);
      } else {
        // Add frequency sweeps to simulate radio tuning
        this.startSweeps();
      }
    } catch (e) {
      console.error('Failed to start tuning sound:', e);
    }
  }

  // Add sweeping effect
  private startSweeps() {
    if (!this.filterNode || !this.audioContext) return;

    const sweep = () => {
      if (!this.filterNode || !this.audioContext || !this.isPlaying) return;

      // Random sweep parameters
      const startFreq = 500 + Math.random() * 3000;
      const endFreq = 500 + Math.random() * 3000;
      const duration = 0.3 + Math.random() * 0.5;

      // Perform the sweep
      this.filterNode.frequency.setValueAtTime(startFreq, this.audioContext.currentTime);
      this.filterNode.frequency.linearRampToValueAtTime(endFreq, this.audioContext.currentTime + duration);

      // Also modulate the gain slightly
      if (this.gainNode) {
        const gainVariation = (0.04 + Math.random() * 0.04) * $volume.get();
        this.gainNode.gain.setValueAtTime(gainVariation, this.audioContext.currentTime);
        this.gainNode.gain.linearRampToValueAtTime(0.06 * $volume.get(), this.audioContext.currentTime + duration);
      }
    };

    // Initial sweep
    sweep();

    // Random sweeps every 0.5-1.5 seconds
    this.sweepInterval = window.setInterval(() => {
      if (Math.random() > 0.3) { // 70% chance of sweep
        sweep();
      }
    }, 500 + Math.random() * 1000);
  }

  /**
   * The station comes in: the static swells for a moment, then falls away over `seconds`.
   * About half the time a faint whistle falls with it, like an AM set closing in on a station.
   */
  tuneIn(seconds: number) {
    if (!this.isPlaying || !this.audioContext || !this.gainNode || !this.filterNode) {
      this.stop();
      return;
    }
    const context = this.audioContext;
    const now = context.currentTime;
    if (this.sweepInterval) {
      clearInterval(this.sweepInterval);
      this.sweepInterval = null;
    }
    // The static swells as the station arrives, then gives way to it (a crossfade, no gap).
    const level = Math.max(this.gainNode.gain.value, 0.0001);
    const swell = 0.6 + Math.random() * 0.8;
    this.gainNode.gain.cancelScheduledValues(0);
    this.gainNode.gain.setValueCurveAtTime(
      curve(32, t => level * (1 + swell * Math.sin(t * Math.PI)) * Math.cos(t * Math.PI / 2) ** 1.5), now, seconds);
    this.filterNode.frequency.cancelScheduledValues(now);
    this.filterNode.frequency.setValueAtTime(this.filterNode.frequency.value, now);
    this.filterNode.frequency.exponentialRampToValueAtTime(300 + Math.random() * 900, now + seconds);

    if (Math.random() < 0.5) this.whistle(900 + Math.random() * 1800, 30 + Math.random() * 40, seconds);

    this.session++;
    const noise = this.noiseNode;
    const filter = this.filterNode;
    const gain = this.gainNode;
    this.noiseNode = null;
    this.filterNode = null;
    this.gainNode = null;
    this.isPlaying = false;
    setTimeout(() => {
      noise?.stop();
      noise?.disconnect();
      filter?.disconnect();
      gain?.disconnect();
    }, seconds * 1000 + 150);
  }

  /** The heterodyne whistle of an AM set passing a station: a faint tone sliding between two pitches. */
  private whistle(from: number, to: number, seconds: number) {
    const context = this.audioContext;
    if (!context || $volume.get() <= 0) return;
    const now = context.currentTime;
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.type = 'sine';
    tone.frequency.setValueAtTime(from, now);
    tone.frequency.exponentialRampToValueAtTime(to, now + seconds * 0.85);
    const loudness = (0.006 + Math.random() * 0.008) * $volume.get();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(loudness, now + seconds * 0.2);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds * 0.9);
    tone.connect(gain);
    gain.connect(this.master(context));
    tone.start(now);
    tone.stop(now + seconds);
    tone.onended = () => { tone.disconnect(); gain.disconnect(); };
  }

  // Stop the static sound
  /** Stop the static: quickly by default, or faded over `fadeSeconds` (as the radio is switched off). */
  stop(fadeSeconds = 0.1) {
    if (!this.isPlaying) return;
    this.session++;

    // Clear sweep interval
    if (this.sweepInterval) {
      clearInterval(this.sweepInterval);
      this.sweepInterval = null;
    }

    // Fade out quickly, taking over from any fade still running.
    if (this.gainNode && this.audioContext) {
      const gain = this.gainNode.gain;
      const now = this.audioContext.currentTime;
      const value = gain.value;
      gain.cancelScheduledValues(0);
      try {
        gain.setValueAtTime(value, now);
        gain.linearRampToValueAtTime(0, now + fadeSeconds);
      } catch {
        gain.value = 0;
      }
    }

    const noise = this.noiseNode;
    const filter = this.filterNode;
    const gain = this.gainNode;
    this.noiseNode = null;
    this.filterNode = null;
    this.gainNode = null;
    this.isPlaying = false;
    setTimeout(() => {
      noise?.stop();
      noise?.disconnect();
      filter?.disconnect();
      gain?.disconnect();
    }, fadeSeconds * 1000 + 50);
  }

  // Check if currently playing
  getIsPlaying(): boolean {
    return this.isPlaying;
  }
}

/** `steps` values of `shape` from t = 0 to 1, for setValueCurveAtTime (which needs at least two). */
function curve(steps: number, shape: (t: number) => number): Float32Array {
  const values = new Float32Array(steps);
  for (let i = 0; i < steps; i++) values[i] = Math.max(0, shape(i / (steps - 1)));
  return values;
}

// Singleton instance
let tuningSoundInstance: TuningSound | null = null;

export function getTuningSound(): TuningSound {
  if (typeof window === 'undefined') {
    throw new Error('TuningSound can only be used in browser');
  }

  if (!tuningSoundInstance) {
    tuningSoundInstance = new TuningSound();
  }

  return tuningSoundInstance;
}

export type { TuningSound };
