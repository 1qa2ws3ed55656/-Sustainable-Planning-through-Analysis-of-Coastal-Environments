import type {
  AHPResult,
  AnalysisRun,
  AppMode,
  AuditLogEntry,
  AuthUser,
  CandidateSite,
  CriterionCategoryKey,
  DataSourceConfig,
  ExclusionConstraint,
  ProjectSettings,
  ReportRecord,
  ScenarioConfig,
  SensitivityAnalysisResult,
  SpatialDataset,
  StudyRegion,
  SuitabilityCriterion,
} from '../shared/types.ts';

export interface WorkspacePayload {
  settings: ProjectSettings;
  regions: StudyRegion[];
  sites: CandidateSite[];
  datasets: SpatialDataset[];
  criteria: SuitabilityCriterion[];
  constraints: ExclusionConstraint[];
  scenarios: ScenarioConfig[];
  runs: AnalysisRun[];
  reports: ReportRecord[];
  dataSources: DataSourceConfig[];
}

// Keep session token strictly in memory (never localStorage)
let authTokenInMemory: string | null = null;

export function setAuthToken(token: string | null) {
  authTokenInMemory = token;
}

export function getAuthToken(): string | null {
  return authTokenInMemory;
}

async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (authTokenInMemory) {
    headers.set('Authorization', `Bearer ${authTokenInMemory}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const errBody = await res.json();
      if (errBody?.error) message = String(errBody.error);
    } catch {
      // ignore parse failure
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const api = {
  getWorkspace: () => apiRequest<WorkspacePayload>('/api/workspace'),

  getAuthStatus: () =>
    apiRequest<{
      authenticated: boolean;
      user: AuthUser | null;
      has_registered_admin: boolean;
      users: AuthUser[];
    }>('/api/auth/status'),

  bootstrapAdmin: (payload: {
    email: string;
    full_name: string;
    password: string;
    organization: string;
  }) =>
    apiRequest<{ user: AuthUser; token: string }>('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (email: string, password: string) =>
    apiRequest<{ user: AuthUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (payload: {
    email: string;
    full_name: string;
    password: string;
    role: string;
    organization: string;
  }) =>
    apiRequest<{ user: AuthUser; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () => apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  updateSettings: (payload: Partial<ProjectSettings>) =>
    apiRequest<ProjectSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getAuditLogs: () => apiRequest<AuditLogEntry[]>('/api/audit-logs'),

  saveSite: (payload: Partial<CandidateSite> & { lat?: number; lng?: number; halfWidthDeg?: number; halfHeightDeg?: number }) =>
    apiRequest<CandidateSite>('/api/sites', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteSite: (id: string) =>
    apiRequest<{ ok: boolean }>(`/api/sites/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  uploadDataset: (formData: FormData) =>
    apiRequest<SpatialDataset>('/api/datasets/upload', {
      method: 'POST',
      body: formData,
    }),

  bindDataset: (id: string) =>
    apiRequest<{
      dataset: SpatialDataset;
      updated_sites_count: number;
      linked_criteria_count: number;
      summary: string;
    }>(`/api/datasets/${encodeURIComponent(id)}/bind`, {
      method: 'POST',
    }),

  deleteDataset: (id: string) =>
    apiRequest<{ ok: boolean }>(`/api/datasets/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  saveCriterion: (payload: Partial<SuitabilityCriterion>) =>
    apiRequest<SuitabilityCriterion>('/api/criteria', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  bulkUpdateCriteria: (items: SuitabilityCriterion[]) =>
    apiRequest<SuitabilityCriterion[]>('/api/criteria/bulk', {
      method: 'PUT',
      body: JSON.stringify(items),
    }),

  deleteCriterion: (id: string) =>
    apiRequest<{ ok: boolean }>(`/api/criteria/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  saveConstraint: (payload: Partial<ExclusionConstraint> & { lat?: number; lng?: number; radiusDeg?: number }) =>
    apiRequest<ExclusionConstraint>('/api/constraints', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteConstraint: (id: string) =>
    apiRequest<{ ok: boolean }>(`/api/constraints/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  saveScenario: (payload: Partial<ScenarioConfig>) =>
    apiRequest<ScenarioConfig>('/api/scenarios', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteScenario: (id: string) =>
    apiRequest<{ ok: boolean }>(`/api/scenarios/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  compareScenarios: (payload: {
    scenario_ids: string[];
    region_filter: 'all' | 'red_sea' | 'mediterranean';
    data_mode: AppMode;
  }) =>
    apiRequest<{
      mode: AppMode;
      region_filter: string;
      comparisons: Array<{
        scenario_id: string;
        scenario_name_en: string;
        scenario_name_ar: string;
        class_summary: AnalysisRun['class_summary'];
        site_results: AnalysisRun['site_results'];
      }>;
    }>('/api/scenarios/compare', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  computeAHP: (categories: CriterionCategoryKey[], matrix: number[][]) =>
    apiRequest<AHPResult>('/api/analysis/ahp', {
      method: 'POST',
      body: JSON.stringify({ categories, matrix }),
    }),

  runAnalysis: (payload: {
    scenario_id: string;
    region_filter: 'all' | 'red_sea' | 'mediterranean';
    data_mode: AppMode;
    method: 'WLC' | 'Weighted Overlay' | 'AHP-WLC';
    grid_resolution_m: number;
  }) =>
    apiRequest<AnalysisRun>('/api/analysis/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  runSensitivity: (payload: {
    scenario_id: string;
    region_filter: 'all' | 'red_sea' | 'mediterranean';
    data_mode: AppMode;
    steps?: number[];
  }) =>
    apiRequest<SensitivityAnalysisResult>('/api/analysis/sensitivity', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  generateReport: (analysis_run_id: string, site_id: string) =>
    apiRequest<ReportRecord>('/api/reports/generate', {
      method: 'POST',
      body: JSON.stringify({ analysis_run_id, site_id }),
    }),

  addDataSource: (payload: Partial<DataSourceConfig>) =>
    apiRequest<DataSourceConfig>('/api/data-sources', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  testOgcEndpoint: (endpoint_url: string, protocol: string) =>
    apiRequest<{ reachable: boolean; http_status?: number; content_type?: string; error?: string }>(
      '/api/data-sources/test-ogc',
      {
        method: 'POST',
        body: JSON.stringify({ endpoint_url, protocol }),
      }
    ),

  getWaybackReleases: () =>
    apiRequest<{ releases: import('../shared/types.ts').WaybackRelease[] }>('/api/wayback/releases'),

  getGovernorates: () =>
    apiRequest<{ governorates: import('../shared/types.ts').CoastalGovernorate[] }>('/api/governorates'),

  getNasaPowerEgypt: () =>
    apiRequest<{
      source: string;
      count: number;
      rows: import('../shared/types.ts').NasaPowerEgyptRow[];
    }>('/api/nasa-power/egypt'),

  runGovernorateSuitability: (
    govId: string,
    weights: Partial<import('../shared/types.ts').GovernorateSuitabilityWeights>
  ) =>
    apiRequest<import('../shared/types.ts').GovernorateSuitabilityResult>(
      `/api/governorates/${encodeURIComponent(govId)}/suitability`,
      {
        method: 'POST',
        body: JSON.stringify({ weights }),
      }
    ),

  getCoastalClimate: (lat: number, lng: number) =>
    apiRequest<import('../shared/types.ts').CoastalClimateReport>(
      `/api/climate?lat=${encodeURIComponent(lat.toFixed(4))}&lng=${encodeURIComponent(lng.toFixed(4))}`
    ),

  runHydrologyAnalysis: (data_mode: AppMode, governorate_id?: string | null) =>
    apiRequest<import('../shared/types.ts').HydrologyAnalysisSummary>('/api/hydrology/analyze', {
      method: 'POST',
      body: JSON.stringify({ data_mode, governorate_id: governorate_id || undefined }),
    }),

  getDemProfile: (lat: number, lng: number, coast_type: 'red_sea' | 'mediterranean') =>
    apiRequest<{
      points: import('../shared/types.ts').DemProfilePoint[];
      resolution: string;
      is_live_dem?: boolean;
    }>('/api/dem/profile', {
      method: 'POST',
      body: JSON.stringify({ lat, lng, coast_type }),
    }),

  getHydroShedsWadis: (bbox: [number, number, number, number], minOrder = 2) =>
    apiRequest<GeoJSON.FeatureCollection>(
      `/api/hydrosheds/wadis?bbox=${encodeURIComponent(bbox.join(','))}&minOrder=${minOrder}`
    ),

  getHydroShedsBasins: (bbox: [number, number, number, number]) =>
    apiRequest<GeoJSON.FeatureCollection>(
      `/api/hydrosheds/basins?bbox=${encodeURIComponent(bbox.join(','))}`
    ),

  analyzeEarthObservation: (params: {
    govId?: string;
    siteId?: string;
    lat?: number;
    lng?: number;
    startDate?: string;
    endDate?: string;
    cloudPct?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.govId) qs.set('govId', params.govId);
    if (params.siteId) qs.set('siteId', params.siteId);
    if (params.lat !== undefined) qs.set('lat', String(params.lat));
    if (params.lng !== undefined) qs.set('lng', String(params.lng));
    if (params.startDate) qs.set('startDate', params.startDate);
    if (params.endDate) qs.set('endDate', params.endDate);
    if (params.cloudPct !== undefined) qs.set('cloudPct', String(params.cloudPct));
    return apiRequest<import('../shared/types.ts').EarthObservationAnalysis>(
      `/api/earth-observation/analyze?${qs.toString()}`
    );
  },

  getEgyptEoMatrix: () =>
    apiRequest<{ count: number; rows: import('../shared/types.ts').EgyptEoMatrixRow[] }>(
      '/api/earth-observation/egypt-matrix'
    ),

  generateGeeScript: (payload: {
    name: string;
    bbox: [number, number, number, number];
    startDate?: string;
    endDate?: string;
    cloudPct?: number;
    collections?: string[];
  }) =>
    apiRequest<{ js: string; python: string }>('/api/gee/generate-script', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getStudyAreaExportUrl: (
    scope: 'all' | 'regions' | 'governorates' | 'sites' | 'run',
    format: 'shapefile' | 'kmz' | 'kml' | 'geojson' | 'csv' | 'gee',
    runId?: string
  ) => {
    const qs = new URLSearchParams({ scope, format });
    if (runId) qs.set('runId', runId);
    return `/api/export/study-areas?${qs.toString()}`;
  },
};
