import { Plus, RotateCcw, Save, Sliders, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api.ts';
import { CRITERION_CATEGORIES, normalizeWeights } from '../shared/mcda.ts';
import type {
  CandidatePhysicalIndicators,
  CriterionCategoryKey,
  Language,
  SpatialDataset,
  SuitabilityCriterion,
} from '../shared/types.ts';

interface CriteriaManagementPageProps {
  lang: Language;
  criteria: SuitabilityCriterion[];
  datasets: SpatialDataset[];
  onRefresh: () => Promise<void>;
}

export function CriteriaManagementPage({
  lang,
  criteria,
  datasets,
  onRefresh,
}: CriteriaManagementPageProps) {
  const [localCriteria, setLocalCriteria] = useState<SuitabilityCriterion[]>(criteria);
  const [categoryFilter, setCategoryFilter] = useState<'all' | CriterionCategoryKey>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Add criterion fields
  const [newNameEn, setNewNameEn] = useState('');
  const [newNameAr, setNewNameAr] = useState('');
  const [newCategory, setNewCategory] = useState<CriterionCategoryKey>('terrain');
  const [newDirection, setNewDirection] = useState<'benefit' | 'cost'>('benefit');
  const [newWeight, setNewWeight] = useState('5');
  const [newIndicator, setNewIndicator] =
    useState<keyof CandidatePhysicalIndicators>('mean_slope_deg');
  const [newSource, setNewSource] = useState('');

  useEffect(() => {
    setLocalCriteria(criteria);
  }, [criteria]);

  const activeWeightSum = localCriteria
    .filter((c) => c.is_active && !c.is_exclusion)
    .reduce((sum, c) => sum + Number(c.weight || 0), 0);

  const visibleCriteria = localCriteria.filter(
    (c) => categoryFilter === 'all' || c.category === categoryFilter
  );

  const handleWeightChange = (id: string, value: number) => {
    setLocalCriteria((prev) =>
      prev.map((c) => (c.id === id ? { ...c, weight: value, weight_source: 'user_defined' } : c))
    );
  };

  const handleToggleActive = (id: string) => {
    setLocalCriteria((prev) =>
      prev.map((c) => (c.id === id ? { ...c, is_active: !c.is_active } : c))
    );
  };

  const handleNormalizeAll = () => {
    const raw: Record<string, number> = {};
    localCriteria.forEach((c) => {
      if (c.is_active && !c.is_exclusion) raw[c.id] = c.weight;
    });
    const norm = normalizeWeights(raw);
    setLocalCriteria((prev) =>
      prev.map((c) =>
        norm[c.id] !== undefined ? { ...c, weight: Number(norm[c.id].toFixed(2)) } : c
      )
    );
  };

  const handleSaveAll = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      await api.bulkUpdateCriteria(localCriteria);
      await onRefresh();
      setStatusMsg(lang === 'ar' ? 'تم حفظ المعايير والأوزان بنجاح.' : 'Criteria configuration saved to database.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddCriterion = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.saveCriterion({
        name_en: newNameEn.trim(),
        name_ar: newNameAr.trim() || newNameEn.trim(),
        category: newCategory,
        direction: newDirection,
        weight: Number(newWeight),
        weight_source: 'user_defined',
        indicator_key: newIndicator,
        data_source: newSource.trim() || 'User Defined Criterion',
        data_quality: 'illustrative',
      });
      setShowAdd(false);
      setNewNameEn('');
      setNewNameAr('');
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    await api.deleteCriterion(id);
    await onRefresh();
  };

  const editingCriterion = localCriteria.find((c) => c.id === editingId) || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--nexus-border)] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--nexus-text)]">
            {lang === 'ar' ? 'محرك إدارة المعايير المكانية (8 مجموعات)' : 'Spatial Suitability Criteria Management Engine'}
          </h1>
          <p className="text-xs text-[var(--nexus-muted)] mt-1">
            {lang === 'ar'
              ? 'إدارة المعايير عبر المجموعات الثمانية، ضبط الأوزان النسبية، اتجاه المنفعة/التكلفة، وفترات التصنيف المخصصة (1–5).'
              : 'Configure criteria across all 8 coastal domains, adjust relative weights (Σ = 100%), benefit/cost direction, and custom 1–5 reclassification intervals.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleNormalizeAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-md bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-accent)]"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[var(--nexus-accent)]" />
            {lang === 'ar' ? 'تطبيع الأوزان إلى 100%' : 'Normalize to 100%'}
          </button>
          <button
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-md bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-accent)]"
          >
            <Plus className="w-3.5 h-3.5 text-[var(--nexus-accent)]" />
            {lang === 'ar' ? 'إضافة معيار' : 'Add Criterion'}
          </button>
          <button
            onClick={handleSaveAll}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] hover:bg-[var(--nexus-accent-hover)] disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : lang === 'ar' ? 'حفظ التكوين' : 'Save Configuration'}
          </button>
        </div>
      </div>

      {/* Weight Sum Verification Bar */}
      <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-3">
          <Sliders className="w-4 h-4 text-[var(--nexus-accent)]" />
          <span className="text-[var(--nexus-text-soft)]">
            {lang === 'ar' ? 'مجموع أوزان المعايير النشطة:' : 'Active Criteria Weight Sum:'}
          </span>
          <span
            className={`font-mono tabular-nums text-base font-semibold ${
              Math.abs(activeWeightSum - 100) < 0.2 ? 'text-[#22C55E]' : 'text-[#F59E0B]'
            }`}
          >
            {activeWeightSum.toFixed(2)}%
          </span>
          {Math.abs(activeWeightSum - 100) >= 0.2 && (
            <span className="text-[#F59E0B]">
              ({lang === 'ar' ? 'اضغط تطبيع لضبط المجموع على 100%' : 'Click Normalize to scale exactly to 100%'})
            </span>
          )}
        </div>
        {statusMsg && <div className="text-[#22C55E] font-medium">{statusMsg}</div>}
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 bg-[var(--nexus-surface)] border border-[var(--nexus-border)] p-1.5 rounded-lg text-xs">
        <button
          onClick={() => setCategoryFilter('all')}
          className={`px-3 py-1.5 rounded transition-colors ${
            categoryFilter === 'all'
              ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-medium'
              : 'text-[var(--nexus-text-soft)] hover:bg-[var(--nexus-elevated)]'
          }`}
        >
          {lang === 'ar' ? 'الكل' : 'All 8 Groups'} ({localCriteria.length})
        </button>
        {CRITERION_CATEGORIES.map((cat) => (
          <button
            key={cat.key}
            onClick={() => setCategoryFilter(cat.key)}
            className={`px-2.5 py-1.5 rounded transition-colors ${
              categoryFilter === cat.key
                ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-medium'
                : 'text-[var(--nexus-text-soft)] hover:bg-[var(--nexus-elevated)]'
            }`}
          >
            {lang === 'ar' ? cat.short_ar : cat.short_en}
          </button>
        ))}
      </div>

      {/* Add Criterion Drawer */}
      {showAdd && (
        <form
          onSubmit={handleAddCriterion}
          className="bg-[var(--nexus-surface)] border border-[var(--nexus-accent)]/50 rounded-lg p-5 space-y-3 text-xs"
        >
          <div className="font-semibold text-sm text-[var(--nexus-text)]">Create Custom Suitability Criterion</div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Criterion Name (EN) *</label>
              <input
                required
                value={newNameEn}
                onChange={(e) => setNewNameEn(e.target.value)}
                placeholder="e.g., Seaport Logistics Proximity"
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Criterion Name (AR)</label>
              <input
                value={newNameAr}
                onChange={(e) => setNewNameAr(e.target.value)}
                placeholder="القرب من الموانئ البحرية"
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Category Group</label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as CriterionCategoryKey)}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
              >
                {CRITERION_CATEGORIES.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label_en}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Direction</label>
              <select
                value={newDirection}
                onChange={(e) => setNewDirection(e.target.value as 'benefit' | 'cost')}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
              >
                <option value="benefit">Benefit (Higher Better)</option>
                <option value="cost">Cost (Lower Better)</option>
              </select>
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Mapped Indicator Field</label>
              <select
                value={newIndicator}
                onChange={(e) =>
                  setNewIndicator(e.target.value as keyof CandidatePhysicalIndicators)
                }
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)] font-mono"
              >
                <option value="seaport_distance_km">seaport_distance_km</option>
                <option value="terrain_ruggedness_index">terrain_ruggedness_index</option>
                <option value="shoreline_change_m_yr">shoreline_change_m_yr</option>
                <option value="vegetation_ndvi">vegetation_ndvi</option>
                <option value="flow_accumulation_index">flow_accumulation_index</option>
                <option value="mean_slope_deg">mean_slope_deg</option>
              </select>
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Initial Weight (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={newWeight}
                onChange={(e) => setNewWeight(e.target.value)}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)] font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-3 py-1.5 rounded border border-[var(--nexus-border)] text-[var(--nexus-text-soft)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-medium"
            >
              Add Criterion
            </button>
          </div>
        </form>
      )}

      {/* Criteria Table */}
      <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--nexus-border)] text-[var(--nexus-muted)] bg-[var(--nexus-elevated)]/60">
                <th className="py-2.5 px-3 text-center font-medium">Active</th>
                <th className="py-2.5 px-3 text-start font-medium">Criterion & Category</th>
                <th className="py-2.5 px-3 text-start font-medium">Method & Direction</th>
                <th className="py-2.5 px-3 text-start font-medium">Input Dataset</th>
                <th className="py-2.5 px-3 text-end font-medium">Weight (%)</th>
                <th className="py-2.5 px-3 text-start font-medium">Weight Source</th>
                <th className="py-2.5 px-3 text-end font-medium">Intervals</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--nexus-border)]/70">
              {visibleCriteria.map((c) => {
                const catMeta = CRITERION_CATEGORIES.find((x) => x.key === c.category);
                return (
                  <tr key={c.id} className="hover:bg-[var(--nexus-elevated)]/50">
                    <td className="py-2.5 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={c.is_active}
                        onChange={() => handleToggleActive(c.id)}
                        className="accent-[var(--nexus-accent)] w-4 h-4"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[var(--nexus-text)]">
                        <span className="font-mono text-[var(--nexus-accent)] me-1.5">{c.code}</span>
                        {lang === 'ar' ? c.name_ar : c.name_en}
                      </div>
                      <div className="text-[11px] text-[var(--nexus-muted)]">
                        {lang === 'ar' ? catMeta?.label_ar : catMeta?.label_en} · {c.data_quality}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-[var(--nexus-text-soft)]">
                      <div>{c.evaluation_method}</div>
                      <div className="text-[11px] text-[var(--nexus-muted)]">
                        {c.direction === 'benefit' ? 'Benefit (+)' : 'Cost (−)'}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        value={c.input_dataset_id || ''}
                        onChange={(e) => {
                          const ds = datasets.find((d) => d.id === e.target.value);
                          setLocalCriteria((prev) =>
                            prev.map((item) =>
                              item.id === c.id
                                ? {
                                    ...item,
                                    input_dataset_id: ds?.id || null,
                                    input_dataset_name: ds?.name || 'Unassigned',
                                  }
                                : item
                            )
                          );
                        }}
                        className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl px-2 py-1 text-[11px] text-[var(--nexus-text-soft)] max-w-[180px]"
                      >
                        <option value="">Unassigned</option>
                        {datasets.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-3 text-end">
                      <div className="inline-flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.5}
                          disabled={!c.is_active}
                          value={c.weight}
                          onChange={(e) => handleWeightChange(c.id, Number(e.target.value))}
                          className="w-20 bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2 py-1 text-end font-mono tabular-nums text-[var(--nexus-text)] disabled:opacity-40"
                        />
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-[var(--nexus-muted)]">
                      {c.weight_source}
                    </td>
                    <td className="py-2.5 px-3 text-end space-x-2">
                      <button
                        onClick={() => setEditingId(editingId === c.id ? null : c.id)}
                        className="text-[var(--nexus-accent)] hover:text-[var(--nexus-teal)]"
                      >
                        {editingId === c.id ? 'Close' : 'Scale (1–5)'}
                      </button>
                      <button
                        onClick={() => handleDelete(c.id)}
                        className="text-[var(--nexus-muted)] hover:text-[#EF4444]"
                        title="Remove"
                      >
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Custom 1–5 Reclassification Interval Editor */}
      {editingCriterion && (
        <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-accent)]/50 rounded-lg p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <div className="font-semibold text-sm text-[var(--nexus-text)]">
              Custom Reclassification Intervals (1–5 Scale): {editingCriterion.code} —{' '}
              {lang === 'ar' ? editingCriterion.name_ar : editingCriterion.name_en}
            </div>
            <button
              onClick={() => setEditingId(null)}
              className="text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            {editingCriterion.intervals.map((iv, idx) => (
              <div key={idx} className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3 space-y-2">
                <div className="font-mono text-[var(--nexus-accent)] font-semibold">
                  Score {iv.score} · {lang === 'ar' ? iv.label_ar : iv.label_en}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-[var(--nexus-muted)]">Min ({iv.unit})</label>
                    <input
                      type="number"
                      step="0.1"
                      value={iv.min}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setLocalCriteria((prev) =>
                          prev.map((c) => {
                            if (c.id !== editingCriterion.id) return c;
                            const nextIv = [...c.intervals];
                            nextIv[idx] = { ...nextIv[idx], min: val };
                            return { ...c, intervals: nextIv };
                          })
                        );
                      }}
                      className="w-full bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded px-2 py-1 font-mono text-[var(--nexus-text)]"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-[var(--nexus-muted)]">Max ({iv.unit})</label>
                    <input
                      type="number"
                      step="0.1"
                      value={iv.max}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setLocalCriteria((prev) =>
                          prev.map((c) => {
                            if (c.id !== editingCriterion.id) return c;
                            const nextIv = [...c.intervals];
                            nextIv[idx] = { ...nextIv[idx], max: val };
                            return { ...c, intervals: nextIv };
                          })
                        );
                      }}
                      className="w-full bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded px-2 py-1 font-mono text-[var(--nexus-text)]"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
