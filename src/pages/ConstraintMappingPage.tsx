import { Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api.ts';
import type {
  ExclusionConstraint,
  Language,
  ProjectSettings,
  StudyRegion,
} from '../shared/types.ts';

interface ConstraintMappingPageProps {
  lang: Language;
  settings: ProjectSettings;
  regions: StudyRegion[];
  constraints: ExclusionConstraint[];
  onRefresh: () => Promise<void>;
}

export function ConstraintMappingPage({
  lang,
  settings,
  regions,
  constraints,
  onRefresh,
}: ConstraintMappingPageProps) {
  const mode = settings.operating_mode;
  const modeConstraints = constraints.filter((c) => c.data_mode === mode);

  const [showAdd, setShowAdd] = useState(false);
  const [nameEn, setNameEn] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [type, setType] = useState<ExclusionConstraint['constraint_type']>('protected_area');
  const [authority, setAuthority] = useState('');
  const [bufferM, setBufferM] = useState('300');
  const [regionId, setRegionId] = useState('reg-red-sea');
  const [lat, setLat] = useState('25.25');
  const [lng, setLng] = useState('34.78');
  const [verified, setVerified] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleToggle = async (c: ExclusionConstraint) => {
    setError(null);
    try {
      await api.saveConstraint({ ...c, is_active: !c.is_active });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update exclusion constraint.');
    }
  };

  const handleBufferUpdate = async (c: ExclusionConstraint, nextBuffer: number) => {
    setError(null);
    try {
      await api.saveConstraint({ ...c, buffer_meters: Math.max(0, nextBuffer) });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update buffer distance.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.saveConstraint({
        name_en: nameEn.trim(),
        name_ar: nameAr.trim() || nameEn.trim(),
        constraint_type: type,
        authority_source: authority.trim() || 'User Verified Constraint Layer',
        buffer_meters: Number(bufferM),
        region_id: regionId,
        lat: Number(lat),
        lng: Number(lng),
        is_active: true,
        is_verified_authoritative: verified,
        data_mode: mode,
        documentation_en: `Exclusion mask supplied by ${authority.trim() || 'user'} with ${bufferM}m statutory buffer.`,
      });
      setShowAdd(false);
      setNameEn('');
      setNameAr('');
      setAuthority('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create exclusion layer.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await api.deleteConstraint(id);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete exclusion layer.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--nexus-border)] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--nexus-text)]">
            {lang === 'ar' ? 'خرائط القيود والاستبعاد البيئي والقانوني' : 'Independent Constraint Mapping & Exclusion Masks'}
          </h1>
          <p className="text-xs text-[var(--nexus-muted)] mt-1">
            {lang === 'ar'
              ? 'طبقات استبعاد حاسمة (المحميات، حرم الشاطئ، مخرات السيول، الأراضي المحظورة) تُطبق بمعزل عن أوزان التفضيل.'
              : 'Hard binary exclusion masks applied separately from preference criteria. A restricted parcel can never become suitable regardless of other scores.'}
          </p>
        </div>

        <button
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] hover:bg-[var(--nexus-accent-hover)]"
        >
          <Plus className="w-4 h-4" />
          {lang === 'ar' ? 'إضافة طبقة استبعاد' : 'Add Exclusion Layer'}
        </button>
      </div>

      {/* Authoritative Integrity Notice */}
      <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-4 flex items-start gap-3 text-xs text-[var(--nexus-text-soft)]">
        <ShieldAlert className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          {lang === 'ar'
            ? 'مبدأ النزاهة القانونية: لا يتم اختلاق الحدود الرسمية للمحميات أو ملكيات الأراضي أو مسافات حرم الشاطئ. الطبقات المعروضة في وضع العرض التوضيحي إرشادية فقط ويجب استبدالها ببيانات رسمية موثقة من جهاز شؤون البيئة وهيئة حماية الشواطئ في الوضع البحثي.'
            : 'Legal & Scientific Integrity Rule: Scope never invents official legal boundaries, cadastral ownership, or statutory setback lines. Demonstration Mode masks are clearly labeled as illustrative placeholders; supply verified authoritative layers in Research Mode.'}
        </p>
      </div>

      {showAdd && (
        <form
          onSubmit={handleCreate}
          className="bg-[var(--nexus-surface)] border border-[var(--nexus-accent)]/50 rounded-lg p-5 space-y-4 text-xs"
        >
          <div className="font-semibold text-sm text-[var(--nexus-text)]">Register Independent Exclusion Mask</div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Constraint Name (EN) *</label>
              <input
                required
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                placeholder="e.g., Wadi El Gemal Marine Buffer"
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Constraint Name (AR)</label>
              <input
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                placeholder="نطاق حماية وادي الجمال"
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Constraint Category</label>
              <select
                value={type}
                onChange={(e) =>
                  setType(e.target.value as ExclusionConstraint['constraint_type'])
                }
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
              >
                <option value="protected_area">Protected Area</option>
                <option value="coastal_setback">Coastal Setback</option>
                <option value="flash_flood">High-Risk Flash Flood Zone</option>
                <option value="restricted_land">Restricted / Prohibited Land</option>
                <option value="ecological_habitat">Sensitive Ecological Habitat</option>
              </select>
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Authoritative Source *</label>
              <input
                required
                value={authority}
                onChange={(e) => setAuthority(e.target.value)}
                placeholder="e.g., EEAA Official Decree / SPA"
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Setback Buffer (meters)</label>
              <input
                type="number"
                min={0}
                value={bufferM}
                onChange={(e) => setBufferM(e.target.value)}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)] font-mono"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Study Region</label>
              <select
                value={regionId}
                onChange={(e) => setRegionId(e.target.value)}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
              >
                {regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name_en}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Center Lat (°N)</label>
              <input
                type="number"
                step="0.001"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)] font-mono"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Center Lng (°E)</label>
              <input
                type="number"
                step="0.001"
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)] font-mono"
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-[var(--nexus-text)]">
                <input
                  type="checkbox"
                  checked={verified}
                  onChange={(e) => setVerified(e.target.checked)}
                  className="accent-[var(--nexus-accent)]"
                />
                Verified Authoritative Legal Layer
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-3.5 py-2 rounded border border-[var(--nexus-border)] text-[var(--nexus-text-soft)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-medium"
            >
              {saving ? 'Saving...' : 'Save Exclusion Layer'}
            </button>
          </div>
        </form>
      )}

      {error && (
        <div className="p-3 rounded-lg bg-red-950/60 border border-red-700 text-xs text-red-200">{error}</div>
      )}

      {/* Exclusion Layers Table */}
      <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--nexus-border)] text-[var(--nexus-muted)] bg-[var(--nexus-elevated)]/60">
                <th className="py-2.5 px-4 text-center font-medium">Active</th>
                <th className="py-2.5 px-4 text-start font-medium">Exclusion Layer</th>
                <th className="py-2.5 px-3 text-start font-medium">Category</th>
                <th className="py-2.5 px-3 text-end font-medium">Buffer (m)</th>
                <th className="py-2.5 px-3 text-end font-medium">Area (km²)</th>
                <th className="py-2.5 px-3 text-start font-medium">Verification & Source</th>
                <th className="py-2.5 px-4 text-end font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--nexus-border)]/70">
              {modeConstraints.map((c) => (
                <tr key={c.id} className="hover:bg-[var(--nexus-elevated)]/50">
                  <td className="py-3 px-4 text-center">
                    <input
                      type="checkbox"
                      checked={c.is_active}
                      onChange={() => handleToggle(c)}
                      className="accent-[#EF4444] w-4 h-4"
                    />
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-[var(--nexus-text)]">
                      <span className="font-mono text-[#EF4444] me-1.5">{c.code}</span>
                      {lang === 'ar' ? c.name_ar : c.name_en}
                    </div>
                    <div className="text-[11px] text-[var(--nexus-muted)] mt-0.5">
                      {lang === 'ar' ? c.documentation_ar : c.documentation_en}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-[var(--nexus-text-soft)] font-mono text-[11px]">
                    {c.constraint_type.replace('_', ' ')}
                  </td>
                  <td className="py-3 px-3 text-end">
                    <input
                      type="number"
                      min={0}
                      step={50}
                      defaultValue={c.buffer_meters}
                      onBlur={(e) => handleBufferUpdate(c, Number(e.target.value))}
                      className="w-20 bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2 py-1 text-end font-mono tabular-nums text-[var(--nexus-text)]"
                    />
                  </td>
                  <td className="py-3 px-3 text-end font-mono tabular-nums text-[var(--nexus-text)]">
                    {c.area_km2}
                  </td>
                  <td className="py-3 px-3">
                    <div
                      className={
                        c.is_verified_authoritative ? 'text-[#22C55E] font-medium' : 'text-[#F59E0B]'
                      }
                    >
                      {c.is_verified_authoritative ? 'Verified Authoritative' : 'Illustrative Placeholder'}
                    </div>
                    <div className="text-[11px] text-[var(--nexus-muted)]">{c.authority_source}</div>
                  </td>
                  <td className="py-3 px-4 text-end">
                    <button
                      onClick={() => handleDelete(c.id)}
                      className="p-1 text-[var(--nexus-muted)] hover:text-[#EF4444]"
                      title="Delete Constraint"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {modeConstraints.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[var(--nexus-muted)]">
                    No exclusion layers defined in current mode. Click "Add Exclusion Layer" to upload verified boundaries.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
