import { useEffect, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import { $isPlaying, $isPoweredOn } from '../../stores/player';
import { getAudioManager } from '../../lib/audio-manager';
import './WaveformVisualizer.css';

export function WaveformVisualizer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number | undefined>(undefined);
  const isPlaying = useStore($isPlaying);
  const isPoweredOn = useStore($isPoweredOn);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);

  // Initialize analyser when playing starts
  useEffect(() => {
    if (isPlaying && !analyser && typeof window !== 'undefined') {
      try {
        const audioManager = getAudioManager();
        const node = audioManager.initializeAnalyser();
        setAnalyser(node);
      } catch (e) {
        console.error('Failed to get analyser:', e);
      }
    }
  }, [isPlaying, analyser]);

  // Animation loop
  useEffect(() => {
    if (!canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d')!;

    // Set canvas size
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const width = rect.width;
    const height = rect.height;

    let dataArray: Uint8Array<ArrayBuffer> | null = null;
    // Each bar's band of the spectrum, spread the way ears hear pitch (each step up covers the same
    // musical interval, about 40 Hz to 14 kHz), so the movement fills the whole screen instead of
    // bunching up on the left where most of music's energy sits.
    const BARS = 28;
    let bands: Array<[number, number]> = [];
    // Each bar's recent peak, so quieter high bands still move.
    const peaks = new Float32Array(BARS).fill(0.3);

    if (analyser) {
      // Finer detail in the low end (changing this doesn't touch the sound).
      if (analyser.fftSize < 2048) analyser.fftSize = 2048;
      const bins = analyser.frequencyBinCount;
      dataArray = new Uint8Array(bins);
      const hzPerBin = analyser.context.sampleRate / analyser.fftSize;
      const low = 40, high = 14000;
      bands = Array.from({length: BARS}, (_, i) => {
        const from = low * (high / low) ** (i / BARS);
        const to = low * (high / low) ** ((i + 1) / BARS);
        const start = Math.min(bins - 1, Math.floor(from / hzPerBin));
        return [start, Math.max(start + 1, Math.min(bins, Math.ceil(to / hzPerBin)))];
      });
    }

    const draw = () => {
      animationRef.current = requestAnimationFrame(draw);

      // Clear with dark background
      ctx.fillStyle = 'rgba(10, 10, 8, 0.3)';
      ctx.fillRect(0, 0, width, height);

      if (!isPoweredOn) {
        // Draw flatline when off
        ctx.strokeStyle = 'rgba(51, 255, 102, 0.2)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, height / 2);
        ctx.lineTo(width, height / 2);
        ctx.stroke();
        return;
      }

      if (analyser && dataArray && isPlaying) {
        analyser.getByteFrequencyData(dataArray);

        // Draw frequency bars across the whole screen
        const slot = width / BARS;
        const barWidth = Math.max(1, slot - 2);

        for (let i = 0; i < BARS; i++) {
          const [start, end] = bands[i];
          let sum = 0;
          for (let b = start; b < end; b++) sum += dataArray[b];
          // Higher bands carry less energy in music: tilt them up a little, then lift each bar
          // against its own recent peak, half and half with the true level so it stays honest.
          // The level is squared down (spectrum values run high), so loud passages reach the top
          // only now and then; a gentle lift against each bar's own recent peak keeps quiet bands moving.
          const raw = Math.min(1, (sum / (end - start) / 255) * (1 + 0.4 * (i / BARS)));
          const level = raw * raw;
          peaks[i] = Math.max(level, peaks[i] * 0.997, 0.2);
          const value = Math.min(1, 0.8 * level + 0.2 * level / peaks[i]);
          const barHeight = value * height * 0.85;

          const x = i * slot + 1;
          const y = height - barHeight;

          // Create gradient for each bar - green phosphor CRT style
          const gradient = ctx.createLinearGradient(x, height, x, y);
          gradient.addColorStop(0, 'rgba(51, 255, 102, 0.9)');
          gradient.addColorStop(0.5, 'rgba(51, 255, 102, 0.7)');
          gradient.addColorStop(1, 'rgba(0, 180, 60, 0.5)');

          ctx.fillStyle = gradient;
          ctx.fillRect(x, y, barWidth, barHeight);

          // Glow effect - green phosphor
          ctx.shadowColor = 'rgba(51, 255, 102, 0.6)';
          ctx.shadowBlur = 10;
        }

        ctx.shadowBlur = 0;
      } else {
        // Draw idle animation when powered on but not playing
        const time = Date.now() / 1000;
        ctx.strokeStyle = 'rgba(51, 255, 102, 0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath();

        for (let x = 0; x < width; x++) {
          const y = height / 2 + Math.sin(x * 0.05 + time * 2) * 5;
          if (x === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
        }

        ctx.stroke();
      }

      // Add scanline effect
      ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
      for (let y = 0; y < height; y += 3) {
        ctx.fillRect(0, y, width, 1);
      }
    };

    draw();

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [analyser, isPlaying, isPoweredOn]);

  return (
    <div className="waveform-container">
      <canvas ref={canvasRef} className="waveform-canvas" />
      <div className="waveform-overlay" />
      <div className="waveform-frame" />
    </div>
  );
}
