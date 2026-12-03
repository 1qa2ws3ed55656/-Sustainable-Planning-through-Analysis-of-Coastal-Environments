import type { AnalysisRun } from '../shared/types.ts';

/**
 * Encodes an AnalysisRun's suitability cells into a valid uncompressed 8-bit GeoTIFF (.tif)
 * with embedded EPSG:4326 ModelPixelScaleTag (33550), ModelTiepointTag (33922), and GeoKeyDirectoryTag (34735).
 * Pixel codes: 0 = NoData/Outside, 1 = Excluded, 2 = Low, 3 = Moderate, 4 = Highly Suitable.
 */
export function buildSuitabilityGeoTiff(run: AnalysisRun): Buffer {
  const cells = run.grid_cells;
  const width = 128;
  const height = 128;

  let minLng = 26.8;
  let maxLng = 35.5;
  let minLat = 24.1;
  let maxLat = 31.5;

  if (cells.length > 0) {
    minLng = Math.min(...cells.map((c) => c.bounds[0][1]));
    maxLng = Math.max(...cells.map((c) => c.bounds[1][1]));
    minLat = Math.min(...cells.map((c) => c.bounds[0][0]));
    maxLat = Math.max(...cells.map((c) => c.bounds[1][0]));
  }

  const pixelScaleX = (maxLng - minLng) / width || 0.01;
  const pixelScaleY = (maxLat - minLat) / height || 0.01;

  // Raster pixel buffer (row 0 = north/top)
  const pixels = Buffer.alloc(width * height, 0);
  for (const cell of cells) {
    const col = Math.min(width - 1, Math.max(0, Math.floor((cell.lng - minLng) / pixelScaleX)));
    const row = Math.min(height - 1, Math.max(0, Math.floor((maxLat - cell.lat) / pixelScaleY)));
    let code = 0;
    if (cell.suitability_class === 'excluded') code = 1;
    else if (cell.suitability_class === 'low_suitability') code = 2;
    else if (cell.suitability_class === 'moderately_suitable') code = 3;
    else if (cell.suitability_class === 'highly_suitable') code = 4;
    pixels[row * width + col] = code;
  }

  // Build little-endian TIFF with 12 IFD entries
  const numEntries = 12;
  const headerSize = 8;
  const ifdOffset = headerSize;
  const ifdSize = 2 + numEntries * 12 + 4;

  // Extra data block offsets after IFD
  const scaleOffset = ifdOffset + ifdSize; // 3 doubles = 24 bytes
  const tiepointOffset = scaleOffset + 24; // 6 doubles = 48 bytes
  const geoKeysOffset = tiepointOffset + 48; // 16 shorts = 32 bytes
  const pixelOffset = geoKeysOffset + 32;
  const totalSize = pixelOffset + pixels.length;

  const buf = Buffer.alloc(totalSize);

  // TIFF Header ('II', 42, ifdOffset)
  buf.write('II', 0, 'ascii');
  buf.writeUInt16LE(42, 2);
  buf.writeUInt32LE(ifdOffset, 4);

  // IFD Entry Count
  buf.writeUInt16LE(numEntries, ifdOffset);

  let pos = ifdOffset + 2;
  const writeEntry = (tag: number, type: number, count: number, valueOrOffset: number) => {
    buf.writeUInt16LE(tag, pos);
    buf.writeUInt16LE(type, pos + 2);
    buf.writeUInt32LE(count, pos + 4);
    buf.writeUInt32LE(valueOrOffset, pos + 8);
    pos += 12;
  };

  // Standard TIFF Tags (sorted ascending by tag ID per TIFF 6.0 spec)
  writeEntry(256, 4, 1, width); // ImageWidth
  writeEntry(257, 4, 1, height); // ImageLength
  writeEntry(258, 3, 1, 8); // BitsPerSample = 8
  writeEntry(259, 3, 1, 1); // Compression = None
  writeEntry(262, 3, 1, 1); // PhotometricInterpretation = MinIsBlack
  writeEntry(273, 4, 1, pixelOffset); // StripOffsets
  writeEntry(277, 3, 1, 1); // SamplesPerPixel = 1
  writeEntry(278, 4, 1, height); // RowsPerStrip
  writeEntry(279, 4, 1, pixels.length); // StripByteCounts
  // GeoTIFF Tags
  writeEntry(33550, 12, 3, scaleOffset); // ModelPixelScaleTag (DOUBLE x 3)
  writeEntry(33922, 12, 6, tiepointOffset); // ModelTiepointTag (DOUBLE x 6)
  writeEntry(34735, 3, 16, geoKeysOffset); // GeoKeyDirectoryTag (SHORT x 16)

  // Next IFD = 0
  buf.writeUInt32LE(0, pos);

  // ModelPixelScaleTag: [ScaleX, ScaleY, ScaleZ]
  buf.writeDoubleLE(pixelScaleX, scaleOffset);
  buf.writeDoubleLE(pixelScaleY, scaleOffset + 8);
  buf.writeDoubleLE(0.0, scaleOffset + 16);

  // ModelTiepointTag: [I, J, K, X, Y, Z]
  buf.writeDoubleLE(0.0, tiepointOffset);
  buf.writeDoubleLE(0.0, tiepointOffset + 8);
  buf.writeDoubleLE(0.0, tiepointOffset + 16);
  buf.writeDoubleLE(minLng, tiepointOffset + 24);
  buf.writeDoubleLE(maxLat, tiepointOffset + 32);
  buf.writeDoubleLE(0.0, tiepointOffset + 40);

  // GeoKeyDirectoryTag (EPSG:4326 Geographic WGS84)
  const geoKeys = [
    1, 1, 0, 3, // Header: Version 1, Revision 1.0, 3 keys
    1024, 0, 1, 2, // GTModelTypeGeoKey = ModelTypeGeographic (2)
    1025, 0, 1, 1, // GTRasterTypeGeoKey = RasterPixelIsArea (1)
    2048, 0, 1, 4326, // GeographicTypeGeoKey = GCS_WGS_84 (4326)
  ];
  geoKeys.forEach((v, idx) => buf.writeUInt16LE(v, geoKeysOffset + idx * 2));

  // Pixel raster payload
  pixels.copy(buf, pixelOffset);
  return buf;
}

/**
 * Converts an AnalysisRun's suitability grid into a standard GeoJSON FeatureCollection.
 */
export function buildSuitabilityGeoJSON(run: AnalysisRun): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: run.grid_cells.map((cell) => ({
      type: 'Feature',
      id: cell.id,
      properties: {
        cell_id: cell.id,
        site_id: cell.site_id,
        suitability_score: cell.score,
        suitability_class: cell.suitability_class,
        excluded_by: cell.excluded_by,
        area_km2: cell.area_km2,
        scenario: run.scenario_name_en,
        data_mode: run.data_mode,
        run_id: run.id,
      },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [cell.bounds[0][1], cell.bounds[0][0]],
            [cell.bounds[1][1], cell.bounds[0][0]],
            [cell.bounds[1][1], cell.bounds[1][0]],
            [cell.bounds[0][1], cell.bounds[1][0]],
            [cell.bounds[0][1], cell.bounds[0][0]],
          ],
        ],
      },
    })),
  };
}
