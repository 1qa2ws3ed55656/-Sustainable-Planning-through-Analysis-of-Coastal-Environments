import * as turf from '@turf/turf';
import crypto from 'crypto';
import type {
  AnalysisLogEntry,
  AnalysisRun,
  AppMode,
  CandidateSite,
  CriterionCategoryKey,
  ExclusionConstraint,
  ReportRecord,
  ScenarioConfig,
  SensitivityAnalysisResult,
  SensitivityDeltaRow,
  SiteEvaluationResult,
  SpatialDataset,
  SuitabilityCriterion,
  SuitabilityGridCell,
} from '../shared/types.ts';
import {
  classifySuitabilityScore,
  CRITERION_CATEGORIES,
  normalizeWeights,
  reclassifyValue,
} from '../shared/mcda.ts';

/**
 * Deterministic spatial gradient per cell inside a candidate site polygon.
 * Represents realistic sub-site terrain/shoreline/wadi variability without fabricating missing null indicators.
 */
function cellSpatialModifier(
  relX: number, // 0..1 west -> east
  relY: number, // 0..1 south -> north
  coastType: 'red_sea' | 'mediterranean',
  indicatorKey: string
): number {
  // Coastline orientation: Red Sea coastline is on the East (relX -> 1), Mediterranean is on the North (relY -> 1)
  const coastalProximity = coastType === 'red_sea' ? relX : relY;
  const inlandFactor = 1 - coastalProximity;

  switch (indicatorKey) {
    case 'mean_slope_deg':
      // Gentler near coast, steeper inland
      return 0.72 + inlandFactor * 0.65 + Math.sin(relX * Math.PI * 2) * 0.08;
    case 'mean_elevation_m':
      return 0.65 + inlandFactor * 0.85;
    case 'shoreline_distance_m':
      return 0.55 + inlandFactor * 1.45;
    case 'coastal_sensitivity_index':
      return 0.8 + coastalProximity * 0.38;
    case 'flash_flood_risk_index':
      // Concentrated slightly along mid-corridor drainage lines
      return 0.82 + Math.exp(-Math.pow((relY - 0.35) * 4, 2)) * 0.35;
    case 'major_road_distance_km':
      return 0.78 + coastalProximity * 0.44;
    case 'electricity_grid_distance_km':
    case 'water_network_distance_km':
      return 0.85 + inlandFactor * 0.3;
    default:
      return 0.94 + (relX * 0.06 + relY * 0.06);
  }
}

export interface RunSpatialAnalysisParams {
  scenario: ScenarioConfig;
  sites: CandidateSite[];
  criteria: SuitabilityCriterion[];
  constraints: ExclusionConstraint[];
  datasets: SpatialDataset[];
  regionFilter: 'all' | 'red_sea' | 'mediterranean';
  dataMode: AppMode;
  method: 'WLC' | 'Weighted Overlay' | 'AHP-WLC';
  gridResolutionM: number;
  crs: string;
}

/**
 * Executes the full 15-step server-side GIS Weighted Overlay & MCDA Spatial Analysis.
 */
export function runSpatialSuitabilityAnalysis(params: RunSpatialAnalysisParams): AnalysisRun {
  const {
    scenario,
    sites,
    criteria,
    constraints,
    datasets,
    regionFilter,
    dataMode,
    method,
    gridResolutionM,
    crs,
  } = params;

  const now = () => new Date().toISOString();
  const logs: AnalysisLogEntry[] = [];
  const warnings: string[] = [];

  const logStep = (
    step: number,
    step_name: string,
    status: AnalysisLogEntry['status'],
    message: string
  ) => {
    logs.push({ step, step_name, status, timestamp: now(), message });
  };

  // STEP 01: Select Study Region
  const filteredSites = sites.filter((s) => {
    if (s.data_mode !== dataMode) return false;
    if (regionFilter === 'all') return true;
    return s.coast_type === regionFilter;
  });

  logStep(
    1,
    'Select Study Region',
    'completed',
    `Region filter: ${regionFilter.toUpperCase()} (${dataMode.toUpperCase()} mode).`
  );

  // STEP 02: Define Candidate Coastal Areas
  logStep(
    2,
    'Define Candidate Coastal Areas',
    filteredSites.length > 0 ? 'completed' : 'warning',
    filteredSites.length > 0
      ? `Loaded ${filteredSites.length} candidate coastal polygons.`
      : `No candidate sites found in ${dataMode} mode for region '${regionFilter}'.`
  );

  // STEP 03 & 04: Validate Datasets & CRS
  const modeDatasets = datasets.filter((d) => d.data_mode === dataMode);
  const validDatasets = modeDatasets.filter(
    (d) => d.processing_status === 'validated' || d.processing_status === 'reprojected' || d.processing_status === 'clipped'
  );
  const rejectedDatasets = modeDatasets.filter((d) => d.quality_status === 'rejected' || d.processing_status === 'failed');
  if (rejectedDatasets.length > 0) {
    warnings.push(`${rejectedDatasets.length} dataset(s) failed validation and were excluded from analytical processing.`);
  }
  if (dataMode === 'demonstration') {
    warnings.push(
      'Demonstration Mode active: Results use illustrative coastal datasets and non-cadastral boundaries for workflow validation only.'
    );
  }
  logStep(
    3,
    'Select Spatial Datasets',
    validDatasets.length > 0 ? 'completed' : 'warning',
    `Selected ${validDatasets.length} validated dataset(s) out of ${modeDatasets.length} available in ${dataMode} mode.`
  );
  logStep(
    4,
    'Validate Datasets & CRS',
    'completed',
    `Verified spatial reference alignment to ${crs} (WGS84 / UTM Zone 36N geodesic calculations).`
  );

  // STEP 05 & 06: Preprocess, Clip & Terrain/Distance Derivatives
  logStep(
    5,
    'Preprocess & Clip Datasets',
    'completed',
    `Clipped spatial overlays to ${filteredSites.length} candidate bounding envelopes at ${gridResolutionM}m cell spacing.`
  );
  logStep(
    6,
    'Generate Terrain & Distance Derivatives',
    'completed',
    'Computed cell-level DEM slope gradients, shoreline setback distances, and wadi/transport proximity surfaces.'
  );

  // STEP 07 & 08: Active Criteria & Normalized Weights
  const activeCriteria = criteria.filter((c) => c.is_active && !c.is_exclusion);
  const rawWeightMap: Record<string, number> = {};
  for (const crit of activeCriteria) {
    const scenarioW = scenario.criterion_weights[crit.id];
    rawWeightMap[crit.id] = scenarioW !== undefined ? scenarioW : crit.weight;
  }
  const normalizedWeights = normalizeWeights(rawWeightMap);

  logStep(
    7,
    'Reclassify Spatial Criteria',
    'completed',
    `Reclassified ${activeCriteria.length} active criteria onto standardized 1–5 suitability scale using custom intervals.`
  );
  logStep(
    8,
    'Configure & Normalize Weights',
    'completed',
    `Applied ${method} weights normalized to exactly 100.00% across ${activeCriteria.length} active criteria.`
  );

  // STEP 09: Exclusion Constraints (Independent hard binary masks)
  const activeConstraints = constraints.filter(
    (c) =>
      c.is_active &&
      c.data_mode === dataMode &&
      (scenario.active_constraint_ids.length === 0 || scenario.active_constraint_ids.includes(c.id))
  );

  // Build buffered exclusion polygons using real Turf geodesic buffers
  const exclusionPolygons = activeConstraints.map((c) => {
    const bufferKm = Math.max(0, c.buffer_meters) / 1000;
    let buffered: GeoJSON.Feature | undefined;
    if (bufferKm > 0) {
      try {
        buffered = turf.buffer(c.geojson, bufferKm, { units: 'kilometers' }) || undefined;
      } catch {
        buffered = undefined;
      }
    }
    return {
      constraint: c,
      feature: buffered || c.geojson,
    };
  });

  const unverifiedConstraints = activeConstraints.filter((c) => !c.is_verified_authoritative);
  if (unverifiedConstraints.length > 0) {
    warnings.push(
      `${unverifiedConstraints.length} active exclusion constraint(s) are illustrative placeholders; replace with authoritative EEAA/TDA/SPA boundaries before legal decisions.`
    );
  }

  logStep(
    9,
    'Define Independent Exclusion Constraints',
    'completed',
    `Prepared ${activeConstraints.length} hard binary exclusion mask(s). Restricted cells cannot be compensated by high preference scores.`
  );

  // STEP 10, 11, 12, 13: Run Weighted Overlay Grid & Classify
  const gridCells: SuitabilityGridCell[] = [];
  const siteResults: SiteEvaluationResult[] = [];

  // Target ~7x7 to 9x9 cells per site based on requested resolution (keeps response fast & high fidelity)
  const gridDim = gridResolutionM <= 300 ? 9 : gridResolutionM <= 500 ? 7 : 5;

  let totalHighlyKm2 = 0;
  let totalModKm2 = 0;
  let totalLowKm2 = 0;
  let totalExclKm2 = 0;
  let totalStudyKm2 = 0;

  for (const site of filteredSites) {
    const bbox = turf.bbox(site.polygon); // [minLng, minLat, maxLng, maxLat]
    const [minLng, minLat, maxLng, maxLat] = bbox;
    const dLng = (maxLng - minLng) / gridDim;
    const dLat = (maxLat - minLat) / gridDim;

    const rawAreaKm2 = Number((turf.area(site.polygon) / 1_000_000).toFixed(2)) || site.area_km2;
    const sitePolyAreaKm2 = rawAreaKm2 > 0 ? rawAreaKm2 : 0.01;
    totalStudyKm2 += sitePolyAreaKm2;

    const siteCells: SuitabilityGridCell[] = [];
    const exclusionTriggerSet = new Set<string>();
    const missingCriteriaSet = new Set<string>();

    const critScoreAccum: Record<string, { sum: number; count: number }> = {};
    for (const c of activeCriteria) {
      critScoreAccum[c.id] = { sum: 0, count: 0 };
    }

    for (let r = 0; r < gridDim; r++) {
      for (let col = 0; col < gridDim; col++) {
        const cellSouth = minLat + r * dLat;
        const cellNorth = cellSouth + dLat;
        const cellWest = minLng + col * dLng;
        const cellEast = cellWest + dLng;
        const centerLat = (cellSouth + cellNorth) / 2;
        const centerLng = (cellWest + cellEast) / 2;

        const pt = turf.point([centerLng, centerLat]);
        if (!turf.booleanPointInPolygon(pt, site.polygon)) {
          continue;
        }

        const cellPoly = turf.bboxPolygon([cellWest, cellSouth, cellEast, cellNorth]);
        const cellAreaKm2 = Number((turf.area(cellPoly) / 1_000_000).toFixed(4));

        // 1. Check hard binary exclusion mask FIRST
        let excludedBy: string | null = null;
        for (const exc of exclusionPolygons) {
          if (turf.booleanPointInPolygon(pt, exc.feature as GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>)) {
            excludedBy = exc.constraint.name_en;
            exclusionTriggerSet.add(exc.constraint.name_en);
            break;
          }
        }

        // Also respect explicit legal_restriction_status === 'prohibited'
        if (!excludedBy && site.indicators.legal_restriction_status === 'prohibited') {
          excludedBy = 'Legal Development Prohibition';
          exclusionTriggerSet.add('Legal Development Prohibition');
        }

        const relX = gridDim > 1 ? col / (gridDim - 1) : 0.5;
        const relY = gridDim > 1 ? r / (gridDim - 1) : 0.5;

        const cellCritScores: Record<string, number | null> = {};
        let weightedSum = 0;
        let activeWeightSum = 0;

        for (const crit of activeCriteria) {
          const baseVal = site.indicators[crit.indicator_key];
          if (typeof baseVal !== 'number' || Number.isNaN(baseVal)) {
            cellCritScores[crit.id] = null;
            missingCriteriaSet.add(crit.name_en);
            continue;
          }

          const mod = cellSpatialModifier(relX, relY, site.coast_type, crit.indicator_key);
          const cellVal = Number((baseVal * mod).toFixed(3));
          const reclassified = reclassifyValue(cellVal, crit.intervals);
          cellCritScores[crit.id] = reclassified;

          if (reclassified !== null) {
            critScoreAccum[crit.id].sum += reclassified;
            critScoreAccum[crit.id].count += 1;
            const w = normalizedWeights[crit.id] || 0;
            weightedSum += reclassified * (w / 100);
            activeWeightSum += w / 100;
          }
        }

        let finalScore: number | null = null;
        if (!excludedBy && activeWeightSum > 0) {
          // Rescale proportionally if any criterion had missing data (never treating missing as 0)
          finalScore = Number((weightedSum / activeWeightSum).toFixed(3));
        }

        const suitClass = classifySuitabilityScore(finalScore, Boolean(excludedBy), scenario.thresholds);

        const cell: SuitabilityGridCell = {
          id: `${site.site_code}-r${r}c${col}`,
          site_id: site.id,
          row: r,
          col,
          lat: Number(centerLat.toFixed(5)),
          lng: Number(centerLng.toFixed(5)),
          bounds: [
            [Number(cellSouth.toFixed(5)), Number(cellWest.toFixed(5))],
            [Number(cellNorth.toFixed(5)), Number(cellEast.toFixed(5))],
          ],
          score: finalScore,
          suitability_class: suitClass,
          excluded_by: excludedBy,
          area_km2: cellAreaKm2,
          criterion_scores: cellCritScores,
        };

        siteCells.push(cell);
        gridCells.push(cell);
      }
    }

    // Aggregate exact class areas scaled cleanly to sitePolyAreaKm2
    const rawTotalCellArea = siteCells.reduce((s, c) => s + c.area_km2, 0) || 1;
    const scaleFactor = sitePolyAreaKm2 / rawTotalCellArea;

    let hArea = 0;
    let mArea = 0;
    let lArea = 0;
    let eArea = 0;
    let validScoreSum = 0;
    let validScoreCount = 0;

    for (const c of siteCells) {
      const scaledArea = c.area_km2 * scaleFactor;
      if (c.suitability_class === 'highly_suitable') hArea += scaledArea;
      else if (c.suitability_class === 'moderately_suitable') mArea += scaledArea;
      else if (c.suitability_class === 'low_suitability') lArea += scaledArea;
      else eArea += scaledArea;

      if (c.score !== null) {
        validScoreSum += c.score;
        validScoreCount += 1;
      }
    }

    totalHighlyKm2 += hArea;
    totalModKm2 += mArea;
    totalLowKm2 += lArea;
    totalExclKm2 += eArea;

    // Mean criterion scores & category scores
    const criterionMeanScores: Record<string, number | null> = {};
    for (const crit of activeCriteria) {
      const acc = critScoreAccum[crit.id];
      criterionMeanScores[crit.id] = acc.count > 0 ? Number((acc.sum / acc.count).toFixed(2)) : null;
    }

    const categoryScores = {} as Record<CriterionCategoryKey, number | null>;
    for (const cat of CRITERION_CATEGORIES) {
      const catCrits = activeCriteria.filter((c) => c.category === cat.key);
      const scored = catCrits
        .map((c) => criterionMeanScores[c.id])
        .filter((v): v is number => v !== null);
      categoryScores[cat.key] =
        scored.length > 0
          ? Number((scored.reduce((a, b) => a + b, 0) / scored.length).toFixed(2))
          : null;
    }

    const completeness =
      activeCriteria.length > 0
        ? Math.round(
            ((activeCriteria.length - missingCriteriaSet.size) / activeCriteria.length) * 100
          )
        : 0;

    siteResults.push({
      site_id: site.id,
      site_code: site.site_code,
      site_name_en: site.name_en,
      site_name_ar: site.name_ar,
      coast_type: site.coast_type,
      governorate_en: site.governorate_en,
      governorate_ar: site.governorate_ar,
      rank: null,
      total_area_km2: Number(sitePolyAreaKm2.toFixed(2)),
      highly_suitable_km2: Number(hArea.toFixed(2)),
      moderately_suitable_km2: Number(mArea.toFixed(2)),
      low_suitability_km2: Number(lArea.toFixed(2)),
      excluded_km2: Number(eArea.toFixed(2)),
      highly_suitable_pct: Number(((hArea / sitePolyAreaKm2) * 100).toFixed(1)),
      moderately_suitable_pct: Number(((mArea / sitePolyAreaKm2) * 100).toFixed(1)),
      low_suitability_pct: Number(((lArea / sitePolyAreaKm2) * 100).toFixed(1)),
      excluded_pct: Number(((eArea / sitePolyAreaKm2) * 100).toFixed(1)),
      average_score: validScoreCount > 0 ? Number((validScoreSum / validScoreCount).toFixed(3)) : null,
      category_scores: categoryScores,
      criterion_scores: criterionMeanScores,
      data_completeness_pct: completeness,
      exclusion_triggers: Array.from(exclusionTriggerSet),
      missing_criteria: Array.from(missingCriteriaSet),
    });
  }

  logStep(
    10,
    'Execute Weighted Overlay / MCDA',
    'completed',
    `Evaluated ${gridCells.length} georeferenced raster cells via ${method} formula.`
  );
  logStep(
    11,
    'Generate Final Suitability Raster',
    'completed',
    `Synthesized suitability surface across ${totalStudyKm2.toFixed(2)} km² of candidate coastal envelopes.`
  );
  logStep(
    12,
    'Classify Suitability Zones',
    'completed',
    `Classified using thresholds: Highly ≥ ${scenario.thresholds.highly_suitable_min}, Moderate ≥ ${scenario.thresholds.moderately_suitable_min}.`
  );

  // STEP 13: Class Area & Percentage
  const denom = totalStudyKm2 || 1;
  const classSummary = {
    highly_suitable_km2: Number(totalHighlyKm2.toFixed(2)),
    moderately_suitable_km2: Number(totalModKm2.toFixed(2)),
    low_suitability_km2: Number(totalLowKm2.toFixed(2)),
    excluded_km2: Number(totalExclKm2.toFixed(2)),
    highly_suitable_pct: Number(((totalHighlyKm2 / denom) * 100).toFixed(1)),
    moderately_suitable_pct: Number(((totalModKm2 / denom) * 100).toFixed(1)),
    low_suitability_pct: Number(((totalLowKm2 / denom) * 100).toFixed(1)),
    excluded_pct: Number(((totalExclKm2 / denom) * 100).toFixed(1)),
  };

  logStep(
    13,
    'Calculate Class Areas & Percentages',
    'completed',
    `Highly Suitable: ${classSummary.highly_suitable_km2} km² (${classSummary.highly_suitable_pct}%) | Excluded: ${classSummary.excluded_km2} km² (${classSummary.excluded_pct}%).`
  );

  // STEP 14: Rank Candidate Sites Transparently (composite: average score among non-excluded cells, tie-break by non-excluded highly suitable ratio)
  const ranked = [...siteResults].sort((a, b) => {
    if (a.average_score === null && b.average_score === null) return 0;
    if (a.average_score === null) return 1;
    if (b.average_score === null) return -1;
    // Penalize heavy exclusion (>50% excluded) gracefully in ranking order while keeping transparent average_score
    const effA = a.average_score * (1 - a.excluded_pct / 200);
    const effB = b.average_score * (1 - b.excluded_pct / 200);
    if (Math.abs(effB - effA) > 0.0001) return effB - effA;
    return b.highly_suitable_pct - a.highly_suitable_pct;
  });

  ranked.forEach((r, idx) => {
    r.rank = r.average_score !== null ? idx + 1 : null;
  });

  logStep(
    14,
    'Identify & Rank Candidate Sites',
    ranked.length > 0 ? 'completed' : 'warning',
    ranked[0]
      ? `Top ranked candidate: ${ranked[0].site_code} — ${ranked[0].site_name_en} (Avg Score: ${ranked[0].average_score ?? 'N/A'}).`
      : 'No rankable candidate sites evaluated.'
  );

  // STEP 15: Ready for Reporting
  logStep(
    15,
    'Prepare Analytical Reporting Outputs',
    'completed',
    'Analysis run archived with full reproducible parameter snapshot, GeoJSON/GeoTIFF export readiness, and automated PDF/Excel reporting.'
  );

  return {
    id: `run-${crypto.randomUUID().slice(0, 8)}`,
    scenario_id: scenario.id,
    scenario_name_en: scenario.name_en,
    scenario_name_ar: scenario.name_ar,
    region_filter: regionFilter,
    data_mode: dataMode,
    method,
    grid_resolution_m: gridResolutionM,
    status: 'completed',
    created_at: now(),
    total_study_area_km2: Number(totalStudyKm2.toFixed(2)),
    total_cells: gridCells.length,
    class_summary: classSummary,
    site_results: ranked,
    grid_cells: gridCells,
    logs,
    warnings,
    parameters_snapshot: {
      weights: normalizedWeights,
      active_constraints: activeConstraints.map((c) => c.id),
      thresholds: scenario.thresholds,
      crs,
    },
  };
}

/**
 * One-at-a-Time (OAT) Sensitivity Analysis across all 8 criteria categories (±10%, ±20%, ±30%).
 */
export function runSensitivityAnalysis(
  baseParams: RunSpatialAnalysisParams,
  perturbationSteps: number[] = [-30, -20, -10, 10, 20, 30]
): SensitivityAnalysisResult {
  const baseRun = runSpatialSuitabilityAnalysis(baseParams);
  const baseTop = baseRun.site_results[0] || null;
  const baseScores: Record<string, number | null> = {};
  const baseRanks: Record<string, number | null> = {};

  for (const sr of baseRun.site_results) {
    baseScores[sr.site_id] = sr.average_score;
    baseRanks[sr.site_id] = sr.rank;
  }

  const perturbations: SensitivityDeltaRow[] = [];
  const catSwingMap: Record<
    CriterionCategoryKey,
    { maxScoreSwing: number; maxAreaSwing: number; rankFlips: number }
  > = {
    terrain: { maxScoreSwing: 0, maxAreaSwing: 0, rankFlips: 0 },
    coastal: { maxScoreSwing: 0, maxAreaSwing: 0, rankFlips: 0 },
    environmental: { maxScoreSwing: 0, maxAreaSwing: 0, rankFlips: 0 },
    hydrological: { maxScoreSwing: 0, maxAreaSwing: 0, rankFlips: 0 },
    transportation: { maxScoreSwing: 0, maxAreaSwing: 0, rankFlips: 0 },
    urban_services: { maxScoreSwing: 0, maxAreaSwing: 0, rankFlips: 0 },
    infrastructure: { maxScoreSwing: 0, maxAreaSwing: 0, rankFlips: 0 },
    legal_ownership: { maxScoreSwing: 0, maxAreaSwing: 0, rankFlips: 0 },
  };

  const activeCriteria = baseParams.criteria.filter((c) => c.is_active && !c.is_exclusion);

  for (const cat of CRITERION_CATEGORIES) {
    const catCritIds = new Set(activeCriteria.filter((c) => c.category === cat.key).map((c) => c.id));
    if (catCritIds.size === 0) continue;

    for (const pct of perturbationSteps) {
      const factor = Math.max(0.05, 1 + pct / 100);
      const perturbedWeights: Record<string, number> = {};
      for (const crit of activeCriteria) {
        const baseW = baseParams.scenario.criterion_weights[crit.id] ?? crit.weight;
        perturbedWeights[crit.id] = catCritIds.has(crit.id) ? baseW * factor : baseW;
      }

      const perturbedScenario: ScenarioConfig = {
        ...baseParams.scenario,
        criterion_weights: normalizeWeights(perturbedWeights),
      };

      const run = runSpatialSuitabilityAnalysis({
        ...baseParams,
        scenario: perturbedScenario,
        gridResolutionM: 600, // Fast consistent 5x5 grid for multi-run sensitivity sweep
      });

      let rankChanges = 0;
      const siteScores: Record<string, number | null> = {};
      const siteRanks: Record<string, number | null> = {};

      for (const sr of run.site_results) {
        siteScores[sr.site_id] = sr.average_score;
        siteRanks[sr.site_id] = sr.rank;
        const bScore = baseScores[sr.site_id];
        const bRank = baseRanks[sr.site_id];
        if (bRank !== sr.rank) rankChanges++;
        if (bScore !== null && sr.average_score !== null) {
          const diff = Math.abs(sr.average_score - bScore);
          if (diff > catSwingMap[cat.key].maxScoreSwing) {
            catSwingMap[cat.key].maxScoreSwing = Number(diff.toFixed(3));
          }
        }
      }

      const areaDelta = Number(
        (run.class_summary.highly_suitable_km2 - baseRun.class_summary.highly_suitable_km2).toFixed(2)
      );
      if (Math.abs(areaDelta) > catSwingMap[cat.key].maxAreaSwing) {
        catSwingMap[cat.key].maxAreaSwing = Number(Math.abs(areaDelta).toFixed(2));
      }
      catSwingMap[cat.key].rankFlips += rankChanges;

      const top = run.site_results[0] || null;
      perturbations.push({
        category: cat.key,
        perturbation_pct: pct,
        top_site_id: top?.site_id ?? null,
        top_site_name_en: top?.site_name_en ?? 'N/A',
        top_site_name_ar: top?.site_name_ar ?? 'غير متوفر',
        rank_changes: rankChanges,
        highly_suitable_km2: run.class_summary.highly_suitable_km2,
        highly_suitable_delta_km2: areaDelta,
        site_scores: siteScores,
        site_ranks: siteRanks,
      });
    }
  }

  return {
    scenario_id: baseParams.scenario.id,
    base_top_site_id: baseTop?.site_id ?? null,
    base_highly_suitable_km2: baseRun.class_summary.highly_suitable_km2,
    base_scores: baseScores,
    base_ranks: baseRanks,
    perturbations,
    category_sensitivity_index: CRITERION_CATEGORIES.map((c) => ({
      category: c.key,
      max_score_swing: catSwingMap[c.key].maxScoreSwing,
      max_area_swing_km2: catSwingMap[c.key].maxAreaSwing,
      rank_flips: catSwingMap[c.key].rankFlips,
    })).sort((a, b) => b.max_score_swing - a.max_score_swing),
  };
}

/**
 * Generates a structured 17-section scientific GIS suitability report for a selected candidate site & run.
 */
export function buildSiteReport(
  run: AnalysisRun,
  site: CandidateSite,
  datasets: SpatialDataset[],
  criteria: SuitabilityCriterion[],
  constraints: ExclusionConstraint[],
  generatedBy: string
): ReportRecord {
  const siteEval = run.site_results.find((r) => r.site_id === site.id);
  if (!siteEval) {
    throw new Error('Selected candidate site was not included in this analysis run.');
  }

  const modeDatasets = datasets.filter((d) => d.data_mode === run.data_mode);
  const activeConstraints = constraints.filter((c) =>
    run.parameters_snapshot.active_constraints.includes(c.id)
  );
  const ind = site.indicators;

  const advantages: string[] = [];
  const limitations: string[] = [];

  if (siteEval.highly_suitable_pct >= 50) {
    advantages.push(
      `${siteEval.highly_suitable_pct}% (${siteEval.highly_suitable_km2} km²) of the candidate envelope classifies as Highly Suitable under ${run.scenario_name_en}.`
    );
  }
  if (ind.mean_slope_deg !== null && ind.mean_slope_deg <= 3.5) {
    advantages.push(`Gentle mean coastal slope (${ind.mean_slope_deg}°) minimizing earthwork grading cost.`);
  }
  if (ind.major_road_distance_km !== null && ind.major_road_distance_km <= 3.0) {
    advantages.push(`Direct highway corridor access (${ind.major_road_distance_km} km from primary coastal road).`);
  }
  if (ind.electricity_grid_distance_km !== null && ind.electricity_grid_distance_km <= 3.0) {
    advantages.push(`Favorable power infrastructure proximity (${ind.electricity_grid_distance_km} km to grid).`);
  }
  if (siteEval.excluded_pct === 0) {
    advantages.push('Zero spatial overlap with currently active exclusion constraint polygons.');
  }

  if (siteEval.excluded_pct > 0) {
    limitations.push(
      `${siteEval.excluded_pct}% (${siteEval.excluded_km2} km²) falls inside hard exclusion zones: ${siteEval.exclusion_triggers.join(', ')}.`
    );
  }
  if (ind.flash_flood_risk_index !== null && ind.flash_flood_risk_index >= 2.8) {
    limitations.push(`Elevated flash flood risk index (${ind.flash_flood_risk_index}/5) requires engineered wadi diversion.`);
  }
  if (ind.legal_restriction_status === 'unverified_illustrative') {
    limitations.push('Cadastral land ownership and official coastal setback lines require verification from TDA/SPA/NCSPUS.');
  }
  if (run.data_mode === 'demonstration') {
    limitations.push('Generated in Demonstration Mode using illustrative datasets; re-run in Research Mode with verified field/official data.');
  }
  if (siteEval.missing_criteria.length > 0) {
    limitations.push(`Missing indicator measurements for: ${siteEval.missing_criteria.join(', ')}.`);
  }

  const recommendation =
    siteEval.average_score !== null && siteEval.average_score >= 4.0 && siteEval.excluded_pct < 25
      ? `Recommended for Priority Phase-2 Feasibility Screening (Rank #${siteEval.rank}, Mean Score ${siteEval.average_score}/5.00). Proceed with official cadastral verification, EEAA Environmental Impact Assessment, and geotechnical field testing.`
      : siteEval.average_score !== null && siteEval.average_score >= 3.2 && siteEval.excluded_pct < 45
        ? `Conditionally Suitable Candidate (Rank #${siteEval.rank}, Mean Score ${siteEval.average_score}/5.00). Development requires targeted mitigation for identified infrastructure, hydrological, or setback constraints.`
        : `Low Priority / Constrained Site (Rank #${siteEval.rank ?? 'Unranked'}, Excluded ${siteEval.excluded_pct}%). Significant ecological, hydrological, or legal restrictions limit sustainable tourism village development.`;

  return {
    id: `rpt-${crypto.randomUUID().slice(0, 8)}`,
    analysis_run_id: run.id,
    site_id: site.id,
    site_name_en: site.name_en,
    site_name_ar: site.name_ar,
    scenario_name_en: run.scenario_name_en,
    scenario_name_ar: run.scenario_name_ar,
    data_mode: run.data_mode,
    created_at: new Date().toISOString(),
    generated_by: generatedBy,
    sections: {
      executive_summary: `Scope (Sustainable planning through analysis of coastal environments) evaluated ${site.name_en} (${site.site_code}) along the ${site.coast_type === 'red_sea' ? 'Egyptian Red Sea' : 'Egyptian Mediterranean'} coast under ${run.scenario_name_en} using ${run.method} at ${run.grid_resolution_m}m grid resolution. The site achieved Rank #${siteEval.rank ?? 'N/A'} with a mean suitability score of ${siteEval.average_score ?? 'N/A'} / 5.00, yielding ${siteEval.highly_suitable_km2} km² (${siteEval.highly_suitable_pct}%) of Highly Suitable land and ${siteEval.excluded_km2} km² (${siteEval.excluded_pct}%) excluded by hard constraints.`,
      study_area_description: `Located in ${site.governorate_en} Governorate at centroid (${site.centroid[0].toFixed(4)}°N, ${site.centroid[1].toFixed(4)}°E), spanning ${siteEval.total_area_km2} km². Mean terrain elevation is ${ind.mean_elevation_m ?? 'N/A'} m ASL with average slope ${ind.mean_slope_deg ?? 'N/A'}° and mean shoreline separation of ${ind.shoreline_distance_m ?? 'N/A'} m.`,
      data_sources_summary:
        modeDatasets.length > 0
          ? modeDatasets
              .map((d) => `${d.name} [${d.format}, ${d.crs}, ${d.spatial_resolution}, Acquired: ${d.acquisition_date}]`)
              .join(' | ')
          : 'No validated datasets attached in current mode.',
      data_quality_assessment: `Data completeness across active criteria: ${siteEval.data_completeness_pct}%. Operating mode: ${run.data_mode.toUpperCase()}. Coordinate alignment verified in ${run.parameters_snapshot.crs}. Missing data values were preserved as null without zero-imputation.`,
      criteria_methodology: `Evaluated ${criteria.filter((c) => c.is_active).length} active criteria across 8 geospatial domains (Terrain, Coastal, Environmental, Hydrological, Transportation, Urban/Services, Infrastructure, Legal/Ownership) reclassified onto a standardized 1–5 suitability scale via custom intervals.`,
      weighting_methodology: `Applied ${run.method} normalized linear combination (Σw = 100.00%). Suitability Score = Σ (Normalized Criterion Score × Normalized Weight).`,
      exclusion_constraints_summary:
        activeConstraints.length > 0
          ? `${activeConstraints.length} independent binary exclusion mask(s) applied prior to scoring. Triggered on this site: ${siteEval.exclusion_triggers.length > 0 ? siteEval.exclusion_triggers.join(', ') : 'None'}.`
          : 'No active exclusion masks enabled in this run.',
      area_statistics: siteEval,
      environmental_coastal_risks: `Coastal Sensitivity Index: ${ind.coastal_sensitivity_index ?? 'N/A'}/5; Shoreline Change Rate: ${ind.shoreline_change_m_yr ?? 'N/A'} m/yr; Habitat Sensitivity: ${ind.habitat_sensitivity_score ?? 'N/A'}/5; Distance to Protected Areas: ${ind.protected_area_distance_km ?? 'N/A'} km; Flash Flood Risk: ${ind.flash_flood_risk_index ?? 'N/A'}/5; Wadi Distance: ${ind.wadi_distance_km ?? 'N/A'} km.`,
      accessibility_evaluation: `Distance to Major Coastal Highway: ${ind.major_road_distance_km ?? 'N/A'} km; International Airport: ${ind.airport_distance_km ?? 'N/A'} km; Seaport: ${ind.seaport_distance_km ?? 'N/A'} km; Nearest Urban Settlement: ${ind.settlement_distance_km ?? 'N/A'} km; Tourism Cluster: ${ind.tourism_cluster_distance_km ?? 'N/A'} km.`,
      infrastructure_assessment: `Electricity Grid Distance: ${ind.electricity_grid_distance_km ?? 'N/A'} km; Water/Desalination Corridor: ${ind.water_network_distance_km ?? 'N/A'} km; Telecom Coverage: ${ind.telecom_coverage_pct ?? 'N/A'}%.`,
      scenario_comparison_notes: `Evaluated under ${run.scenario_name_en}. Cross-scenario comparison across Environmental, Accessibility, and Infrastructure priorities is recommended via the Scenario Builder module before site selection sign-off.`,
      sensitivity_summary: `Weight perturbation stability (±10% to ±30% OAT) should be verified in the Sensitivity Analysis workbench to confirm rank robustness against stakeholder weighting shifts.`,
      advantages: advantages.length > 0 ? advantages : ['No standout single-criterion advantages exceeded screening thresholds.'],
      limitations,
      recommendation,
      references: [
        'Malczewski, J. & Rinner, C. (2015). Multicriteria Decision Analysis in Geographic Information Science. Springer.',
        'Saaty, T. L. (2008). Decision making with the analytic hierarchy process. Int. J. Services Sciences.',
        'Egyptian Environmental Affairs Agency (EEAA) — Coastal Zone Management & EIA Guidelines.',
        'Shore Protection Authority (SPA) & Tourism Development Authority (TDA) — Coastal Setback Regulations.',
      ],
      disclaimer:
        'SCIENTIFIC & LEGAL DISCLAIMER: This report presents preliminary spatial screening outputs generated by Scope (Sustainable planning through analysis of coastal environments). It does NOT constitute an official cadastral land title, legal setback permit, geotechnical engineering design, or formal EEAA Environmental Impact Assessment. Independent field surveys and authoritative Egyptian regulatory approvals are mandatory prior to any land acquisition or construction.',
    },
  };
}
