import {
  AlertTriangle,
  BarChart3,
  Calculator,
  CheckCircle2,
  Code2,
  Download,
  FileSpreadsheet,
  Globe2,
  Layers,
  Play,
  Table2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api.ts';
import { exportAnalysisToExcel, exportSuitabilityMapPng } from '../lib/exporters.ts';
import { CRITERION_CATEGORIES } from '../shared/mcda.ts';
import type {
  AHPResult,
  AnalysisRun,
  CandidateSite,
  CriterionCategoryKey,
  Language,
  ProjectSettings,
  ScenarioConfig,
  SpatialDataset,
  SuitabilityCriterion,
} from '../shared/types.ts';

interface SuitabilityAnalysisPageProps {
  lang: Language;
  settings: ProjectSettings;
  scenarios: ScenarioConfig[];
  criteria: SuitabilityCriterion[];
  sites: CandidateSite[];
  datasets: SpatialDataset[];
  runs: AnalysisRun[];
  onRefresh: () => Promise<void>;
}

const AHP_CATEGORIES: CriterionCategoryKey[] = CRITERION_CATEGORIES.map((c) => c.key);

function createIdentityMatrix(n: number): number[][] {
  return Array.from({ length: n }, () => Array.from({ length: n }, () => 1));
}

export function SuitabilityAnalysisPage({
  lang,
  settings,
  scenarios,
  criteria,
  sites,
  datasets,
  runs,
  onRefresh,
}: SuitabilityAnalysisPageProps) {
  const mode = settings.operating_mode;
  const modeSites = useMemo(() => sites.filter((s) => s.data_mode === mode), [sites, mode]);
  const modeDatasets = useMemo(() => datasets.filter((d) => d.data_mode === mode), [datasets, mode]);

  const [scenarioId, setScenarioId] = useState(scenarios[0]?.id || '');
  const [regionFilter, setRegionFilter] = useState<'all' | 'red_sea' | 'mediterranean'>('all');
  const [method, setMethod] = useState<'Weighted Overlay' | 'WLC' | 'AHP-WLC'>('Weighted Overlay');
  const [gridResolution, setGridResolution] = useState(settings.grid_resolution_m || 450);

  const [running, setRunning] = useState(false);
  const [latestRun, setLatestRun] = useState<AnalysisRun | null>(
    runs.find((r) => r.data_mode === mode) || runs[0] || null
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const modeRuns = runs.filter((r) => r.data_mode === mode);
    setLatestRun((prev) => {
      if (prev && prev.data_mode === mode && modeRuns.some((r) => r.id === prev.id)) {
        return prev;
      }
      return modeRuns[0] || null;
    });
  }, [mode, runs]);

  // AHP Pairwise Comparison State (8x8)
  const [showAhp, setShowAhp] = useState(false);
  const [ahpMatrix, setAhpMatrix] = useState<number[][]>(() => {
    const m = createIdentityMatrix(AHP_CATEGORIES.length);
    const prefs = [2, 3, 4, 3, 2, 1.5, 2, 2];
    for (let i = 0; i < AHP_CATEGORIES.length; i++) {
      for (let j = 0; j < AHP_CATEGORIES.length; j++) {
        m[i][j] = Number((prefs[i] / prefs[j]).toFixed(3));
      }
    }
    return m;
  });
  const [ahpResult, setAhpResult] = useState<AHPResult | null>(null);
  const [ahpAppliedMsg, setAhpAppliedMsg] = useState<string | null>(null);

  const handleCellChange = (row: number, col: number, val: number) => {
    const safeVal = Math.max(1 / 9, Math.min(9, val || 1));
    setAhpMatrix((prev) => {
      const next = prev.map((r) => [...r]);
      next[row][col] = Number(safeVal.toFixed(3));
      next[col][row] = Number((1 / safeVal).toFixed(4));
      return next;
    });
  };

  const handleComputeAhp = async () => {
    setError(null);
    setAhpAppliedMsg(null);
    try {
      const res = await api.computeAHP(AHP_CATEGORIES, ahpMatrix);
      setAhpResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AHP computation failed.');
    }
  };

  const handleApplyAhpWeights = async () => {
    if (!ahpResult) return;
    const updatedCriteria = criteria.map((c) => {
      const catActive = criteria.filter((x) => x.category === c.category && x.is_active);
      const catWeight = ahpResult.weights[c.category] ?? 0;
      const share =
        catActive.length > 0 && c.is_active ? Number((catWeight / catActive.length).toFixed(2)) : 0;
      return {
        ...c,
        weight: share,
        weight_source: 'ahp_derived' as const,
      };
    });
    await api.bulkUpdateCriteria(updatedCriteria);
    const sc = scenarios.find((s) => s.id === scenarioId);
    if (sc) {
      const critWeights: Record<string, number> = {};
      updatedCriteria.forEach((c) => {
        if (c.is_active) critWeights[c.id] = c.weight;
      });
      await api.saveScenario({
        ...sc,
        weight_method: 'ahp',
        category_weights: ahpResult.weights,
        criterion_weights: critWeights,
      });
    }
    setMethod('AHP-WLC');
    setAhpAppliedMsg(
      lang === 'ar'
        ? 'تم تطبيق أوزان المتجه الذاتي AHP على المعايير النشطة والسيناريو المختار.'
        : 'AHP eigenvector weights applied to active criteria and selected scenario.'
    );
    await onRefresh();
  };

  const handleRunWorkflow = async () => {
    setRunning(true);
    setError(null);
    try {
      const run = await api.runAnalysis({
        scenario_id: scenarioId,
        region_filter: regionFilter,
        data_mode: mode,
        method,
        grid_resolution_m: gridResolution,
      });
      setLatestRun(run);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis execution failed.');
    } finally {
      setRunning(false);
    }
  };

  // --- Rich Statistical Computations for Visible Spatial Suitability Dashboard ---
  const analytics = useMemo(() => {
    if (!latestRun) return null;

    const scoredCells = latestRun.grid_cells.filter(
      (c) => c.score !== null && c.suitability_class !== 'excluded'
    );
    const scores = scoredCells.map((c) => c.score as number);
    const meanScore =
      scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
    const variance =
      scores.length > 1
        ? scores.reduce((acc, s) => acc + Math.pow(s - meanScore, 2), 0) / scores.length
        : 0;
    const stdDev = Math.sqrt(variance);
    const minScore = scores.length > 0 ? Math.min(...scores) : 0;
    const maxScore = scores.length > 0 ? Math.max(...scores) : 0;

    // Score Distribution Histogram Bins
    const bins = [
      { label: '1.0–2.0', min: 1.0, max: 2.0, color: '#F97316', count: 0, area_km2: 0 },
      { label: '2.0–2.8', min: 2.0, max: 2.8, color: '#F59E0B', count: 0, area_km2: 0 },
      { label: '2.8–3.4', min: 2.8, max: 3.4, color: '#38BDF8', count: 0, area_km2: 0 },
      { label: '3.4–4.0', min: 3.4, max: 4.0, color: '#06B6D4', count: 0, area_km2: 0 },
      { label: '4.0–4.5', min: 4.0, max: 4.5, color: '#22C55E', count: 0, area_km2: 0 },
      { label: '4.5–5.0', min: 4.5, max: 5.01, color: '#10B981', count: 0, area_km2: 0 },
    ];
    scoredCells.forEach((c) => {
      const s = c.score as number;
      const b = bins.find((bin) => s >= bin.min && s < bin.max) || bins[bins.length - 1];
      b.count += 1;
      b.area_km2 = Number((b.area_km2 + c.area_km2).toFixed(2));
    });

    // Area Class Breakdown Pie
    const sum = latestRun.class_summary;
    const pieData = [
      {
        name: lang === 'ar' ? 'ملائم جداً' : 'Highly Suitable',
        value: sum.highly_suitable_km2,
        pct: sum.highly_suitable_pct,
        color: '#22C55E',
      },
      {
        name: lang === 'ar' ? 'متوسط الملاءمة' : 'Moderately Suitable',
        value: sum.moderately_suitable_km2,
        pct: sum.moderately_suitable_pct,
        color: '#38BDF8',
      },
      {
        name: lang === 'ar' ? 'ملاءمة منخفضة' : 'Low Suitability',
        value: sum.low_suitability_km2,
        pct: sum.low_suitability_pct,
        color: '#F59E0B',
      },
      {
        name: lang === 'ar' ? 'مستبعد قانونياً/بيئياً' : 'Excluded',
        value: sum.excluded_km2,
        pct: sum.excluded_pct,
        color: '#EF4444',
      },
    ];

    // Site Ranking Bar Chart Data
    const siteBars = latestRun.site_results.map((sr) => ({
      code: sr.site_code,
      name: lang === 'ar' ? sr.site_name_ar : sr.site_name_en,
      score: sr.average_score ?? 0,
      highlyPct: sr.highly_suitable_pct,
      excludedPct: sr.excluded_pct,
      terrain: sr.category_scores.terrain ?? 0,
      coastal: sr.category_scores.coastal ?? 0,
      environmental: sr.category_scores.environmental ?? 0,
      hydrological: sr.category_scores.hydrological ?? 0,
    }));

    // Category Averages across sites
    const categoryStats = CRITERION_CATEGORIES.map((cat) => {
      const vals = latestRun.site_results
        .map((sr) => sr.category_scores[cat.key])
        .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));
      const catMean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
      const catWeight = criteria
        .filter((c) => c.category === cat.key && c.is_active)
        .reduce((acc, c) => acc + c.weight, 0);
      return {
        key: cat.key,
        name: lang === 'ar' ? cat.label_ar : cat.short_en,
        mean: Number(catMean.toFixed(2)),
        weight: Number(catWeight.toFixed(1)),
      };
    });

    return {
      meanScore: Number(meanScore.toFixed(2)),
      stdDev: Number(stdDev.toFixed(2)),
      minScore: Number(minScore.toFixed(2)),
      maxScore: Number(maxScore.toFixed(2)),
      bins,
      pieData,
      siteBars,
      categoryStats,
    };
  }, [latestRun, criteria, lang]);

  // Descriptive Statistics across all active Criteria & Site Indicators
  const criteriaStatsTable = useMemo(() => {
    const active = criteria.filter((c) => c.is_active);
    return active.map((c) => {
      const rawVals = modeSites
        .map((s) => {
          const val = s.indicators[c.indicator_key];
          return typeof val === 'number' && Number.isFinite(val) ? val : null;
        })
        .filter((v): v is number => v !== null);

      const min = rawVals.length ? Math.min(...rawVals) : null;
      const max = rawVals.length ? Math.max(...rawVals) : null;
      const mean = rawVals.length
        ? rawVals.reduce((a, b) => a + b, 0) / rawVals.length
        : null;
      const sd =
        rawVals.length > 1 && mean !== null
          ? Math.sqrt(
              rawVals.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / rawVals.length
            )
          : null;

      return {
        criterion: c,
        samples: rawVals.length,
        min: min !== null ? Number(min.toFixed(2)) : null,
        max: max !== null ? Number(max.toFixed(2)) : null,
        mean: mean !== null ? Number(mean.toFixed(2)) : null,
        sd: sd !== null ? Number(sd.toFixed(2)) : null,
      };
    });
  }, [criteria, modeSites]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--nexus-border)] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--nexus-text)]">
            {lang === 'ar'
              ? 'تحليل الملاءمة المكانية المتقدم والإحصاءات الكاملة (MCDA + AHP)'
              : 'Advanced Spatial Suitability Analysis & Full Statistical Suite'}
          </h1>
          <p className="text-xs text-[var(--nexus-muted)] mt-1">
            {lang === 'ar'
              ? 'تنفيذ Weighted Overlay / WLC / AHP-WLC مع عرض مباشر لتوزيع الدرجات، المقارنات متعددة المعايير، الإحصاء الوصفي الكامل للبيانات، والتصدير بجميع صيغ GIS.'
              : 'Execute Weighted Overlay, WLC, and AHP-WLC with live score histograms, multi-criteria site analytics, full descriptive statistics across all criteria & datasets, and multi-format GIS export.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowAhp((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-accent)]"
          >
            <Calculator className="w-4 h-4 text-[var(--nexus-teal)]" />
            {showAhp
              ? lang === 'ar'
                ? 'إخفاء مصفوفة AHP'
                : 'Hide AHP Matrix'
              : lang === 'ar'
                ? 'معالج الأوزان (AHP)'
                : 'AHP Weighting Matrix'}
          </button>
          <button
            onClick={handleRunWorkflow}
            disabled={running}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] hover:bg-[var(--nexus-accent-hover)] disabled:opacity-50"
          >
            <Play className="w-4 h-4" />
            {running
              ? lang === 'ar'
                ? 'جاري تنفيذ التحليل المكاني...'
                : 'Executing Spatial Overlay...'
              : lang === 'ar'
                ? 'تشغيل خطوات التحليل (15 خطوة)'
                : 'Execute 15-Step Analysis'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-950/60 border border-red-700 text-xs text-red-200">
          {error}
        </div>
      )}

      {/* Execution Configuration Bar */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-xl p-4 text-xs">
        <div>
          <label className="block text-[var(--nexus-muted)] mb-1">
            {lang === 'ar' ? 'السيناريو التخطيطي' : 'Planning Scenario'}
          </label>
          <select
            value={scenarioId}
            onChange={(e) => setScenarioId(e.target.value)}
            className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-lg px-2.5 py-2 text-[var(--nexus-text)]"
          >
            {scenarios.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.code} · {lang === 'ar' ? sc.name_ar : sc.name_en}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[var(--nexus-muted)] mb-1">
            {lang === 'ar' ? 'نطاق الدراسة الساحلي' : 'Coastal Study Region'}
          </label>
          <select
            value={regionFilter}
            onChange={(e) =>
              setRegionFilter(e.target.value as 'all' | 'red_sea' | 'mediterranean')
            }
            className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-lg px-2.5 py-2 text-[var(--nexus-text)]"
          >
            <option value="all">{lang === 'ar' ? 'الساحلان معاً (الأحمر + المتوسط)' : 'All Egyptian Coasts'}</option>
            <option value="red_sea">{lang === 'ar' ? 'ساحل البحر الأحمر فقط' : 'Red Sea Coast Only'}</option>
            <option value="mediterranean">{lang === 'ar' ? 'ساحل البحر المتوسط فقط' : 'Mediterranean Coast Only'}</option>
          </select>
        </div>

        <div>
          <label className="block text-[var(--nexus-muted)] mb-1">
            {lang === 'ar' ? 'منهجية التحليل' : 'MCDA Method'}
          </label>
          <select
            value={method}
            onChange={(e) =>
              setMethod(e.target.value as 'Weighted Overlay' | 'WLC' | 'AHP-WLC')
            }
            className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-lg px-2.5 py-2 text-[var(--nexus-text)]"
          >
            <option value="Weighted Overlay">Weighted Overlay (Raster Grid)</option>
            <option value="WLC">Weighted Linear Combination (WLC)</option>
            <option value="AHP-WLC">AHP Eigenvector + WLC</option>
          </select>
        </div>

        <div>
          <label className="block text-[var(--nexus-muted)] mb-1">
            {lang === 'ar' ? 'دقة الخلية المكانية' : 'Raster Cell Resolution'}
          </label>
          <select
            value={gridResolution}
            onChange={(e) => setGridResolution(Number(e.target.value))}
            className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-lg px-2.5 py-2 text-[var(--nexus-text)] font-mono"
          >
            <option value={250}>250m (High Density 9×9 / site)</option>
            <option value={450}>450m (Standard 7×7 / site)</option>
            <option value={650}>650m (Rapid Screening 5×5 / site)</option>
          </select>
        </div>
      </div>

      {/* Optional AHP Pairwise Comparison Matrix */}
      {showAhp && (
        <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-teal)]/50 rounded-xl p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[var(--nexus-text)]">
                Analytical Hierarchy Process (AHP) — Saaty Pairwise Matrix (1–9)
              </h2>
              <p className="text-[var(--nexus-muted)] mt-0.5">
                {lang === 'ar'
                  ? 'عدّل نسب المقارنة الزوجية في المثلث العلوي (المثلث السفلي يُحسب تلقائياً). يجب أن تبقى نسبة الاتساق CR أقل من 0.10.'
                  : 'Edit upper-triangle ratios (lower triangle auto-reciprocates). Consistency Ratio (CR) must remain < 0.10.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleComputeAhp}
                className="px-3.5 py-1.5 rounded-lg bg-[var(--nexus-teal)] text-[var(--nexus-accent-fg)] font-semibold hover:bg-[var(--nexus-accent)]"
              >
                {lang === 'ar' ? 'حساب الأوزان ونسبة الاتساق CR' : 'Compute Eigenvector & CR'}
              </button>
              {ahpResult && ahpResult.is_consistent && (
                <button
                  onClick={handleApplyAhpWeights}
                  className="px-3.5 py-1.5 rounded-lg bg-[#22C55E] text-[#060A12] font-semibold"
                >
                  {lang === 'ar' ? 'تطبيق أوزان AHP' : 'Apply AHP Weights'}
                </button>
              )}
            </div>
          </div>

          {ahpAppliedMsg && <div className="text-[#22C55E] font-medium">{ahpAppliedMsg}</div>}

          <div className="overflow-x-auto">
            <table className="w-full text-[11px] font-mono">
              <thead>
                <tr className="border-b border-[var(--nexus-border)] text-[var(--nexus-muted)]">
                  <th className="py-2 px-2 text-start">Category</th>
                  {CRITERION_CATEGORIES.map((c) => (
                    <th key={c.key} className="py-2 px-2 text-center">
                      {c.short_en}
                    </th>
                  ))}
                  {ahpResult && <th className="py-2 px-2 text-end text-[var(--nexus-teal)]">Weight %</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--nexus-border)]/60">
                {CRITERION_CATEGORIES.map((rowCat, i) => (
                  <tr key={rowCat.key}>
                    <td className="py-1.5 px-2 text-[var(--nexus-text)] font-sans font-medium">
                      {lang === 'ar' ? rowCat.label_ar : rowCat.short_en}
                    </td>
                    {CRITERION_CATEGORIES.map((colCat, j) => (
                      <td key={colCat.key} className="py-1.5 px-1 text-center">
                        {i === j ? (
                          <span className="text-[var(--nexus-muted)]">1</span>
                        ) : i < j ? (
                          <select
                            value={ahpMatrix[i][j]}
                            onChange={(e) => handleCellChange(i, j, Number(e.target.value))}
                            className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-1 py-0.5 text-[var(--nexus-text)] w-16 text-center"
                          >
                            {[0.111, 0.143, 0.2, 0.25, 0.333, 0.5, 1, 1.5, 2, 3, 4, 5, 7, 9].map(
                              (v) => (
                                <option key={v} value={v}>
                                  {v < 1 ? `1/${Math.round(1 / v)}` : v}
                                </option>
                              )
                            )}
                          </select>
                        ) : (
                          <span className="text-[var(--nexus-muted)]">{ahpMatrix[i][j].toFixed(2)}</span>
                        )}
                      </td>
                    ))}
                    {ahpResult && (
                      <td className="py-1.5 px-2 text-end font-semibold text-[var(--nexus-teal)]">
                        {ahpResult.weights[rowCat.key]}%
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {ahpResult && (
            <div className="flex flex-wrap items-center gap-6 bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3 font-mono tabular-nums">
              <span>λmax = {ahpResult.lambda_max}</span>
              <span>CI = {ahpResult.ci}</span>
              <span>RI = {ahpResult.ri}</span>
              <span className={ahpResult.is_consistent ? 'text-[#22C55E] font-semibold' : 'text-[#EF4444] font-semibold'}>
                CR = {ahpResult.cr} ({ahpResult.is_consistent ? 'CONSISTENT < 0.10' : 'INCONSISTENT ≥ 0.10 — Adjust Ratios'})
              </span>
            </div>
          )}
        </div>
      )}

      {/* LIVE VISUAL SPATIAL SUITABILITY ANALYTICS & FULL STATISTICAL DASHBOARD */}
      {latestRun && analytics && (
        <div className="space-y-5">
          {/* 6-Card Executive Statistical KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 font-mono tabular-nums">
            <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-xl p-3.5">
              <div className="text-[11px] font-sans text-[var(--nexus-muted)]">
                {lang === 'ar' ? 'إجمالي المساحة المحللة' : 'Analyzed Study Area'}
              </div>
              <div className="text-lg font-bold text-[var(--nexus-text)] mt-1">
                {latestRun.total_study_area_km2} km²
              </div>
              <div className="text-[10px] text-[var(--nexus-muted)] mt-0.5">
                {latestRun.total_cells} {lang === 'ar' ? 'خلية راستر' : 'raster cells'}
              </div>
            </div>

            <div className="bg-[var(--nexus-surface)] border border-[#22C55E]/40 rounded-xl p-3.5">
              <div className="text-[11px] font-sans text-[#22C55E]">
                {lang === 'ar' ? 'ملائم جداً للتطوير' : 'Highly Suitable'}
              </div>
              <div className="text-lg font-bold text-[#22C55E] mt-1">
                {latestRun.class_summary.highly_suitable_pct}%
              </div>
              <div className="text-[10px] text-[var(--nexus-muted)] mt-0.5">
                {latestRun.class_summary.highly_suitable_km2} km²
              </div>
            </div>

            <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-accent)]/40 rounded-xl p-3.5">
              <div className="text-[11px] font-sans text-[var(--nexus-accent)]">
                {lang === 'ar' ? 'متوسط درجة الملاءمة' : 'Mean WLC Score'}
              </div>
              <div className="text-lg font-bold text-[var(--nexus-text)] mt-1">
                {analytics.meanScore} / 5
              </div>
              <div className="text-[10px] text-[var(--nexus-muted)] mt-0.5">
                Range {analytics.minScore}–{analytics.maxScore}
              </div>
            </div>

            <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-xl p-3.5">
              <div className="text-[11px] font-sans text-[var(--nexus-teal)]">
                {lang === 'ar' ? 'الانحراف المعياري (σ)' : 'Score Std Dev (σ)'}
              </div>
              <div className="text-lg font-bold text-[var(--nexus-text)] mt-1">
                ±{analytics.stdDev}
              </div>
              <div className="text-[10px] text-[var(--nexus-muted)] mt-0.5">
                {latestRun.method}
              </div>
            </div>

            <div className="bg-[var(--nexus-surface)] border border-rose-500/40 rounded-xl p-3.5">
              <div className="text-[11px] font-sans text-rose-400">
                {lang === 'ar' ? 'نسبة الاستبعاد البيئي' : 'Excluded Area'}
              </div>
              <div className="text-lg font-bold text-rose-400 mt-1">
                {latestRun.class_summary.excluded_pct}%
              </div>
              <div className="text-[10px] text-[var(--nexus-muted)] mt-0.5">
                {latestRun.class_summary.excluded_km2} km²
              </div>
            </div>

            <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-xl p-3.5">
              <div className="text-[11px] font-sans text-[var(--nexus-muted)]">
                {lang === 'ar' ? 'المعايير والبيانات النشطة' : 'Criteria & Datasets'}
              </div>
              <div className="text-lg font-bold text-[var(--nexus-text)] mt-1">
                {criteria.filter((c) => c.is_active).length} / {modeDatasets.length}
              </div>
              <div className="text-[10px] text-[var(--nexus-muted)] mt-0.5">
                {latestRun.site_results.length} {lang === 'ar' ? 'مواقع مرشحة' : 'sites'}
              </div>
            </div>
          </div>

          {/* Multi-Format Export Strip for Suitability Analysis & Study Areas */}
          <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="font-semibold text-[var(--nexus-text)] flex items-center gap-2">
              <Download className="w-4 h-4 text-[var(--nexus-accent)]" />
              {lang === 'ar'
                ? 'تصدير مخرجات تحليل الملاءمة ومناطق الدراسة:'
                : 'Export Suitability Results & Study Areas:'}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={api.getStudyAreaExportUrl('all', 'shapefile')}
                download
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] hover:border-[#22C55E] text-[var(--nexus-text)]"
              >
                <Layers className="w-3.5 h-3.5 text-[#22C55E]" />
                Shapefile (.zip)
              </a>
              <a
                href={api.getStudyAreaExportUrl('all', 'kmz')}
                download
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] hover:border-[#38BDF8] text-[var(--nexus-text)]"
              >
                <Globe2 className="w-3.5 h-3.5 text-[#38BDF8]" />
                KMZ
              </a>
              <a
                href={api.getStudyAreaExportUrl('run', 'geojson', latestRun.id)}
                download
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] hover:border-[var(--nexus-accent)] text-[var(--nexus-text)]"
              >
                <Layers className="w-3.5 h-3.5 text-[var(--nexus-accent)]" />
                Grid GeoJSON
              </a>
              <a
                href={api.getStudyAreaExportUrl('run', 'csv', latestRun.id)}
                download
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] hover:border-amber-400 text-[var(--nexus-text)]"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-amber-400" />
                CSV + WKT
              </a>
              <a
                href={api.getStudyAreaExportUrl('all', 'gee')}
                download
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] hover:border-purple-400 text-[var(--nexus-text)]"
              >
                <Code2 className="w-3.5 h-3.5 text-purple-400" />
                GEE (.js)
              </a>
              <button
                type="button"
                onClick={() => exportAnalysisToExcel(latestRun, criteria)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] hover:border-[#22C55E] text-[var(--nexus-text)]"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#22C55E]" />
                Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => exportSuitabilityMapPng(latestRun, latestRun.scenario_name_en)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold hover:bg-[var(--nexus-accent-hover)]"
              >
                <Download className="w-3.5 h-3.5" />
                PNG Map
              </button>
            </div>
          </div>

          {/* Row 1 Charts: Score Distribution Histogram + Suitability Area Donut */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--nexus-text)] flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-[var(--nexus-accent)]" />
                  {lang === 'ar'
                    ? 'التوزيع التكراري لدرجات الملاءمة المكانية (Raster Histogram)'
                    : 'Spatial Suitability Score Distribution Histogram'}
                </h2>
                <span className="font-mono text-[11px] text-[var(--nexus-muted)]">
                  n = {latestRun.total_cells} cells
                </span>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.bins} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--nexus-border)" />
                    <XAxis dataKey="label" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                    <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--nexus-surface)',
                        border: '1px solid var(--nexus-border)',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="count"
                      name={lang === 'ar' ? 'عدد الخلايا' : 'Cell Count'}
                      radius={[6, 6, 0, 0]}
                    >
                      {analytics.bins.map((b, idx) => (
                        <Cell key={idx} fill={b.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--nexus-text)]">
                  {lang === 'ar' ? 'توزيع فئات الملاءمة بالمساحة (كم²)' : 'Suitability Class Area Breakdown (km²)'}
                </h2>
                <span className="font-mono text-[11px] text-[var(--nexus-muted)]">
                  {latestRun.total_study_area_km2} km²
                </span>
              </div>
              <div className="h-60 w-full flex items-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={analytics.pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={54}
                      outerRadius={84}
                      paddingAngle={3}
                    >
                      {analytics.pieData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--nexus-surface)',
                        border: '1px solid var(--nexus-border)',
                        fontSize: '12px',
                      }}
                      formatter={(val) => [`${val} km²`, lang === 'ar' ? 'المساحة' : 'Area']}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Row 2 Charts: Multi-Criteria Site Comparison + Category Averages vs Weights */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[var(--nexus-text)]">
                {lang === 'ar'
                  ? 'مقارنة أداء المواقع المرشحة حسب المحاور (تضاريس · ساحل · بيئة · هيدرولوجيا)'
                  : 'Candidate Site Multi-Criteria Sub-Score Comparison'}
              </h2>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.siteBars} margin={{ top: 8, right: 10, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--nexus-border)" />
                    <XAxis dataKey="code" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                    <YAxis domain={[0, 5]} tick={{ fill: '#94A3B8', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--nexus-surface)',
                        border: '1px solid var(--nexus-border)',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="terrain" name={lang === 'ar' ? 'التضاريس' : 'Terrain'} fill="#22C55E" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="coastal" name={lang === 'ar' ? 'الساحل' : 'Coastal'} fill="#38BDF8" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="environmental" name={lang === 'ar' ? 'البيئة و LULC' : 'Env & LULC'} fill="#E5B567" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="hydrological" name={lang === 'ar' ? 'الهيدرولوجيا' : 'Hydrology'} fill="#A855F7" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[var(--nexus-text)]">
                {lang === 'ar' ? 'متوسط درجات المحاور الثمانية وأوزانها (%)' : '8 Criterion Categories: Mean Score & Weight (%)'}
              </h2>
              <div className="space-y-2.5 text-xs">
                {analytics.categoryStats.map((cs) => (
                  <div key={cs.key} className="space-y-1">
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <span className="font-sans text-[var(--nexus-text)] font-medium">{cs.name}</span>
                      <span className="text-[var(--nexus-muted)]">
                        <strong className="text-[var(--nexus-accent)]">{cs.mean}/5</strong> · Wt {cs.weight}%
                      </span>
                    </div>
                    <div className="h-2 bg-[var(--nexus-elevated)] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[var(--nexus-accent)] rounded-full"
                        style={{ width: `${Math.min(100, (cs.mean / 5) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* All-Sites Detailed Suitability Statistical Breakdown Table */}
          <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--nexus-border)] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--nexus-text)] flex items-center gap-2">
                <Table2 className="w-4 h-4 text-[var(--nexus-accent)]" />
                {lang === 'ar'
                  ? 'جدول الترتيب والإحصاء التفصيلي لجميع المواقع المرشحة'
                  : 'Complete Ranked Candidate Site Suitability Statistics'}
              </h2>
              <span className="font-mono text-[11px] text-[var(--nexus-muted)]">
                {latestRun.site_results.length} sites evaluated
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--nexus-border)] bg-[var(--nexus-elevated)]/60 text-[var(--nexus-muted)]">
                    <th className="py-2.5 px-3 text-start">{lang === 'ar' ? 'الترتيب' : 'Rank'}</th>
                    <th className="py-2.5 px-3 text-start">{lang === 'ar' ? 'الموقع المرشح' : 'Site'}</th>
                    <th className="py-2.5 px-3 text-end">{lang === 'ar' ? 'متوسط الملاءمة' : 'WLC Score'}</th>
                    <th className="py-2.5 px-3 text-end text-[#22C55E]">{lang === 'ar' ? 'ملائم جداً' : 'Highly Suit.'}</th>
                    <th className="py-2.5 px-3 text-end text-[#38BDF8]">{lang === 'ar' ? 'متوسط' : 'Moderate'}</th>
                    <th className="py-2.5 px-3 text-end text-[#F59E0B]">{lang === 'ar' ? 'منخفض' : 'Low'}</th>
                    <th className="py-2.5 px-3 text-end text-[#EF4444]">{lang === 'ar' ? 'مستبعد' : 'Excluded'}</th>
                    <th className="py-2.5 px-3 text-end">{lang === 'ar' ? 'اكتمال البيانات' : 'Completeness'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--nexus-border)]/70 font-mono tabular-nums">
                  {latestRun.site_results.map((sr) => (
                    <tr key={sr.site_id} className="hover:bg-[var(--nexus-elevated)]/50">
                      <td className="py-2.5 px-3 font-bold text-[var(--nexus-accent)]">
                        #{sr.rank ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 font-sans">
                        <div className="font-medium text-[var(--nexus-text)]">
                          {sr.site_code} · {lang === 'ar' ? sr.site_name_ar : sr.site_name_en}
                        </div>
                        <div className="text-[10.5px] text-[var(--nexus-muted)]">
                          {sr.total_area_km2} km² · {sr.coast_type === 'red_sea' ? (lang === 'ar' ? 'البحر الأحمر' : 'Red Sea') : (lang === 'ar' ? 'البحر المتوسط' : 'Mediterranean')}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-end font-bold text-[var(--nexus-text)]">
                        {sr.average_score !== null ? `${sr.average_score.toFixed(2)} / 5` : 'N/A'}
                      </td>
                      <td className="py-2.5 px-3 text-end text-[#22C55E]">
                        {sr.highly_suitable_pct}% ({sr.highly_suitable_km2} km²)
                      </td>
                      <td className="py-2.5 px-3 text-end text-[#38BDF8]">
                        {sr.moderately_suitable_pct}% ({sr.moderately_suitable_km2} km²)
                      </td>
                      <td className="py-2.5 px-3 text-end text-[#F59E0B]">
                        {sr.low_suitability_pct}% ({sr.low_suitability_km2} km²)
                      </td>
                      <td className="py-2.5 px-3 text-end text-[#EF4444]">
                        {sr.excluded_pct}% ({sr.excluded_km2} km²)
                      </td>
                      <td className="py-2.5 px-3 text-end text-[var(--nexus-text-soft)]">
                        {sr.data_completeness_pct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Complete Descriptive Statistics Table for All Criteria & Spatial Datasets */}
          <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--nexus-border)] flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[var(--nexus-text)]">
                  {lang === 'ar'
                    ? 'الإحصاء الوصفي الكامل لجميع معايير الملاءمة وطبقات البيانات (Min · Max · Mean · Std Dev)'
                    : 'Descriptive Statistics Across All Spatial Criteria & Input Datasets'}
                </h2>
                <p className="text-[11px] text-[var(--nexus-muted)] mt-0.5">
                  {lang === 'ar'
                    ? 'ملخص كمي لجميع المؤشرات المستخدمة في نموذج التراكب الموزون عبر المواقع المرشحة.'
                    : 'Quantitative statistical distribution (minimum, maximum, arithmetic mean, and standard deviation) of all active MCDA indicators.'}
                </p>
              </div>
              <span className="font-mono text-[11px] text-[var(--nexus-accent)]">
                {criteriaStatsTable.length} active criteria
              </span>
            </div>
            <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-[var(--nexus-elevated)] z-10">
                  <tr className="border-b border-[var(--nexus-border)] text-[var(--nexus-muted)]">
                    <th className="py-2.5 px-3 text-start">Code</th>
                    <th className="py-2.5 px-3 text-start">{lang === 'ar' ? 'المعيار المكاني' : 'Spatial Criterion'}</th>
                    <th className="py-2.5 px-3 text-start">{lang === 'ar' ? 'المحور' : 'Category'}</th>
                    <th className="py-2.5 px-3 text-end">{lang === 'ar' ? 'الوزن %' : 'Weight %'}</th>
                    <th className="py-2.5 px-3 text-end">{lang === 'ar' ? 'أدنى قيمة' : 'Min'}</th>
                    <th className="py-2.5 px-3 text-end">{lang === 'ar' ? 'أعلى قيمة' : 'Max'}</th>
                    <th className="py-2.5 px-3 text-end">{lang === 'ar' ? 'المتوسط' : 'Mean'}</th>
                    <th className="py-2.5 px-3 text-end">{lang === 'ar' ? 'الانحراف σ' : 'Std Dev'}</th>
                    <th className="py-2.5 px-3 text-end">{lang === 'ar' ? 'الاتجاه' : 'Direction'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--nexus-border)]/70 font-mono tabular-nums">
                  {criteriaStatsTable.map(({ criterion, min, max, mean, sd }) => (
                    <tr key={criterion.id} className="hover:bg-[var(--nexus-elevated)]/40">
                      <td className="py-2 px-3 text-[var(--nexus-accent)] font-semibold">{criterion.code}</td>
                      <td className="py-2 px-3 font-sans text-[var(--nexus-text)] font-medium">
                        {lang === 'ar' ? criterion.name_ar : criterion.name_en}
                      </td>
                      <td className="py-2 px-3 font-sans text-[var(--nexus-muted)] capitalize">
                        {criterion.category}
                      </td>
                      <td className="py-2 px-3 text-end font-semibold text-[#22C55E]">
                        {criterion.weight}%
                      </td>
                      <td className="py-2 px-3 text-end text-[var(--nexus-text-soft)]">
                        {min !== null ? min : '—'}
                      </td>
                      <td className="py-2 px-3 text-end text-[var(--nexus-text-soft)]">
                        {max !== null ? max : '—'}
                      </td>
                      <td className="py-2 px-3 text-end font-semibold text-[var(--nexus-text)]">
                        {mean !== null ? mean : '—'}
                      </td>
                      <td className="py-2 px-3 text-end text-[var(--nexus-muted)]">
                        {sd !== null ? `±${sd}` : '—'}
                      </td>
                      <td className="py-2 px-3 text-end text-[var(--nexus-muted)] capitalize">
                        {criterion.direction}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 15-Step Execution Pipeline & Validation Warnings */}
      {latestRun && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-8 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--nexus-border)] pb-3">
              <div>
                <h2 className="text-sm font-semibold text-[var(--nexus-text)]">
                  {lang === 'ar' ? 'سجل تنفيذ سير العمل المكاني (15 خطوة)' : '15-Step Spatial Processing Execution Log'}
                </h2>
                <div className="text-xs text-[var(--nexus-muted)] font-mono mt-0.5">
                  Run {latestRun.id} · {latestRun.method} · {latestRun.total_cells} cells · {latestRun.total_study_area_km2} km²
                </div>
              </div>
              <span className="text-xs font-mono text-[#22C55E]">COMPLETED</span>
            </div>

            <div className="divide-y divide-[var(--nexus-border)]/70">
              {latestRun.logs.map((entry) => (
                <div key={entry.step} className="py-2.5 flex items-start justify-between gap-4 text-xs">
                  <div className="flex items-start gap-3">
                    <span className="font-mono text-[var(--nexus-accent)] font-semibold shrink-0">
                      STEP {String(entry.step).padStart(2, '0')}
                    </span>
                    <div>
                      <div className="font-medium text-[var(--nexus-text)]">{entry.step_name}</div>
                      <div className="text-[var(--nexus-muted)] mt-0.5">{entry.message}</div>
                    </div>
                  </div>
                  <div className="shrink-0">
                    {entry.status === 'completed' ? (
                      <CheckCircle2 className="w-4 h-4 text-[#22C55E]" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-[#F59E0B]" />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Warnings & Reproducible Parameters Snapshot */}
          <div className="xl:col-span-4 space-y-4">
            <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-xl p-4 space-y-2.5 text-xs">
              <div className="font-semibold text-[var(--nexus-text)] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#F59E0B]" />
                {lang === 'ar' ? 'تحذيرات التحقق وسلامة البيانات' : 'Validation & Integrity Notices'}
              </div>
              {latestRun.warnings.length > 0 ? (
                <ul className="space-y-2 text-[var(--nexus-text-soft)]">
                  {latestRun.warnings.map((w, i) => (
                    <li key={i} className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-2.5 leading-relaxed">
                      {w}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-[#22C55E]">All datasets and authoritative masks passed validation cleanly.</div>
              )}
            </div>

            <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-xl p-4 space-y-2 text-xs">
              <div className="font-semibold text-[var(--nexus-text)]">
                {lang === 'ar' ? 'لقطة المعاملات القابلة لإعادة الإنتاج' : 'Reproducible Run Parameters'}
              </div>
              <div className="divide-y divide-[var(--nexus-border)] font-mono text-[11px]">
                <div className="py-1.5 flex justify-between">
                  <span className="text-[var(--nexus-muted)]">CRS</span>
                  <span className="text-[var(--nexus-text)]">{latestRun.parameters_snapshot.crs}</span>
                </div>
                <div className="py-1.5 flex justify-between">
                  <span className="text-[var(--nexus-muted)]">Highly Suitable ≥</span>
                  <span className="text-[#22C55E]">{latestRun.parameters_snapshot.thresholds.highly_suitable_min}</span>
                </div>
                <div className="py-1.5 flex justify-between">
                  <span className="text-[var(--nexus-muted)]">Moderate ≥</span>
                  <span className="text-[var(--nexus-accent)]">{latestRun.parameters_snapshot.thresholds.moderately_suitable_min}</span>
                </div>
                <div className="py-1.5 flex justify-between">
                  <span className="text-[var(--nexus-muted)]">Exclusion Masks</span>
                  <span className="text-[#EF4444]">{latestRun.parameters_snapshot.active_constraints.length} active</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
