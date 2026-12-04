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
    // Kept matched to the screen's real size, which changes with the layout, so the bars always
    // span it edge to edge rather than being drawn for an old size and stretched.
    const dpr = window.devicePixelRatio || 1;
    let width = 0;
    let height = 0;
    const fit = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === width && rect.height === height) return;
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();

    let dataArray: Uint8Array<ArrayBuffer> | null = null;
    let bufferLength = 0;

    if (analyser) {
      bufferLength = analyser.frequencyBinCount;
      analyser.smoothingTimeConstant = 0.45; // livelier: each frame follows the sound more closely
      dataArray = new Uint8Array(bufferLength);
    }

    // Drawn about 14 times a second rather than every screen refresh, so it moves in little jumps
    // like an old meter instead of gliding smoothly
    const FRAME_MS = 70;
    let lastFrame = 0;

    const draw = (now = performance.now()) => {
      animationRef.current = requestAnimationFrame(draw);
      if (now - lastFrame < FRAME_MS) return;
      lastFrame = now;
      fit();

      // Clear with dark background
      ctx.fillStyle = 'rgba(10, 10, 8, 0.6)'; // a short afterglow between frames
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

        // Frequency bars across the whole width. The bands are spaced like hearing (log scale), up
        // to about 11 kHz, so music fills the screen instead of bunching on the left; the treble is
        // lifted a little and the height is eased, so the bars rarely reach the top.
        const gap = 1.5;
        const barCount = Math.max(12, Math.min(40, Math.floor(width / 5)));
        const barWidth = (width - gap * (barCount - 1)) / barCount;
        const lowBin = 1;
        const highBin = Math.max(lowBin + barCount, Math.floor(bufferLength * 0.5));
        for (let i = 0; i < barCount; i++) {
          const from = Math.floor(lowBin * Math.pow(highBin / lowBin, i / barCount));
          const to = Math.max(from + 1, Math.floor(lowBin * Math.pow(highBin / lowBin, (i + 1) / barCount)));
          let sum = 0;
          for (let b = from; b < to; b++) sum += dataArray[b];
          const level = sum / (to - from) / 255;
          const lifted = Math.min(1, level * (0.85 + 0.5 * i / barCount));
          const barHeight = Math.max(1, Math.pow(lifted, 1.6) * height * 0.82);

          const x = i * (barWidth + gap);
          const y = height - barHeight;

          // Green phosphor CRT style
          const gradient = ctx.createLinearGradient(x, height, x, y);
          gradient.addColorStop(0, 'rgba(51, 255, 102, 0.9)');
          gradient.addColorStop(0.5, 'rgba(51, 255, 102, 0.7)');
          gradient.addColorStop(1, 'rgba(0, 180, 60, 0.5)');

          ctx.fillStyle = gradient;
          ctx.fillRect(x, y, barWidth, barHeight);
          ctx.shadowColor = 'rgba(51, 255, 102, 0.6)';
          ctx.shadowBlur = 6;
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
