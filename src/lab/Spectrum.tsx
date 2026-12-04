import { useEffect, useRef } from 'react';
import { useStore } from '@nanostores/react';
import { $isPlaying, $isPoweredOn } from '../stores/player';
import { getAudioManager } from '../lib/audio-manager';

/**
 * A spectrum screen: bars spread the way ears hear pitch (40 Hz to 14 kHz), drawn as lit segments,
 * with a falling peak mark on each, like a hi-fi's display.
 */
export function Spectrum({ bars = 32, color = '#f2b04a', dim = 'rgba(242, 176, 74, 0.09)', segments = 14, className = '' }: {
  bars?: number; color?: string; dim?: string; segments?: number; className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playing = useStore($isPlaying);
  const on = useStore($isPoweredOn);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);
    const width = rect.width, height = rect.height;

    let analyser: AnalyserNode | null = null;
    if (playing) {
      try { analyser = getAudioManager().initializeAnalyser(); } catch { analyser = null; }
    }
    let data: Uint8Array<ArrayBuffer> | null = null;
    let bands: Array<[number, number]> = [];
    if (analyser) {
      if (analyser.fftSize < 2048) analyser.fftSize = 2048;
      const bins = analyser.frequencyBinCount;
      data = new Uint8Array(bins);
      const hzPerBin = analyser.context.sampleRate / analyser.fftSize;
      bands = Array.from({length: bars}, (_, i) => {
        const from = 40 * (14000 / 40) ** (i / bars), to = 40 * (14000 / 40) ** ((i + 1) / bars);
        const start = Math.min(bins - 1, Math.floor(from / hzPerBin));
        return [start, Math.max(start + 1, Math.min(bins, Math.ceil(to / hzPerBin)))];
      });
    }
    const peaks = new Float32Array(bars);
    const holds = new Float32Array(bars);
    let frame = 0;

    const draw = () => {
      frame = requestAnimationFrame(draw);
      ctx.clearRect(0, 0, width, height);
      const slot = width / bars, gap = Math.max(1, slot * 0.28), seg = height / segments;
      for (let i = 0; i < bars; i++) {
        let value = 0;
        if (on && analyser && data && playing) {
          if (i === 0) analyser.getByteFrequencyData(data);
          const [start, end] = bands[i];
          let sum = 0;
          for (let b = start; b < end; b++) sum += data[b];
          const raw = Math.min(1, (sum / (end - start) / 255) * (1 + 0.4 * (i / bars)));
          value = raw * raw;
        } else if (on && !playing) {
          value = 0.04 + 0.03 * Math.sin(Date.now() / 600 + i * 0.5); // a faint idle shimmer
        }
        peaks[i] = Math.max(value, peaks[i] * 0.94);
        holds[i] = Math.max(peaks[i], holds[i] - 0.006);
        const lit = Math.round(peaks[i] * segments);
        const x = i * slot + gap / 2, w = slot - gap;
        for (let s = 0; s < segments; s++) {
          const y = height - (s + 1) * seg + 1;
          ctx.fillStyle = s < lit ? color : dim;
          ctx.globalAlpha = s < lit ? 0.55 + 0.45 * (s / segments) : 1;
          ctx.fillRect(x, y, w, seg - 2);
        }
        if (on && holds[i] > 0.05) {
          ctx.globalAlpha = 0.9;
          ctx.fillStyle = color;
          ctx.fillRect(x, height - Math.round(holds[i] * segments) * seg - 1, w, 1.5);
        }
        ctx.globalAlpha = 1;
      }
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [playing, on, bars, color, dim, segments]);

  return <canvas ref={canvasRef} className={`lab-spectrum ${className}`} />;
}
