import L from 'leaflet';
import type { DemSymbologyMode } from '../shared/types.ts';

const TILE_SIZE = 256;
const MAX_CLIENT_CACHE = 220;

// In-memory LRU cache of decoded 16-bit elevation Float32Arrays (meters ASL)
const elevationTileCache = new Map<string, Float32Array>();
const inFlightRequests = new Map<string, Promise<Float32Array | null>>();

function cachePut(key: string, data: Float32Array) {
  if (elevationTileCache.size >= MAX_CLIENT_CACHE) {
    const oldest = elevationTileCache.keys().next().value;
    if (oldest) elevationTileCache.delete(oldest);
  }
  elevationTileCache.set(key, data);
}

/**
 * Fetch and decode an AWS Terrarium DEM PNG tile via our local cached Express proxy.
 * Terrarium encoding: elevation_m = (R * 256 + G + B / 256) - 32768
 */
export function loadElevationTile(z: number, x: number, y: number): Promise<Float32Array | null> {
  const key = `${z}/${x}/${y}`;
  const cached = elevationTileCache.get(key);
  if (cached) return Promise.resolve(cached);

  const existing = inFlightRequests.get(key);
  if (existing) return existing;

  const promise = new Promise<Float32Array | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const off = document.createElement('canvas');
        off.width = TILE_SIZE;
        off.height = TILE_SIZE;
        const ctx = off.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, TILE_SIZE, TILE_SIZE);
        const rgba = ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE).data;
        const elev = new Float32Array(TILE_SIZE * TILE_SIZE);
        for (let i = 0, p = 0; i < elev.length; i++, p += 4) {
          elev[i] = rgba[p] * 256 + rgba[p + 1] + rgba[p + 2] / 256 - 32768;
        }
        cachePut(key, elev);
        resolve(elev);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = `/api/tiles/dem/${z}/${x}/${y}.png`;
  }).finally(() => {
    inFlightRequests.delete(key);
  });

  inFlightRequests.set(key, promise);
  return promise;
}

function lerpColor(
  stops: Array<[number, [number, number, number]]>,
  value: number
): [number, number, number] {
  if (value <= stops[0][0]) return stops[0][1];
  const last = stops[stops.length - 1];
  if (value >= last[0]) return last[1];
  for (let i = 0; i < stops.length - 1; i++) {
    const [v0, c0] = stops[i];
    const [v1, c1] = stops[i + 1];
    if (value >= v0 && value <= v1) {
      const t = (value - v0) / (v1 - v0);
      return [
        c0[0] + (c1[0] - c0[0]) * t,
        c0[1] + (c1[1] - c0[1]) * t,
        c0[2] + (c1[2] - c0[2]) * t,
      ];
    }
  }
  return last[1];
}

// ArcGIS Pro-inspired scientific hypsometric color ramp tailored for Egypt's coasts & mountains
const HYPSOMETRIC_STOPS: Array<[number, [number, number, number]]> = [
  [0, [13, 148, 136]],      // 0m: Coastal Teal
  [18, [34, 197, 94]],      // 18m: Optimal Coastal Terrace Emerald
  [55, [163, 230, 53]],     // 55m: Coastal Plain Lime
  [135, [250, 204, 21]],    // 135m: Piedmont Gold
  [280, [249, 115, 22]],    // 280m: Eastern Desert Foothills Orange
  [560, [220, 38, 38]],     // 560m: Red Sea Escarpment Crimson
  [1050, [154, 52, 18]],    // 1050m: High Mountain Umber
  [1650, [186, 174, 168]],  // 1650m: Alpine Ridge Grey-Tan
  [2350, [248, 250, 252]],  // 2350m+: Sinai Summit Snow-White
];

const SLOPE_STOPS: Array<[number, [number, number, number]]> = [
  [0, [16, 185, 129]],      // 0°: Flat / Optimal Grading (Emerald)
  [2.5, [132, 204, 22]],    // 2.5°: Gentle Terrace (Lime)
  [6, [250, 204, 21]],      // 6°: Moderate (Gold)
  [12, [249, 115, 22]],     // 12°: Steep Piedmont (Orange)
  [20, [239, 68, 68]],      // 20°: Escarpment (Red)
  [35, [136, 19, 55]],      // 35°+: Cliff Face (Deep Crimson)
];

function aspectToColor(aspectDeg: number, slopeDeg: number): [number, number, number] {
  if (slopeDeg < 0.8) return [51, 65, 85]; // Flat ground
  const a = ((aspectDeg % 360) + 360) % 360;
  if (a < 90) {
    const t = a / 90;
    return [6 + (16 - 6) * t, 182 + (185 - 182) * t, 212 + (129 - 212) * t]; // N Cyan -> E Emerald
  }
  if (a < 180) {
    const t = (a - 90) / 90;
    return [16 + (245 - 16) * t, 185 + (158 - 185) * t, 129 + (11 - 129) * t]; // E Emerald -> S Amber
  }
  if (a < 270) {
    const t = (a - 180) / 90;
    return [245 + (168 - 245) * t, 158 + (85 - 158) * t, 11 + (247 - 11) * t]; // S Amber -> W Violet
  }
  const t = (a - 270) / 90;
  return [168 + (6 - 168) * t, 85 + (182 - 85) * t, 247 + (212 - 247) * t]; // W Violet -> N Cyan
}

function tileYToLatRad(y: number, z: number): number {
  const n = Math.PI - (2 * Math.PI * (y + 0.5)) / Math.pow(2, z);
  return Math.atan(Math.sinh(n));
}

/**
 * Render real 16-bit elevation data onto a 256×256 Leaflet tile canvas in real time.
 * Supports:
 *  - 'elevation': Hypsometric Shaded Relief + 3D Analytical Hillshade + Dynamic Contour Lines
 *  - 'slope': Real-time Horn 3×3 Slope Gradient (°)
 *  - 'aspect': Real-time 360° Terrain Aspect
 *  - 'twi': Real-time Hydrological Valley Carving & Wetness / Flow Accumulation Index
 */
export function renderDemTileToCanvas(
  canvas: HTMLCanvasElement,
  elev: Float32Array,
  z: number,
  y: number,
  mode: DemSymbologyMode,
  showContours: boolean
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const imgData = ctx.createImageData(TILE_SIZE, TILE_SIZE);
  const out = imgData.data;

  const latRad = tileYToLatRad(y, z);
  const mpp = (156543.03392 * Math.cos(latRad)) / Math.pow(2, z);
  const zExag = z <= 7 ? 3.2 : z <= 10 ? 2.4 : 1.7;

  // Sun lighting vector for Horn's 3D Analytical Hillshade (NW 315°, Alt 45°)
  const zenithRad = ((90 - 45) * Math.PI) / 180;
  const azimuthRad = (315 * Math.PI) / 180;
  const cosZenith = Math.cos(zenithRad);
  const sinZenith = Math.sin(zenithRad);

  // Contour interval adapts automatically to zoom level
  const contourStep = z <= 6 ? 200 : z <= 8 ? 100 : z <= 10 ? 50 : z <= 12 ? 25 : 10;
  const majorStep = contourStep * 5;

  for (let py = 0; py < TILE_SIZE; py++) {
    const pyUp = py > 0 ? py - 1 : 0;
    const pyDn = py < TILE_SIZE - 1 ? py + 1 : TILE_SIZE - 1;
    const row = py * TILE_SIZE;
    const rowUp = pyUp * TILE_SIZE;
    const rowDn = pyDn * TILE_SIZE;

    for (let px = 0; px < TILE_SIZE; px++) {
      const idx = row + px;
      const e = elev[idx];
      const outIdx = idx * 4;

      // Keep ocean & marine waters cleanly transparent so Esri bathymetry/coastline stays crisp
      if (e <= 0.15) {
        out[outIdx + 3] = 0;
        continue;
      }

      const pxL = px > 0 ? px - 1 : 0;
      const pxR = px < TILE_SIZE - 1 ? px + 1 : TILE_SIZE - 1;

      const tl = elev[rowUp + pxL];
      const tc = elev[rowUp + px];
      const tr = elev[rowUp + pxR];
      const ml = elev[row + pxL];
      const mr = elev[row + pxR];
      const bl = elev[rowDn + pxL];
      const bc = elev[rowDn + px];
      const br = elev[rowDn + pxR];

      // Horn 3x3 gradient
      const dzdx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) / (8 * mpp);
      const dzdy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) / (8 * mpp);
      const grad = Math.sqrt(dzdx * dzdx + dzdy * dzdy);
      const slopeDeg = (Math.atan(grad) * 180) / Math.PI;
      const slopeExagRad = Math.atan(grad * zExag);
      const aspectRad = Math.atan2(dzdy, -dzdx);

      // 3D analytical hillshade factor (0.35 .. 1.15)
      let hs =
        cosZenith * Math.cos(slopeExagRad) +
        sinZenith * Math.sin(slopeExagRad) * Math.cos(azimuthRad - aspectRad);
      if (hs < 0.32) hs = 0.32;
      if (hs > 1.16) hs = 1.16;

      let r = 0;
      let g = 0;
      let b = 0;
      let alpha = 242;

      if (mode === 'elevation') {
        const base = lerpColor(HYPSOMETRIC_STOPS, e);
        const shade = 0.42 + hs * 0.68;
        r = base[0] * shade;
        g = base[1] * shade;
        b = base[2] * shade;

        // Crisp dynamic elevation contour lines
        if (showContours && px < TILE_SIZE - 1 && py < TILE_SIZE - 1) {
          const eRight = elev[row + pxR];
          const eDown = elev[rowDn + px];
          if (eRight > 0.15 && eDown > 0.15) {
            const band = Math.floor(e / contourStep);
            if (band !== Math.floor(eRight / contourStep) || band !== Math.floor(eDown / contourStep)) {
              const isMajor =
                Math.floor(e / majorStep) !== Math.floor(eRight / majorStep) ||
                Math.floor(e / majorStep) !== Math.floor(eDown / majorStep);
              const blend = isMajor ? 0.72 : 0.36;
              r = r * (1 - blend) + 12 * blend;
              g = g * (1 - blend) + 18 * blend;
              b = b * (1 - blend) + 28 * blend;
            }
          }
        }
      } else if (mode === 'slope') {
        const base = lerpColor(SLOPE_STOPS, slopeDeg);
        const shade = 0.68 + hs * 0.38;
        r = base[0] * shade;
        g = base[1] * shade;
        b = base[2] * shade;
      } else if (mode === 'aspect') {
        const aspectDeg = ((aspectRad * 180) / Math.PI + 360) % 360;
        const base = aspectToColor(aspectDeg, slopeDeg);
        const shade = 0.62 + hs * 0.44;
        r = base[0] * shade;
        g = base[1] * shade;
        b = base[2] * shade;
      } else {
        // 'twi' — Real-time Hydrological Flow Accumulation & Desert Wadi Valley Carving
        const r2 = 3;
        const r5 = 7;
        const avgNear =
          (elev[Math.max(0, py - r2) * TILE_SIZE + px] +
            elev[Math.min(TILE_SIZE - 1, py + r2) * TILE_SIZE + px] +
            elev[row + Math.max(0, px - r2)] +
            elev[row + Math.min(TILE_SIZE - 1, px + r2)]) *
          0.25;
        const avgFar =
          (elev[Math.max(0, py - r5) * TILE_SIZE + px] +
            elev[Math.min(TILE_SIZE - 1, py + r5) * TILE_SIZE + px] +
            elev[row + Math.max(0, px - r5)] +
            elev[row + Math.min(TILE_SIZE - 1, px + r5)]) *
          0.25;

        // Positive concavity = valley floor / wadi gorge where surrounding terrain drains inward
        const concavity = (avgNear - e) * 0.55 + (avgFar - e) * 0.45;
        const flowSignal = concavity / Math.max(1.2, mpp * 0.035) + (slopeDeg < 2.2 ? 0.35 : 0);

        if (flowSignal > 2.2) {
          // Intense glowing electric-cyan major wadi / flash-flood channel
          r = 0;
          g = 245;
          b = 255;
          alpha = 255;
        } else if (flowSignal > 0.95) {
          // Active hydrological tributary & runoff collector
          const t = Math.min(1, (flowSignal - 0.95) / 1.25);
          r = 14 * (1 - t);
          g = 165 + (245 - 165) * t;
          b = 233 + (255 - 233) * t;
          alpha = 245;
        } else if (flowSignal > 0.28) {
          // Moderate topographic wetness / drainage bench
          const t = (flowSignal - 0.28) / 0.67;
          r = 15 + 10 * t;
          g = 76 + 90 * t;
          b = 129 + 100 * t;
          alpha = 225;
        } else {
          // Dry hillslope / ridge rendered as crisp dark topographic relief backdrop
          const baseVal = Math.round(28 + hs * 46);
          r = baseVal * 0.78;
          g = baseVal * 0.95;
          b = baseVal * 1.28;
          alpha = 185;
        }
      }

      out[outIdx] = r > 255 ? 255 : r < 0 ? 0 : r;
      out[outIdx + 1] = g > 255 ? 255 : g < 0 ? 0 : g;
      out[outIdx + 2] = b > 255 ? 255 : b < 0 ? 0 : b;
      out[outIdx + 3] = alpha;
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * Sample real-time Elevation (m) and Slope (°) under the user's cursor from cached DEM tiles.
 */
export function sampleLiveDemAtLatLng(
  lat: number,
  lng: number,
  mapZoom: number
): { elevation_m: number; slope_deg: number } | null {
  const baseZ = Math.min(13, Math.max(5, Math.round(mapZoom)));
  const tryZooms = [baseZ, baseZ - 1, baseZ + 1, 7, 8, 9];

  for (const z of tryZooms) {
    if (z < 4 || z > 14) continue;
    const n = Math.pow(2, z);
    const xFloat = ((lng + 180) / 360) * n;
    const latRad = (lat * Math.PI) / 180;
    const yFloat = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;

    const tx = Math.floor(xFloat);
    const ty = Math.floor(yFloat);
    const data = elevationTileCache.get(`${z}/${tx}/${ty}`);
    if (!data) continue;

    const px = Math.min(TILE_SIZE - 1, Math.max(0, Math.floor((xFloat - tx) * TILE_SIZE)));
    const py = Math.min(TILE_SIZE - 1, Math.max(0, Math.floor((yFloat - ty) * TILE_SIZE)));
    const elev = data[py * TILE_SIZE + px];
    if (!Number.isFinite(elev) || elev <= 0.1) {
      return { elevation_m: 0, slope_deg: 0 };
    }

    const mpp = (156543.03392 * Math.cos(latRad)) / n;
    const pxL = Math.max(0, px - 1);
    const pxR = Math.min(TILE_SIZE - 1, px + 1);
    const pyU = Math.max(0, py - 1);
    const pyD = Math.min(TILE_SIZE - 1, py + 1);
    const dzdx = (data[py * TILE_SIZE + pxR] - data[py * TILE_SIZE + pxL]) / (2 * mpp);
    const dzdy = (data[pyD * TILE_SIZE + px] - data[pyU * TILE_SIZE + px]) / (2 * mpp);
    const slopeDeg = (Math.atan(Math.sqrt(dzdx * dzdx + dzdy * dzdy)) * 180) / Math.PI;

    return {
      elevation_m: Math.round(elev),
      slope_deg: Number(slopeDeg.toFixed(1)),
    };
  }

  return null;
}

/**
 * Create a Leaflet GridLayer that renders real-time shaded DEM tiles directly on HTML5 Canvas.
 */
export function createLiveDemGridLayer(options: {
  mode: DemSymbologyMode;
  showContours: boolean;
  opacity: number;
  pane?: string;
}): L.GridLayer {
  const LiveDemLayer = L.GridLayer.extend({
    createTile(coords: L.Coords, done: L.DoneCallback) {
      const tile = document.createElement('canvas');
      tile.width = TILE_SIZE;
      tile.height = TILE_SIZE;
      const z = Math.min(14, coords.z);

      loadElevationTile(z, coords.x, coords.y).then((elev) => {
        if (elev) {
          renderDemTileToCanvas(tile, elev, z, coords.y, options.mode, options.showContours);
        }
        done(undefined, tile);
      });

      return tile;
    },
  });

  const layer = new (LiveDemLayer as unknown as new (opts: L.GridLayerOptions) => L.GridLayer)({
    tileSize: TILE_SIZE,
    maxNativeZoom: 13,
    maxZoom: 18,
    opacity: options.opacity,
    pane: options.pane || 'dem-raster-pane',
    attribution: 'DEM Relief &copy; Mapzen / AWS Terrarium + ALOS 12.5m',
  });

  return layer;
}
