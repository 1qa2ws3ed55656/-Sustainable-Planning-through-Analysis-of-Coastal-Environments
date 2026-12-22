import {
  Activity,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Compass,
  Database,
  FileBarChart2,
  FolderKanban,
  GitCompare,
  Globe,
  Globe2,
  Layers,
  LayoutDashboard,
  Map,
  Menu,
  Moon,
  Palette,
  PlayCircle,
  Satellite,
  Settings,
  ShieldAlert,
  Sliders,
  Sun,
  User,
  X,
} from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { api, type WorkspacePayload } from './lib/api.ts';
import { NAV_GROUPS, NAV_ITEMS, t } from './shared/i18n.ts';
import type { AuthUser, Language, NavPageId } from './shared/types.ts';

const CoastalExplorerPage = lazy(() =>
  import('./pages/CoastalExplorerPage.tsx').then((m) => ({ default: m.CoastalExplorerPage }))
);
const ConstraintMappingPage = lazy(() =>
  import('./pages/ConstraintMappingPage.tsx').then((m) => ({ default: m.ConstraintMappingPage }))
);
const CriteriaManagementPage = lazy(() =>
  import('./pages/CriteriaManagementPage.tsx').then((m) => ({ default: m.CriteriaManagementPage }))
);
const DataCatalogPage = lazy(() =>
  import('./pages/DataCatalogPage.tsx').then((m) => ({ default: m.DataCatalogPage }))
);
const DataSourcesPage = lazy(() =>
  import('./pages/DataSourcesPage.tsx').then((m) => ({ default: m.DataSourcesPage }))
);
const ExecutiveOverviewPage = lazy(() =>
  import('./pages/ExecutiveOverviewPage.tsx').then((m) => ({ default: m.ExecutiveOverviewPage }))
);
const GeePlatformPage = lazy(() =>
  import('./pages/GeePlatformPage.tsx').then((m) => ({ default: m.GeePlatformPage }))
);
const ProjectSettingsPage = lazy(() =>
  import('./pages/ProjectSettingsPage.tsx').then((m) => ({ default: m.ProjectSettingsPage }))
);
const RemoteSensingGeePage = lazy(() =>
  import('./pages/RemoteSensingGeePage.tsx').then((m) => ({ default: m.RemoteSensingGeePage }))
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage.tsx').then((m) => ({ default: m.ReportsPage }))
);
const ResultsMapsPage = lazy(() =>
  import('./pages/ResultsMapsPage.tsx').then((m) => ({ default: m.ResultsMapsPage }))
);
const ScenarioBuilderPage = lazy(() =>
  import('./pages/ScenarioBuilderPage.tsx').then((m) => ({ default: m.ScenarioBuilderPage }))
);
const SensitivityAnalysisPage = lazy(() =>
  import('./pages/SensitivityAnalysisPage.tsx').then((m) => ({ default: m.SensitivityAnalysisPage }))
);
const SiteComparisonPage = lazy(() =>
  import('./pages/SiteComparisonPage.tsx').then((m) => ({ default: m.SiteComparisonPage }))
);
const StudyAreasPage = lazy(() =>
  import('./pages/StudyAreasPage.tsx').then((m) => ({ default: m.StudyAreasPage }))
);
const SuitabilityAnalysisPage = lazy(() =>
  import('./pages/SuitabilityAnalysisPage.tsx').then((m) => ({ default: m.SuitabilityAnalysisPage }))
);

type StudioThemeId = 'obsidian-gold' | 'abyssal-emerald' | 'coastal-light';

const STUDIO_THEMES: Array<{
  id: StudioThemeId;
  ar: string;
  en: string;
  swatch: string;
  isDark: boolean;
}> = [
  { id: 'obsidian-gold', ar: 'ذهبي', en: 'Gold', swatch: '#E5B567', isDark: true },
  { id: 'abyssal-emerald', ar: 'زمردي', en: 'Emerald', swatch: '#10B981', isDark: true },
  { id: 'coastal-light', ar: 'فاتح', en: 'Light', swatch: '#EAE6DC', isDark: false },
];

const PAGE_ICONS: Record<NavPageId, React.ComponentType<{ className?: string }>> = {
  overview: LayoutDashboard,
  explorer: Compass,
  'gee-platform': Globe2,
  'earth-observation': Satellite,
  'study-areas': Map,
  'data-catalog': FolderKanban,
  criteria: Sliders,
  analysis: PlayCircle,
  constraints: ShieldAlert,
  scenarios: GitCompare,
  sensitivity: Activity,
  comparison: BarChart3,
  results: Layers,
  reports: FileBarChart2,
  'data-sources': Database,
  settings: Settings,
};

const QUICK_TOP_LINKS: Array<{ id: NavPageId; ar: string; en: string }> = [
  { id: 'explorer', ar: 'الخريطة التفاعلية', en: 'GIS Explorer' },
  { id: 'gee-platform', ar: 'منصة GEE', en: 'GEE Platform' },
  { id: 'earth-observation', ar: 'الاستشعار والطيفي', en: 'RS & Spectral' },
  { id: 'analysis', ar: 'تحليل الملاءمة', en: 'Suitability' },
  { id: 'reports', ar: 'التقارير', en: 'Reports' },
];

export default function App() {
  const [lang, setLang] = useState<Language>('ar');
  const [activePage, setActivePage] = useState<NavPageId>('explorer');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [railCollapsed, setRailCollapsed] = useState(true);
  const [theme, setTheme] = useState<StudioThemeId>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('nexus-studio-theme') as StudioThemeId | null;
      if (saved === 'obsidian-gold' || saved === 'abyssal-emerald' || saved === 'coastal-light') {
        return saved;
      }
    }
    return 'obsidian-gold';
  });

  const [workspace, setWorkspace] = useState<WorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [hasRegisteredAdmin, setHasRegisteredAdmin] = useState(false);

  const fetchWorkspace = useCallback(async () => {
    try {
      const data = await api.getWorkspace();
      setWorkspace(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach GIS backend.');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchAuth = useCallback(async () => {
    try {
      const st = await api.getAuthStatus();
      setAuthUser(st.user);
      setHasRegisteredAdmin(st.has_registered_admin);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchWorkspace();
    fetchAuth();
  }, [fetchWorkspace, fetchAuth]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    const meta = STUDIO_THEMES.find((x) => x.id === theme) || STUDIO_THEMES[0];
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.classList.toggle('dark', meta.isDark);
    try {
      window.localStorage.setItem('nexus-studio-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const [modeError, setModeError] = useState<string | null>(null);

  const handleToggleMode = async () => {
    if (!workspace) return;
    setModeError(null);
    const nextMode =
      workspace.settings.operating_mode === 'demonstration' ? 'research' : 'demonstration';
    try {
      await api.updateSettings({ operating_mode: nextMode });
      await fetchWorkspace();
    } catch (err) {
      setModeError(err instanceof Error ? err.message : 'Unable to switch operating mode.');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--nexus-canvas)] text-[var(--nexus-text)] flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-11 h-11 mx-auto rounded-2xl bg-[var(--nexus-surface)] border border-[var(--nexus-border-strong)] flex items-center justify-center text-[var(--nexus-accent)]">
            <Compass className="w-5 h-5 animate-spin" style={{ animationDuration: '6s' }} />
          </div>
          <div className="text-lg font-bold tracking-tight">Scope</div>
          <div className="text-xs text-[var(--nexus-accent)] font-medium">
            {t('app_subtitle', lang)}
          </div>
          <div className="text-[11px] text-[var(--nexus-muted)]">
            {lang === 'ar'
              ? 'Sustainable planning through analysis of coastal environments'
              : 'التخطيط المستدام من خلال تحليل البيئات الساحلية'}
          </div>
        </div>
      </div>
    );
  }

  if (loadError || !workspace) {
    return (
      <div className="min-h-screen bg-[var(--nexus-canvas)] text-[var(--nexus-text)] flex items-center justify-center p-6">
        <div className="max-w-md bg-[var(--nexus-surface)] border border-rose-500/30 rounded-2xl p-6 space-y-3 text-xs">
          <div className="text-sm font-semibold text-rose-400">
            {lang === 'ar' ? 'تعذر الاتصال بمحرك GIS' : 'GIS Backend Connection Error'}
          </div>
          <p className="text-[var(--nexus-muted)] leading-relaxed">
            {loadError || 'Workspace payload unavailable.'}
          </p>
          <button
            onClick={() => {
              setLoading(true);
              fetchWorkspace();
            }}
            className="px-4 py-2 rounded-lg bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold hover:bg-[var(--nexus-accent-hover)] transition-colors"
          >
            {lang === 'ar' ? 'إعادة المحاولة' : 'Retry Connection'}
          </button>
        </div>
      </div>
    );
  }

  const currentNavItem = NAV_ITEMS.find((n) => n.id === activePage);
  const mode = workspace.settings.operating_mode;
  const isExplorer = activePage === 'explorer';

  const groupedNav: Array<'intelligence' | 'data' | 'modeling' | 'outputs'> = [
    'intelligence',
    'data',
    'modeling',
    'outputs',
  ];

  const ExpandIcon =
    lang === 'ar'
      ? railCollapsed
        ? ChevronLeft
        : ChevronRight
      : railCollapsed
        ? ChevronRight
        : ChevronLeft;

  return (
    <div className="min-h-screen bg-[var(--nexus-canvas)] text-[var(--nexus-text)] flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-black/70 backdrop-blur-xs z-40 lg:hidden"
        />
      )}

      {/* Collapsible Carbon & Gold Navigation Rail / Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 inset-y-0 start-0 z-50 h-screen bg-[var(--nexus-surface)] border-e border-[var(--nexus-border)] flex flex-col shrink-0 transition-[width,transform] duration-200 ${
          railCollapsed ? 'w-64 lg:w-[68px]' : 'w-64 lg:w-[248px]'
        } ${
          sidebarOpen
            ? 'translate-x-0'
            : lang === 'ar'
              ? 'translate-x-full lg:translate-x-0'
              : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Emblem & Collapse Control */}
        <div
          className={`h-14 border-b border-[var(--nexus-border)] flex items-center shrink-0 ${
            railCollapsed ? 'px-3 lg:justify-center justify-between' : 'px-4 justify-between'
          }`}
        >
          <button
            onClick={() => setActivePage('overview')}
            className="flex items-center gap-2.5 text-start focus:outline-none min-w-0"
            title={`Scope — ${t('app_subtitle', lang)}`}
          >
            <span className="w-8 h-8 rounded-xl bg-[var(--nexus-accent-soft)] border border-[var(--nexus-border-strong)] flex items-center justify-center shrink-0 text-[var(--nexus-accent)]">
              <Compass className="w-4 h-4" />
            </span>
            <span className={`min-w-0 flex flex-col leading-tight ${railCollapsed ? 'lg:hidden' : ''}`}>
              <span className="text-[15px] font-bold tracking-tight text-[var(--nexus-text)] whitespace-nowrap truncate">
                {t('app_title', lang)}
              </span>
              <span className="text-[10px] text-[var(--nexus-muted)] truncate">
                {t('app_subtitle', lang)}
              </span>
            </span>
          </button>

          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-[var(--nexus-muted)] hover:text-[var(--nexus-text)] hover:bg-[var(--nexus-hover)]"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>

          {!railCollapsed && (
            <button
              onClick={() => setRailCollapsed(true)}
              className="hidden lg:flex p-1.5 rounded-lg text-[var(--nexus-muted)] hover:text-[var(--nexus-text)] hover:bg-[var(--nexus-hover)] transition-colors"
              title={lang === 'ar' ? 'تصغير القائمة الجانبية' : 'Collapse sidebar'}
              aria-label="Collapse sidebar"
            >
              <ExpandIcon className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Expand button when collapsed on desktop */}
        {railCollapsed && (
          <div className="hidden lg:flex justify-center pt-2.5 pb-1">
            <button
              onClick={() => setRailCollapsed(false)}
              className="w-9 h-8 rounded-lg text-[var(--nexus-muted)] hover:text-[var(--nexus-text)] hover:bg-[var(--nexus-hover)] flex items-center justify-center transition-colors"
              title={lang === 'ar' ? 'توسيع القائمة الجانبية' : 'Expand sidebar'}
              aria-label="Expand sidebar"
            >
              <ExpandIcon className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 14-Page Grouped Navigation */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
          {groupedNav.map((groupKey) => {
            const items = NAV_ITEMS.filter((i) => i.group === groupKey);
            return (
              <div key={groupKey} className="space-y-0.5">
                <div
                  className={`px-2.5 pb-1.5 text-[11px] font-medium text-[var(--nexus-muted)] ${
                    railCollapsed ? 'lg:hidden' : ''
                  }`}
                >
                  {lang === 'ar' ? NAV_GROUPS[groupKey].ar : NAV_GROUPS[groupKey].en}
                </div>
                {railCollapsed && (
                  <div className="hidden lg:block mx-2 my-1.5 border-t border-[var(--nexus-border)] first:hidden" />
                )}
                {items.map((item) => {
                  const Icon = PAGE_ICONS[item.id];
                  const isActive = activePage === item.id;
                  const label = lang === 'ar' ? item.label_ar : item.label_en;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setActivePage(item.id);
                        setSidebarOpen(false);
                      }}
                      title={label}
                      aria-current={isActive ? 'page' : undefined}
                      className={`w-full flex items-center gap-2.5 rounded-xl text-xs transition-colors whitespace-nowrap ${
                        railCollapsed ? 'px-2.5 py-2 lg:justify-center lg:px-0 lg:py-2.5' : 'px-2.5 py-2'
                      } ${
                        isActive
                          ? 'bg-[var(--nexus-accent-soft)] text-[var(--nexus-accent)] font-semibold'
                          : 'text-[var(--nexus-muted)] hover:bg-[var(--nexus-hover)] hover:text-[var(--nexus-text)]'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-[var(--nexus-accent)]' : 'text-[var(--nexus-muted)]'
                        }`}
                      />
                      <span className={`truncate ${railCollapsed ? 'lg:hidden' : ''}`}>
                        {label}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {/* Bottom Mode & CRS Footer */}
        <div className="p-3 border-t border-[var(--nexus-border)] shrink-0 text-[11px]">
          {railCollapsed ? (
            <button
              onClick={handleToggleMode}
              title={
                mode === 'research'
                  ? `${t('mode_research', lang)} — ${lang === 'ar' ? 'انقر للتبديل' : 'Click to switch'}`
                  : `${t('mode_demo', lang)} — ${lang === 'ar' ? 'انقر للتبديل' : 'Click to switch'}`
              }
              className="hidden lg:flex w-full items-center justify-center py-2 rounded-lg text-[var(--nexus-muted)] hover:text-[var(--nexus-accent)] hover:bg-[var(--nexus-hover)] transition-colors font-mono text-[10px]"
            >
              {mode === 'research' ? 'RES' : 'DEMO'}
            </button>
          ) : null}
          <div className={`space-y-1.5 ${railCollapsed ? 'lg:hidden' : ''}`}>
            <div className="flex items-center justify-between text-[var(--nexus-muted)]">
              <span>{lang === 'ar' ? 'وضع البيانات' : 'Data Mode'}</span>
              <button
                onClick={handleToggleMode}
                className="text-[var(--nexus-accent)] hover:underline font-medium transition-colors"
              >
                {lang === 'ar' ? 'تبديل' : 'Switch'}
              </button>
            </div>
            <div
              className="font-medium truncate"
              style={{
                color: mode === 'research' ? 'var(--nexus-success)' : 'var(--nexus-accent)',
              }}
            >
              {mode === 'research' ? t('mode_research', lang) : t('mode_demo', lang)}
            </div>
            <div className="text-[10px] font-mono text-[var(--nexus-muted)] truncate">
              {workspace.settings.default_crs} · {workspace.settings.working_crs}
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean 3-Zone Top Bar */}
        <header className="h-14 sticky top-0 z-30 bg-[var(--nexus-surface)]/92 backdrop-blur-xl border-b border-[var(--nexus-border)] px-4 lg:px-6 flex items-center justify-between gap-6">
          {/* Zone 1: Menu (mobile) + Active View Context */}
          <div className="flex items-center gap-3 min-w-0 shrink-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-[var(--nexus-border)] text-[var(--nexus-muted)] hover:text-[var(--nexus-text)] hover:bg-[var(--nexus-hover)]"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs min-w-0">
              <span className="text-[var(--nexus-text)] font-semibold tracking-tight whitespace-nowrap">
                {currentNavItem
                  ? lang === 'ar'
                    ? currentNavItem.label_ar
                    : currentNavItem.label_en
                  : t('app_title', lang)}
              </span>
              <span className="hidden xl:inline text-[var(--nexus-muted)]/50" aria-hidden="true">
                ·
              </span>
              <span className="hidden xl:inline font-mono text-[11px] text-[var(--nexus-muted)] whitespace-nowrap">
                {workspace.settings.default_crs}
              </span>
            </div>
          </div>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-6 text-xs font-medium">
            {QUICK_TOP_LINKS.map((link) => {
              const active = activePage === link.id;
              return (
                <button
                  key={link.id}
                  onClick={() => setActivePage(link.id)}
                  className={`relative py-4 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-[var(--nexus-text)] font-semibold'
                      : 'text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]'
                  }`}
                >
                  {lang === 'ar' ? link.ar : link.en}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--nexus-accent)] rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Live 3-Palette Theme Switcher + Language + Analyst Profile */}
          <div className="flex items-center gap-3 shrink-0 text-xs">
            {/* 3-Theme Palette Segmented Control (Gold Dark / Emerald Dark / Limestone Light) */}
            <div
              className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--nexus-canvas)] border border-[var(--nexus-border)]"
              role="group"
              aria-label={lang === 'ar' ? 'تغيير ألوان المنصة' : 'Switch Platform Palette'}
            >
              {STUDIO_THEMES.map((th) => {
                const active = theme === th.id;
                const ThemeIcon =
                  th.id === 'coastal-light' ? Sun : th.id === 'obsidian-gold' ? Palette : Moon;
                return (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => setTheme(th.id)}
                    title={lang === 'ar' ? `ثيم ${th.ar}` : `${th.en} Theme`}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[var(--nexus-accent)] text-[var(--nexus-accent-fg)] font-semibold'
                        : 'text-[var(--nexus-muted)] hover:text-[var(--nexus-text)]'
                    }`}
                  >
                    <ThemeIcon className="w-3 h-3 shrink-0" />
                    <span className="hidden sm:inline">{lang === 'ar' ? th.ar : th.en}</span>
                  </button>
                );
              })}
            </div>

            <button
              onClick={() => setLang((prev) => (prev === 'en' ? 'ar' : 'en'))}
              className="inline-flex items-center gap-1.5 text-[var(--nexus-muted)] hover:text-[var(--nexus-accent)] transition-colors whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5 text-[var(--nexus-accent)]" />
              <span>{lang === 'en' ? 'العربية' : 'English'}</span>
            </button>

            <button
              onClick={() => setActivePage('settings')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--nexus-elevated)] hover:bg-[var(--nexus-hover)] border border-[var(--nexus-border)] text-[var(--nexus-text)] transition-colors whitespace-nowrap shrink-0"
            >
              <User className="w-3.5 h-3.5 text-[var(--nexus-accent)]" />
              <span className="hidden sm:inline max-w-[110px] truncate">
                {authUser ? authUser.full_name : t('sign_in', lang)}
              </span>
            </button>
          </div>
        </header>

        {/* Active Page Viewport — Edge-to-Edge Full-Screen Map on Explorer */}
        <main
          className={
            isExplorer
              ? 'flex-1 w-full min-h-0 relative'
              : 'flex-1 max-w-[1440px] w-full mx-auto px-5 py-6 lg:px-8 lg:py-7'
          }
        >
          {modeError && (
            <div className="mb-4 mx-4 mt-3 p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between gap-2">
              <span>{modeError}</span>
              <button type="button" onClick={() => setModeError(null)} className="underline">
                {lang === 'ar' ? 'إغلاق' : 'Dismiss'}
              </button>
            </div>
          )}
          <Suspense
            fallback={
              <div className="min-h-[320px] flex items-center justify-center text-xs text-[var(--nexus-muted)]">
                <Compass className="w-5 h-5 animate-spin text-[var(--nexus-accent)] me-2" style={{ animationDuration: '4s' }} />
                {lang === 'ar' ? 'جاري تحميل الوحدة...' : 'Loading module...'}
              </div>
            }
          >
          {activePage === 'overview' && (
            <ExecutiveOverviewPage
              lang={lang}
              settings={workspace.settings}
              regions={workspace.regions}
              sites={workspace.sites}
              datasets={workspace.datasets}
              constraints={workspace.constraints}
              runs={workspace.runs}
              onNavigate={setActivePage}
            />
          )}

          {activePage === 'explorer' && (
            <CoastalExplorerPage
              lang={lang}
              settings={workspace.settings}
              regions={workspace.regions}
              sites={workspace.sites}
              constraints={workspace.constraints}
              datasets={workspace.datasets}
              runs={workspace.runs}
              onRefresh={fetchWorkspace}
            />
          )}

          {activePage === 'gee-platform' && (
            <GeePlatformPage
              lang={lang}
              settings={workspace.settings}
              sites={workspace.sites}
              onNavigate={setActivePage}
            />
          )}

          {activePage === 'earth-observation' && (
            <RemoteSensingGeePage
              lang={lang}
              settings={workspace.settings}
              sites={workspace.sites}
              onNavigate={setActivePage}
            />
          )}

          {activePage === 'study-areas' && (
            <StudyAreasPage
              lang={lang}
              settings={workspace.settings}
              regions={workspace.regions}
              sites={workspace.sites}
              onRefresh={fetchWorkspace}
            />
          )}

          {activePage === 'data-catalog' && (
            <DataCatalogPage
              lang={lang}
              settings={workspace.settings}
              datasets={workspace.datasets}
              onRefresh={fetchWorkspace}
            />
          )}

          {activePage === 'criteria' && (
            <CriteriaManagementPage
              lang={lang}
              criteria={workspace.criteria}
              datasets={workspace.datasets}
              onRefresh={fetchWorkspace}
            />
          )}

          {activePage === 'analysis' && (
            <SuitabilityAnalysisPage
              lang={lang}
              settings={workspace.settings}
              scenarios={workspace.scenarios}
              criteria={workspace.criteria}
              sites={workspace.sites}
              datasets={workspace.datasets}
              runs={workspace.runs}
              onRefresh={fetchWorkspace}
            />
          )}

          {activePage === 'constraints' && (
            <ConstraintMappingPage
              lang={lang}
              settings={workspace.settings}
              regions={workspace.regions}
              constraints={workspace.constraints}
              onRefresh={fetchWorkspace}
            />
          )}

          {activePage === 'scenarios' && (
            <ScenarioBuilderPage
              lang={lang}
              settings={workspace.settings}
              scenarios={workspace.scenarios}
              criteria={workspace.criteria}
              constraints={workspace.constraints}
              onRefresh={fetchWorkspace}
            />
          )}

          {activePage === 'sensitivity' && (
            <SensitivityAnalysisPage
              lang={lang}
              settings={workspace.settings}
              scenarios={workspace.scenarios}
            />
          )}

          {activePage === 'comparison' && (
            <SiteComparisonPage
              lang={lang}
              settings={workspace.settings}
              sites={workspace.sites}
              runs={workspace.runs}
            />
          )}

          {activePage === 'results' && (
            <ResultsMapsPage
              lang={lang}
              settings={workspace.settings}
              regions={workspace.regions}
              sites={workspace.sites}
              constraints={workspace.constraints}
              datasets={workspace.datasets}
              criteria={workspace.criteria}
              runs={workspace.runs}
            />
          )}

          {activePage === 'reports' && (
            <ReportsPage
              lang={lang}
              settings={workspace.settings}
              sites={workspace.sites}
              runs={workspace.runs}
              criteria={workspace.criteria}
              reports={workspace.reports}
              onRefresh={fetchWorkspace}
            />
          )}

          {activePage === 'data-sources' && (
            <DataSourcesPage
              lang={lang}
              dataSources={workspace.dataSources}
              onRefresh={fetchWorkspace}
            />
          )}

          {activePage === 'settings' && (
            <ProjectSettingsPage
              lang={lang}
              onChangeLang={setLang}
              settings={workspace.settings}
              authUser={authUser}
              hasRegisteredAdmin={hasRegisteredAdmin}
              onAuthChange={async (user) => {
                setAuthUser(user);
                await fetchAuth();
              }}
              onRefresh={fetchWorkspace}
            />
          )}
          </Suspense>
        </main>
      </div>
    </div>
  );
}
