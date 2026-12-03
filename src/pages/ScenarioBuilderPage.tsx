import { GitCompare, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api.ts';
import { CRITERION_CATEGORIES, normalizeWeights } from '../shared/mcda.ts';
import type {
  AnalysisRun,
  CriterionCategoryKey,
  ExclusionConstraint,
  Language,
  ProjectSettings,
  ScenarioConfig,
  SuitabilityCriterion,
} from '../shared/types.ts';

interface ScenarioBuilderPageProps {
  lang: Language;
  settings: ProjectSettings;
  scenarios: ScenarioConfig[];
  criteria: SuitabilityCriterion[];
  constraints: ExclusionConstraint[];
  onRefresh: () => Promise<void>;
}

export function ScenarioBuilderPage({
  lang,
  settings,
  scenarios,
  criteria,
  constraints,
  onRefresh,
}: ScenarioBuilderPageProps) {
  const mode = settings.operating_mode;
  const [selectedIds, setSelectedIds] = useState<string[]>(scenarios.slice(0, 3).map((s) => s.id));
  const [regionFilter, setRegionFilter] = useState<'all' | 'red_sea' | 'mediterranean'>('all');
  const [comparing, setComparing] = useState(false);
  const [comparisonData, setComparisonData] = useState<Array<{
    scenario_id: string;
    scenario_name_en: string;
    scenario_name_ar: string;
    class_summary: AnalysisRun['class_summary'];
    site_results: AnalysisRun['site_results'];
  }> | null>(null);

  // Create Custom Scenario Drawer
  const [showCreate, setShowCreate] = useState(false);
  const [nameEn, setNameEn] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [descEn, setDescEn] = useState('');
  const [highlyMin, setHighlyMin] = useState('4.0');
  const [modMin, setModMin] = useState('3.0');
  const [catWeights, setCatWeights] = useState<Record<CriterionCategoryKey, number>>({
    terrain: 12.5,
    coastal: 12.5,
    environmental: 12.5,
    hydrological: 12.5,
    transportation: 12.5,
    urban_services: 12.5,
    infrastructure: 12.5,
    legal_ownership: 12.5,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleRunComparison = async () => {
    setComparing(true);
    setError(null);
    try {
      const res = await api.compareScenarios({
        scenario_ids: selectedIds.length > 0 ? selectedIds : scenarios.map((s) => s.id),
        region_filter: regionFilter,
        data_mode: mode,
      });
      setComparisonData(res.comparisons);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to compare scenarios.');
    } finally {
      setComparing(false);
    }
  };

  const handleCreateScenario = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const normCat = normalizeWeights(catWeights) as Record<CriterionCategoryKey, number>;
      // Map category weights onto active criteria
      const critWeights: Record<string, number> = {};
      criteria.forEach((c) => {
        if (!c.is_active) return;
        const countInCat = criteria.filter((x) => x.category === c.category && x.is_active).length;
        critWeights[c.id] = countInCat > 0 ? Number((normCat[c.category] / countInCat).toFixed(2)) : 0;
      });
      await api.saveScenario({
        name_en: nameEn.trim(),
        name_ar: nameAr.trim() || nameEn.trim(),
        description_en: descEn.trim(),
        description_ar: descEn.trim(),
        is_preset: false,
        weight_method: 'user_defined',
        category_weights: normCat,
        criterion_weights: critWeights,
        active_constraint_ids: constraints.filter((c) => c.is_active).map((c) => c.id),
        thresholds: {
          highly_suitable_min: Number(highlyMin),
          moderately_suitable_min: Number(modMin),
        },
      });
      setShowCreate(false);
      setNameEn('');
      setNameAr('');
      setDescEn('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save custom scenario.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteScenario = async (id: string) => {
    setError(null);
    try {
      await api.deleteScenario(id);
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete scenario.');
    }
  };

  // Build side-by-side grouped chart data by candidate site
  const siteChartData =
    comparisonData && comparisonData.length > 0
      ? (comparisonData[0].site_results || []).map((sr) => {
          const row: Record<string, string | number> = {
            site: sr.site_code,
          };
          comparisonData.forEach((comp, idx) => {
            const match = comp.site_results.find((x) => x.site_id === sr.site_id);
            row[`s${idx}`] = match?.average_score ?? 0;
          });
          return row;
        })
      : [];

  const barColors = ['#22C55E', '#38BDF8', '#F59E0B', '#A78BFA', '#22D3EE'];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--nexus-border)] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--nexus-text)]">
            {lang === 'ar' ? 'منشئ ومقارن السيناريوهات التخطيطية' : 'Scenario Builder & Multi-Scenario Comparison'}
          </h1>
          <p className="text-xs text-[var(--nexus-muted)] mt-1">
            {lang === 'ar'
              ? 'مقارنة السيناريو البيئي، وسيناريو الوصول والمواصلات، وسيناريو البنية التحتية أو إنشاء سيناريوهات مخصصة بأوزان مستقلة.'
              : 'Configure Environmental, Accessibility, Infrastructure, and custom planning scenarios with independent weights and compare site rankings side-by-side.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-accent)]"
          >
            <Plus className="w-4 h-4 text-[var(--nexus-accent)]" />
            {lang === 'ar' ? 'سيناريو مخصص' : 'Custom Scenario'}
          </button>
          <button
            onClick={handleRunComparison}
            disabled={comparing}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] hover:bg-[var(--nexus-accent-hover)] disabled:opacity-50"
          >
            <GitCompare className="w-4 h-4" />
            {comparing ? 'Comparing...' : lang === 'ar' ? 'مقارنة السيناريوهات المحددة' : 'Compare Selected'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-950/60 border border-red-700 text-xs text-red-200">{error}</div>
      )}

      {/* Custom Scenario Creation Form */}
      {showCreate && (
        <form
          onSubmit={handleCreateScenario}
          className="bg-[var(--nexus-surface)] border border-[var(--nexus-accent)]/50 rounded-lg p-5 space-y-4 text-xs"
        >
          <div className="font-semibold text-sm text-[var(--nexus-text)]">Create Custom Planning Scenario</div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Scenario Name (EN) *</label>
              <input
                required
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                placeholder="e.g., Scenario D — Eco-Luxury Balanced"
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Scenario Name (AR)</label>
              <input
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                placeholder="السيناريو د — سياحة بيئية متوازنة"
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Highly Suitable Min Score</label>
              <input
                type="number"
                step="0.1"
                min="3"
                max="4.9"
                value={highlyMin}
                onChange={(e) => setHighlyMin(e.target.value)}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 font-mono text-[var(--nexus-text)]"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Moderate Min Score</label>
              <input
                type="number"
                step="0.1"
                min="1.5"
                max="3.9"
                value={modMin}
                onChange={(e) => setModMin(e.target.value)}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 font-mono text-[var(--nexus-text)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[var(--nexus-muted)] mb-1">Planning Rationale</label>
            <input
              value={descEn}
              onChange={(e) => setDescEn(e.target.value)}
              placeholder="Describe the weighting strategy and stakeholder priorities..."
              className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[var(--nexus-border)]">
            {CRITERION_CATEGORIES.map((cat) => (
              <div key={cat.key}>
                <label className="block text-[var(--nexus-muted)] mb-1">{cat.short_en} Weight (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={catWeights[cat.key]}
                  onChange={(e) =>
                    setCatWeights((prev) => ({ ...prev, [cat.key]: Number(e.target.value) }))
                  }
                  className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2 py-1.5 font-mono text-[var(--nexus-text)]"
                />
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-3.5 py-2 rounded border border-[var(--nexus-border)] text-[var(--nexus-text-soft)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-medium"
            >
              {saving ? 'Saving...' : 'Save Custom Scenario'}
            </button>
          </div>
        </form>
      )}

      {/* Scenario Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {scenarios.map((sc) => {
          const isSelected = selectedIds.includes(sc.id);
          return (
            <div
              key={sc.id}
              onClick={() => toggleSelect(sc.id)}
              className={`cursor-pointer bg-[var(--nexus-surface)] border rounded-lg p-5 space-y-3 transition-colors ${
                isSelected ? 'border-[var(--nexus-accent)]' : 'border-[var(--nexus-border)] hover:border-[var(--nexus-border)]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-mono text-[var(--nexus-accent)]">
                    {sc.code} · {sc.weight_method}
                  </div>
                  <h2 className="text-sm font-semibold text-[var(--nexus-text)] mt-0.5">
                    {lang === 'ar' ? sc.name_ar : sc.name_en}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => {}}
                    className="accent-[var(--nexus-accent)] w-4 h-4"
                  />
                  {!sc.is_preset && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteScenario(sc.id);
                      }}
                      className="text-[var(--nexus-muted)] hover:text-[#EF4444]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <p className="text-xs text-[var(--nexus-muted)] leading-relaxed">
                {lang === 'ar' ? sc.description_ar : sc.description_en}
              </p>

              <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-[var(--nexus-border)] text-[10px] font-mono tabular-nums">
                {CRITERION_CATEGORIES.map((cat) => (
                  <div key={cat.key} className="bg-[var(--nexus-elevated)] rounded px-1.5 py-1">
                    <div className="text-[var(--nexus-muted)] truncate">{cat.short_en}</div>
                    <div className="text-[var(--nexus-text)] font-semibold">
                      {sc.category_weights[cat.key]}%
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Side-by-Side Scenario Comparison Output */}
      {comparisonData && comparisonData.length > 0 && (
        <div className="space-y-5">
          <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[var(--nexus-text)]">
              {lang === 'ar'
                ? 'مقارنة متوسط درجات الملاءمة عبر السيناريوهات'
                : 'Cross-Scenario Candidate Score Comparison (1–5 Scale)'}
            </h2>
            <div className="h-[290px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={siteChartData} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--nexus-border)" />
                  <XAxis dataKey="site" stroke="#94A3B8" fontSize={12} />
                  <YAxis domain={[0, 5]} stroke="#94A3B8" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--nexus-surface)',
                      borderColor: '#334155',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  {comparisonData.map((comp, idx) => (
                    <Bar
                      key={comp.scenario_id}
                      dataKey={`s${idx}`}
                      name={lang === 'ar' ? comp.scenario_name_ar : comp.scenario_name_en}
                      fill={barColors[idx % barColors.length]}
                      radius={[3, 3, 0, 0]}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--nexus-border)] text-sm font-semibold text-[var(--nexus-text)]">
              {lang === 'ar' ? 'جدول مقارنة ترتيب المواقع ومساحة الفئة المثلى' : 'Side-by-Side Scenario Ranking & Suitable Area Matrix'}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--nexus-border)] text-[var(--nexus-muted)] bg-[var(--nexus-elevated)]/60">
                    <th className="py-2.5 px-4 text-start font-medium">Scenario</th>
                    <th className="py-2.5 px-3 text-end font-medium">Highly Suitable (km²)</th>
                    <th className="py-2.5 px-3 text-end font-medium">Excluded (km²)</th>
                    <th className="py-2.5 px-3 text-start font-medium">#1 Ranked Site</th>
                    <th className="py-2.5 px-3 text-start font-medium">#2 Ranked Site</th>
                    <th className="py-2.5 px-3 text-start font-medium">#3 Ranked Site</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--nexus-border)]/70">
                  {comparisonData.map((comp) => (
                    <tr key={comp.scenario_id} className="hover:bg-[var(--nexus-elevated)]/50">
                      <td className="py-3 px-4 font-medium text-[var(--nexus-text)]">
                        {lang === 'ar' ? comp.scenario_name_ar : comp.scenario_name_en}
                      </td>
                      <td className="py-3 px-3 text-end font-mono tabular-nums text-[#22C55E]">
                        {comp.class_summary.highly_suitable_km2} km² ({comp.class_summary.highly_suitable_pct}%)
                      </td>
                      <td className="py-3 px-3 text-end font-mono tabular-nums text-[#EF4444]">
                        {comp.class_summary.excluded_km2} km²
                      </td>
                      {[0, 1, 2].map((pos) => {
                        const sr = comp.site_results[pos];
                        return (
                          <td key={pos} className="py-3 px-3 font-mono tabular-nums text-[var(--nexus-text)]">
                            {sr ? `${sr.site_code} (${sr.average_score?.toFixed(2) ?? 'N/A'})` : '—'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
