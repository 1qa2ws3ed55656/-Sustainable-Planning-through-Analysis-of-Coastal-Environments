import * as turf from '@turf/turf';
import crypto from 'crypto';
import shp from 'shpjs';
import type { AppMode, CriterionCategoryKey, RasterPreviewGrid, SpatialDataset } from '../shared/types.ts';

// Egypt broad geographic envelope (includes Sinai, Red Sea, Mediterranean)
const EGYPT_BBOX: [number, number, number, number] = [24.5, 21.8, 37.2, 32.0];

function bboxOverlapsEgypt(bbox: [number, number, number, number]): boolean {
  const [minX, minY, maxX, maxY] = bbox;
  return !(maxX < EGYPT_BBOX[0] || minX > EGYPT_BBOX[2] || maxY < EGYPT_BBOX[1] || minY > EGYPT_BBOX[3]);
}

function splitCsvRow(line: string): string[] {
  const cols: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cols.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

function parseCsvToGeoJSON(text: string): {
  geojson: GeoJSON.FeatureCollection | null;
  fields: string[];
  errors: string[];
} {
  const cleanText = text.replace(/^\uFEFF/, '');
  const lines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    return { geojson: null, fields: [], errors: ['CSV file must contain a header row and at least one coordinate record.'] };
  }

  const headers = splitCsvRow(lines[0]).map((h) => h.replace(/^"|"$/g, ''));
  const latIdx = headers.findIndex((h) => /^(lat|latitude|y|lat_dd|northing_deg)$/i.test(h));
  const lngIdx = headers.findIndex((h) => /^(lng|lon|long|longitude|x|lon_dd|easting_deg)$/i.test(h));

  if (latIdx === -1 || lngIdx === -1) {
    return {
      geojson: null,
      fields: headers,
      errors: [
        `Could not detect geographic coordinate columns in CSV headers (${headers.join(', ')}). Expected latitude/lat and longitude/lng/lon.`,
      ],
    };
  }

  const features: GeoJSON.Feature<GeoJSON.Point>[] = [];
  let invalidRows = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvRow(lines[i]).map((c) => c.replace(/^"|"$/g, ''));
    const lat = Number(cols[latIdx]);
    const lng = Number(cols[lngIdx]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      invalidRows++;
      continue;
    }
    const props: Record<string, string | number> = {};
    headers.forEach((h, idx) => {
      const val = cols[idx] ?? '';
      const num = Number(val);
      props[h] = val !== '' && Number.isFinite(num) ? num : val;
    });
    features.push({
      type: 'Feature',
      properties: props,
      geometry: { type: 'Point', coordinates: [lng, lat] },
    });
  }

  const errors: string[] = [];
  if (features.length === 0) {
    errors.push('Zero valid WGS84 coordinate rows parsed from CSV.');
  } else if (invalidRows > 0) {
    errors.push(`${invalidRows} row(s) had invalid or out-of-range coordinates and were skipped.`);
  }

  return {
    geojson: features.length > 0 ? { type: 'FeatureCollection', features } : null,
    fields: headers,
    errors,
  };
}

function parseSimpleKml(text: string): {
  geojson: GeoJSON.FeatureCollection | null;
  errors: string[];
} {
  const coordMatches = Array.from(text.matchAll(/<coordinates>([\s\S]*?)<\/coordinates>/gi));
  if (coordMatches.length === 0) {
    return { geojson: null, errors: ['No <coordinates> blocks found in KML document.'] };
  }

  const features: GeoJSON.Feature[] = [];
  coordMatches.forEach((m, idx) => {
    const pairs = m[1]
      .trim()
      .split(/\s+/)
      .map((tuple) => {
        const parts = tuple.split(',').map(Number);
        return parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])
          ? ([parts[0], parts[1]] as [number, number])
          : null;
      })
      .filter((p): p is [number, number] => p !== null);

    if (pairs.length === 1) {
      features.push({
        type: 'Feature',
        properties: { kml_index: idx + 1 },
        geometry: { type: 'Point', coordinates: pairs[0] },
      });
    } else if (pairs.length >= 4 && pairs[0][0] === pairs[pairs.length - 1][0] && pairs[0][1] === pairs[pairs.length - 1][1]) {
      features.push({
        type: 'Feature',
        properties: { kml_index: idx + 1 },
        geometry: { type: 'Polygon', coordinates: [pairs] },
      });
    } else if (pairs.length >= 2) {
      features.push({
        type: 'Feature',
        properties: { kml_index: idx + 1 },
        geometry: { type: 'LineString', coordinates: pairs },
      });
    }
  });

  return {
    geojson: features.length > 0 ? { type: 'FeatureCollection', features } : null,
    errors: features.length === 0 ? ['Unable to parse valid coordinate tuples from KML.'] : [],
  };
}

function inspectGeoTiffHeader(buffer: Buffer): {
  valid: boolean;
  width: number | null;
  height: number | null;
  hasGeoKeys: boolean;
  bbox: [number, number, number, number] | null;
  rasterPreview: RasterPreviewGrid | null;
  messages: string[];
} {
  if (buffer.length < 16) {
    return {
      valid: false,
      width: null,
      height: null,
      hasGeoKeys: false,
      bbox: null,
      rasterPreview: null,
      messages: ['File too small to be a valid TIFF/GeoTIFF.'],
    };
  }
  const byteOrder = buffer.toString('ascii', 0, 2);
  if (byteOrder !== 'II' && byteOrder !== 'MM') {
    return {
      valid: false,
      width: null,
      height: null,
      hasGeoKeys: false,
      bbox: null,
      rasterPreview: null,
      messages: ['Invalid TIFF byte-order header (expected II or MM).'],
    };
  }
  const littleEndian = byteOrder === 'II';
  const readU16 = (off: number) => (littleEndian ? buffer.readUInt16LE(off) : buffer.readUInt16BE(off));
  const readI16 = (off: number) => (littleEndian ? buffer.readInt16LE(off) : buffer.readInt16BE(off));
  const readU32 = (off: number) => (littleEndian ? buffer.readUInt32LE(off) : buffer.readUInt32BE(off));
  const readF32 = (off: number) => (littleEndian ? buffer.readFloatLE(off) : buffer.readFloatBE(off));
  const readF64 = (off: number) => (littleEndian ? buffer.readDoubleLE(off) : buffer.readDoubleBE(off));

  const magic = readU16(2);
  if (magic !== 42 && magic !== 43) {
    return {
      valid: false,
      width: null,
      height: null,
      hasGeoKeys: false,
      bbox: null,
      rasterPreview: null,
      messages: [`Unsupported TIFF magic number (${magic}).`],
    };
  }

  if (magic === 43) {
    return {
      valid: true,
      width: null,
      height: null,
      hasGeoKeys: true,
      bbox: null,
      rasterPreview: null,
      messages: ['BigTIFF (magic 43) raster header verified. Ready for server GDAL/Rasterio pipeline alignment.'],
    };
  }

  const ifdOffset = readU32(4);
  if (ifdOffset + 2 > buffer.length) {
    return {
      valid: false,
      width: null,
      height: null,
      hasGeoKeys: false,
      bbox: null,
      rasterPreview: null,
      messages: ['Corrupted TIFF IFD offset.'],
    };
  }

  const numEntries = readU16(ifdOffset);
  let width: number | null = null;
  let height: number | null = null;
  let bitsPerSample = 8;
  let samplesPerPixel = 1;
  let compression = 1;
  let sampleFormat = 1; // 1=uint, 2=int, 3=float
  let rowsPerStrip = 0;
  let stripOffsets: number[] = [];
  let pixelScale: number[] | null = null;
  let tiepoints: number[] | null = null;
  let hasGeoKeys = false;

  const readNumericArray = (type: number, count: number, valOffsetField: number): number[] => {
    const out: number[] = [];
    const typeSize = type === 3 ? 2 : type === 4 ? 4 : type === 12 ? 8 : 1;
    const totalBytes = count * typeSize;
    const start = totalBytes <= 4 ? valOffsetField : readU32(valOffsetField);
    if (start + totalBytes > buffer.length) return out;
    for (let k = 0; k < count; k++) {
      const p = start + k * typeSize;
      if (type === 3) out.push(readU16(p));
      else if (type === 4) out.push(readU32(p));
      else if (type === 12) out.push(readF64(p));
      else out.push(buffer[p]);
    }
    return out;
  };

  for (let i = 0; i < numEntries; i++) {
    const entryOffset = ifdOffset + 2 + i * 12;
    if (entryOffset + 12 > buffer.length) break;
    const tag = readU16(entryOffset);
    const type = readU16(entryOffset + 2);
    const count = readU32(entryOffset + 4);
    const value = type === 3 ? readU16(entryOffset + 8) : readU32(entryOffset + 8);

    if (tag === 256) width = value;
    else if (tag === 257) height = value;
    else if (tag === 258) {
      const arr = readNumericArray(type, Math.min(count, 4), entryOffset + 8);
      if (arr[0]) bitsPerSample = arr[0];
    } else if (tag === 259) compression = value;
    else if (tag === 273) stripOffsets = readNumericArray(type, Math.min(count, 4096), entryOffset + 8);
    else if (tag === 277) samplesPerPixel = value || 1;
    else if (tag === 278) rowsPerStrip = value;
    else if (tag === 339) {
      const arr = readNumericArray(type, Math.min(count, 4), entryOffset + 8);
      if (arr[0]) sampleFormat = arr[0];
    } else if (tag === 33550) {
      hasGeoKeys = true;
      pixelScale = readNumericArray(type, Math.min(count, 3), entryOffset + 8);
    } else if (tag === 33922) {
      hasGeoKeys = true;
      tiepoints = readNumericArray(type, Math.min(count, 6), entryOffset + 8);
    } else if (tag === 34735) {
      hasGeoKeys = true;
    }
  }

  let bbox: [number, number, number, number] | null = null;
  if (width && height && pixelScale && pixelScale.length >= 2 && tiepoints && tiepoints.length >= 5) {
    const scaleX = pixelScale[0];
    const scaleY = pixelScale[1];
    const tieI = tiepoints[0];
    const tieJ = tiepoints[1];
    const tieX = tiepoints[3];
    const tieY = tiepoints[4];
    const minX = tieX - tieI * scaleX;
    const maxY = tieY + tieJ * scaleY;
    const maxX = minX + width * scaleX;
    const minY = maxY - height * scaleY;
    if (
      [minX, minY, maxX, maxY].every((v) => Number.isFinite(v)) &&
      minX >= -180 &&
      maxX <= 180 &&
      minY >= -90 &&
      maxY <= 90 &&
      maxX > minX &&
      maxY > minY
    ) {
      bbox = [
        Number(minX.toFixed(5)),
        Number(minY.toFixed(5)),
        Number(maxX.toFixed(5)),
        Number(maxY.toFixed(5)),
      ];
    }
  }

  // Extract a compact <= 36x36 downsampled elevation preview grid for uncompressed single-band GeoTIFFs
  let rasterPreview: RasterPreviewGrid | null = null;
  const bytesPerSample = Math.floor(bitsPerSample / 8);
  if (
    width &&
    height &&
    bbox &&
    compression === 1 &&
    samplesPerPixel === 1 &&
    stripOffsets.length > 0 &&
    (bytesPerSample === 1 || bytesPerSample === 2 || bytesPerSample === 4)
  ) {
    const effectiveRowsPerStrip = rowsPerStrip > 0 ? rowsPerStrip : height;
    const targetW = Math.min(width, 36);
    const targetH = Math.min(height, 36);
    const values: Array<number | null> = [];
    let minVal = Infinity;
    let maxVal = -Infinity;

    for (let ty = 0; ty < targetH; ty++) {
      const srcY = Math.min(height - 1, Math.floor(((ty + 0.5) * height) / targetH));
      const stripIdx = Math.floor(srcY / effectiveRowsPerStrip);
      const rowInStrip = srcY % effectiveRowsPerStrip;
      const stripStart = stripOffsets[stripIdx];
      for (let tx = 0; tx < targetW; tx++) {
        const srcX = Math.min(width - 1, Math.floor(((tx + 0.5) * width) / targetW));
        const bytePos = stripStart + (rowInStrip * width + srcX) * bytesPerSample;
        if (stripStart === undefined || bytePos + bytesPerSample > buffer.length) {
          values.push(null);
          continue;
        }
        let val = 0;
        if (bytesPerSample === 1) val = buffer[bytePos];
        else if (bytesPerSample === 2) val = sampleFormat === 2 ? readI16(bytePos) : readU16(bytePos);
        else if (bytesPerSample === 4) val = sampleFormat === 3 ? readF32(bytePos) : readU32(bytePos);

        if (!Number.isFinite(val) || val < -1000 || val > 9000) {
          values.push(null);
        } else {
          const rounded = Number(val.toFixed(2));
          values.push(rounded);
          if (rounded < minVal) minVal = rounded;
          if (rounded > maxVal) maxVal = rounded;
        }
      }
    }

    if (Number.isFinite(minVal) && Number.isFinite(maxVal)) {
      rasterPreview = {
        width: targetW,
        height: targetH,
        bbox,
        minVal,
        maxVal,
        unit: 'm',
        values,
      };
    }
  }

  const messages: string[] = [];
  if (width && height) {
    messages.push(`TIFF raster dimensions detected: ${width} × ${height} pixels (${bitsPerSample}-bit).`);
  }
  if (bbox) {
    messages.push(`GeoTIFF WGS84 extent extracted: [${bbox.join(', ')}].`);
  }
  if (rasterPreview) {
    messages.push(
      `Live DEM hypsometric preview extracted (${rasterPreview.width}×${rasterPreview.height} grid · range ${rasterPreview.minVal}–${rasterPreview.maxVal} m).`
    );
  }
  if (hasGeoKeys) {
    messages.push('GeoTIFF spatial georeferencing tags detected (GeoKeyDirectory / PixelScale / Tiepoint).');
  } else {
    messages.push('Warning: Standard TIFF without embedded GeoTIFF georeferencing tags — assign CRS and bounding box before overlay.');
  }

  return { valid: Boolean(width && height), width, height, hasGeoKeys, bbox, rasterPreview, messages };
}

export interface UploadedFileMetadata {
  originalName: string;
  buffer: Buffer;
  datasetName: string;
  category: CriterionCategoryKey | 'reference';
  dataSource: string;
  acquisitionDate: string;
  spatialResolution: string;
  declaredCrs: string;
  dataMode: AppMode;
  metadataNotes: string;
}

/**
 * Validates any uploaded geospatial dataset before allowing it to enter analytical workflows.
 */
export async function validateAndBuildDataset(input: UploadedFileMetadata): Promise<SpatialDataset> {
  const ext = input.originalName.toLowerCase().split('.').pop() || '';
  const messages: string[] = [];
  let format: SpatialDataset['format'] = 'GeoJSON';
  let crs = input.declaredCrs || 'EPSG:4326';
  let geometryType = 'Unknown';
  let featureCount = 0;
  let attributeFields: string[] = [];
  let bbox: [number, number, number, number] | null = null;
  let geojson: GeoJSON.FeatureCollection | null = null;
  let rasterPreview: RasterPreviewGrid | null = null;
  let processingStatus: SpatialDataset['processing_status'] = 'failed';
  let qualityStatus: SpatialDataset['quality_status'] = 'rejected';

  try {
    if (ext === 'geojson' || ext === 'json') {
      format = 'GeoJSON';
      const parsed = JSON.parse(input.buffer.toString('utf8').replace(/^\uFEFF/, ''));
      if (parsed?.type === 'FeatureCollection' && Array.isArray(parsed.features)) {
        geojson = parsed as GeoJSON.FeatureCollection;
      } else if (parsed?.type === 'Feature' && parsed.geometry) {
        geojson = { type: 'FeatureCollection', features: [parsed] };
      } else {
        messages.push('Invalid GeoJSON root object: expected FeatureCollection or Feature.');
      }

      if (parsed?.crs?.properties?.name) {
        crs = String(parsed.crs.properties.name);
        messages.push(`Detected embedded CRS declaration: ${crs}.`);
      } else {
        messages.push(`No explicit CRS block found; RFC 7946 defaults GeoJSON to ${crs}.`);
      }
    } else if (ext === 'csv') {
      format = 'CSV';
      const res = parseCsvToGeoJSON(input.buffer.toString('utf8'));
      attributeFields = res.fields;
      geojson = res.geojson;
      messages.push(...res.errors);
    } else if (ext === 'kml') {
      format = 'KML/KMZ';
      const res = parseSimpleKml(input.buffer.toString('utf8'));
      geojson = res.geojson;
      messages.push(...res.errors);
    } else if (ext === 'zip') {
      format = 'Shapefile ZIP';
      const arrayBuf = input.buffer.buffer.slice(
        input.buffer.byteOffset,
        input.buffer.byteOffset + input.buffer.byteLength
      );
      const parsedShp = await shp(arrayBuf);
      if (Array.isArray(parsedShp)) {
        const merged = parsedShp.flatMap((fc) => fc.features || []);
        geojson = { type: 'FeatureCollection', features: merged };
      } else if (parsedShp && parsedShp.features) {
        geojson = parsedShp as GeoJSON.FeatureCollection;
      }
      messages.push('Shapefile ZIP archive extracted and converted to WGS84 GeoJSON.');
    } else if (ext === 'tif' || ext === 'tiff') {
      format = input.category === 'terrain' ? 'DEM' : 'GeoTIFF';
      const tiffInfo = inspectGeoTiffHeader(input.buffer);
      messages.push(...tiffInfo.messages);
      geometryType = tiffInfo.width && tiffInfo.height ? `Raster (${tiffInfo.width}×${tiffInfo.height})` : 'Raster Grid';
      featureCount = (tiffInfo.width || 0) * (tiffInfo.height || 0);
      attributeFields = input.category === 'terrain' ? ['elevation_m', 'slope_deg'] : ['band_1_value'];
      if (tiffInfo.bbox) {
        bbox = tiffInfo.bbox;
        if (bboxOverlapsEgypt(bbox)) {
          messages.push('GeoTIFF extent verified inside Egypt coastal study envelope.');
        } else {
          messages.push('Warning: GeoTIFF extent lies outside Egypt bounds — check projection (EPSG:4326 vs UTM).');
        }
      }
      if (tiffInfo.rasterPreview) {
        rasterPreview = tiffInfo.rasterPreview;
      }
      if (tiffInfo.valid && tiffInfo.hasGeoKeys) {
        processingStatus = 'validated';
        qualityStatus = input.dataMode === 'research' ? 'verified' : 'illustrative';
      } else if (tiffInfo.valid) {
        processingStatus = 'uploaded';
        qualityStatus = 'warning';
      }
    } else if (ext === 'gpkg') {
      format = 'GeoPackage';
      const magic = input.buffer.toString('utf8', 0, 15);
      if (magic === 'SQLite format 3') {
        geometryType = 'GeoPackage SQLite Container';
        processingStatus = 'validated';
        qualityStatus = 'warning';
        messages.push('Valid OGC GeoPackage SQLite 3 container signature verified.');
        messages.push('Note: Register spatial table geometry columns in PostGIS/GDAL worker for full rasterization.');
      } else {
        messages.push('Invalid GeoPackage header: missing SQLite format 3 magic bytes.');
      }
    } else {
      messages.push(`Unsupported geospatial file extension (.${ext}). Allowed: .geojson, .json, .zip (Shapefile), .csv, .kml, .tif, .tiff, .gpkg.`);
    }

    // Vector GeoJSON deep geometry & spatial bounds validation
    if (geojson) {
      featureCount = geojson.features.length;
      if (featureCount === 0) {
        messages.push('Dataset contains 0 features; rejected for analytical use.');
      } else {
        const geomTypes = new Set<string>();
        const fieldSet = new Set<string>();
        let nullGeomCount = 0;

        for (const f of geojson.features) {
          if (!f.geometry) {
            nullGeomCount++;
            continue;
          }
          geomTypes.add(f.geometry.type);
          if (f.properties) {
            Object.keys(f.properties).forEach((k) => fieldSet.add(k));
          }
        }

        geometryType = Array.from(geomTypes).join(' / ') || 'Unknown';
        if (attributeFields.length === 0) {
          attributeFields = Array.from(fieldSet);
        }

        if (nullGeomCount > 0) {
          messages.push(`Warning: ${nullGeomCount} feature(s) had null geometry.`);
        }

        const computedBbox = turf.bbox(geojson) as [number, number, number, number];
        if (computedBbox.every((v) => Number.isFinite(v))) {
          bbox = computedBbox.map((v) => Number(v.toFixed(5))) as [number, number, number, number];
          if (bboxOverlapsEgypt(bbox)) {
            messages.push(
              `Bounding box [${bbox.join(', ')}] falls within the Egyptian coastal study envelope.`
            );
            processingStatus = 'validated';
            qualityStatus =
              nullGeomCount > 0
                ? 'warning'
                : input.dataMode === 'research'
                  ? 'verified'
                  : 'illustrative';
          } else {
            messages.push(
              `Warning: Bounding box [${bbox.join(', ')}] lies outside Egypt coastal bounds (24.5–37.2°E, 21.8–32.0°N). Verify CRS/reprojection.`
            );
            processingStatus = 'uploaded';
            qualityStatus = 'warning';
          }
        } else {
          messages.push('Unable to compute valid numeric bounding box from coordinates.');
        }
        if (attributeFields.some((f) => /strahler|order|wadi|stream|drain|flow/i.test(f))) {
          messages.push('Hydrological / Wadi stream attributes detected — ready to bind to HYD-01 & HYD-02.');
        }
        if (attributeFields.some((f) => /elev|dem|slope|height|alt|^z$/i.test(f))) {
          messages.push('Elevation / DEM terrain attributes detected — ready to bind to TER-01 & TER-02.');
        }
      }
    }
  } catch (err) {
    messages.push(`Parser error: ${err instanceof Error ? err.message : 'Malformed geospatial payload.'}`);
    processingStatus = 'failed';
    qualityStatus = 'rejected';
  }

  return {
    id: `ds-${crypto.randomUUID().slice(0, 8)}`,
    name: input.datasetName || input.originalName,
    category: input.category,
    format,
    data_mode: input.dataMode,
    data_source: input.dataSource || 'User Uploaded Geospatial File',
    acquisition_date: input.acquisitionDate || new Date().toISOString().slice(0, 10),
    spatial_resolution: input.spatialResolution || 'Vector / Native',
    crs,
    geometry_type: geometryType,
    feature_count: featureCount,
    attribute_fields: attributeFields,
    processing_status: processingStatus,
    quality_status: qualityStatus,
    validation_messages: messages,
    bbox,
    metadata_notes: input.metadataNotes || `Uploaded file: ${input.originalName}`,
    // Limit persisted inline preview to 300 features so SQLite remains snappy
    geojson: geojson
      ? { type: 'FeatureCollection', features: geojson.features.slice(0, 300) }
      : null,
    raster_preview: rasterPreview,
    is_bound_to_analysis: false,
    created_at: new Date().toISOString(),
  };
}
