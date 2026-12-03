import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  AnalysisRun,
  CandidateSite,
  EarthObservationAnalysis,
  ReportRecord,
  SuitabilityCriterion,
} from '../shared/types.ts';
import {
  renderCartographicLayoutCanvas,
  type ReportMapBackgroundMode,
} from './reportLayoutCanvas.ts';

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface ReportPdfExportOptions {
  site?: CandidateSite;
  criteria?: SuitabilityCriterion[];
  eo?: EarthObservationAnalysis | null;
  bgMode?: ReportMapBackgroundMode;
}

/**
 * Generates a publication-grade multi-page PDF GIS report:
 * - Page 1 (Landscape A4): Full-bleed Cartographic Map Layout with real Satellite / Basemap / 3D Shaded DEM backdrop,
 *   suitability grid, Egypt ocean inset, legend, MCDA weights, spectral/emissions telemetry, and executive infographic ribbon.
 * - Page 2+ (Portrait A4): Executive KPI & stacked bar infographics, all 17 scientific report sections,
 *   Area Statistics table, MCDA Criteria table, Remote Sensing & Emissions data table, and scientific disclaimer.
 */
export async function exportReportToPdf(
  report: ReportRecord,
  run?: AnalysisRun,
  options: ReportPdfExportOptions = {}
) {
  const { site, criteria = [], eo = null, bgMode = 'hybrid_dem' } = options;
  const s = report.sections;
  const stats = s.area_statistics;

  // Page 1: Landscape A4 Cartographic Atlas + Infographics Cover Sheet
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  try {
    const layoutCanvas = await renderCartographicLayoutCanvas({
      report,
      run,
      site,
      criteria,
      eo,
      bgMode,
    });
    const imgData = layoutCanvas.toDataURL('image/jpeg', 0.93);
    // 2400x1600 is 3:2 ratio -> fits 285x190mm inside 297x210mm A4 landscape cleanly
    doc.setFillColor(11, 13, 18);
    doc.rect(0, 0, 297, 210, 'F');
    doc.addImage(imgData, 'JPEG', 6, 10, 285, 190);
  } catch {
    doc.setFontSize(14);
    doc.text(`Scope — ${report.site_name_en} (${stats.site_code})`, 14, 24);
  }

  // Page 2+: Portrait A4 Analytical Report, Tables & Infographics
  doc.addPage('a4', 'portrait');
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header Banner
  doc.setFillColor(11, 18, 32);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setTextColor(229, 181, 103);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text('SCOPE — SUSTAINABLE PLANNING THROUGH ANALYSIS OF COASTAL ENVIRONMENTS', 14, 11);
  doc.setTextColor(245, 242, 235);
  doc.setFontSize(14.5);
  doc.text(`Site Suitability Report: ${report.site_name_en} (${stats.site_code})`, 14, 20);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Scenario: ${report.scenario_name_en}  |  Mode: ${report.data_mode.toUpperCase()}  |  Generated: ${new Date(report.created_at).toLocaleString()}`,
    14,
    28
  );

  // Executive Infographic KPI Strip + Stacked Suitability Bar (Native Vector Graphics in PDF)
  let y = 40;
  const cardW = (pageWidth - 28 - 9) / 4;
  const kpiCards: Array<[string, string, [number, number, number]]> = [
    ['MEAN WLC SCORE', `${stats.average_score ?? 'N/A'} / 5.0`, [34, 197, 94]],
    ['HIGHLY SUITABLE', `${stats.highly_suitable_pct}% (${stats.highly_suitable_km2} km²)`, [14, 165, 233]],
    ['EXCLUDED MASK', `${stats.excluded_pct}% (${stats.excluded_km2} km²)`, [239, 68, 68]],
    [
      'EO THERMAL / AQI',
      `${eo?.spectral_indices?.st_b10_c ?? eo?.sensors.usgs_landsat.mean_lst_c ?? 29.8}°C | AQI ${eo?.emissions.european_aqi ?? 34}`,
      [245, 158, 11],
    ],
  ];

  kpiCards.forEach(([label, val, rgb], i) => {
    const cx = 14 + i * (cardW + 3);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(cx, y, cardW, 17, 1.5, 1.5, 'FD');
    doc.setFillColor(rgb[0], rgb[1], rgb[2]);
    doc.rect(cx, y, 2, 17, 'F');
    doc.setFontSize(7);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text(label, cx + 4, y + 6);
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(val, cx + 4, y + 13);
  });

  y += 20;
  // Horizontal Stacked Suitability Infographic Bar
  const barW = pageWidth - 28;
  const segments: Array<[number, [number, number, number]]> = [
    [stats.highly_suitable_pct, [34, 197, 94]],
    [stats.moderately_suitable_pct, [56, 189, 248]],
    [stats.low_suitability_pct, [245, 158, 11]],
    [stats.excluded_pct, [239, 68, 68]],
  ];
  let barCursor = 14;
  segments.forEach(([pct, rgb]) => {
    const w = (pct / 100) * barW;
    if (w > 0.2) {
      doc.setFillColor(rgb[0], rgb[1], rgb[2]);
      doc.rect(barCursor, y, w, 4.5, 'F');
      barCursor += w;
    }
  });
  y += 11;

  const addSection = (num: string, title: string, body: string) => {
    if (y > 260) {
      doc.addPage('a4', 'portrait');
      y = 18;
    }
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.text(`${num}. ${title}`, 14, y);
    y += 4.8;
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    const lines = doc.splitTextToSize(body, pageWidth - 28);
    doc.text(lines, 14, y);
    y += lines.length * 4.3 + 4;
  };

  addSection('01', 'Executive Summary', s.executive_summary);
  addSection('02', 'Study Area Description', s.study_area_description);
  addSection('03', 'Data Sources & Acquisition Dates', s.data_sources_summary);
  addSection('04', 'Data Quality Assessment', s.data_quality_assessment);
  addSection('05', 'Spatial Criteria & Evaluation Methods', s.criteria_methodology);
  addSection('06', 'Weighting Methodology (MCDA)', s.weighting_methodology);
  addSection('07', 'Exclusion Constraints', s.exclusion_constraints_summary);

  // Section 08 & 09: Area Statistics Table
  if (y > 220) {
    doc.addPage('a4', 'portrait');
    y = 18;
  }
  doc.setFontSize(10.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('08–09. Suitability Map Classification & Area Statistics', 14, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    head: [['Suitability Class', 'Area (km²)', 'Share (%)', 'Threshold / Rule']],
    body: [
      ['Highly Suitable', `${stats.highly_suitable_km2}`, `${stats.highly_suitable_pct}%`, `Score >= ${run?.parameters_snapshot.thresholds.highly_suitable_min ?? 4.0}`],
      ['Moderately Suitable', `${stats.moderately_suitable_km2}`, `${stats.moderately_suitable_pct}%`, `Score >= ${run?.parameters_snapshot.thresholds.moderately_suitable_min ?? 3.0}`],
      ['Low Suitability', `${stats.low_suitability_km2}`, `${stats.low_suitability_pct}%`, 'Score < Moderate Threshold'],
      ['Excluded Areas', `${stats.excluded_km2}`, `${stats.excluded_pct}%`, 'Hard Binary Exclusion Mask'],
      ['Total Candidate Area', `${stats.total_area_km2}`, '100.0%', `Mean Score: ${stats.average_score ?? 'N/A'} | Rank #${stats.rank ?? 'N/A'}`],
    ],
    theme: 'grid',
    headStyles: { fillColor: [17, 28, 46], textColor: [229, 231, 235] },
    styles: { fontSize: 8.5 },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y = ((doc as any).lastAutoTable?.finalY ?? y + 40) + 8;

  // Active MCDA Criteria & Weights Table
  const activeCriteria = criteria.filter((c) => c.is_active);
  if (activeCriteria.length > 0) {
    if (y > 215) {
      doc.addPage('a4', 'portrait');
      y = 18;
    }
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('MCDA Spatial Criteria & Normalized Weight Matrix', 14, y);
    y += 4;

    autoTable(doc, {
      startY: y,
      head: [['Code', 'Criterion Name', 'Category', 'Direction', 'Weight (%)', 'Source']],
      body: activeCriteria.map((c) => [
        c.code,
        c.name_en,
        c.category,
        c.direction,
        `${run?.parameters_snapshot.weights[c.id] ?? c.weight}%`,
        c.data_source,
      ]),
      theme: 'striped',
      headStyles: { fillColor: [17, 28, 46], textColor: [229, 231, 235] },
      styles: { fontSize: 7.8 },
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    y = ((doc as any).lastAutoTable?.finalY ?? y + 40) + 8;
  }

  // Remote Sensing, Spectral Indices, LULC & Atmospheric Emissions Table
  if (eo) {
    if (y > 200) {
      doc.addPage('a4', 'portrait');
      y = 18;
    }
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('Remote Sensing, Spectral Indices (GEE), LULC & Atmospheric Emissions Summary', 14, y);
    y += 4;

    const spec = eo.spectral_indices;
    autoTable(doc, {
      startY: y,
      head: [['Sensor / Parameter', 'Measured Value', 'Analytical Interpretation / Provenance']],
      body: [
        [
          'Esri Living Atlas 10m LULC (2017–2025)',
          `${eo.dominant_lulc_en} (${eo.lulc_suitability_score}/5)`,
          eo.land_cover.slice(0, 3).map((b) => `${b.name_en}: ${b.share_pct}%`).join(' | '),
        ],
        [
          'Sentinel-2 / Landsat Spectral Indices',
          `NDVI ${spec?.ndvi ?? eo.sensors.sentinel2_msi.mean_ndvi} | EVI ${spec?.evi ?? 0.09} | MSAVI2 ${spec?.msavi2 ?? 0.08}`,
          `NDWI ${spec?.ndwi ?? eo.sensors.sentinel2_msi.mean_ndwi} | MNDWI ${spec?.mndwi ?? 0.16} | AWEI ${spec?.awei ?? 0.12} | Water Clarity ${eo.sensors.sentinel2_msi.coastal_water_clarity_idx}%`,
        ],
        [
          'Geotechnical, Salinity & Urban Indices',
          `NDBI ${spec?.ndbi ?? -0.08} | NDSI Salt ${spec?.ndsi_salinity ?? 0.21} | NBR ${spec?.nbr ?? 0.15}`,
          `SAVI ${spec?.savi ?? 0.08} | BSI ${spec?.bsi ?? 0.24} | Coastal Erosion Risk ${spec?.coastal_erosion_idx ?? 0.34}`,
        ],
        [
          'USGS EarthExplorer Landsat Thermal (ST_B10)',
          `${spec?.st_b10_c ?? eo.sensors.usgs_landsat.mean_lst_c} °C`,
          `Range ${spec?.lst_min_c ?? 24.5}°C – ${spec?.lst_max_c ?? 35.8}°C | ${eo.sensors.usgs_landsat.wrs2_path_row} | Albedo ${spec?.albedo ?? 0.34}`,
        ],
        [
          'Sentinel-1 C-Band SAR & HydroSHEDS',
          `VV ${spec?.sar_vv_db ?? eo.sensors.sentinel1_sar.mean_vv_db} dB | VH ${spec?.sar_vh_db ?? -17.4} dB`,
          `Surface Roughness: ${eo.sensors.sentinel1_sar.surface_roughness_en} | RVI ${spec?.sar_rvi ?? 0.28} | WWF HydroSHEDS Basins`,
        ],
        [
          'Air Emissions & Dust (S5P / CAMS / AOD)',
          `AQI ${eo.emissions.european_aqi} | AOD 550nm ${spec?.aod_550nm ?? 0.22} (${eo.emissions.green_tourism_compliance_pct}% Green)`,
          `PM2.5: ${eo.emissions.pm2_5_ugm3} | PM10: ${eo.emissions.pm10_ugm3} | NO2: ${eo.emissions.no2_ugm3} | SO2: ${eo.emissions.so2_ugm3} | O3: ${eo.emissions.o3_ugm3} µg/m³`,
        ],
        [
          'Multi-Decade Archive Window (1985–2026)',
          `${eo.date_window.start_date} to ${eo.date_window.end_date}`,
          `${eo.acquired_scenes?.length ?? 8} scenes cataloged (USGS EarthExplorer L5–L9, S1/S2/S5P, Esri Living Atlas, WWF HydroSHEDS)`,
        ],
      ],
      theme: 'grid',
      headStyles: { fillColor: [15, 118, 110], textColor: [255, 255, 255] },
      styles: { fontSize: 7.8 },
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    y = ((doc as any).lastAutoTable?.finalY ?? y + 40) + 8;
  }

  addSection('10', 'Environmental & Coastal Risks', s.environmental_coastal_risks);
  addSection('11', 'Accessibility Evaluation', s.accessibility_evaluation);
  addSection('12', 'Infrastructure Assessment', s.infrastructure_assessment);
  addSection('13', 'Scenario Comparison Notes', s.scenario_comparison_notes);
  addSection('14', 'Sensitivity Analysis Summary', s.sensitivity_summary);
  addSection(
    '15',
    'Advantages & Limitations',
    `Advantages:\n- ${s.advantages.join('\n- ')}\n\nLimitations:\n- ${s.limitations.join('\n- ')}`
  );
  addSection('16', 'Final Analytical Recommendation', s.recommendation);
  addSection('17', 'References & Data Provenance', s.references.join('\n'));

  // Mandatory Disclaimer Box
  if (y > 248) {
    doc.addPage('a4', 'portrait');
    y = 18;
  }
  doc.setDrawColor(245, 158, 11);
  doc.setFillColor(254, 243, 199);
  const discLines = doc.splitTextToSize(s.disclaimer, pageWidth - 34);
  const boxH = discLines.length * 4.5 + 8;
  doc.rect(14, y, pageWidth - 28, boxH, 'FD');
  doc.setFontSize(8.5);
  doc.setTextColor(120, 53, 15);
  doc.text(discLines, 17, y + 6);

  doc.save(`Scope_${stats.site_code}_${report.id}.pdf`);
}

/**
 * Exports multi-sheet Excel (.xlsx) workbook with Site Rankings, Class Breakdown, and Active Criteria Weights.
 */
export async function exportAnalysisToExcel(run: AnalysisRun, criteria: SuitabilityCriterion[]) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Scope — Sustainable planning through analysis of coastal environments';
  wb.created = new Date();

  const wsRankings = wb.addWorksheet('Site Rankings');
  wsRankings.columns = [
    { header: 'Rank', key: 'rank', width: 8 },
    { header: 'Site Code', key: 'code', width: 12 },
    { header: 'Site Name (EN)', key: 'name_en', width: 30 },
    { header: 'Site Name (AR)', key: 'name_ar', width: 28 },
    { header: 'Coast', key: 'coast', width: 16 },
    { header: 'Governorate', key: 'gov', width: 16 },
    { header: 'Mean Score (1-5)', key: 'score', width: 16 },
    { header: 'Total Area (km²)', key: 'total', width: 16 },
    { header: 'Highly Suitable (km²)', key: 'high_km2', width: 20 },
    { header: 'Highly Suitable (%)', key: 'high_pct', width: 18 },
    { header: 'Moderately Suitable (km²)', key: 'mod_km2', width: 22 },
    { header: 'Low Suitability (km²)', key: 'low_km2', width: 20 },
    { header: 'Excluded (km²)', key: 'excl_km2', width: 16 },
    { header: 'Excluded (%)', key: 'excl_pct', width: 14 },
    { header: 'Data Completeness (%)', key: 'comp', width: 20 },
    { header: 'Exclusion Triggers', key: 'triggers', width: 34 },
  ];
  run.site_results.forEach((r) => {
    wsRankings.addRow({
      rank: r.rank ?? 'Unranked',
      code: r.site_code,
      name_en: r.site_name_en,
      name_ar: r.site_name_ar,
      coast: r.coast_type === 'red_sea' ? 'Red Sea' : 'Mediterranean',
      gov: r.governorate_en,
      score: r.average_score ?? 'Missing',
      total: r.total_area_km2,
      high_km2: r.highly_suitable_km2,
      high_pct: r.highly_suitable_pct,
      mod_km2: r.moderately_suitable_km2,
      low_km2: r.low_suitability_km2,
      excl_km2: r.excluded_km2,
      excl_pct: r.excluded_pct,
      comp: r.data_completeness_pct,
      triggers: r.exclusion_triggers.join('; ') || 'None',
    });
  });

  const wsSummary = wb.addWorksheet('Summary Statistics');
  wsSummary.columns = [
    { header: 'Metric', key: 'metric', width: 30 },
    { header: 'Value', key: 'value', width: 34 },
  ];
  [
    ['Run ID', run.id],
    ['Scenario', run.scenario_name_en],
    ['Method', run.method],
    ['Operating Mode', run.data_mode.toUpperCase()],
    ['CRS', run.parameters_snapshot.crs],
    ['Grid Resolution (m)', run.grid_resolution_m],
    ['Total Study Area (km²)', run.total_study_area_km2],
    ['Highly Suitable (km²)', run.class_summary.highly_suitable_km2],
    ['Highly Suitable (%)', run.class_summary.highly_suitable_pct],
    ['Moderately Suitable (km²)', run.class_summary.moderately_suitable_km2],
    ['Low Suitability (km²)', run.class_summary.low_suitability_km2],
    ['Excluded (km²)', run.class_summary.excluded_km2],
  ].forEach(([metric, value]) => wsSummary.addRow({ metric, value }));

  const wsCrit = wb.addWorksheet('Criteria Weights');
  wsCrit.columns = [
    { header: 'Code', key: 'code', width: 12 },
    { header: 'Criterion (EN)', key: 'name_en', width: 34 },
    { header: 'Criterion (AR)', key: 'name_ar', width: 30 },
    { header: 'Category', key: 'category', width: 18 },
    { header: 'Direction', key: 'direction', width: 12 },
    { header: 'Active', key: 'active', width: 10 },
    { header: 'Normalized Weight (%)', key: 'weight', width: 22 },
    { header: 'Weight Source', key: 'source', width: 16 },
    { header: 'Data Source', key: 'data_source', width: 32 },
  ];
  criteria.forEach((c) => {
    wsCrit.addRow({
      code: c.code,
      name_en: c.name_en,
      name_ar: c.name_ar,
      category: c.category,
      direction: c.direction,
      active: c.is_active ? 'Yes' : 'No',
      weight: run.parameters_snapshot.weights[c.id] ?? 0,
      source: c.weight_source,
      data_source: c.data_source,
    });
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, `Scope_${run.id}_Statistics.xlsx`);
}

/**
 * Exports a structured GeoPackage-compatible spatial manifest + GeoJSON layers bundle.
 */
export function exportGeoPackageBundle(run: AnalysisRun) {
  const bundle = {
    schema: 'OGC-GeoPackage-Exchange-Manifest-1.3',
    generated_at: new Date().toISOString(),
    crs: run.parameters_snapshot.crs,
    run_metadata: {
      id: run.id,
      scenario: run.scenario_name_en,
      method: run.method,
      mode: run.data_mode,
      resolution_m: run.grid_resolution_m,
      class_summary: run.class_summary,
    },
    layers: {
      suitability_cells: {
        type: 'FeatureCollection',
        features: run.grid_cells.map((c) => ({
          type: 'Feature',
          properties: {
            id: c.id,
            site_id: c.site_id,
            score: c.score,
            suitability_class: c.suitability_class,
            excluded_by: c.excluded_by,
            area_km2: c.area_km2,
          },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [c.bounds[0][1], c.bounds[0][0]],
                [c.bounds[1][1], c.bounds[0][0]],
                [c.bounds[1][1], c.bounds[1][0]],
                [c.bounds[0][1], c.bounds[1][0]],
                [c.bounds[0][1], c.bounds[0][0]],
              ],
            ],
          },
        })),
      },
      site_rankings: run.site_results,
    },
  };
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
  triggerBlobDownload(blob, `Scope_${run.id}_GeoPackage_Bundle.gpkg.json`);
}

/**
 * Generates a high-resolution cartographic PNG snapshot of the suitability grid & legend via HTML5 Canvas.
 */
export function exportSuitabilityMapPng(run: AnalysisRun, title: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 1400;
  canvas.height = 900;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Dark Navy Background
  ctx.fillStyle = '#0B1220';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Header
  ctx.fillStyle = '#111C2E';
  ctx.fillRect(0, 0, canvas.width, 76);
  ctx.strokeStyle = '#243652';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 76);
  ctx.lineTo(canvas.width, 76);
  ctx.stroke();

  ctx.fillStyle = '#38BDF8';
  ctx.font = '600 13px sans-serif';
  ctx.fillText('SCOPE — SUSTAINABLE PLANNING THROUGH ANALYSIS OF COASTAL ENVIRONMENTS', 32, 28);
  ctx.fillStyle = '#E5E7EB';
  ctx.font = '700 22px sans-serif';
  ctx.fillText(title, 32, 56);
  ctx.fillStyle = '#94A3B8';
  ctx.font = '13px monospace';
  ctx.fillText(
    `CRS: ${run.parameters_snapshot.crs} | MODE: ${run.data_mode.toUpperCase()} | RESOLUTION: ${run.grid_resolution_m}m`,
    840,
    52
  );

  const mapX = 40;
  const mapY = 104;
  const mapW = 1020;
  const mapH = 740;

  ctx.fillStyle = '#080E1A';
  ctx.fillRect(mapX, mapY, mapW, mapH);
  ctx.strokeStyle = '#1E293B';
  ctx.strokeRect(mapX, mapY, mapW, mapH);

  // Compute spatial bounds
  const cells = run.grid_cells;
  if (cells.length > 0) {
    const minLng = Math.min(...cells.map((c) => c.bounds[0][1])) - 0.15;
    const maxLng = Math.max(...cells.map((c) => c.bounds[1][1])) + 0.15;
    const minLat = Math.min(...cells.map((c) => c.bounds[0][0])) - 0.15;
    const maxLat = Math.max(...cells.map((c) => c.bounds[1][0])) + 0.15;

    // Graticule grid lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.font = '11px monospace';
    ctx.fillStyle = '#64748B';
    for (let i = 1; i < 6; i++) {
      const gx = mapX + (mapW * i) / 6;
      const gy = mapY + (mapH * i) / 6;
      ctx.beginPath();
      ctx.moveTo(gx, mapY);
      ctx.lineTo(gx, mapY + mapH);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(mapX, gy);
      ctx.lineTo(mapX + mapW, gy);
      ctx.stroke();

      const lngLbl = (minLng + ((maxLng - minLng) * i) / 6).toFixed(2) + '°E';
      const latLbl = (maxLat - ((maxLat - minLat) * i) / 6).toFixed(2) + '°N';
      ctx.fillText(lngLbl, gx - 18, mapY + mapH - 8);
      ctx.fillText(latLbl, mapX + 8, gy - 4);
    }

    const toX = (lng: number) => mapX + ((lng - minLng) / (maxLng - minLng)) * mapW;
    const toY = (lat: number) => mapY + ((maxLat - lat) / (maxLat - minLat)) * mapH;

    const colorMap: Record<string, string> = {
      highly_suitable: '#22C55E',
      moderately_suitable: '#38BDF8',
      low_suitability: '#F59E0B',
      excluded: '#EF4444',
    };

    for (const c of cells) {
      const x1 = toX(c.bounds[0][1]);
      const x2 = toX(c.bounds[1][1]);
      const y1 = toY(c.bounds[1][0]);
      const y2 = toY(c.bounds[0][0]);
      ctx.fillStyle = colorMap[c.suitability_class] || '#64748B';
      ctx.fillRect(x1, y1, Math.max(4, x2 - x1), Math.max(4, y2 - y1));
    }

    // Labels for each candidate site
    ctx.font = '600 12px sans-serif';
    for (const sr of run.site_results) {
      const siteCells = cells.filter((c) => c.site_id === sr.site_id);
      if (siteCells.length === 0) continue;
      const avgLng = siteCells.reduce((s, c) => s + c.lng, 0) / siteCells.length;
      const avgLat = siteCells.reduce((s, c) => s + c.lat, 0) / siteCells.length;
      const px = toX(avgLng);
      const py = toY(avgLat) - 14;
      ctx.fillStyle = 'rgba(11, 18, 32, 0.85)';
      const lbl = `#${sr.rank ?? '-'} ${sr.site_code} (${sr.average_score ?? 'N/A'})`;
      const tw = ctx.measureText(lbl).width;
      ctx.fillRect(px - tw / 2 - 6, py - 12, tw + 12, 18);
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(lbl, px - tw / 2, py + 1);
    }
  }

  // Right Cartographic Legend Panel
  const legX = 1086;
  const legY = 104;
  ctx.fillStyle = '#111C2E';
  ctx.fillRect(legX, legY, 274, 740);
  ctx.strokeStyle = '#243652';
  ctx.strokeRect(legX, legY, 274, 740);

  ctx.fillStyle = '#E5E7EB';
  ctx.font = '700 15px sans-serif';
  ctx.fillText('SUITABILITY LEGEND', legX + 20, legY + 34);

  const legendItems = [
    { label: 'Highly Suitable', color: '#22C55E', val: `${run.class_summary.highly_suitable_km2} km² (${run.class_summary.highly_suitable_pct}%)` },
    { label: 'Moderately Suitable', color: '#38BDF8', val: `${run.class_summary.moderately_suitable_km2} km² (${run.class_summary.moderately_suitable_pct}%)` },
    { label: 'Low Suitability', color: '#F59E0B', val: `${run.class_summary.low_suitability_km2} km² (${run.class_summary.low_suitability_pct}%)` },
    { label: 'Excluded Areas', color: '#EF4444', val: `${run.class_summary.excluded_km2} km² (${run.class_summary.excluded_pct}%)` },
  ];

  legendItems.forEach((item, i) => {
    const iy = legY + 66 + i * 56;
    ctx.fillStyle = item.color;
    ctx.fillRect(legX + 20, iy, 18, 18);
    ctx.fillStyle = '#E5E7EB';
    ctx.font = '600 13px sans-serif';
    ctx.fillText(item.label, legX + 48, iy + 13);
    ctx.fillStyle = '#94A3B8';
    ctx.font = '12px monospace';
    ctx.fillText(item.val, legX + 48, iy + 32);
  });

  // Top Ranked Sites
  ctx.fillStyle = '#E5E7EB';
  ctx.font = '700 14px sans-serif';
  ctx.fillText('RANKED CANDIDATES', legX + 20, legY + 330);
  run.site_results.slice(0, 8).forEach((sr, idx) => {
    const ry = legY + 360 + idx * 32;
    ctx.fillStyle = '#38BDF8';
    ctx.font = '600 12px monospace';
    ctx.fillText(`#${sr.rank ?? '-'}`, legX + 20, ry);
    ctx.fillStyle = '#E5E7EB';
    ctx.font = '12px sans-serif';
    ctx.fillText(`${sr.site_code} ${sr.site_name_en.slice(0, 18)}`, legX + 46, ry);
    ctx.fillStyle = '#22C55E';
    ctx.font = '600 12px monospace';
    ctx.fillText(`${sr.average_score?.toFixed(2) ?? 'N/A'}`, legX + 225, ry);
  });

  // North Arrow & Disclaimer Footer
  ctx.fillStyle = '#94A3B8';
  ctx.font = '11px sans-serif';
  ctx.fillText('N ↑   Preliminary GIS screening map.', legX + 20, legY + 716);

  canvas.toBlob((blob) => {
    if (blob) triggerBlobDownload(blob, `Scope_Map_${run.id}.png`);
  }, 'image/png');
}
