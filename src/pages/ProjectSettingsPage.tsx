import { Database, Download, Lock, LogOut, Save, ShieldCheck, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, setAuthToken } from '../lib/api.ts';
import type {
  AppMode,
  AuditLogEntry,
  AuthUser,
  Language,
  ProjectSettings,
  UserRole,
} from '../shared/types.ts';

interface ProjectSettingsPageProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  settings: ProjectSettings;
  authUser: AuthUser | null;
  hasRegisteredAdmin: boolean;
  onAuthChange: (user: AuthUser | null) => Promise<void>;
  onRefresh: () => Promise<void>;
}

export function ProjectSettingsPage({
  lang,
  onChangeLang,
  settings,
  authUser,
  hasRegisteredAdmin,
  onAuthChange,
  onRefresh,
}: ProjectSettingsPageProps) {
  const [form, setForm] = useState<ProjectSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  // Auth form states
  const [authTab, setAuthTab] = useState<'login' | 'register'>(
    hasRegisteredAdmin ? 'login' : 'register'
  );
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [org, setOrg] = useState('Coastal Planning Research Team');
  const [role, setRole] = useState<UserRole>('analyst');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authMsg, setAuthMsg] = useState<string | null>(null);

  const [settingsError, setSettingsError] = useState<string | null>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    setAuthTab(hasRegisteredAdmin ? 'login' : 'register');
  }, [hasRegisteredAdmin]);

  useEffect(() => {
    api.getAuditLogs().then(setAuditLogs).catch(() => {});
  }, [settings, authUser]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setSettingsError(null);
    try {
      await api.updateSettings(form);
      await onRefresh();
      setSavedMsg(lang === 'ar' ? 'تم حفظ إعدادات المشروع.' : 'Project settings saved.');
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleModeQuickToggle = async (mode: AppMode) => {
    setSettingsError(null);
    const prev = form;
    const next = { ...form, operating_mode: mode };
    setForm(next);
    try {
      await api.updateSettings(next);
      await onRefresh();
    } catch (err) {
      setForm(prev);
      setSettingsError(err instanceof Error ? err.message : 'Unable to switch operating mode.');
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthMsg(null);
    try {
      if (!hasRegisteredAdmin) {
        const res = await api.bootstrapAdmin({
          email,
          full_name: fullName || 'Lead GIS Architect',
          password,
          organization: org,
        });
        setAuthToken(res.token);
        await onAuthChange(res.user);
        setAuthMsg('Workspace Administrator claimed and signed in.');
      } else if (authTab === 'login') {
        const res = await api.login(email, password);
        setAuthToken(res.token);
        await onAuthChange(res.user);
        setAuthMsg(`Signed in as ${res.user.full_name} (${res.user.role}).`);
      } else {
        const res = await api.register({
          email,
          full_name: fullName || 'GIS Analyst',
          password,
          role,
          organization: org,
        });
        setAuthToken(res.token);
        await onAuthChange(res.user);
        setAuthMsg(`Account created and signed in (${res.user.role}).`);
      }
      setPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    }
  };

  const handleLogout = async () => {
    await api.logout();
    setAuthToken(null);
    await onAuthChange(null);
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--nexus-border)] pb-4">
        <h1 className="text-xl font-semibold text-[var(--nexus-text)]">
          {lang === 'ar' ? 'إعدادات المشروع، الأوضاع العلمية، الصلاحيات، وسجل التدقيق' : 'Project Settings, Scientific Mode, RBAC & Audit Logs'}
        </h1>
        <p className="text-xs text-[var(--nexus-muted)] mt-1">
          {lang === 'ar'
            ? 'التبديل بين الوضع البحثي ووضع العرض التوضيحي، إدارة اللغة العربية والإنجليزية، أنظمة الإحداثيات، حسابات الباحثين، ومخطط PostGIS.'
            : 'Configure Research vs. Demonstration Mode, Arabic/English UI, default CRS, role-based analyst accounts, audit trails, and PostgreSQL/PostGIS deployment DDL.'}
        </p>
      </div>

      {/* Operating Mode & Interface Language */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
        <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-5 space-y-4">
          <div className="font-semibold text-sm text-[var(--nexus-text)] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--nexus-accent)]" />
            {lang === 'ar' ? 'الوضع العلمي للتشغيل' : 'Scientific Operating Mode'}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleModeQuickToggle('demonstration')}
              className={`p-3.5 rounded-lg border text-start transition-colors ${
                form.operating_mode === 'demonstration'
                  ? 'bg-[var(--nexus-elevated)] border-[var(--nexus-accent)] text-white'
                  : 'bg-[var(--nexus-elevated)] border-[var(--nexus-border)] text-[var(--nexus-muted)]'
              }`}
            >
              <div className="font-semibold">Demonstration Mode</div>
              <p className="text-[11px] text-[var(--nexus-muted)] mt-1 leading-relaxed">
                Uses clearly labeled illustrative Red Sea & Mediterranean coastal datasets to demonstrate the complete 15-step workflow.
              </p>
            </button>
            <button
              type="button"
              onClick={() => handleModeQuickToggle('research')}
              className={`p-3.5 rounded-lg border text-start transition-colors ${
                form.operating_mode === 'research'
                  ? 'bg-[var(--nexus-elevated)] border-[#22C55E] text-white'
                  : 'bg-[var(--nexus-elevated)] border-[var(--nexus-border)] text-[var(--nexus-muted)]'
              }`}
            >
              <div className="font-semibold text-[#22C55E]">Research Mode</div>
              <p className="text-[11px] text-[var(--nexus-muted)] mt-1 leading-relaxed">
                Strictly isolates user-uploaded & validated geospatial datasets. Never mixes illustrative data or fabricates missing indicators.
              </p>
            </button>
          </div>

          <div className="pt-2 border-t border-[var(--nexus-border)] flex items-center justify-between">
            <div>
              <div className="font-medium text-[var(--nexus-text)]">Interface Language / لغة الواجهة</div>
              <div className="text-[11px] text-[var(--nexus-muted)]">Supports full English LTR and Arabic RTL geospatial terminology.</div>
            </div>
            <div className="flex items-center bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-0.5">
              <button
                type="button"
                onClick={() => onChangeLang('en')}
                className={`px-3 py-1 rounded ${
                  lang === 'en' ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-medium' : 'text-[var(--nexus-muted)]'
                }`}
              >
                English (LTR)
              </button>
              <button
                type="button"
                onClick={() => onChangeLang('ar')}
                className={`px-3 py-1 rounded ${
                  lang === 'ar' ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-medium' : 'text-[var(--nexus-muted)]'
                }`}
              >
                العربية (RTL)
              </button>
            </div>
          </div>
        </div>

        {/* Project CRS & Metadata Form */}
        <form
          onSubmit={handleSaveSettings}
          className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-5 space-y-3"
        >
          <div className="font-semibold text-sm text-[var(--nexus-text)]">Project Parameters & Spatial Reference</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Project Name (EN)</label>
              <input
                value={form.project_name_en}
                onChange={(e) => setForm({ ...form, project_name_en: e.target.value })}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Project Name (AR)</label>
              <input
                value={form.project_name_ar}
                onChange={(e) => setForm({ ...form, project_name_ar: e.target.value })}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
              />
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Default Storage CRS</label>
              <select
                value={form.default_crs}
                onChange={(e) => setForm({ ...form, default_crs: e.target.value })}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 font-mono text-[var(--nexus-text)]"
              >
                <option value="EPSG:4326">EPSG:4326 (WGS84 Geographic)</option>
                <option value="EPSG:32636">EPSG:32636 (UTM Zone 36N)</option>
                <option value="EPSG:32635">EPSG:32635 (UTM Zone 35N)</option>
              </select>
            </div>
            <div>
              <label className="block text-[var(--nexus-muted)] mb-1">Default Grid Cell Resolution (m)</label>
              <input
                type="number"
                min={100}
                max={2000}
                step={50}
                value={form.grid_resolution_m}
                onChange={(e) => setForm({ ...form, grid_resolution_m: Number(e.target.value) })}
                className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 font-mono text-[var(--nexus-text)]"
              />
            </div>
          </div>
          <div className="flex items-center justify-between pt-2">
            {settingsError ? (
              <span className="text-rose-400">{settingsError}</span>
            ) : savedMsg ? (
              <span className="text-[#22C55E]">{savedMsg}</span>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-medium hover:bg-[var(--nexus-accent-hover)]"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>
      </div>

      {/* Authentication / Role-Based Access + PostGIS Deployment Schema */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
        <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="font-semibold text-sm text-[var(--nexus-text)] flex items-center gap-2">
              <Lock className="w-4 h-4 text-[var(--nexus-accent)]" />
              {lang === 'ar' ? 'حساب الباحث وصلاحيات الأدوار (RBAC)' : 'Analyst Authentication & Role Permissions'}
            </div>
            {authUser && (
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1 text-[var(--nexus-muted)] hover:text-[#EF4444]"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            )}
          </div>

          {authUser ? (
            <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-4 space-y-2">
              <div className="text-sm font-semibold text-[var(--nexus-text)]">{authUser.full_name}</div>
              <div className="text-[var(--nexus-muted)] font-mono">
                {authUser.email} · Role: <span className="text-[#22C55E] uppercase">{authUser.role}</span>
              </div>
              <div className="text-[var(--nexus-muted)]">{authUser.organization}</div>
            </div>
          ) : (
            <form onSubmit={handleAuthSubmit} className="space-y-3">
              {!hasRegisteredAdmin ? (
                <div className="p-2.5 rounded bg-[var(--nexus-elevated)] border border-[var(--nexus-accent)]/40 text-[var(--nexus-text-soft)]">
                  First-run setup: Claim the primary Workspace Administrator account (passwords hashed via server-side scrypt; Bearer token kept in memory).
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAuthTab('login')}
                    className={`px-3 py-1 rounded ${
                      authTab === 'login' ? 'bg-[var(--nexus-elevated)] text-[var(--nexus-accent)] font-medium' : 'text-[var(--nexus-muted)]'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthTab('register')}
                    className={`px-3 py-1 rounded ${
                      authTab === 'register' ? 'bg-[var(--nexus-elevated)] text-[var(--nexus-accent)] font-medium' : 'text-[var(--nexus-muted)]'
                    }`}
                  >
                    Register Analyst
                  </button>
                </div>
              )}

              {authError && (
                <div className="p-2 rounded bg-red-950/60 border border-red-700 text-red-200">{authError}</div>
              )}
              {authMsg && <div className="text-[#22C55E]">{authMsg}</div>}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--nexus-muted)] mb-1">Email *</label>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="researcher@institution.edu.eg"
                    className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
                  />
                </div>
                <div>
                  <label className="block text-[var(--nexus-muted)] mb-1">Password (min 8 chars) *</label>
                  <input
                    required
                    type="password"
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
                  />
                </div>
                {(!hasRegisteredAdmin || authTab === 'register') && (
                  <>
                    <div>
                      <label className="block text-[var(--nexus-muted)] mb-1">Full Name</label>
                      <input
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Dr. Ahmed Hassan"
                        className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--nexus-muted)] mb-1">Role</label>
                      <select
                        value={!hasRegisteredAdmin ? 'admin' : role}
                        disabled={!hasRegisteredAdmin}
                        onChange={(e) => setRole(e.target.value as UserRole)}
                        className="w-full bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded px-2.5 py-2 text-[var(--nexus-text)]"
                      >
                        {!hasRegisteredAdmin && <option value="admin">Admin (Lead GIS Architect)</option>}
                        <option value="analyst">Senior GIS Analyst</option>
                        <option value="reviewer">Environmental Reviewer</option>
                        <option value="viewer">Decision Viewer</option>
                      </select>
                    </div>
                  </>
                )}
              </div>

              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-medium hover:bg-[var(--nexus-accent-hover)]"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {!hasRegisteredAdmin
                  ? 'Claim Admin Account'
                  : authTab === 'login'
                    ? 'Sign In'
                    : 'Create Account'}
              </button>
            </form>
          )}
        </div>

        {/* Database Architecture & PostGIS Export */}
        <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg p-5 space-y-3">
          <div className="font-semibold text-sm text-[var(--nexus-text)] flex items-center gap-2">
            <Database className="w-4 h-4 text-[var(--nexus-teal)]" />
            Enterprise Spatial Database & Deployment Blueprint
          </div>
          <p className="text-[var(--nexus-muted)] leading-relaxed">
            Currently persisting all study regions, candidate polygons, datasets, criteria, scenarios, analysis runs, reports, and audit trails in an embedded server-side relational SQLite engine. For multi-terabyte PostGIS + GDAL/GeoServer cluster deployment, download the complete PostgreSQL + PostGIS DDL schema below.
          </p>
          <div className="bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] rounded-xl p-3 font-mono text-[11px] text-[var(--nexus-text-soft)] space-y-1">
            <div>Entities: users · projects · study_regions (GIST) · candidate_sites (GIST)</div>
            <div>spatial_datasets · suitability_criteria · exclusion_constraints · scenarios</div>
            <div>analysis_runs · site_rankings · reports · audit_logs</div>
          </div>
          <a
            href="/api/schema/postgis"
            download
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[var(--nexus-elevated)] border border-[var(--nexus-border)] text-[var(--nexus-text)] hover:border-[var(--nexus-accent)]"
          >
            <Download className="w-3.5 h-3.5 text-[var(--nexus-accent)]" />
            Download PostgreSQL + PostGIS Schema (.sql)
          </a>
        </div>
      </div>

      {/* Audit Logs */}
      <div className="bg-[var(--nexus-surface)] border border-[var(--nexus-border)] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--nexus-border)] text-sm font-semibold text-[var(--nexus-text)]">
          {lang === 'ar' ? 'سجل التدقيق وإمكانية التتبع العلمي' : 'System Audit Trail & Analysis Provenance Log'}
        </div>
        <div className="overflow-x-auto max-h-[300px] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-[var(--nexus-elevated)]">
              <tr className="border-b border-[var(--nexus-border)] text-[var(--nexus-muted)]">
                <th className="py-2 px-4 text-start font-medium">Timestamp</th>
                <th className="py-2 px-3 text-start font-medium">Actor</th>
                <th className="py-2 px-3 text-start font-medium">Action</th>
                <th className="py-2 px-3 text-start font-medium">Entity</th>
                <th className="py-2 px-4 text-start font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--nexus-border)]/70 font-mono text-[11px]">
              {auditLogs.map((log) => (
                <tr key={log.id} className="hover:bg-[var(--nexus-elevated)]/40">
                  <td className="py-2 px-4 text-[var(--nexus-muted)] whitespace-nowrap">
                    {new Date(log.created_at).toLocaleString()}
                  </td>
                  <td className="py-2 px-3 text-[var(--nexus-text)]">{log.user_email}</td>
                  <td className="py-2 px-3 text-[var(--nexus-accent)]">{log.action}</td>
                  <td className="py-2 px-3 text-[var(--nexus-text-soft)]">
                    {log.entity_type} ({log.entity_id})
                  </td>
                  <td className="py-2 px-4 font-sans text-[var(--nexus-muted)]">{log.details}</td>
                </tr>
              ))}
              {auditLogs.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-[var(--nexus-muted)] font-sans">
                    No audit entries recorded yet.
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
