import { useStore } from '@nanostores/react';
import { useEffect, useRef } from 'react';
import { $location } from '../../stores/filters';
import { $isPoweredOn, $isPlaying } from '../../stores/player';
import { LOCATIONS, isAntarctica } from '../../lib/constants';
import { landAt, REGION_BITS } from '../../lib/globe-map';
import './Globe.css';

// Snowflake type for Antarctica easter egg (positions in CSS pixels, 0–80)
interface Snowflake {
  x: number;
  y: number;
  size: number;
  speed: number;
  opacity: number;
}

// Where the globe turns to for each region: [longitude, tilt in degrees].
// Tilt 0 = equatorial view, negative = looking up from the south.
const LOCATION_VIEW: Record<string, [number, number]> = {
  'all': [0, 15],
  // Each region is turned to face the viewer at its middle (the same point its radio waves come from),
  // so it sits in the centre of the globe rather than high or low on it.
  'north-america': [-100, 42],
  'south-america': [-60, -14],
  'europe': [15, 50],
  'uk': [-2, 54],
  'asia': [95, 35],
  'middle-east': [45, 27],
  'africa': [20, 4],
  'australia': [150, -25], // Oceania: Australia, New Zealand and the Pacific islands
  'antarctica': [0, -75], // South Pole - Easter egg!
};

// How far the globe zooms in on a region (1 = the whole globe). None for now: the globe stays whole.
const LOCATION_ZOOM: Record<string, number> = {};

// The middle of each region, [longitude, latitude], where its radio waves ripple out from.
const REGION_CENTRE: Record<string, [number, number]> = {
  'north-america': [-100, 42],
  'south-america': [-60, -14],
  'europe': [15, 50],
  'uk': [-2, 54],
  'asia': [95, 35],
  'middle-east': [45, 27],
  'africa': [20, 4],
  'australia': [150, -25],
};

const DISPLAY = 80; // CSS pixels
const SCALE = 2;    // drawn at twice the size, so coastlines stay sharp
const DEG = 180 / Math.PI;

/** Sphere radius in canvas pixels: room for the rim glow on the radio, nearly edge to edge in the favicon. */
const radiusFor = (size: number) => size / 2 * (size < 64 ? 0.92 : 0.86);

// Light from the upper left, toward the viewer
const LIGHT = (() => {
  const v = [-0.5, 0.55, 0.67];
  const n = Math.hypot(v[0], v[1], v[2]);
  return v.map(c => c / n);
})();

interface View {
  rotation: number;   // radians added to longitude
  tilt: number;       // radians
  regionBits: number; // selected region (0 = whole world)
  zoom: number;       // 1 = the whole globe; more zooms in on the middle
  time: number;       // seconds
}

/** Draw the sphere pixel by pixel: sea, land (lit by region), coastlines, grid and shading. */
/** `size` is the height; `width` lets the picture fill a screen wider than it is tall. */
function paintSphere(image: ImageData, size: number, view: View, transparentOutside: boolean, width = size) {
  const data = image.data;
  const c = size / 2;
  const cx = width / 2;
  const r = radiusFor(size) * view.zoom;
  const cosT = Math.cos(view.tilt);
  const sinT = Math.sin(view.tilt);
  const land = new Int16Array(width * size).fill(-1); // -1 outside, 0 sea, >0 region bits
  const shadeAt = new Float32Array(width * size);
  // A slow phosphor scan line drifting down the screen
  const scanY = ((view.time * 0.35) % 1.4) * size - 0.2 * size;
  // The chosen region glows, breathing gently brighter and dimmer
  const pulse = 0.78 + 0.22 * Math.sin(view.time * 2.2);

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < width; px++) {
      const i = py * width + px;
      const nx = (px + 0.5 - cx) / r;
      const ny = (c - (py + 0.5)) / r;
      const d2 = nx * nx + ny * ny;
      const o = i * 4;
      if (d2 > 1) {
        // Faint atmosphere just outside the rim
        const d = Math.sqrt(d2);
        const halo = d < 1.12 ? Math.pow(1 - (d - 1) / 0.12, 2) : 0;
        if (transparentOutside) {
          data[o] = 51; data[o + 1] = 255; data[o + 2] = 102; data[o + 3] = Math.round(halo * 60);
        } else {
          data[o] = 1 + halo * 6; data[o + 1] = 3 + halo * 30; data[o + 2] = 1 + halo * 12; data[o + 3] = 255;
        }
        continue;
      }
      const nz = Math.sqrt(1 - d2);
      // Undo the tilt to get the point on the globe
      const y = ny * cosT + nz * sinT;
      const z = -ny * sinT + nz * cosT;
      const lat = Math.asin(Math.max(-1, Math.min(1, y))) * DEG;
      let lon = (Math.atan2(nx, z) - view.rotation) * DEG;
      lon = ((lon + 540) % 360) - 180;

      const value = landAt(lon, lat);
      land[i] = value;
      const lit = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
      const shade = (0.3 + 0.7 * lit) * (0.55 + 0.45 * Math.pow(nz, 0.5));
      shadeAt[i] = shade;

      let red: number, green: number, blue: number;
      if (value) {
        const selected = view.regionBits === 0 ? 0.55 : (value & view.regionBits) ? pulse : 0.28;
        red = (8 + 34 * selected) * shade;
        green = (40 + 150 * selected) * shade;
        blue = (16 + 62 * selected) * shade;
      } else {
        red = 2 + 3 * shade;
        green = 8 + 22 * shade;
        blue = 4 + 8 * shade;
        // Latitude and longitude lines every 30°, on the sea only
        const latOff = Math.abs(((lat + 15) % 30 + 30) % 30 - 15);
        const lonOff = Math.abs(((lon + 15) % 30 + 30) % 30 - 15) * Math.cos(lat / DEG);
        if (Math.min(latOff, lonOff) < 0.9 * (DISPLAY * SCALE / size) * (1.2 - nz * 0.5)) {
          green += 18 * shade; red += 3; blue += 6 * shade;
        }
      }
      const scan = Math.abs(py - scanY) < size * 0.04 ? 1.18 : 1;
      data[o] = red * scan; data[o + 1] = green * scan; data[o + 2] = blue * scan; data[o + 3] = 255;
    }
  }

  // Coastlines: land pixels next to sea (or another region) glow
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < width; px++) {
      const i = py * width + px;
      const v = land[i];
      if (v <= 0) continue;
      const right = px + 1 < width ? land[i + 1] : -1;
      const down = py + 1 < size ? land[i + width] : -1;
      const left = px > 0 ? land[i - 1] : -1;
      const up = py > 0 ? land[i - width] : -1;
      if (right === 0 || down === 0 || left === 0 || up === 0) {
        const selected = view.regionBits === 0 ? 0.65 : (v & view.regionBits) ? pulse : 0.32;
        const s = shadeAt[i] * selected;
        const o = i * 4;
        data[o] = 20 + 50 * s; data[o + 1] = 70 + 185 * s; data[o + 2] = 30 + 90 * s;
      }
    }
  }
}

function paintRim(ctx: CanvasRenderingContext2D, size: number, zoom = 1, width = size) {
  const c = size / 2;
  const cx = width / 2;
  const r = radiusFor(size) * zoom;
  const gloss = ctx.createRadialGradient(cx - r * 0.35, c - r * 0.4, 0, cx, c, r);
  gloss.addColorStop(0, 'rgba(120, 255, 160, 0.10)');
  gloss.addColorStop(0.45, 'rgba(51, 255, 102, 0.025)');
  gloss.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.beginPath();
  ctx.arc(cx, c, r, 0, Math.PI * 2);
  ctx.fillStyle = gloss;
  ctx.fill();
  ctx.strokeStyle = '#33ff66';
  ctx.lineWidth = Math.max(1, size / (DISPLAY * SCALE) * 1.5);
  ctx.shadowColor = 'rgba(51, 255, 102, 0.6)';
  ctx.shadowBlur = size / 20;
  ctx.stroke();
  ctx.shadowBlur = 0;
}

/** Where a longitude/latitude lands on the canvas; z > 0 is the near side. */
function project(lon: number, lat: number, view: View, cx: number, cy: number, r: number) {
  const lonRad = lon / DEG + view.rotation;
  const latRad = lat / DEG;
  const x = Math.cos(latRad) * Math.sin(lonRad);
  const z = Math.cos(latRad) * Math.cos(lonRad);
  const y = Math.sin(latRad);
  const cosT = Math.cos(view.tilt);
  const sinT = Math.sin(view.tilt);
  return { x: cx + x * r, y: cy - (y * cosT - z * sinT) * r, z: y * sinT + z * cosT };
}

/** Radio waves rippling out from the middle of the chosen region (or every region, for the world). */
function paintWaves(ctx: CanvasRenderingContext2D, size: number, width: number, view: View, regions: string[]) {
  const r = radiusFor(size) * view.zoom;
  const px = size / (DISPLAY * SCALE) * 2; // one CSS pixel
  regions.forEach((id, n) => {
    const centre = REGION_CENTRE[id];
    if (!centre) return;
    const p = project(centre[0], centre[1], view, width / 2, size / 2, r);
    if (p.z < 0.05) return; // round the back of the globe
    const fade = Math.min(1, (p.z - 0.05) * 4) * (regions.length > 1 ? 0.7 : 1);
    ctx.strokeStyle = '#33ff66';
    ctx.lineWidth = Math.max(1, px * 0.6);
    for (let k = 0; k < 3; k++) {
      const phase = (view.time / 2.4 + k / 3 + n * 0.37) % 1;
      ctx.globalAlpha = (1 - phase) * 0.8 * fade;
      ctx.beginPath();
      const radius = px * (1 + phase * 10);
      ctx.ellipse(p.x, p.y, radius, radius * (0.35 + 0.65 * p.z), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = fade;
    ctx.fillStyle = '#ccffdd';
    ctx.shadowColor = 'rgba(51, 255, 102, 0.9)';
    ctx.shadowBlur = px * 3;
    ctx.fillRect(Math.round(p.x - px * 0.75), Math.round(p.y - px * 0.75), Math.round(px * 1.5), Math.round(px * 1.5));
    ctx.shadowBlur = 0;
  });
  ctx.globalAlpha = 1;
}

export function Globe() {
  const location = useStore($location);
  const isPoweredOn = useStore($isPoweredOn);
  const isPlaying = useStore($isPlaying);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number>(0);
  const snowflakesRef = useRef<Snowflake[]>([]);
  const lastFaviconUpdateRef = useRef(0);
  const faviconLinkRef = useRef<HTMLLinkElement | null>(null);

  const isAntarcticaSelected = isAntarctica(location);
  const locationId = LOCATIONS.find(l => l.query === location)?.id || 'all';
  // Named for screen readers only (it isn't shown)
  const locationLabel = LOCATIONS.find(l => l.query === location)?.label || 'WORLD';
  const [targetLon, targetTiltDeg] = LOCATION_VIEW[locationId] ?? LOCATION_VIEW.all;


  // Everything the animation loop reads, kept current without restarting it
  const stateRef = useRef({ targetRotation: 0, targetTilt: 0, targetZoom: 1, world: true, antarctica: false, regionBits: 0, waves: [] as string[] });
  stateRef.current = {
    targetRotation: -targetLon / DEG,
    targetTilt: targetTiltDeg / DEG,
    targetZoom: LOCATION_ZOOM[locationId] ?? 1,
    world: locationId === 'all',
    antarctica: isAntarcticaSelected,
    regionBits: REGION_BITS[locationId] ?? 0,
    // Waves while a broadcast is on air: from the chosen region, or from every region for the world
    waves: !isPlaying ? [] : locationId === 'all' ? Object.keys(REGION_CENTRE) : [locationId],
  };

  useEffect(() => {
    if (isAntarcticaSelected && snowflakesRef.current.length === 0) {
      snowflakesRef.current = Array.from({ length: 30 }, () => ({
        x: Math.random() * DISPLAY,
        y: Math.random() * DISPLAY,
        size: Math.random() * 1.5 + 0.5,
        speed: Math.random() * 15 + 10,
        opacity: Math.random() * 0.5 + 0.3,
      }));
    }
  }, [isAntarcticaSelected]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Drawn to fill the whole screen, which may be wider than it is tall, so a zoomed-in map
    // reaches every edge.
    const size = DISPLAY * SCALE;
    const box = canvas.getBoundingClientRect();
    const width = box.height > 0 ? Math.max(size, Math.round(size * box.width / box.height)) : size;
    canvas.width = width;
    canvas.height = size;
    const image = ctx.createImageData(width, size);

    const faviconCanvas = document.createElement('canvas');
    faviconCanvas.width = 32;
    faviconCanvas.height = 32;
    const faviconCtx = faviconCanvas.getContext('2d');
    const faviconImage = faviconCtx?.createImageData(32, 32);

    let rotation = stateRef.current.targetRotation;
    let tilt = stateRef.current.targetTilt;
    let zoom = stateRef.current.targetZoom;
    let running = true;
    let lastTime = performance.now();
    const start = lastTime;

    const paintSnow = (target: CanvasRenderingContext2D, scale: number) => {
      if (!stateRef.current.antarctica) return;
      for (const flake of snowflakesRef.current) {
        target.beginPath();
        target.arc(flake.x * scale, flake.y * scale, flake.size * scale * 0.6, 0, Math.PI * 2);
        target.fillStyle = `rgba(200, 255, 220, ${flake.opacity})`;
        target.fill();
      }
    };

    const updateSnowflakes = (delta: number) => {
      if (!stateRef.current.antarctica) return;
      for (const flake of snowflakesRef.current) {
        flake.y += flake.speed * delta;
        flake.x += Math.sin(flake.y * 0.1) * 0.3;
        if (flake.y > DISPLAY) { flake.y = -2; flake.x = Math.random() * DISPLAY; }
        if (flake.x < 0) flake.x = DISPLAY;
        if (flake.x > DISPLAY) flake.x = 0;
      }
    };

    const updateFavicon = (time: number, view: View) => {
      if (time - lastFaviconUpdateRef.current < 150 || !faviconCtx || !faviconImage) return;
      lastFaviconUpdateRef.current = time;
      try {
        if (!faviconLinkRef.current) {
          document.querySelectorAll('link[rel*="icon"]').forEach(link => link.remove());
          const link = document.createElement('link');
          link.rel = 'icon';
          link.type = 'image/png';
          document.head.appendChild(link);
          faviconLinkRef.current = link;
        }
        paintSphere(faviconImage, 32, {...view, zoom: 1}, true); // the tab icon always shows the whole globe
        faviconCtx.putImageData(faviconImage, 0, 0);
        paintRim(faviconCtx, 32);
        faviconLinkRef.current.href = faviconCanvas.toDataURL('image/png');
      } catch {
        // Some browsers restrict favicon updates
      }
    };

    const animate = (time: number) => {
      const delta = Math.min(0.1, (time - lastTime) / 1000);
      lastTime = time;
      const state = stateRef.current;

      if (state.world) {
        rotation += delta * 0.3; // steady spin, ~17° a second
      } else {
        let diff = state.targetRotation - rotation;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) > 0.002) rotation += diff * Math.min(delta * 6, 0.15);
      }
      const tiltDiff = state.targetTilt - tilt;
      if (Math.abs(tiltDiff) > 0.002) tilt += tiltDiff * Math.min(delta * 5, 0.15);
      const zoomDiff = state.targetZoom - zoom;
      if (Math.abs(zoomDiff) > 0.002) zoom += zoomDiff * Math.min(delta * 4, 0.12);
      while (rotation > Math.PI) rotation -= Math.PI * 2;
      while (rotation < -Math.PI) rotation += Math.PI * 2;

      updateSnowflakes(delta);

      const view: View = { rotation, tilt, zoom, regionBits: state.regionBits, time: (time - start) / 1000 };
      paintSphere(image, size, view, false, width);
      ctx.putImageData(image, 0, 0);
      paintWaves(ctx, size, width, view, state.waves);
      paintRim(ctx, size, zoom, width);
      paintSnow(ctx, SCALE);
      updateFavicon(time, view);

      if (running) animationRef.current = requestAnimationFrame(animate);
    };

    animationRef.current = requestAnimationFrame(animate);
    return () => {
      running = false;
      cancelAnimationFrame(animationRef.current);
    };
  }, []);

  return (
    <div className={`globe-container ${!isPoweredOn ? 'power-off' : ''}`}>
      <div className="globe-display">
        <canvas
          ref={canvasRef}
          width={DISPLAY * SCALE}
          height={DISPLAY * SCALE}
          className="globe-canvas"
          role="img"
          aria-label={`Globe turned to ${locationLabel.toLowerCase()}`}
        />
        <div className="globe-scanlines" />
      </div>
    </div>
  );
}
