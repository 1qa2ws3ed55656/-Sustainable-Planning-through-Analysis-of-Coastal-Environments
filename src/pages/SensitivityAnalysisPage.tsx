import { Activity } from 'lucide-react';
import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api.ts';
import { CRITERION_CATEGORIES } from '../shared/mcda.ts';
import type {
  Language,
  ProjectSettings,
  ScenarioConfig,
  SensitivityAnalysisResult,
} from '../shared/types.ts';

interface SensitivityAnalysisPageProps {
  lang: Language;
  settings: ProjectSettings;
  scenarios: ScenarioConfig[];
}

export function SensitivityAnalysisPage({
  lang,
  settings,
  scenarios,
}: SensitivityAnalysisPageProps) {
  const mode = settings.operating_mode;
  const [scenarioId, setScenarioId] = useState(scenarios[0]?.id || '');
  const [regionFilter, setRegionFilter] = useState<'all' | 'red_sea' | 'mediterranean'>('all');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<SensitivityAnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRunSensitivity = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await api.runSensitivity({
        scenario_id: scenarioId,
        region_filter: regionFilter,
        data_mode: mode,
        steps: [-30, -20, -10, 10, 20, 30],
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to execute sensitivity analysis.');
    } finally {
      setRunning(false);
    }
  };

  const tornadoData = result
    ? result.category_sensitivity_index.map((item) => {
        const meta = CRITERION_CATEGORIES.find((c) => c.key === item.category);
        return {
          name: lang === 'ar' ? meta?.short_ar || item.category : meta?.short_en || item.category,
          maxScoreSwing: item.max_score_swing,
          maxAreaSwing: item.max_area_swing_km2,
          rankFlips: item.rank_flips,
        };
      })
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--nexus-border)] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--nexus-text)]">
            {lang === 'ar' ? 'تحليل الحساسية لاختبار استقرار الأوزان (OAT)' : 'MCDA Weight Sensitivity Analysis (One-at-a-Time)'}
          </h1>
          <p className="text-xs text-[var(--nexus-muted)] mt-1">
            {lang === 'ar'
              ? 'تغيير وزن كل مجموعة معايير بمقدار ±10%، ±20%، ±30% مع إعادة تطبيع باقي الأوزان لقياس استقرار الترتيب والمساحات الملائمة.'
              : 'Perturbs each criterion category weight by ±10%, ±20%, and ±30% with proportional renormalization to quantify score swings, rank shifts, and suitable area deltas.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={scenarioId}
            onChange={(e) => setScenarioId(e.target.value)}
            className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-xs text-[var(--nexus-text)]"
          >
            {scenarios.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {lang === 'ar' ? s.name_ar : s.name_en}
              </option>
            ))}
          </select>
          <select
            value={regionFilter}
            onChange={(e) =>
              setRegionFilter(e.target.value as 'all' | 'red_sea' | 'mediterranean')
            }
            className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-xs text-[var(--nexus-text)]"
          >
            <option value="all">All Egyptian Coasts</option>
            <option value="red_sea">Red Sea Only</option>
            <option value="mediterranean">Mediterranean Only</option>
          </select>
          <button
            onClick={handleRunSensitivity}
            disabled={running}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] hover:bg-[var(--nexus-accent-hover)] disabled:opacity-50"
          >
            <Activity className="w-4 h-4" />
            {running ? 'Running 48 Perturbations...' : lang === 'ar' ? 'تشغيل تحليل الحساسية' : 'Run Sensitivity Sweep'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-950/60 border border-red-700 text-xs text-red-200">{error}</div>
      )}

      {!result ? (
        <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-10 text-center space-y-3">
          <div className="text-sm text-[var(--nexus-text)] font-medium">
            {lang === 'ar'
              ? 'اختر سيناريو ثم اضغط تشغيل تحليل الحساسية لتنفيذ 48 محاكاة مكانية.'
              : 'Select a baseline scenario and run the 48-iteration OAT spatial sensitivity sweep.'}
          </div>
          <p className="text-xs text-[var(--nexus-muted)] max-w-xl mx-auto">
            The backend recalculates the full Weighted Overlay grid for every weight perturbation (−30% to +30%) across all 8 criteria groups.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Sensitivity Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-4">
              <div className="text-xs text-[var(--nexus-muted)]">Baseline Highly Suitable Area</div>
              <div className="text-2xl font-mono tabular-nums font-semibold text-[#22C55E] mt-1">
                {result.base_highly_suitable_km2} km²
              </div>
            </div>
            <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-4">
              <div className="text-xs text-[var(--nexus-muted)]">Most Influential Criterion Group</div>
              <div className="text-lg font-semibold text-[var(--nexus-accent)] mt-1">
                {CRITERION_CATEGORIES.find((c) => c.key === result.category_sensitivity_index[0]?.category)
                  ?.label_en || '—'}
              </div>
              <div className="text-xs font-mono text-[var(--nexus-muted)]">
                Max score swing: ±{result.category_sensitivity_index[0]?.max_score_swing ?? 0}
              </div>
            </div>
            <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-4">
              <div className="text-xs text-[var(--nexus-muted)]">Total Perturbation Iterations</div>
              <div className="text-2xl font-mono tabular-nums font-semibold text-[var(--nexus-text)] mt-1">
                {result.perturbations.length}
              </div>
              <div className="text-xs text-[var(--nexus-muted)]">±10%, ±20%, ±30% across 8 domains</div>
            </div>
          </div>

          {/* Tornado Influence Chart */}
          <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[var(--nexus-text)]">
              {lang === 'ar'
                ? 'مؤشر تأثير المجموعات على درجات الملاءمة'
                : 'Criterion Group Influence Index (Maximum Score Swing)'}
            </h2>
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={tornadoData} layout="vertical" margin={{ top: 5, right: 24, left: 20, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--nexus-border)" />
                  <XAxis type="number" stroke="#94A3B8" fontSize={12} />
                  <YAxis dataKey="name" type="category" stroke="#94A3B8" fontSize={12} width={100} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--nexus-surface)',
                      borderColor: '#334155',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="maxScoreSwing" name="Max Score Swing" fill="#38BDF8" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Detailed Perturbation Matrix */}
          <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--nexus-border)] text-sm font-semibold text-[var(--nexus-text)]">
              {lang === 'ar' ? 'جدول تغير الترتيب ومساحة الفئة الملائمة' : 'Weight Perturbation Matrix (Rank & Area Stability)'}
            </div>
            <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-[var(--nexus-elevated)]">
                  <tr className="border-b border-[var(--nexus-border)] text-[var(--nexus-muted)]">
                    <th className="py-2.5 px-4 text-start font-medium">Category</th>
                    <th className="py-2.5 px-3 text-end font-medium">Weight Δ</th>
                    <th className="py-2.5 px-3 text-start font-medium">#1 Ranked Site</th>
                    <th className="py-2.5 px-3 text-end font-medium">Rank Shifts</th>
                    <th className="py-2.5 px-3 text-end font-medium">Highly Suitable (km²)</th>
                    <th className="py-2.5 px-4 text-end font-medium">Area Δ (km²)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--nexus-border)]/70">
                  {result.perturbations.map((row, idx) => {
                    const cat = CRITERION_CATEGORIES.find((c) => c.key === row.category);
                    return (
                      <tr key={idx} className="hover:bg-[var(--nexus-elevated)]/50">
                        <td className="py-2 px-4 text-[var(--nexus-text)]">
                          {lang === 'ar' ? cat?.label_ar : cat?.label_en}
                        </td>
                        <td className="py-2 px-3 text-end font-mono tabular-nums text-[var(--nexus-accent)]">
                          {row.perturbation_pct > 0 ? `+${row.perturbation_pct}%` : `${row.perturbation_pct}%`}
                        </td>
                        <td className="py-2 px-3 text-[var(--nexus-text)]">
                          {lang === 'ar' ? row.top_site_name_ar : row.top_site_name_en}
                        </td>
                        <td
                          className={`py-2 px-3 text-end font-mono tabular-nums ${
                            row.rank_changes > 0 ? 'text-[#F59E0B] font-semibold' : 'text-[#22C55E]'
                          }`}
                        >
                          {row.rank_changes}
                        </td>
                        <td className="py-2 px-3 text-end font-mono tabular-nums text-[var(--nexus-text)]">
                          {row.highly_suitable_km2}
                        </td>
                        <td
                          className={`py-2 px-4 text-end font-mono tabular-nums ${
                            row.highly_suitable_delta_km2 > 0
                              ? 'text-[#22C55E]'
                              : row.highly_suitable_delta_km2 < 0
                                ? 'text-[#EF4444]'
                                : 'text-[var(--nexus-muted)]'
                          }`}
                        >
                          {row.highly_suitable_delta_km2 > 0
                            ? `+${row.highly_suitable_delta_km2}`
                            : row.highly_suitable_delta_km2}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
