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
      analyser.smoothingTimeConstant = 0; // raw levels, no smoothing between readings
      dataArray = new Uint8Array(bufferLength);
    }

    // Drawn about 14 times a second rather than every screen refresh, so it moves in little jumps
    // like an old meter instead of gliding smoothly
    const FRAME_MS = 80;
    let lastFrame = 0;
    // The little peak markers above each bar, held a moment and then dropping a segment at a time
    let peaks: number[] = [];
    let peakHold: number[] = [];

    const draw = (now = performance.now()) => {
      animationRef.current = requestAnimationFrame(draw);
      if (now - lastFrame < FRAME_MS) return;
      lastFrame = now;
      fit();

      // Clear with dark background
      ctx.fillStyle = 'rgb(2, 5, 2)'; // wiped clean each frame: no afterglow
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

        // Like an old hi-fi's spectrum meter: chunky bars made of lit segments that jump between
        // readings (no smoothing), with a peak marker held over each. The bands are spaced like
        // hearing (log scale) across the whole width; the treble is lifted a little and the top kept
        // for the loudest moments.
        const gap = 2;
        const barCount = Math.max(8, Math.min(20, Math.floor(width / 7)));
        const barWidth = (width - gap * (barCount - 1)) / barCount;
        const segment = 3; // lit segment height, with a 1px gap between
        const segments = Math.max(4, Math.floor((height - 2) / (segment + 1)));
        const lowBin = 1;
        const highBin = Math.max(lowBin + barCount, Math.floor(bufferLength * 0.5));
        if (peaks.length !== barCount) { peaks = new Array(barCount).fill(0); peakHold = new Array(barCount).fill(0); }
        ctx.shadowColor = 'rgba(51, 255, 102, 0.5)';
        ctx.shadowBlur = 3;
        for (let i = 0; i < barCount; i++) {
          const from = Math.floor(lowBin * Math.pow(highBin / lowBin, i / barCount));
          const to = Math.max(from + 1, Math.floor(lowBin * Math.pow(highBin / lowBin, (i + 1) / barCount)));
          let loudest = 0;
          for (let b = from; b < to; b++) loudest = Math.max(loudest, dataArray[b]);
          const level = Math.min(1, (loudest / 255) * (0.8 + 0.45 * i / barCount));
          const lit = Math.round(Math.pow(level, 1.5) * segments * 0.9);

          if (lit >= peaks[i]) { peaks[i] = lit; peakHold[i] = 6; }
          else if (peakHold[i] > 0) peakHold[i]--;
          else peaks[i] = Math.max(0, peaks[i] - 1);

          const x = Math.round(i * (barWidth + gap));
          const w = Math.max(1, Math.round(barWidth));
          for (let k = 0; k < lit; k++) {
            const y = height - 1 - (k + 1) * (segment + 1) + 1;
            // Brighter towards the top, as lamps further up the scale were
            ctx.fillStyle = k >= segments * 0.8 ? 'rgb(170, 255, 190)' : k >= segments * 0.55 ? 'rgb(80, 255, 120)' : 'rgb(40, 200, 85)';
            ctx.fillRect(x, y, w, segment);
          }
          if (peaks[i] > 0) {
            const y = height - 1 - peaks[i] * (segment + 1) + 1;
            ctx.fillStyle = 'rgb(200, 255, 210)';
            ctx.fillRect(x, y, w, 2);
          }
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
