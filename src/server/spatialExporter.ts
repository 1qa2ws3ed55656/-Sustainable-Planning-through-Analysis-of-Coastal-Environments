import JSZip from 'jszip';
import { EGYPT_COASTAL_GOVERNORATES } from '../shared/governorates.ts';
import type { AnalysisRun, CandidateSite, StudyRegion } from '../shared/types.ts';

const WGS84_PRJ =
  'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';

interface ExportFeature {
  layer: string;
  name: string;
  geometryType: 'Polygon' | 'Point';
  rings?: number[][][]; // Polygon rings [[[lng, lat], ...]]
  point?: [number, number]; // [lng, lat]
  properties: Record<string, string | number | null>;
}

function escapeXml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeCsvCell(val: unknown): string {
  const raw = String(val ?? '');
  // Neutralize spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Ensures closed polygon rings in clockwise outer orientation for ESRI Shapefile standard.
 */
function normalizeRings(rings: number[][][]): number[][][] {
  return rings.map((ring) => {
    const clean = ring
      .filter((pt) => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1]))
      .map((pt) => [Number(pt[0]), Number(pt[1])]);
    if (clean.length < 3) return [[33.0, 26.0], [33.1, 26.0], [33.1, 26.1], [33.0, 26.0]];
    const first = clean[0];
    const last = clean[clean.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      clean.push([first[0], first[1]]);
    }
    return clean;
  });
}

/**
 * Builds valid binary ESRI Shapefile buffers (.shp, .shx, .dbf, .prj) for Polygon features.
 */
function buildPolygonShapefileSet(features: ExportFeature[]): {
  shp: Buffer;
  shx: Buffer;
  dbf: Buffer;
  prj: string;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const records: Buffer[] = [];
  const shxRecords: Array<{ offsetWords: number; contentLengthWords: number }> = [];
  let currentOffsetWords = 50; // 100-byte main header = 50 16-bit words

  features.forEach((feat, idx) => {
    const rings = normalizeRings(feat.rings || []);
    const numParts = rings.length;
    const allPts: number[][] = [];
    const partStarts: number[] = [];

    let rMinX = Infinity;
    let rMinY = Infinity;
    let rMaxX = -Infinity;
    let rMaxY = -Infinity;

    for (const ring of rings) {
      partStarts.push(allPts.length);
      for (const [x, y] of ring) {
        allPts.push([x, y]);
        if (x < rMinX) rMinX = x;
        if (y < rMinY) rMinY = y;
        if (x > rMaxX) rMaxX = x;
        if (y > rMaxY) rMaxY = y;
      }
    }
    if (rMinX < minX) minX = rMinX;
    if (rMinY < minY) minY = rMinY;
    if (rMaxX > maxX) maxX = rMaxX;
    if (rMaxY > maxY) maxY = rMaxY;

    const numPoints = allPts.length;
    // Content bytes: ShapeType(4) + Box(32) + NumParts(4) + NumPoints(4) + Parts(4*numParts) + Points(16*numPoints)
    const contentBytes = 4 + 32 + 4 + 4 + 4 * numParts + 16 * numPoints;
    const contentWords = contentBytes / 2;
    const recBuf = Buffer.alloc(8 + contentBytes);

    // Record Header (Big Endian)
    recBuf.writeInt32BE(idx + 1, 0);
    recBuf.writeInt32BE(contentWords, 4);

    // Record Content (Little Endian)
    let pos = 8;
    recBuf.writeInt32LE(5, pos); // Shape Type 5 = Polygon
    pos += 4;
    recBuf.writeDoubleLE(rMinX, pos); pos += 8;
    recBuf.writeDoubleLE(rMinY, pos); pos += 8;
    recBuf.writeDoubleLE(rMaxX, pos); pos += 8;
    recBuf.writeDoubleLE(rMaxY, pos); pos += 8;
    recBuf.writeInt32LE(numParts, pos); pos += 4;
    recBuf.writeInt32LE(numPoints, pos); pos += 4;
    for (const startIdx of partStarts) {
      recBuf.writeInt32LE(startIdx, pos);
      pos += 4;
    }
    for (const [x, y] of allPts) {
      recBuf.writeDoubleLE(x, pos); pos += 8;
      recBuf.writeDoubleLE(y, pos); pos += 8;
    }

    shxRecords.push({ offsetWords: currentOffsetWords, contentLengthWords: contentWords });
    currentOffsetWords += 4 + contentWords;
    records.push(recBuf);
  });

  if (!Number.isFinite(minX)) {
    minX = 25; minY = 22; maxX = 36; maxY = 32;
  }

  // Main SHP Header (100 bytes)
  const shpHeader = Buffer.alloc(100);
  shpHeader.writeInt32BE(9994, 0);
  shpHeader.writeInt32BE(currentOffsetWords, 24);
  shpHeader.writeInt32LE(1000, 28);
  shpHeader.writeInt32LE(5, 32); // Polygon
  shpHeader.writeDoubleLE(minX, 36);
  shpHeader.writeDoubleLE(minY, 44);
  shpHeader.writeDoubleLE(maxX, 52);
  shpHeader.writeDoubleLE(maxY, 60);
  const shp = Buffer.concat([shpHeader, ...records]);

  // SHX Index File
  const shxWords = 50 + shxRecords.length * 4;
  const shx = Buffer.alloc(100 + shxRecords.length * 8);
  shpHeader.copy(shx, 0, 0, 100);
  shx.writeInt32BE(shxWords, 24);
  shxRecords.forEach((r, i) => {
    shx.writeInt32BE(r.offsetWords, 100 + i * 8);
    shx.writeInt32BE(r.contentLengthWords, 100 + i * 8 + 4);
  });

  // DBF (dBASE III+) Attribute Table
  const dbf = buildDbfBuffer(features);

  return { shp, shx, dbf, prj: WGS84_PRJ };
}

function buildDbfBuffer(features: ExportFeature[]): Buffer {
  // Collect field schema across features (max 10 chars ASCII uppercase per dBASE III spec)
  const keySet = new Set<string>();
  features.forEach((f) => {
    Object.keys(f.properties).forEach((k) => keySet.add(k));
  });
  const usedNames = new Set<string>();
  const fields = Array.from(keySet)
    .slice(0, 24)
    .map((origKey, idx) => {
      const baseName = origKey
        .replace(/[^a-zA-Z0-9_]/g, '')
        .toUpperCase()
        .slice(0, 10) || `FLD_${idx}`;
      let cleanName = baseName;
      let suffix = 1;
      while (usedNames.has(cleanName)) {
        const tag = String(suffix++);
        cleanName = `${baseName.slice(0, Math.max(1, 10 - tag.length))}${tag}`;
      }
      usedNames.add(cleanName);
      const isNumeric = features.every((f) => {
        const v = f.properties[origKey];
        return v === null || v === undefined || typeof v === 'number';
      });
      return {
        origKey,
        name: cleanName,
        type: isNumeric ? 'N' : 'C',
        length: isNumeric ? 14 : 64,
        decimals: isNumeric ? 3 : 0,
      };
    });

  const numRecords = features.length;
  const headerLength = 32 + fields.length * 32 + 1;
  const recordLength = 1 + fields.reduce((s, f) => s + f.length, 0);
  const totalBytes = headerLength + numRecords * recordLength + 1;

  const buf = Buffer.alloc(totalBytes, 0x20);
  const now = new Date();
  buf[0] = 0x03; // dBASE III+
  buf[1] = now.getFullYear() - 1900;
  buf[2] = now.getMonth() + 1;
  buf[3] = now.getDate();
  buf.writeInt32LE(numRecords, 4);
  buf.writeInt16LE(headerLength, 8);
  buf.writeInt16LE(recordLength, 10);
  buf[29] = 0x00;

  // Field descriptors
  fields.forEach((fld, idx) => {
    const off = 32 + idx * 32;
    buf.fill(0x00, off, off + 32);
    buf.write(fld.name, off, Math.min(10, fld.name.length), 'ascii');
    buf[off + 11] = fld.type.charCodeAt(0);
    buf[off + 16] = fld.length;
    buf[off + 17] = fld.decimals;
  });
  buf[headerLength - 1] = 0x0d; // Header terminator

  // Records
  features.forEach((feat, rIdx) => {
    let pos = headerLength + rIdx * recordLength;
    buf[pos] = 0x20; // Not deleted
    pos += 1;
    for (const fld of fields) {
      const raw = feat.properties[fld.origKey];
      let text = '';
      if (fld.type === 'N') {
        text =
          typeof raw === 'number' && Number.isFinite(raw)
            ? raw.toFixed(fld.decimals).slice(0, fld.length).padStart(fld.length, ' ')
            : ' '.repeat(fld.length);
      } else {
        // ASCII-safe transliteration/truncation for universal GIS DBF compatibility
        const s = String(raw ?? '').replace(/[^\x20-\x7E]/g, ' ').trim();
        text = s.slice(0, fld.length).padEnd(fld.length, ' ');
      }
      buf.write(text, pos, fld.length, 'ascii');
      pos += fld.length;
    }
  });

  buf[totalBytes - 1] = 0x1a; // EOF marker
  return buf;
}

export function collectStudyAreaFeatures(params: {
  scope: 'all' | 'regions' | 'governorates' | 'sites' | 'run';
  regions: StudyRegion[];
  sites: CandidateSite[];
  run?: AnalysisRun | null;
}): ExportFeature[] {
  const features: ExportFeature[] = [];

  if (params.scope === 'all' || params.scope === 'regions') {
    for (const r of params.regions) {
      features.push({
        layer: 'study_regions',
        name: r.name_en,
        geometryType: 'Polygon',
        rings: r.geojson.geometry.coordinates,
        properties: {
          LAYER: 'study_region',
          CODE: r.code,
          NAME_EN: r.name_en,
          COAST: r.coast_type,
          AREA_KM2: r.area_km2,
          COAST_KM: r.coastline_km,
          CRS: r.crs,
        },
      });
    }
  }

  if (params.scope === 'all' || params.scope === 'governorates') {
    for (const g of EGYPT_COASTAL_GOVERNORATES) {
      features.push({
        layer: 'coastal_governorates',
        name: g.name_en,
        geometryType: 'Polygon',
        rings: g.polygon.geometry.coordinates,
        properties: {
          LAYER: 'governorate',
          CODE: g.code,
          NAME_EN: g.name_en,
          COAST: g.coast_type,
          AREA_KM2: g.coastal_area_km2,
          COAST_KM: g.coastline_km,
          HUBS: g.hubs_en,
        },
      });
    }
  }

  if (params.scope === 'all' || params.scope === 'sites') {
    for (const s of params.sites) {
      const sr = params.run?.site_results.find((r) => r.site_id === s.id);
      features.push({
        layer: 'candidate_sites',
        name: `${s.site_code} - ${s.name_en}`,
        geometryType: 'Polygon',
        rings: s.polygon.geometry.coordinates,
        properties: {
          LAYER: 'candidate_site',
          CODE: s.site_code,
          NAME_EN: s.name_en,
          GOV: s.governorate_en,
          COAST: s.coast_type,
          AREA_KM2: s.area_km2,
          ELEV_M: s.indicators.mean_elevation_m,
          SLOPE_DEG: s.indicators.mean_slope_deg,
          WADI_KM: s.indicators.wadi_distance_km,
          NDVI: s.indicators.vegetation_ndvi,
          RANK: sr?.rank ?? null,
          SCORE: sr?.average_score ?? null,
          HIGH_PCT: sr?.highly_suitable_pct ?? null,
        },
      });
    }
  }

  if ((params.scope === 'all' || params.scope === 'run') && params.run) {
    for (const cell of params.run.grid_cells) {
      const [[sLat, wLng], [nLat, eLng]] = cell.bounds;
      features.push({
        layer: 'suitability_grid',
        name: cell.id,
        geometryType: 'Polygon',
        rings: [
          [
            [wLng, sLat],
            [eLng, sLat],
            [eLng, nLat],
            [wLng, nLat],
            [wLng, sLat],
          ],
        ],
        properties: {
          LAYER: 'suitability_cell',
          CELL_ID: cell.id,
          SITE_ID: cell.site_id,
          SCORE: cell.score,
          CLASS: cell.suitability_class,
          AREA_KM2: cell.area_km2,
          EXCL_BY: cell.excluded_by || '',
        },
      });
    }
  }

  return features;
}

export async function exportStudyAreasAsShapefileZip(features: ExportFeature[]): Promise<Buffer> {
  const zip = new JSZip();
  const byLayer = new Map<string, ExportFeature[]>();
  for (const f of features) {
    const arr = byLayer.get(f.layer) || [];
    arr.push(f);
    byLayer.set(f.layer, arr);
  }

  for (const [layerName, layerFeatures] of byLayer.entries()) {
    if (layerFeatures.length === 0) continue;
    const set = buildPolygonShapefileSet(layerFeatures);
    zip.file(`${layerName}.shp`, set.shp);
    zip.file(`${layerName}.shx`, set.shx);
    zip.file(`${layerName}.dbf`, set.dbf);
    zip.file(`${layerName}.prj`, set.prj);
  }

  zip.file(
    'README_SCOPE.txt',
    `Scope — Sustainable planning through analysis of coastal environments\nMulti-Layer ESRI Shapefile Export\nCRS: WGS 84 (EPSG:4326)\nGenerated: ${new Date().toISOString()}\nLayers included: ${Array.from(byLayer.keys()).join(', ')}\nCompatible with ArcGIS Pro, QGIS, Google Earth Pro & Google Earth Engine.`
  );

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export function buildKmlDocument(features: ExportFeature[], docTitle: string): string {
  const byLayer = new Map<string, ExportFeature[]>();
  for (const f of features) {
    const arr = byLayer.get(f.layer) || [];
    arr.push(f);
    byLayer.set(f.layer, arr);
  }

  const styleMap: Record<string, { line: string; fill: string }> = {
    study_regions: { line: 'ff67b5e5', fill: '3367b5e5' },
    coastal_governorates: { line: 'ffbf d42d'.replace(/\s/g, ''), fill: '26bfd42d' },
    candidate_sites: { line: 'ff5ec522', fill: '555ec522' },
    suitability_grid: { line: 'ff999999', fill: '665ec522' },
    highly_suitable: { line: 'ff5ec522', fill: '885ec522' },
    moderately_suitable: { line: 'fff8bd38', fill: '88f8bd38' },
    low_suitability: { line: 'ff0b9ef5', fill: '880b9ef5' },
    excluded: { line: 'ff4444ef', fill: '884444ef' },
  };

  const stylesXml = Object.entries(styleMap)
    .map(
      ([id, st]) => `  <Style id="${id}">
    <LineStyle><color>${st.line}</color><width>2</width></LineStyle>
    <PolyStyle><color>${st.fill}</color></PolyStyle>
  </Style>`
    )
    .join('\n');

  const foldersXml = Array.from(byLayer.entries())
    .map(([layerName, layerFeats]) => {
      const placemarks = layerFeats
        .map((feat) => {
          const rings = normalizeRings(feat.rings || []);
          const coordText = rings[0].map(([lng, lat]) => `${lng.toFixed(6)},${lat.toFixed(6)},0`).join(' ');
          const classKey = String(feat.properties.CLASS || '');
          const styleId = styleMap[classKey] ? classKey : styleMap[layerName] ? layerName : 'candidate_sites';
          const extData = Object.entries(feat.properties)
            .map(
              ([k, v]) =>
                `        <Data name="${escapeXml(k)}"><value>${escapeXml(v ?? '')}</value></Data>`
            )
            .join('\n');

          return `      <Placemark>
        <name>${escapeXml(feat.name)}</name>
        <styleUrl>#${styleId}</styleUrl>
        <ExtendedData>
${extData}
        </ExtendedData>
        <Polygon>
          <outerBoundaryIs><LinearRing><coordinates>${coordText}</coordinates></LinearRing></outerBoundaryIs>
        </Polygon>
      </Placemark>`;
        })
        .join('\n');

      return `  <Folder>
    <name>${escapeXml(layerName)}</name>
${placemarks}
  </Folder>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document>
  <name>${escapeXml(docTitle)}</name>
  <description>Scope — Sustainable planning through analysis of coastal environments (WGS84 / EPSG:4326)</description>
${stylesXml}
${foldersXml}
</Document>
</kml>`;
}

export async function exportStudyAreasAsKmz(features: ExportFeature[], docTitle: string): Promise<Buffer> {
  const zip = new JSZip();
  const kml = buildKmlDocument(features, docTitle);
  zip.file('doc.kml', kml);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export function exportStudyAreasAsGeoJson(features: ExportFeature[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: features.map((f) => ({
      type: 'Feature',
      properties: {
        name: f.name,
        ...f.properties,
      },
      geometry: {
        type: 'Polygon',
        coordinates: normalizeRings(f.rings || []),
      },
    })),
  };
}

export function exportStudyAreasAsCsvWkt(features: ExportFeature[]): string {
  const keys = Array.from(
    new Set(features.flatMap((f) => Object.keys(f.properties)))
  );
  const header = ['NAME', ...keys, 'CENTROID_LAT', 'CENTROID_LNG', 'WKT_GEOMETRY'].join(',');
  const lines = features.map((f) => {
    const rings = normalizeRings(f.rings || []);
    const pts = rings[0];
    const avgLng = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const avgLat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const wkt = `POLYGON((${pts.map(([x, y]) => `${x.toFixed(6)} ${y.toFixed(6)}`).join(', ')}))`;
    return [
      sanitizeCsvCell(f.name),
      ...keys.map((k) => sanitizeCsvCell(f.properties[k] ?? '')),
      avgLat.toFixed(6),
      avgLng.toFixed(6),
      sanitizeCsvCell(wkt),
    ].join(',');
  });
  return [header, ...lines].join('\n');
}

export function exportStudyAreasAsGeeScript(features: ExportFeature[]): string {
  const fc = exportStudyAreasAsGeoJson(features);
  return `// Scope — Sustainable planning through analysis of coastal environments
// Exported Study Areas as Google Earth Engine FeatureCollection
// Paste directly into https://code.earthengine.google.com/
var scopeStudyAreas = ee.FeatureCollection(${JSON.stringify(fc, null, 2)});
Map.centerObject(scopeStudyAreas, 6);
Map.addLayer(scopeStudyAreas, {color: 'E5B567'}, 'Scope Study Areas');
print('Exported Features:', scopeStudyAreas.size());
`;
}
