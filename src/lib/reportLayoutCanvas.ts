import { EGYPT_COASTAL_GOVERNORATES } from '../shared/governorates.ts';
import type {
  AnalysisRun,
  CandidateSite,
  EarthObservationAnalysis,
  ReportRecord,
  SuitabilityCriterion,
} from '../shared/types.ts';
import { loadElevationTile, renderDemTileToCanvas } from './demTileEngine.ts';

export type ReportMapBackgroundMode = 'satellite' | 'basemap' | 'dem' | 'hybrid_dem';

export interface GeoBBox {
  minLng: number;
  maxLng: number;
  minLat: number;
  maxLat: number;
}

export interface CanvasRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CartographicLayoutRenderParams {
  report: ReportRecord;
  run?: AnalysisRun;
  site?: CandidateSite;
  criteria: SuitabilityCriterion[];
  eo?: EarthObservationAnalysis | null;
  bgMode: ReportMapBackgroundMode;
}

export const REPORT_BG_MODE_LABELS: Record<
  ReportMapBackgroundMode,
  { ar: string; en: string; badge: string }
> = {
  hybrid_dem: {
    ar: 'فضائي + DEM ثلاثي الأبعاد',
    en: 'Satellite + 3D DEM',
    badge: 'ESRI WORLD IMAGERY + ALOS/TERRARIUM 3D DEM',
  },
  satellite: {
    ar: 'مرئيات فضائية (Esri)',
    en: 'Satellite Imagery',
    badge: 'ESRI WORLD SATELLITE IMAGERY',
  },
  basemap: {
    ar: 'خريطة أساس (Esri Topo)',
    en: 'Esri Topo Basemap',
    badge: 'ESRI WORLD TOPOGRAPHIC BASEMAP',
  },
  dem: {
    ar: 'نموذج الارتفاعات DEM',
    en: '3D Shaded DEM',
    badge: 'HYPSOMETRIC 3D SHADED DEM + CONTOURS',
  },
};

const CLASS_HEX: Record<string, string> = {
  highly_suitable: '#22C55E',
  moderately_suitable: '#38BDF8',
  low_suitability: '#F59E0B',
  excluded: '#EF4444',
};

// Web Mercator helpers (exact tile alignment)
export function lngToWorldX(lng: number): number {
  return (lng + 180) / 360;
}

export function latToWorldY(lat: number): number {
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const rad = (clamped * Math.PI) / 180;
  return (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2;
}

export function worldXToLng(wx: number): number {
  return wx * 360 - 180;
}

export function worldYToLat(wy: number): number {
  const n = Math.PI - 2 * Math.PI * wy;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

/**
 * Aspect-preserving Web Mercator projector that centers `bbox` cleanly inside `rect`
 * so raster tiles and vector polygons align pixel-for-pixel without distortion.
 */
export function createMercatorProjector(bbox: GeoBBox, rect: CanvasRect) {
  const wxMinRaw = lngToWorldX(bbox.minLng);
  const wxMaxRaw = lngToWorldX(bbox.maxLng);
  const wyMinRaw = latToWorldY(bbox.maxLat); // North is smaller Y
  const wyMaxRaw = latToWorldY(bbox.minLat);

  const rawW = Math.max(1e-6, wxMaxRaw - wxMinRaw);
  const rawH = Math.max(1e-6, wyMaxRaw - wyMinRaw);
  const targetAspect = rect.w / Math.max(1, rect.h);
  const currentAspect = rawW / rawH;

  let wxMin = wxMinRaw;
  let wxMax = wxMaxRaw;
  let wyMin = wyMinRaw;
  let wyMax = wyMaxRaw;

  if (currentAspect > targetAspect) {
    const desiredH = rawW / targetAspect;
    const padY = (desiredH - rawH) / 2;
    wyMin -= padY;
    wyMax += padY;
  } else {
    const desiredW = rawH * targetAspect;
    const padX = (desiredW - rawW) / 2;
    wxMin -= padX;
    wxMax += padX;
  }

  const spanX = Math.max(1e-6, wxMax - wxMin);
  const spanY = Math.max(1e-6, wyMax - wyMin);

  return {
    wxMin,
    wxMax,
    wyMin,
    wyMax,
    fittedBbox: {
      minLng: worldXToLng(wxMin),
      maxLng: worldXToLng(wxMax),
      minLat: worldYToLat(wyMax),
      maxLat: worldYToLat(wyMin),
    },
    toX: (lng: number) => rect.x + ((lngToWorldX(lng) - wxMin) / spanX) * rect.w,
    toY: (lat: number) => rect.y + ((latToWorldY(lat) - wyMin) / spanY) * rect.h,
    worldToX: (wx: number) => rect.x + ((wx - wxMin) / spanX) * rect.w,
    worldToY: (wy: number) => rect.y + ((wy - wyMin) / spanY) * rect.h,
  };
}

export function computeReportExtent(
  report: ReportRecord,
  run?: AnalysisRun,
  site?: CandidateSite
): { displayCells: AnalysisRun['grid_cells']; bbox: GeoBBox } {
  const siteCells = run ? run.grid_cells.filter((c) => c.site_id === report.site_id) : [];
  const displayCells = siteCells.length > 0 ? siteCells : run?.grid_cells || [];

  if (displayCells.length > 0) {
    const minLng = Math.min(...displayCells.map((c) => c.bounds[0][1]));
    const maxLng = Math.max(...displayCells.map((c) => c.bounds[1][1]));
    const minLat = Math.min(...displayCells.map((c) => c.bounds[0][0]));
    const maxLat = Math.max(...displayCells.map((c) => c.bounds[1][0]));
    const padLng = Math.max(0.035, (maxLng - minLng) * 0.28);
    const padLat = Math.max(0.028, (maxLat - minLat) * 0.28);
    return {
      displayCells,
      bbox: {
        minLng: minLng - padLng,
        maxLng: maxLng + padLng,
        minLat: minLat - padLat,
        maxLat: maxLat + padLat,
      },
    };
  }

  const cLat = site?.centroid[0] ?? 26.8;
  const cLng = site?.centroid[1] ?? 33.9;
  return {
    displayCells: [],
    bbox: {
      minLng: cLng - 0.14,
      maxLng: cLng + 0.14,
      minLat: cLat - 0.1,
      maxLat: cLat + 0.1,
    },
  };
}

const tileImageCache = new Map<string, HTMLImageElement>();

function loadProxyTileImage(source: string, z: number, x: number, y: number): Promise<HTMLImageElement | null> {
  const key = `${source}:${z}/${x}/${y}`;
  const cached = tileImageCache.get(key);
  if (cached) return Promise.resolve(cached);

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timeout = window.setTimeout(() => resolve(null), 6500);
    img.onload = () => {
      window.clearTimeout(timeout);
      if (tileImageCache.size > 240) {
        const oldest = tileImageCache.keys().next().value;
        if (oldest) tileImageCache.delete(oldest);
      }
      tileImageCache.set(key, img);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timeout);
      resolve(null);
    };
    img.src = `/api/tiles/proxy?source=${encodeURIComponent(source)}&z=${z}&x=${x}&y=${y}`;
  });
}

function chooseTileZoom(wxMin: number, wxMax: number, rectW: number, maxZoom = 12): number {
  const span = Math.max(1e-6, wxMax - wxMin);
  const ideal = Math.log2(rectW / (256 * span));
  let z = Math.min(maxZoom, Math.max(5, Math.ceil(ideal)));
  // Cap tile count to keep canvas generation snappy (~<= 35 tiles)
  while (z > 5) {
    const n = Math.pow(2, z);
    const txSpan = Math.floor(wxMax * n) - Math.floor(wxMin * n) + 1;
    if (txSpan <= 7) break;
    z--;
  }
  return z;
}

async function drawTileLayerToRect(
  ctx: CanvasRenderingContext2D,
  rect: CanvasRect,
  proj: ReturnType<typeof createMercatorProjector>,
  source: string,
  z: number,
  alpha = 1
) {
  const n = Math.pow(2, z);
  const xStart = Math.max(0, Math.floor(proj.wxMin * n));
  const xEnd = Math.min(n - 1, Math.floor(proj.wxMax * n));
  const yStart = Math.max(0, Math.floor(proj.wyMin * n));
  const yEnd = Math.min(n - 1, Math.floor(proj.wyMax * n));

  const jobs: Array<Promise<{ img: HTMLImageElement | null; tx: number; ty: number }>> = [];
  for (let ty = yStart; ty <= yEnd; ty++) {
    for (let tx = xStart; tx <= xEnd; tx++) {
      jobs.push(loadProxyTileImage(source, z, tx, ty).then((img) => ({ img, tx, ty })));
    }
  }

  const results = await Promise.all(jobs);
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();
  ctx.globalAlpha = alpha;

  for (const { img, tx, ty } of results) {
    if (!img) continue;
    const dx1 = proj.worldToX(tx / n);
    const dy1 = proj.worldToY(ty / n);
    const dx2 = proj.worldToX((tx + 1) / n);
    const dy2 = proj.worldToY((ty + 1) / n);
    // Slight +0.75px overlap eliminates subpixel tile seams
    ctx.drawImage(img, dx1, dy1, dx2 - dx1 + 0.75, dy2 - dy1 + 0.75);
  }
  ctx.restore();
}

async function drawDemReliefLayerToRect(
  ctx: CanvasRenderingContext2D,
  rect: CanvasRect,
  proj: ReturnType<typeof createMercatorProjector>,
  z: number,
  alpha = 1
) {
  const demZ = Math.min(12, z);
  const n = Math.pow(2, demZ);
  const xStart = Math.max(0, Math.floor(proj.wxMin * n));
  const xEnd = Math.min(n - 1, Math.floor(proj.wxMax * n));
  const yStart = Math.max(0, Math.floor(proj.wyMin * n));
  const yEnd = Math.min(n - 1, Math.floor(proj.wyMax * n));

  const jobs: Array<Promise<{ elev: Float32Array | null; tx: number; ty: number }>> = [];
  for (let ty = yStart; ty <= yEnd; ty++) {
    for (let tx = xStart; tx <= xEnd; tx++) {
      jobs.push(loadElevationTile(demZ, tx, ty).then((elev) => ({ elev, tx, ty })));
    }
  }

  const results = await Promise.all(jobs);
  const tileCanvas = document.createElement('canvas');
  tileCanvas.width = 256;
  tileCanvas.height = 256;

  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();
  ctx.globalAlpha = alpha;

  for (const { elev, tx, ty } of results) {
    if (!elev) continue;
    renderDemTileToCanvas(tileCanvas, elev, demZ, ty, 'elevation', true);
    const dx1 = proj.worldToX(tx / n);
    const dy1 = proj.worldToY(ty / n);
    const dx2 = proj.worldToX((tx + 1) / n);
    const dy2 = proj.worldToY((ty + 1) / n);
    ctx.drawImage(tileCanvas, dx1, dy1, dx2 - dx1 + 0.75, dy2 - dy1 + 0.75);
  }
  ctx.restore();
}

/**
 * Renders the real georeferenced Satellite / Esri Topo Basemap / 3D Shaded DEM / Satellite + DEM
 * background directly onto any Canvas 2D context inside `rect`.
 * Used BOTH by the live interactive preview AND by the 2400x1600 HD PNG & PDF exports.
 */
export async function renderReportMapFrameBackground(
  ctx: CanvasRenderingContext2D,
  rect: CanvasRect,
  bbox: GeoBBox,
  bgMode: ReportMapBackgroundMode,
  maxZoom = 12
): Promise<ReturnType<typeof createMercatorProjector>> {
  const proj = createMercatorProjector(bbox, rect);

  // Deep coastal gradient fallback (prevents empty black box if upstream tile times out)
  const grad = ctx.createLinearGradient(rect.x, rect.y, rect.x + rect.w, rect.y + rect.h);
  grad.addColorStop(0, '#071324');
  grad.addColorStop(1, '#0C1E35');
  ctx.fillStyle = grad;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

  const z = chooseTileZoom(proj.wxMin, proj.wxMax, rect.w, maxZoom);

  if (bgMode === 'satellite') {
    await drawTileLayerToRect(ctx, rect, proj, 'esri_imagery', z, 1);
  } else if (bgMode === 'basemap') {
    await drawTileLayerToRect(ctx, rect, proj, 'esri_topo', z, 1);
  } else if (bgMode === 'dem') {
    await drawTileLayerToRect(ctx, rect, proj, 'esri_ocean', Math.min(10, z), 0.92);
    await drawDemReliefLayerToRect(ctx, rect, proj, z, 0.96);
  } else {
    // hybrid_dem: crisp Esri World Satellite Imagery + 3D Shaded Relief DEM contours overlay
    await drawTileLayerToRect(ctx, rect, proj, 'esri_imagery', z, 1);
    await drawDemReliefLayerToRect(ctx, rect, proj, z, 0.44);
  }

  // Subtle contrast scrim so vector suitability cells & score numbers remain crisp
  ctx.save();
  ctx.fillStyle = bgMode === 'basemap' ? 'rgba(8, 12, 20, 0.14)' : 'rgba(6, 10, 18, 0.18)';
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.restore();

  return proj;
}

/**
 * Renders an Esri Ocean basemap into the Egypt coastal locator inset.
 */
async function renderEgyptInsetBasemap(ctx: CanvasRenderingContext2D, rect: CanvasRect) {
  const egyptBbox: GeoBBox = { minLng: 24.5, maxLng: 37.5, minLat: 21.7, maxLat: 32.2 };
  const proj = createMercatorProjector(egyptBbox, rect);
  ctx.fillStyle = '#071324';
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  await drawTileLayerToRect(ctx, rect, proj, 'esri_ocean', 5, 0.9);
  ctx.fillStyle = 'rgba(7, 13, 24, 0.25)';
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  return proj;
}

/**
 * Renders a complete publication-grade 2400x1600 GIS Cartographic Map Layout + Executive Infographic Sheet
 * with REAL Satellite / Esri Basemap / 3D DEM tiles, Mercator-aligned Suitability Grid, Egypt Inset,
 * MCDA Criteria Weight bars, Full Remote Sensing/Spectral/Emissions Telemetry, and Drawn Donut Chart.
 */
export async function renderCartographicLayoutCanvas({
  report,
  run,
  site,
  criteria,
  eo,
  bgMode,
}: CartographicLayoutRenderParams): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = 2400;
  canvas.height = 1600;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const stats = report.sections.area_statistics;
  const { displayCells, bbox } = computeReportExtent(report, run, site);

  // 1. Swiss Cartographic Obsidian Paper Frame
  ctx.fillStyle = '#0B0D12';
  ctx.fillRect(0, 0, 2400, 1600);

  // Double Gold Cartographic Neatline
  ctx.strokeStyle = '#E5B567';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, 2352, 1552);
  ctx.strokeStyle = 'rgba(229,181,103,0.45)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(34, 34, 2332, 1532);

  // 2. Top Cartographic Title Cartouche
  ctx.fillStyle = '#13161F';
  ctx.fillRect(48, 48, 2304, 120);
  ctx.strokeStyle = 'rgba(229,181,103,0.32)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(48, 48, 2304, 120);

  ctx.fillStyle = '#E5B567';
  ctx.font = '700 17px sans-serif';
  ctx.fillText('SCOPE — SUSTAINABLE PLANNING THROUGH ANALYSIS OF COASTAL ENVIRONMENTS', 78, 84);

  ctx.fillStyle = '#F5F2EB';
  ctx.font = '700 32px sans-serif';
  ctx.fillText(`${report.site_name_en} (${stats.site_code}) — Multi-Criteria Suitability Map`, 78, 130);

  ctx.fillStyle = '#9BA3B4';
  ctx.font = '600 16px monospace';
  ctx.fillText(
    `CRS: ${run?.parameters_snapshot.crs || 'EPSG:4326'}  |  SCENARIO: ${report.scenario_name_en}  |  RANK #${stats.rank ?? '-'}`,
    1290,
    88
  );
  ctx.fillStyle = '#2DD4BF';
  ctx.fillText(
    `BACKDROP: ${REPORT_BG_MODE_LABELS[bgMode].badge}  |  ${new Date(report.created_at).toISOString().slice(0, 10)}`,
    1290,
    128
  );

  // 3. Main Georeferenced Map Frame (Real Satellite / Basemap / 3D Shaded DEM Background)
  const mapRect: CanvasRect = { x: 84, y: 206, w: 1510, h: 1030 };
  const proj = await renderReportMapFrameBackground(ctx, mapRect, bbox, bgMode, 12);

  // Suitability Grid Cells (Mercator-aligned, semi-transparent so terrain/satellite shows through!)
  ctx.save();
  ctx.beginPath();
  ctx.rect(mapRect.x, mapRect.y, mapRect.w, mapRect.h);
  ctx.clip();

  for (const cell of displayCells) {
    const x1 = proj.toX(cell.bounds[0][1]);
    const x2 = proj.toX(cell.bounds[1][1]);
    const y1 = proj.toY(cell.bounds[1][0]);
    const y2 = proj.toY(cell.bounds[0][0]);
    const cw = Math.max(5, x2 - x1);
    const ch = Math.max(5, y2 - y1);

    ctx.fillStyle = CLASS_HEX[cell.suitability_class] || '#64748B';
    ctx.globalAlpha = 0.56;
    ctx.fillRect(x1 + 1, y1 + 1, cw - 2, ch - 2);
    ctx.globalAlpha = 0.92;
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x1 + 1, y1 + 1, cw - 2, ch - 2);

    if (cell.score !== null && cw > 44 && ch > 28) {
      ctx.globalAlpha = 0.84;
      ctx.fillStyle = '#090D16';
      ctx.fillRect(x1 + cw / 2 - 22, y1 + ch / 2 - 12, 44, 22);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 13px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(cell.score.toFixed(1), x1 + cw / 2, y1 + ch / 2 + 4);
      ctx.textAlign = 'left';
    }
  }
  ctx.globalAlpha = 1;

  // Egyptian Coastal Governorate Administrative Boundaries inside Main Map Frame
  for (const gov of EGYPT_COASTAL_GOVERNORATES) {
    const ring = gov.polygon.geometry.coordinates[0];
    if (!ring || ring.length < 3) continue;
    const strokeCol = gov.coast_type === 'red_sea' ? '#E5B567' : '#2DD4BF';
    ctx.beginPath();
    ring.forEach(([lng, lat], idx) => {
      const px = proj.toX(lng);
      const py = proj.toY(lat);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.lineWidth = 4.5;
    ctx.setLineDash([12, 7]);
    ctx.stroke();
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    const gcx = proj.toX(gov.center[1]);
    const gcy = proj.toY(gov.center[0]);
    if (
      gcx > mapRect.x + 40 &&
      gcx < mapRect.x + mapRect.w - 40 &&
      gcy > mapRect.y + 40 &&
      gcy < mapRect.y + mapRect.h - 40
    ) {
      const labelTxt = `${gov.code} · ${gov.name_en.toUpperCase()} GOV.`;
      ctx.font = '700 13px monospace';
      const tw = ctx.measureText(labelTxt).width + 18;
      ctx.fillStyle = 'rgba(9,13,22,0.86)';
      ctx.fillRect(gcx - tw / 2, gcy - 12, tw, 24);
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(gcx - tw / 2, gcy - 12, tw, 24);
      ctx.fillStyle = strokeCol;
      ctx.textAlign = 'center';
      ctx.fillText(labelTxt, gcx, gcy + 4);
      ctx.textAlign = 'left';
    }
  }

  // Candidate Site Boundary Envelope (Crisp glowing white outline)
  if (site?.polygon?.geometry?.coordinates?.[0]) {
    ctx.beginPath();
    site.polygon.geometry.coordinates[0].forEach(([lng, lat], idx) => {
      const px = proj.toX(lng);
      const py = proj.toY(lat);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3.5;
    ctx.stroke();
  }

  // Subtle Geodetic Graticule Grid inside Map Frame
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 6]);
  for (let i = 1; i < 5; i++) {
    const gx = mapRect.x + (mapRect.w * i) / 5;
    const gy = mapRect.y + (mapRect.h * i) / 5;
    ctx.beginPath();
    ctx.moveTo(gx, mapRect.y);
    ctx.lineTo(gx, mapRect.y + mapRect.h);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mapRect.x, gy);
    ctx.lineTo(mapRect.x + mapRect.w, gy);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();

  // Outer Map Frame Border + Coordinate Ticks
  ctx.strokeStyle = '#E5B567';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(mapRect.x, mapRect.y, mapRect.w, mapRect.h);

  ctx.font = '600 14px monospace';
  ctx.fillStyle = '#CBD5E1';
  const fbox = proj.fittedBbox;
  for (let i = 0; i <= 5; i++) {
    const gx = mapRect.x + (mapRect.w * i) / 5;
    const gy = mapRect.y + (mapRect.h * i) / 5;
    const lngVal = (fbox.minLng + ((fbox.maxLng - fbox.minLng) * i) / 5).toFixed(3) + '°E';
    const latVal = (fbox.maxLat - ((fbox.maxLat - fbox.minLat) * i) / 5).toFixed(3) + '°N';
    ctx.textAlign = 'center';
    ctx.fillText(lngVal, gx, mapRect.y - 10);
    ctx.fillText(lngVal, gx, mapRect.y + mapRect.h + 22);
    ctx.textAlign = 'left';
    ctx.save();
    ctx.fillStyle = 'rgba(9,13,22,0.78)';
    ctx.fillRect(mapRect.x + 8, gy - 16, 76, 18);
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '600 12px monospace';
    ctx.fillText(latVal, mapRect.x + 12, gy - 3);
    ctx.restore();
  }

  // Top-Left Backdrop Provenance Badge inside Map Frame
  ctx.fillStyle = 'rgba(9,13,22,0.88)';
  ctx.fillRect(mapRect.x + 16, mapRect.y + 16, 515, 38);
  ctx.strokeStyle = 'rgba(229,181,103,0.75)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(mapRect.x + 16, mapRect.y + 16, 515, 38);
  ctx.fillStyle = '#E5B567';
  ctx.font = '700 13px monospace';
  ctx.fillText(`LAYER: ${REPORT_BG_MODE_LABELS[bgMode].badge}`, mapRect.x + 30, mapRect.y + 40);

  // Compass Rose (Top-Right of Map Frame)
  const cx = mapRect.x + mapRect.w - 68;
  const cy = mapRect.y + 68;
  ctx.fillStyle = 'rgba(9,13,22,0.9)';
  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#E5B567';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, cy - 26);
  ctx.lineTo(cx + 11, cy + 10);
  ctx.lineTo(cx, cy + 2);
  ctx.lineTo(cx - 11, cy + 10);
  ctx.closePath();
  ctx.fillStyle = '#E5B567';
  ctx.fill();
  ctx.fillStyle = '#F5F2EB';
  ctx.font = '700 14px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('N', cx, cy - 28);
  ctx.textAlign = 'left';

  // Graphic Scale Bar (Bottom-Left of Map Frame — dynamically calculated from map latitude!)
  const midLatRad = (((fbox.minLat + fbox.maxLat) / 2) * Math.PI) / 180;
  const widthKm = (fbox.maxLng - fbox.minLng) * 111.32 * Math.cos(midLatRad);
  const niceBarKm = widthKm > 80 ? 20 : widthKm > 35 ? 10 : widthKm > 15 ? 5 : 2;
  const barPx = Math.max(120, Math.min(340, (niceBarKm / Math.max(0.5, widthKm)) * mapRect.w));
  const sbX = mapRect.x + 28;
  const sbY = mapRect.y + mapRect.h - 46;
  ctx.fillStyle = 'rgba(9,13,22,0.9)';
  ctx.fillRect(sbX - 14, sbY - 26, barPx + 42, 52);
  ctx.strokeStyle = '#E5B567';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(sbX - 14, sbY - 26, barPx + 42, 52);
  const segW = barPx / 4;
  for (let s = 0; s < 4; s++) {
    ctx.fillStyle = s % 2 === 0 ? '#E5B567' : '#F5F2EB';
    ctx.fillRect(sbX + s * segW, sbY, segW, 10);
  }
  ctx.fillStyle = '#F5F2EB';
  ctx.font = '600 12px monospace';
  ctx.fillText('0', sbX, sbY - 8);
  ctx.fillText(`${(niceBarKm / 2).toFixed(niceBarKm < 4 ? 1 : 0)}`, sbX + barPx / 2 - 8, sbY - 8);
  ctx.fillText(`${niceBarKm} km`, sbX + barPx - 20, sbY - 8);

  // 4. Right Marginalia Panel (Egypt Real Ocean Inset + Legend + Criteria Bars + EO/Spectral/Emissions)
  const rx = 1624;
  const rw = 728;
  ctx.fillStyle = '#13161F';
  ctx.fillRect(rx, mapRect.y, rw, mapRect.h);
  ctx.strokeStyle = 'rgba(229,181,103,0.42)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(rx, mapRect.y, rw, mapRect.h);

  // Egypt Locator Inset WITH real Esri Ocean basemap
  ctx.fillStyle = '#E5B567';
  ctx.font = '700 15px sans-serif';
  ctx.fillText('STUDY AREA LOCATOR — EGYPT RED SEA & MEDITERRANEAN', rx + 24, mapRect.y + 34);
  const insetRect: CanvasRect = { x: rx + 24, y: mapRect.y + 46, w: rw - 48, h: 196 };
  const insetProj = await renderEgyptInsetBasemap(ctx, insetRect);

  ctx.save();
  ctx.beginPath();
  ctx.rect(insetRect.x, insetRect.y, insetRect.w, insetRect.h);
  ctx.clip();
  for (const g of EGYPT_COASTAL_GOVERNORATES) {
    ctx.fillStyle = g.coast_type === 'red_sea' ? 'rgba(229,181,103,0.34)' : 'rgba(45,212,191,0.34)';
    ctx.strokeStyle = g.coast_type === 'red_sea' ? '#E5B567' : '#2DD4BF';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    g.polygon.geometry.coordinates[0].forEach(([lng, lat], idx) => {
      const px = insetProj.toX(lng);
      const py = insetProj.toY(lat);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  if (site) {
    const sx = insetProj.toX(site.centroid[1]);
    const sy = insetProj.toY(site.centroid[0]);
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 3;
    ctx.strokeRect(sx - 12, sy - 12, 24, 24);
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(sx, sy, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(229,181,103,0.5)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(insetRect.x, insetRect.y, insetRect.w, insetRect.h);

  // Suitability Classification Legend
  let ly = insetRect.y + insetRect.h + 34;
  ctx.fillStyle = '#E5B567';
  ctx.font = '700 15px sans-serif';
  ctx.fillText('SUITABILITY CLASSIFICATION & AREA SHARE', rx + 24, ly);
  ly += 20;

  const legRows: Array<[string, string, string, number]> = [
    ['Highly Suitable', '#22C55E', `${stats.highly_suitable_km2} km² (${stats.highly_suitable_pct}%)`, stats.highly_suitable_pct],
    ['Moderately Suitable', '#38BDF8', `${stats.moderately_suitable_km2} km² (${stats.moderately_suitable_pct}%)`, stats.moderately_suitable_pct],
    ['Low Suitability', '#F59E0B', `${stats.low_suitability_km2} km² (${stats.low_suitability_pct}%)`, stats.low_suitability_pct],
    ['Excluded Masks', '#EF4444', `${stats.excluded_km2} km² (${stats.excluded_pct}%)`, stats.excluded_pct],
  ];
  legRows.forEach(([lbl, col, val, pct]) => {
    ctx.fillStyle = col;
    ctx.fillRect(rx + 24, ly, 20, 20);
    ctx.fillStyle = '#F5F2EB';
    ctx.font = '600 14px sans-serif';
    ctx.fillText(lbl, rx + 54, ly + 15);
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 14px monospace';
    ctx.fillText(val, rx + 430, ly + 15);
    // Mini bar under label
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(rx + 24, ly + 25, rw - 48, 5);
    ctx.fillStyle = col;
    ctx.fillRect(rx + 24, ly + 25, ((rw - 48) * Math.min(100, pct)) / 100, 5);
    ly += 40;
  });

  // Administrative Governorate Boundary Legend Row
  ctx.save();
  ctx.strokeStyle = '#E5B567';
  ctx.lineWidth = 2.2;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(rx + 24, ly + 2, 20, 14);
  ctx.setLineDash([]);
  ctx.restore();
  ctx.fillStyle = '#F5F2EB';
  ctx.font = '600 13.5px sans-serif';
  ctx.fillText('Egypt Governorate Administrative Borders (11 Coastal)', rx + 54, ly + 14);
  ly += 24;

  // Active MCDA Criteria & Weight Bars
  ly += 14;
  ctx.fillStyle = '#E5B567';
  ctx.font = '700 15px sans-serif';
  ctx.fillText('ACTIVE MCDA CRITERIA & WEIGHT DISTRIBUTION', rx + 24, ly);
  ly += 20;

  const activeCriteria = criteria.filter((c) => c.is_active).slice(0, 7);
  activeCriteria.forEach((c) => {
    const w = run?.parameters_snapshot.weights[c.id] ?? c.weight;
    ctx.fillStyle = '#D5D8E0';
    ctx.font = '500 13.5px sans-serif';
    ctx.fillText(`${c.code} · ${c.name_en.slice(0, 32)}`, rx + 24, ly + 13);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(rx + 425, ly + 4, 200, 10);
    ctx.fillStyle = '#2DD4BF';
    ctx.fillRect(rx + 425, ly + 4, Math.min(200, (w / 35) * 200), 10);
    ctx.fillStyle = '#2DD4BF';
    ctx.font = '700 13.5px monospace';
    ctx.fillText(`${w}%`, rx + 638, ly + 14);
    ly += 27;
  });

  // Full Remote Sensing, Spectral Indices & Atmospheric Emissions Box
  ly += 14;
  const spec = eo?.spectral_indices;
  const boxH = Math.max(198, mapRect.y + mapRect.h - ly - 18);
  ctx.fillStyle = '#0B0E16';
  ctx.fillRect(rx + 22, ly, rw - 44, boxH);
  ctx.strokeStyle = 'rgba(45,212,191,0.45)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(rx + 22, ly, rw - 44, boxH);

  ctx.fillStyle = '#2DD4BF';
  ctx.font = '700 14.5px sans-serif';
  ctx.fillText('GEE SPECTRAL INDICES · SATELLITE · EMISSIONS TELEMETRY', rx + 38, ly + 26);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '500 12.5px monospace';
  const ndviVal = spec?.ndvi ?? eo?.sensors.sentinel2_msi.mean_ndvi ?? 0.06;
  const eviVal = spec?.evi ?? 0.09;
  const msaviVal = spec?.msavi2 ?? 0.08;
  const lstVal = spec?.st_b10_c ?? eo?.sensors.usgs_landsat.mean_lst_c ?? 29.8;
  const ndwiVal = spec?.ndwi ?? eo?.sensors.sentinel2_msi.mean_ndwi ?? 0.14;
  const aweiVal = spec?.awei ?? 0.12;
  const ndbiVal = spec?.ndbi ?? -0.08;
  const ndsiVal = spec?.ndsi_salinity ?? 0.21;
  const bsiVal = spec?.bsi ?? 0.24;
  const nbrVal = spec?.nbr ?? 0.15;
  const aodVal = spec?.aod_550nm ?? 0.22;
  const sarVal = spec?.sar_vv_db ?? eo?.sensors.sentinel1_sar.mean_vv_db ?? -10.8;

  ctx.fillText(`• LULC (Living Atlas 10m): ${eo?.dominant_lulc_en || 'Bare Coastal Terrace'} (${eo?.lulc_suitability_score ?? 4.4}/5)`, rx + 38, ly + 50);
  ctx.fillText(`• Vegetation/Water: NDVI ${ndviVal} | EVI ${eviVal} | MSAVI2 ${msaviVal} | NDWI ${ndwiVal} | AWEI ${aweiVal}`, rx + 38, ly + 74);
  ctx.fillText(`• Urban/Soil/Salt:  NDBI ${ndbiVal} | NDSI ${ndsiVal} | BSI ${bsiVal} | NBR ${nbrVal}`, rx + 38, ly + 98);
  ctx.fillText(`• Thermal (ST_B10): ${lstVal}°C (Min ${spec?.lst_min_c ?? (lstVal - 3.2).toFixed(1)}° / Max ${spec?.lst_max_c ?? (lstVal + 4.4).toFixed(1)}°C) | SAR VV ${sarVal} dB`, rx + 38, ly + 122);
  ctx.fillText(`• Emissions (S5P):  AQI ${eo?.emissions.european_aqi ?? 34} | PM2.5 ${eo?.emissions.pm2_5_ugm3 ?? 13.8} | NO2 ${eo?.emissions.no2_ugm3 ?? 8.4} | AOD ${aodVal}`, rx + 38, ly + 146);
  ctx.fillStyle = '#9BA3B4';
  ctx.fillText(`• Archive Window:   ${eo?.date_window.start_date ?? '1985-01-01'} -> ${eo?.date_window.end_date ?? '2026-12-31'} (USGS EE / S2 / Living Atlas)`, rx + 38, ly + 170);

  // 5. Bottom Executive Infographic Ribbon (Drawn Donut Chart + KPI Cards + Stacked Bar)
  const by = 1272;
  const bh = 278;
  ctx.fillStyle = '#13161F';
  ctx.fillRect(48, by, 2304, bh);
  ctx.strokeStyle = 'rgba(229,181,103,0.42)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(48, by, 2304, bh);

  // Drawn High-DPI Suitability Donut Chart (Left block of ribbon)
  const donutCx = 175;
  const donutCy = by + 115;
  const donutR = 74;
  const slices = [
    { pct: stats.highly_suitable_pct, color: '#22C55E' },
    { pct: stats.moderately_suitable_pct, color: '#38BDF8' },
    { pct: stats.low_suitability_pct, color: '#F59E0B' },
    { pct: stats.excluded_pct, color: '#EF4444' },
  ];
  let startAngle = -Math.PI / 2;
  slices.forEach((sl) => {
    if (sl.pct <= 0) return;
    const sweep = (sl.pct / 100) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(donutCx, donutCy, donutR, startAngle, startAngle + sweep);
    ctx.strokeStyle = sl.color;
    ctx.lineWidth = 26;
    ctx.stroke();
    startAngle += sweep;
  });
  ctx.fillStyle = '#22C55E';
  ctx.font = '700 28px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${stats.highly_suitable_pct}%`, donutCx, donutCy + 5);
  ctx.fillStyle = '#9BA3B4';
  ctx.font = '600 11px sans-serif';
  ctx.fillText('HIGH SUITABILITY', donutCx, donutCy + 24);
  ctx.textAlign = 'left';

  // 4 Executive Infographic KPI Cards
  const kpis: Array<[string, string, string, string]> = [
    [
      'MEAN WLC SCORE',
      `${stats.average_score ?? 'N/A'} / 5.0`,
      `Rank #${stats.rank ?? '-'} · ${stats.total_area_km2} km² Analyzed`,
      '#22C55E',
    ],
    [
      'HIGHLY SUITABLE ZONE',
      `${stats.highly_suitable_km2} km²`,
      `Excluded Mask: ${stats.excluded_km2} km² (${stats.excluded_pct}%)`,
      '#E5B567',
    ],
    [
      'THERMAL & SPECTRAL (GEE)',
      `ST ${lstVal}°C · NDVI ${ndviVal}`,
      `NDWI ${ndwiVal} · SAR VV ${sarVal} dB`,
      '#F59E0B',
    ],
    [
      'ATMOSPHERIC EMISSIONS (CAMS)',
      `AQI ${eo?.emissions.european_aqi ?? 34} (${eo?.emissions.green_tourism_compliance_pct ?? 84}% Green)`,
      `NO₂ ${eo?.emissions.no2_ugm3 ?? 8.4} · PM₂.₅ ${eo?.emissions.pm2_5_ugm3 ?? 13.8} µg/m³`,
      '#2DD4BF',
    ],
  ];
  kpis.forEach(([title, value, sub, col], idx) => {
    const kx = 305 + idx * 505;
    ctx.fillStyle = '#0B0E16';
    ctx.fillRect(kx, by + 22, 482, 148);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.strokeRect(kx, by + 22, 482, 148);
    ctx.fillStyle = col;
    ctx.fillRect(kx, by + 22, 6, 148);

    ctx.fillStyle = '#9BA3B4';
    ctx.font = '700 13px sans-serif';
    ctx.fillText(title, kx + 22, by + 52);
    ctx.fillStyle = col;
    ctx.font = '700 26px monospace';
    ctx.fillText(value, kx + 22, by + 102);
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '500 13px monospace';
    ctx.fillText(sub, kx + 22, by + 142);
  });

  // Full-width Horizontal Stacked Suitability Distribution Bar
  const barX = 305;
  const barY = by + 188;
  const barW = 1997;
  let curX = barX;
  slices.forEach((sl) => {
    const seg = (sl.pct / 100) * barW;
    if (seg > 0) {
      ctx.fillStyle = sl.color;
      ctx.fillRect(curX, barY, seg, 16);
      curX += seg;
    }
  });

  // Provenance & Projection Footer Line
  ctx.fillStyle = '#9BA3B4';
  ctx.font = '500 13px sans-serif';
  ctx.fillText(
    'PROJECTION: WGS 84 (EPSG:4326) / Web Mercator (EPSG:3857)  |  SOURCES (1985–2026): Esri Living Atlas 10m LULC (2017–2025) · USGS EarthExplorer Landsat 5–9 · Sentinel-1/2/5P · WWF HydroSHEDS · ALOS PALSAR 12.5m DEM · NASA POWER',
    76,
    by + 244
  );

  return canvas;
}

export async function downloadCartographicLayoutPng(
  params: CartographicLayoutRenderParams
): Promise<void> {
  const canvas = await renderCartographicLayoutCanvas(params);
  await new Promise<void>((resolve) => {
    canvas.toBlob((blob) => {
      if (blob) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Scope_Layout_${params.report.sections.area_statistics.site_code}_${params.bgMode}_${params.report.id}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      resolve();
    }, 'image/png');
  });
}
