import * as turf from '@turf/turf';
import crypto from 'crypto';
import dns from 'dns';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import net from 'net';
import path from 'path';
import {
  addAuditLog,
  authenticateUser,
  createSession,
  createUser,
  deleteCandidateSite,
  deleteConstraint,
  deleteCriterion,
  deleteDataset,
  deleteScenario,
  getAnalysisRunById,
  getAnalysisRuns,
  getAuditLogs,
  getCandidateSites,
  getConstraints,
  getCriteria,
  getDatasets,
  getDataSources,
  getReports,
  getScenarios,
  getSessionUser,
  getSettings,
  getStudyRegions,
  hasAnyUsers,
  insertDataset,
  listUsers,
  revokeSession,
  saveAnalysisRun,
  saveReport,
  updateSettings,
  upsertCandidateSite,
  upsertConstraint,
  upsertCriterion,
  upsertDataSource,
  upsertScenario,
} from './src/server/db.ts';
import { validateAndBuildDataset } from './src/server/fileValidator.ts';
import { buildSuitabilityGeoJSON, buildSuitabilityGeoTiff } from './src/server/geotiffExport.ts';
import {
  buildSiteReport,
  runSensitivityAnalysis,
  runSpatialSuitabilityAnalysis,
} from './src/server/gisEngine.ts';
import {
  analyzeEarthObservation,
  generateGeeScripts,
  getAllEgyptEoMatrix,
} from './src/server/earthObservationService.ts';
import {
  computeDemProfileAsync,
  computeHydrologyAnalysisAsync,
  getCoastalClimate,
  getNasaPowerAllEgypt,
  getWaybackReleases,
  runGovernorateSuitabilityAnalysis,
} from './src/server/hydroClimateService.ts';
import {
  buildKmlDocument,
  collectStudyAreaFeatures,
  exportStudyAreasAsCsvWkt,
  exportStudyAreasAsGeeScript,
  exportStudyAreasAsGeoJson,
  exportStudyAreasAsKmz,
  exportStudyAreasAsShapefileZip,
} from './src/server/spatialExporter.ts';
import { EGYPT_COASTAL_GOVERNORATES, getGovernorateById } from './src/shared/governorates.ts';
import { computeAHP } from './src/shared/mcda.ts';
import { isPrivateIpAddress, isSafeExternalUrl } from './src/server/urlSecurity.ts';
import type {
  AppMode,
  AuthUser,
  CandidateSite,
  CriterionCategoryKey,
  DataSourceConfig,
  ExclusionConstraint,
  ProjectSettings,
  ScenarioConfig,
  SuitabilityCriterion,
  UserRole,
} from './src/shared/types.ts';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Security headers across all HTTP responses
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// Allowlisted CORS policy
const allowedOrigins = new Set<string>(
  [
    process.env.APP_URL,
    ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : []),
  ]
    .map((o) => (o || '').trim().replace(/\/$/, ''))
    .filter(Boolean)
);

app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    const cleanOrigin = origin.replace(/\/$/, '');
    const hostHeader = req.headers.host;
    const isSameHost =
      Boolean(hostHeader) &&
      (cleanOrigin === `https://${hostHeader}` || cleanOrigin === `http://${hostHeader}`);
    if (isSameHost || allowedOrigins.has(cleanOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    } else if (req.method === 'OPTIONS') {
      return res.status(403).json({ error: 'CORS origin not allowed.' });
    }
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});

app.use(express.json({ limit: '15mb' }));

// Lightweight in-memory sliding-window rate limiter
function createRateLimiter(windowMs: number, maxRequests: number, label: string) {
  const buckets = new Map<string, number[]>();
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const cutoff = now - windowMs;
    const hits = (buckets.get(ip) || []).filter((t) => t > cutoff);
    if (hits.length >= maxRequests) {
      return res.status(429).json({ error: `Rate limit exceeded for ${label}. Please retry shortly.` });
    }
    hits.push(now);
    buckets.set(ip, hits);
    if (buckets.size > 2000) {
      for (const [k, v] of buckets.entries()) {
        if (v.every((t) => t <= cutoff)) buckets.delete(k);
      }
    }
    return next();
  };
}

const authRateLimiter = createRateLimiter(15 * 60 * 1000, 30, 'authentication');
const proxyRateLimiter = createRateLimiter(60 * 1000, 360, 'spatial tile proxy');
const ogcProbeLimiter = createRateLimiter(60 * 1000, 20, 'OGC endpoint probe');

// File upload configuration (strict memory storage & size cap)
const ALLOWED_EXTS = new Set(['geojson', 'json', 'csv', 'kml', 'zip', 'tif', 'tiff', 'gpkg']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = file.originalname.toLowerCase().split('.').pop() || '';
    if (!ALLOWED_EXTS.has(ext)) {
      cb(new Error(`Unsupported file extension: .${ext}`));
      return;
    }
    cb(null, true);
  },
});

// Extract authenticated user from Bearer token (if signed in)
function extractUser(req: express.Request): AuthUser | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return getSessionUser(authHeader.slice(7));
}

function actorInfo(req: express.Request): { email: string; role: string } {
  const user = extractUser(req);
  return user
    ? { email: user.email, role: user.role }
    : { email: 'workspace-guest@scope-coastal.local', role: 'analyst-demo' };
}

// RBAC & authentication write guard
const READ_ONLY_COMPUTE_POSTS = new Set([
  '/scenarios/compare',
  '/analysis/ahp',
  '/analysis/sensitivity',
  '/hydrology/analyze',
  '/dem/profile',
]);

app.use('/api', (req, res, next) => {
  if (
    req.path === '/health' ||
    req.path.startsWith('/auth/') ||
    (req.method === 'GET' && req.path !== '/audit-logs') ||
    READ_ONLY_COMPUTE_POSTS.has(req.path) ||
    /^\/governorates\/[^/]+\/suitability$/.test(req.path)
  ) {
    return next();
  }
  const user = extractUser(req);
  const authRequired = hasAnyUsers() || process.env.REQUIRE_AUTH === 'true';
  if (authRequired && !user) {
    return res.status(401).json({ error: 'Authentication required. Please sign in to modify workspace state.' });
  }
  if (user && user.role === 'viewer') {
    return res.status(403).json({ error: 'Forbidden: Viewer role has read-only permissions.' });
  }
  return next();
});

// SSRF validation for user-supplied OGC WMS/WFS endpoints (syntax + DNS resolution check)
async function assertPublicExternalUrl(rawUrl: string): Promise<URL> {
  if (!isSafeExternalUrl(rawUrl)) {
    throw new Error('Invalid or restricted URL. Only public http/https OGC endpoints are permitted.');
  }
  const parsed = new URL(rawUrl);
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (!net.isIP(host)) {
    const records = await dns.promises.lookup(host, { all: true });
    if (!records.length || records.some((r) => isPrivateIpAddress(r.address))) {
      throw new Error('Resolved endpoint IP is private or restricted.');
    }
  }
  return parsed;
}

// Seed an initial computed Analysis Run on first boot if none exists
function ensureInitialAnalysisRun() {
  const existing = getAnalysisRuns(1);
  if (existing.length > 0) return;
  const scenarios = getScenarios();
  const defaultScenario = scenarios[0];
  if (!defaultScenario) return;
  const settings = getSettings();
  const run = runSpatialSuitabilityAnalysis({
    scenario: defaultScenario,
    sites: getCandidateSites(),
    criteria: getCriteria(),
    constraints: getConstraints(),
    datasets: getDatasets(),
    regionFilter: 'all',
    dataMode: 'demonstration',
    method: 'Weighted Overlay',
    gridResolutionM: settings.grid_resolution_m,
    crs: settings.default_crs,
  });
  saveAnalysisRun(run);
}
ensureInitialAnalysisRun();

// ===================== HEALTH & AUTH / RBAC ROUTES =====================
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'scope-coastal-platform',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/auth/status', (req, res) => {
  const user = extractUser(req);
  res.json({
    authenticated: Boolean(user),
    user,
    has_registered_admin: hasAnyUsers(),
    users: user?.role === 'admin' ? listUsers() : [],
  });
});

app.post('/api/auth/bootstrap-admin', authRateLimiter, (req, res) => {
  if (hasAnyUsers()) {
    return res.status(409).json({ error: 'Workspace administrator has already been initialized.' });
  }
  const { email, full_name, password, organization } = req.body || {};
  const emailStr = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailStr) || !password || String(password).length < 8) {
    return res.status(400).json({ error: 'Valid email and password (minimum 8 characters) are required.' });
  }
  try {
    const user = createUser(
      emailStr,
      String(full_name || 'Lead GIS Architect'),
      String(password),
      'admin',
      String(organization || 'Scope — Sustainable planning through analysis of coastal environments')
    );
    const token = createSession(user);
    addAuditLog(user.email, user.role, 'BOOTSTRAP_ADMIN', 'user', user.id, 'Initial admin claimed.');
    return res.status(201).json({ user, token });
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create admin.' });
  }
});

app.post('/api/auth/register', authRateLimiter, (req, res) => {
  const currentUser = extractUser(req);
  const { email, full_name, password, role, organization } = req.body || {};
  const emailStr = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailStr) || !password || String(password).length < 8) {
    return res.status(400).json({ error: 'Valid email and password (minimum 8 characters) are required.' });
  }
  const allRoles: UserRole[] = ['admin', 'analyst', 'reviewer', 'viewer'];
  const requestedRole: UserRole =
    currentUser?.role === 'admin' && allRoles.includes(role)
      ? role
      : 'viewer';
  try {
    const user = createUser(
      emailStr,
      String(full_name || 'Coastal Researcher'),
      String(password),
      requestedRole,
      String(organization || '')
    );
    const token = createSession(user);
    addAuditLog(user.email, user.role, 'REGISTER', 'user', user.id, `Registered account with role ${requestedRole}.`);
    return res.status(201).json({ user, token });
  } catch {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }
});

app.post('/api/auth/login', authRateLimiter, (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }
  const user = authenticateUser(String(email), String(password));
  if (!user) {
    return res.status(401).json({ error: 'Invalid credentials.' });
  }
  const token = createSession(user);
  addAuditLog(user.email, user.role, 'LOGIN', 'session', user.id, 'User authenticated.');
  return res.json({ user, token });
});

app.post('/api/auth/logout', (req, res) => {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    revokeSession(authHeader.slice(7));
  }
  return res.json({ ok: true });
});

// ===================== BOOTSTRAP WORKSPACE STATE =====================
app.get('/api/workspace', (_req, res) => {
  const settings = getSettings();
  const regions = getStudyRegions();
  const sites = getCandidateSites();
  const datasets = getDatasets();
  const criteria = getCriteria();
  const constraints = getConstraints();
  const scenarios = getScenarios();
  const runs = getAnalysisRuns(15);
  const reports = getReports();
  const dataSources = getDataSources();

  res.json({
    settings,
    regions,
    sites,
    datasets,
    criteria,
    constraints,
    scenarios,
    runs,
    reports,
    dataSources,
  });
});

// ===================== SETTINGS & AUDIT LOGS =====================
app.put('/api/settings', (req, res) => {
  const actor = actorInfo(req);
  const current = getSettings();
  const body = (req.body || {}) as Partial<ProjectSettings>;
  const allowedCrs = new Set(['EPSG:4326', 'EPSG:32636', 'EPSG:32635']);
  const parsedRes = Number(body.grid_resolution_m);
  const next: ProjectSettings = {
    ...current,
    project_code: typeof body.project_code === 'string' && body.project_code.trim() ? body.project_code.trim().slice(0, 40) : current.project_code,
    project_name_en: typeof body.project_name_en === 'string' && body.project_name_en.trim() ? body.project_name_en.trim().slice(0, 160) : current.project_name_en,
    project_name_ar: typeof body.project_name_ar === 'string' && body.project_name_ar.trim() ? body.project_name_ar.trim().slice(0, 160) : current.project_name_ar,
    operating_mode: body.operating_mode === 'research' ? 'research' : body.operating_mode === 'demonstration' ? 'demonstration' : current.operating_mode,
    default_crs: typeof body.default_crs === 'string' && allowedCrs.has(body.default_crs) ? body.default_crs : current.default_crs,
    working_crs: typeof body.working_crs === 'string' && allowedCrs.has(body.working_crs) ? body.working_crs : current.working_crs,
    grid_resolution_m: Number.isFinite(parsedRes) && parsedRes >= 100 && parsedRes <= 2500 ? Math.round(parsedRes) : current.grid_resolution_m,
  };
  updateSettings(next);
  addAuditLog(
    actor.email,
    actor.role,
    'UPDATE_SETTINGS',
    'project_settings',
    next.project_code,
    `Mode=${next.operating_mode}, CRS=${next.default_crs}, Resolution=${next.grid_resolution_m}m`
  );
  res.json(next);
});

app.get('/api/audit-logs', (_req, res) => {
  res.json(getAuditLogs(80));
});

app.get('/api/schema/postgis', (_req, res) => {
  const schemaPath = path.resolve(process.cwd(), 'db', 'postgis_schema.sql');
  if (!fs.existsSync(schemaPath)) {
    return res.status(404).json({ error: 'PostGIS schema file not found.' });
  }
  res.setHeader('Content-Type', 'application/sql');
  res.setHeader('Content-Disposition', 'attachment; filename="scope_postgis_schema.sql"');
  return res.send(fs.readFileSync(schemaPath, 'utf8'));
});

// ===================== CANDIDATE SITES =====================
app.post('/api/sites', (req, res) => {
  const actor = actorInfo(req);
  const body = req.body as Partial<CandidateSite> & {
    lat?: number;
    lng?: number;
    halfWidthDeg?: number;
    halfHeightDeg?: number;
  };
  if (!body.name_en || !body.region_id) {
    return res.status(400).json({ error: 'Site English name and study region are required.' });
  }

  const lat = Number(body.lat ?? body.centroid?.[0] ?? 26.5);
  const lng = Number(body.lng ?? body.centroid?.[1] ?? 34.0);
  const hw = Number(body.halfWidthDeg ?? 0.022);
  const hh = Number(body.halfHeightDeg ?? 0.018);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180 ||
    !Number.isFinite(hw) ||
    !Number.isFinite(hh) ||
    hw <= 0 ||
    hh <= 0 ||
    hw > 2 ||
    hh > 2
  ) {
    return res.status(400).json({ error: 'Valid geographic coordinates and polygon extents are required.' });
  }

  const polygon: GeoJSON.Feature<GeoJSON.Polygon> = body.polygon || {
    type: 'Feature',
    properties: { site_code: body.site_code || 'CUSTOM' },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [lng - hw, lat - hh],
          [lng + hw, lat - hh],
          [lng + hw, lat + hh],
          [lng - hw, lat + hh],
          [lng - hw, lat - hh],
        ],
      ],
    },
  };

  const computedAreaKm2 = Number((turf.area(polygon) / 1_000_000).toFixed(2));
  const id = body.id || `site-${crypto.randomUUID().slice(0, 8)}`;
  const coastType = body.region_id === 'reg-mediterranean' ? 'mediterranean' : 'red_sea';
  const rawCode =
    body.site_code || `${coastType === 'red_sea' ? 'RS' : 'MED'}-${Math.floor(10 + Math.random() * 89)}`;
  const siteCode = rawCode.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24) || 'SITE-01';

  const indicators = body.indicators || {
    mean_elevation_m: null,
    mean_slope_deg: null,
    terrain_ruggedness_index: null,
    shoreline_distance_m: null,
    shoreline_change_m_yr: null,
    coastal_sensitivity_index: null,
    protected_area_distance_km: null,
    vegetation_ndvi: null,
    habitat_sensitivity_score: null,
    wadi_distance_km: null,
    flash_flood_risk_index: null,
    flow_accumulation_index: null,
    major_road_distance_km: null,
    airport_distance_km: null,
    seaport_distance_km: null,
    settlement_distance_km: null,
    tourism_cluster_distance_km: null,
    electricity_grid_distance_km: null,
    water_network_distance_km: null,
    telecom_coverage_pct: null,
    land_availability_index: null,
    legal_restriction_status: 'unverified_illustrative',
  };

  const numericEntries = Object.entries(indicators).filter(([k]) => k !== 'legal_restriction_status');
  const populated = numericEntries.filter(([, v]) => typeof v === 'number' && Number.isFinite(v)).length;
  const completeness = Math.round((populated / numericEntries.length) * 100);

  const site: CandidateSite = {
    id,
    region_id: body.region_id,
    site_code: siteCode,
    name_en: body.name_en.trim(),
    name_ar: (body.name_ar || body.name_en).trim(),
    governorate_en: body.governorate_en || (coastType === 'red_sea' ? 'Red Sea' : 'Matrouh'),
    governorate_ar: body.governorate_ar || (coastType === 'red_sea' ? 'البحر الأحمر' : 'مطروح'),
    coast_type: coastType,
    data_mode: body.data_mode === 'research' ? 'research' : 'demonstration',
    area_km2: computedAreaKm2,
    centroid: [Number(lat.toFixed(5)), Number(lng.toFixed(5))],
    polygon,
    indicators,
    data_completeness_pct: completeness,
    source_notes:
      body.source_notes ||
      (body.data_mode === 'research'
        ? 'Research Mode — User-defined candidate polygon; verify indicators from uploaded datasets.'
        : 'Demonstration Mode — User-created illustrative site.'),
    created_at: body.created_at || new Date().toISOString(),
  };

  upsertCandidateSite(site);
  addAuditLog(actor.email, actor.role, 'UPSERT_SITE', 'candidate_site', site.id, `${site.site_code} (${site.area_km2} km²)`);
  res.status(201).json(site);
});

app.delete('/api/sites/:id', (req, res) => {
  const actor = actorInfo(req);
  const deleted = deleteCandidateSite(req.params.id);
  if (!deleted) return res.status(404).json({ error: 'Candidate site not found.' });
  addAuditLog(actor.email, actor.role, 'DELETE_SITE', 'candidate_site', req.params.id, 'Deleted candidate site.');
  res.json({ ok: true });
});

// ===================== SPATIAL DATASETS UPLOAD & VALIDATION =====================
app.post('/api/datasets/upload', upload.single('file'), async (req, res) => {
  const actor = actorInfo(req);
  if (!req.file) {
    return res.status(400).json({ error: 'No geospatial file received. Upload GeoJSON, Shapefile ZIP, CSV, KML, GeoTIFF, or GeoPackage.' });
  }
  try {
    const dataset = await validateAndBuildDataset({
      originalName: req.file.originalname,
      buffer: req.file.buffer,
      datasetName: String(req.body.name || req.file.originalname),
      category: (req.body.category || 'reference') as CriterionCategoryKey | 'reference',
      dataSource: String(req.body.data_source || 'Uploaded by Researcher'),
      acquisitionDate: String(req.body.acquisition_date || new Date().toISOString().slice(0, 10)),
      spatialResolution: String(req.body.spatial_resolution || 'Native'),
      declaredCrs: String(req.body.crs || 'EPSG:4326'),
      dataMode: req.body.data_mode === 'research' ? 'research' : 'demonstration',
      metadataNotes: String(req.body.metadata_notes || ''),
    });

    insertDataset(dataset);
    addAuditLog(
      actor.email,
      actor.role,
      'UPLOAD_DATASET',
      'spatial_dataset',
      dataset.id,
      `${dataset.name} [${dataset.format}] -> ${dataset.processing_status}/${dataset.quality_status}`
    );
    return res.status(201).json(dataset);
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : 'Dataset validation error.' });
  }
});

app.post('/api/datasets/:id/bind', (req, res) => {
  const actor = actorInfo(req);
  const allDatasets = getDatasets();
  const ds = allDatasets.find((d) => d.id === req.params.id);
  if (!ds) {
    return res.status(404).json({ error: 'Spatial dataset not found.' });
  }
  if (ds.processing_status === 'failed' || ds.quality_status === 'rejected') {
    return res.status(400).json({
      error: 'Dataset failed validation and cannot be bound to spatial suitability analysis.',
    });
  }

  const allSites = getCandidateSites();
  const targetSites = allSites.filter((s) => s.data_mode === ds.data_mode);
  const allCriteria = getCriteria();
  let updatedSitesCount = 0;
  let linkedCriteriaCount = 0;

  // Helper to compute nearest geodesic distance (km) from a [lng, lat] point to any GeoJSON feature
  const computeFeatureDistanceKm = (ptLngLat: [number, number], feature: GeoJSON.Feature): number | null => {
    const geom = feature.geometry;
    if (!geom) return null;
    const pt = turf.point(ptLngLat);
    try {
      if (geom.type === 'LineString') {
        return turf.pointToLineDistance(pt, geom, { units: 'kilometers' });
      }
      if (geom.type === 'MultiLineString') {
        let best = Infinity;
        for (const coords of geom.coordinates) {
          if (coords.length >= 2) {
            const d = turf.pointToLineDistance(pt, turf.lineString(coords), { units: 'kilometers' });
            if (d < best) best = d;
          }
        }
        return Number.isFinite(best) ? best : null;
      }
      if (geom.type === 'Point') {
        return turf.distance(pt, turf.point(geom.coordinates), { units: 'kilometers' });
      }
      if (geom.type === 'Polygon' || geom.type === 'MultiPolygon') {
        if (turf.booleanPointInPolygon(pt, feature as GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>)) {
          return 0;
        }
        const center = turf.centroid(feature);
        return turf.distance(pt, center, { units: 'kilometers' });
      }
    } catch {
      return null;
    }
    return null;
  };

  // Helper to recalculate site data completeness
  const recalcCompleteness = (site: CandidateSite) => {
    const numericEntries = Object.entries(site.indicators).filter(([k]) => k !== 'legal_restriction_status');
    const populated = numericEntries.filter(([, v]) => typeof v === 'number' && Number.isFinite(v)).length;
    site.data_completeness_pct = Math.round((populated / numericEntries.length) * 100);
  };

  // 1) Hydrological / Wadi Network Spatial Binding
  if (ds.category === 'hydrological' && ds.geojson && ds.geojson.features.length > 0) {
    for (const site of targetSites) {
      const ptLngLat: [number, number] = [site.centroid[1], site.centroid[0]];
      let nearestKm = Infinity;
      let nearestOrder = 2;

      for (const feat of ds.geojson.features) {
        const d = computeFeatureDistanceKm(ptLngLat, feat);
        if (d !== null && d < nearestKm) {
          nearestKm = d;
          const props = (feat.properties || {}) as Record<string, unknown>;
          const rawOrder = Number(
            props.strahler_order ?? props.wadi_order ?? props.order ?? props.grid_code ?? props.STREAM_ORD ?? 2
          );
          nearestOrder = Number.isFinite(rawOrder) ? Math.min(5, Math.max(1, rawOrder)) : 2;
        }
      }

      if (Number.isFinite(nearestKm)) {
        const clampedDist = Number(Math.min(50, Math.max(0.05, nearestKm)).toFixed(2));
        // Derive physical flash-flood risk index (1=safe -> 5=severe) from distance + Strahler order
        const distRisk =
          clampedDist <= 0.6 ? 4.4 : clampedDist <= 1.5 ? 3.5 : clampedDist <= 3.0 ? 2.6 : clampedDist <= 5.0 ? 1.9 : 1.3;
        const orderBoost = (nearestOrder - 2) * 0.35;
        const floodRisk = Number(Math.min(5, Math.max(1, distRisk + orderBoost)).toFixed(2));

        site.indicators.wadi_distance_km = clampedDist;
        site.indicators.flash_flood_risk_index = floodRisk;
        site.indicators.flow_accumulation_index = Number(Math.min(5, Math.max(1, floodRisk * 0.92)).toFixed(2));
        recalcCompleteness(site);
        upsertCandidateSite(site);
        updatedSitesCount++;
      }
    }
  }

  // 2) Terrain / DEM Spatial Binding (from GeoTIFF RasterPreviewGrid or Vector Elevation Polygons/Points)
  if (ds.category === 'terrain') {
    for (const site of targetSites) {
      const [lat, lng] = site.centroid;
      let sampledElev: number | null = null;
      let sampledSlope: number | null = null;

      if (ds.raster_preview) {
        const rp = ds.raster_preview;
        const [minX, minY, maxX, maxY] = rp.bbox;
        if (lng >= minX && lng <= maxX && lat >= minY && lat <= maxY) {
          const col = Math.min(rp.width - 1, Math.max(0, Math.floor(((lng - minX) / (maxX - minX)) * rp.width)));
          const row = Math.min(rp.height - 1, Math.max(0, Math.floor(((maxY - lat) / (maxY - minY)) * rp.height)));
          const centerVal = rp.values[row * rp.width + col];
          if (typeof centerVal === 'number' && Number.isFinite(centerVal)) {
            sampledElev = centerVal;
            // Estimate local slope from adjacent raster preview cells
            const dxM = ((maxX - minX) / rp.width) * 111_320 * Math.cos((lat * Math.PI) / 180);
            const dyM = ((maxY - minY) / rp.height) * 110_574;
            const eastVal = rp.values[row * rp.width + Math.min(rp.width - 1, col + 1)] ?? centerVal;
            const southVal = rp.values[Math.min(rp.height - 1, row + 1) * rp.width + col] ?? centerVal;
            const dzdx = dxM > 0 ? (eastVal - centerVal) / dxM : 0;
            const dzdy = dyM > 0 ? (southVal - centerVal) / dyM : 0;
            const slopeDeg = (Math.atan(Math.sqrt(dzdx * dzdx + dzdy * dzdy)) * 180) / Math.PI;
            sampledSlope = Number(Math.min(45, Math.max(0.4, slopeDeg)).toFixed(2));
          }
        }
      } else if (ds.geojson && ds.geojson.features.length > 0) {
        const pt = turf.point([lng, lat]);
        let bestFeat: GeoJSON.Feature | null = null;
        let bestDist = Infinity;
        for (const feat of ds.geojson.features) {
          if (
            feat.geometry &&
            (feat.geometry.type === 'Polygon' || feat.geometry.type === 'MultiPolygon') &&
            turf.booleanPointInPolygon(pt, feat as GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>)
          ) {
            bestFeat = feat;
            bestDist = 0;
            break;
          }
          const d = computeFeatureDistanceKm([lng, lat], feat);
          if (d !== null && d < bestDist && d < 35) {
            bestDist = d;
            bestFeat = feat;
          }
        }
        if (bestFeat && bestFeat.properties) {
          const props = bestFeat.properties as Record<string, unknown>;
          const rawElev = Number(props.mean_elev_m ?? props.elevation_m ?? props.elev ?? props.elevation ?? props.z);
          const rawSlope = Number(props.slope_deg ?? props.slope ?? props.mean_slope_deg);
          if (Number.isFinite(rawElev)) sampledElev = Number(rawElev.toFixed(2));
          if (Number.isFinite(rawSlope)) sampledSlope = Number(rawSlope.toFixed(2));
        }
      }

      if (sampledElev !== null || sampledSlope !== null) {
        if (sampledElev !== null) site.indicators.mean_elevation_m = sampledElev;
        if (sampledSlope !== null) site.indicators.mean_slope_deg = sampledSlope;
        recalcCompleteness(site);
        upsertCandidateSite(site);
        updatedSitesCount++;
      }
    }
  }

  // 3) Transportation / Environmental / Infrastructure Vector Proximity Binding
  if (
    (ds.category === 'transportation' || ds.category === 'environmental' || ds.category === 'infrastructure') &&
    ds.geojson &&
    ds.geojson.features.length > 0
  ) {
    for (const site of targetSites) {
      const ptLngLat: [number, number] = [site.centroid[1], site.centroid[0]];
      let nearestKm = Infinity;
      for (const feat of ds.geojson.features) {
        const d = computeFeatureDistanceKm(ptLngLat, feat);
        if (d !== null && d < nearestKm) nearestKm = d;
      }
      if (Number.isFinite(nearestKm)) {
        const clamped = Number(Math.min(100, Math.max(0.1, nearestKm)).toFixed(2));
        if (ds.category === 'transportation') site.indicators.major_road_distance_km = clamped;
        else if (ds.category === 'environmental') site.indicators.protected_area_distance_km = clamped;
        else if (ds.category === 'infrastructure') site.indicators.electricity_grid_distance_km = clamped;
        recalcCompleteness(site);
        upsertCandidateSite(site);
        updatedSitesCount++;
      }
    }
  }

  // 4) Link matching MCDA Suitability Criteria to this dataset
  for (const crit of allCriteria) {
    if (crit.category === ds.category) {
      crit.input_dataset_id = ds.id;
      crit.input_dataset_name = ds.name;
      crit.data_source = ds.data_source;
      crit.data_quality = ds.quality_status === 'verified' ? 'verified' : 'illustrative';
      crit.processing_status = 'reclassified';
      upsertCriterion(crit);
      linkedCriteriaCount++;
    }
  }

  const summary = `Bound to ${linkedCriteriaCount} MCDA criteria · Recomputed spatial indicators for ${updatedSitesCount} candidate site(s).`;
  const updatedDataset = {
    ...ds,
    is_bound_to_analysis: true,
    bound_summary: summary,
  };
  insertDataset(updatedDataset);

  addAuditLog(
    actor.email,
    actor.role,
    'BIND_DATASET',
    'spatial_dataset',
    ds.id,
    `${ds.name} (${ds.category}) -> ${summary}`
  );

  return res.json({
    dataset: updatedDataset,
    updated_sites_count: updatedSitesCount,
    linked_criteria_count: linkedCriteriaCount,
    summary,
  });
});

app.delete('/api/datasets/:id', (req, res) => {
  const actor = actorInfo(req);
  const ok = deleteDataset(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Dataset not found.' });
  addAuditLog(actor.email, actor.role, 'DELETE_DATASET', 'spatial_dataset', req.params.id, 'Removed spatial dataset.');
  res.json({ ok: true });
});

// ===================== CRITERIA MANAGEMENT =====================
app.post('/api/criteria', (req, res) => {
  const actor = actorInfo(req);
  const body = req.body as Partial<SuitabilityCriterion>;
  if (!body.name_en || !body.category) {
    return res.status(400).json({ error: 'Criterion name and category are required.' });
  }
  const criterion: SuitabilityCriterion = {
    id: body.id || `crit-${crypto.randomUUID().slice(0, 8)}`,
    code: body.code || `USR-${Math.floor(10 + Math.random() * 89)}`,
    name_en: body.name_en,
    name_ar: body.name_ar || body.name_en,
    category: body.category,
    description_en: body.description_en || '',
    description_ar: body.description_ar || body.description_en || '',
    input_dataset_id: body.input_dataset_id ?? null,
    input_dataset_name: body.input_dataset_name || 'User Configured Input',
    indicator_key: body.indicator_key || 'mean_slope_deg',
    evaluation_method: body.evaluation_method || 'Index Reclassification',
    direction: body.direction === 'cost' ? 'cost' : 'benefit',
    weight: Number(body.weight ?? 5),
    weight_source: body.weight_source || 'user_defined',
    is_active: body.is_active !== false,
    is_exclusion: Boolean(body.is_exclusion),
    intervals:
      body.intervals && body.intervals.length > 0
        ? body.intervals
        : [
            { score: 1, label_en: 'Very Low', label_ar: 'منخفضة جداً', min: 0, max: 1, unit: 'u' },
            { score: 2, label_en: 'Low', label_ar: 'منخفضة', min: 1.01, max: 2, unit: 'u' },
            { score: 3, label_en: 'Moderate', label_ar: 'متوسطة', min: 2.01, max: 3, unit: 'u' },
            { score: 4, label_en: 'High', label_ar: 'عالية', min: 3.01, max: 4, unit: 'u' },
            { score: 5, label_en: 'Very High', label_ar: 'عالية جداً', min: 4.01, max: 5, unit: 'u' },
          ],
    data_source: body.data_source || 'User Defined',
    data_quality: body.data_quality || 'illustrative',
    processing_status: body.processing_status || 'ready',
  };

  upsertCriterion(criterion);
  addAuditLog(actor.email, actor.role, 'UPSERT_CRITERION', 'criterion', criterion.id, `${criterion.code} weight=${criterion.weight}%`);
  res.status(201).json(criterion);
});

app.put('/api/criteria/bulk', (req, res) => {
  const actor = actorInfo(req);
  const items = req.body as SuitabilityCriterion[];
  if (!Array.isArray(items)) {
    return res.status(400).json({ error: 'Expected array of criteria.' });
  }
  for (const item of items) {
    upsertCriterion(item);
  }
  addAuditLog(actor.email, actor.role, 'BULK_UPDATE_CRITERIA', 'criterion', 'bulk', `Updated ${items.length} criteria weights/settings.`);
  res.json(getCriteria());
});

app.delete('/api/criteria/:id', (req, res) => {
  const actor = actorInfo(req);
  const ok = deleteCriterion(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Criterion not found.' });
  addAuditLog(actor.email, actor.role, 'DELETE_CRITERION', 'criterion', req.params.id, 'Removed criterion.');
  res.json({ ok: true });
});

// ===================== EXCLUSION CONSTRAINTS =====================
app.post('/api/constraints', (req, res) => {
  const actor = actorInfo(req);
  const body = req.body as Partial<ExclusionConstraint> & { lat?: number; lng?: number; radiusDeg?: number };
  if (!body.name_en || !body.constraint_type) {
    return res.status(400).json({ error: 'Constraint name and type are required.' });
  }
  const lat = Number(body.lat ?? 26.5);
  const lng = Number(body.lng ?? 34.0);
  const rad = Number(body.radiusDeg ?? 0.015);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180 ||
    !Number.isFinite(rad) ||
    rad <= 0 ||
    rad > 2
  ) {
    return res.status(400).json({ error: 'Valid coordinates and radius are required.' });
  }
  const geojson: GeoJSON.Feature<GeoJSON.Polygon> = body.geojson || {
    type: 'Feature',
    properties: { code: body.code || 'EXC-CUSTOM' },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [lng - rad, lat - rad],
          [lng + rad, lat - rad],
          [lng + rad, lat + rad],
          [lng - rad, lat + rad],
          [lng - rad, lat - rad],
        ],
      ],
    },
  };
  const areaKm2 = Number((turf.area(geojson) / 1_000_000).toFixed(2));
  const constraint: ExclusionConstraint = {
    id: body.id || `exc-${crypto.randomUUID().slice(0, 8)}`,
    code: body.code || `EXC-${Math.floor(10 + Math.random() * 89)}`,
    name_en: body.name_en,
    name_ar: body.name_ar || body.name_en,
    constraint_type: body.constraint_type,
    authority_source: body.authority_source || 'User Uploaded Constraint Layer',
    buffer_meters: Number(body.buffer_meters ?? 200),
    is_active: body.is_active !== false,
    is_verified_authoritative: Boolean(body.is_verified_authoritative),
    data_mode: body.data_mode === 'research' ? 'research' : 'demonstration',
    area_km2: areaKm2,
    region_id: body.region_id || 'reg-red-sea',
    documentation_en: body.documentation_en || '',
    documentation_ar: body.documentation_ar || body.documentation_en || '',
    geojson,
  };
  upsertConstraint(constraint);
  addAuditLog(actor.email, actor.role, 'UPSERT_CONSTRAINT', 'exclusion_constraint', constraint.id, `${constraint.code} active=${constraint.is_active}`);
  res.status(201).json(constraint);
});

app.delete('/api/constraints/:id', (req, res) => {
  const actor = actorInfo(req);
  const ok = deleteConstraint(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Constraint not found.' });
  addAuditLog(actor.email, actor.role, 'DELETE_CONSTRAINT', 'exclusion_constraint', req.params.id, 'Removed exclusion constraint.');
  res.json({ ok: true });
});

// ===================== SCENARIOS & SIDE-BY-SIDE COMPARISON =====================
app.post('/api/scenarios', (req, res) => {
  const actor = actorInfo(req);
  const body = req.body as Partial<ScenarioConfig>;
  if (!body.name_en) {
    return res.status(400).json({ error: 'Scenario name is required.' });
  }
  const scenario: ScenarioConfig = {
    id: body.id || `scen-${crypto.randomUUID().slice(0, 8)}`,
    code: body.code || `SCEN-${Math.floor(10 + Math.random() * 89)}`,
    name_en: body.name_en,
    name_ar: body.name_ar || body.name_en,
    description_en: body.description_en || '',
    description_ar: body.description_ar || body.description_en || '',
    is_preset: Boolean(body.is_preset),
    weight_method: body.weight_method || 'user_defined',
    category_weights: body.category_weights || {
      terrain: 12.5,
      coastal: 12.5,
      environmental: 12.5,
      hydrological: 12.5,
      transportation: 12.5,
      urban_services: 12.5,
      infrastructure: 12.5,
      legal_ownership: 12.5,
    },
    criterion_weights: body.criterion_weights || {},
    active_constraint_ids: body.active_constraint_ids || [],
    thresholds: body.thresholds || { highly_suitable_min: 4.0, moderately_suitable_min: 3.0 },
    created_at: body.created_at || new Date().toISOString(),
  };
  upsertScenario(scenario);
  addAuditLog(actor.email, actor.role, 'UPSERT_SCENARIO', 'scenario', scenario.id, scenario.name_en);
  res.status(201).json(scenario);
});

app.delete('/api/scenarios/:id', (req, res) => {
  const actor = actorInfo(req);
  const ok = deleteScenario(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Scenario not found.' });
  addAuditLog(actor.email, actor.role, 'DELETE_SCENARIO', 'scenario', req.params.id, 'Removed custom scenario.');
  res.json({ ok: true });
});

app.post('/api/scenarios/compare', (req, res) => {
  const { scenario_ids, region_filter, data_mode } = req.body || {};
  const allScenarios = getScenarios();
  const targetScenarios =
    Array.isArray(scenario_ids) && scenario_ids.length > 0
      ? allScenarios.filter((s) => scenario_ids.includes(s.id))
      : allScenarios.slice(0, 3);

  const settings = getSettings();
  const mode: AppMode = data_mode === 'research' ? 'research' : settings.operating_mode;
  const region: 'all' | 'red_sea' | 'mediterranean' =
    region_filter === 'red_sea' || region_filter === 'mediterranean' ? region_filter : 'all';

  const sites = getCandidateSites();
  const criteria = getCriteria();
  const constraints = getConstraints();
  const datasets = getDatasets();

  const results = targetScenarios.map((sc) =>
    runSpatialSuitabilityAnalysis({
      scenario: sc,
      sites,
      criteria,
      constraints,
      datasets,
      regionFilter: region,
      dataMode: mode,
      method: sc.weight_method === 'ahp' ? 'AHP-WLC' : 'Weighted Overlay',
      gridResolutionM: 600,
      crs: settings.default_crs,
    })
  );

  res.json({
    mode,
    region_filter: region,
    comparisons: results.map((r) => ({
      scenario_id: r.scenario_id,
      scenario_name_en: r.scenario_name_en,
      scenario_name_ar: r.scenario_name_ar,
      class_summary: r.class_summary,
      site_results: r.site_results,
    })),
  });
});

// ===================== MCDA / AHP / ANALYSIS / SENSITIVITY =====================
app.post('/api/analysis/ahp', (req, res) => {
  const { categories, matrix } = req.body || {};
  try {
    const result = computeAHP(categories as CriterionCategoryKey[], matrix as number[][]);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid AHP matrix.' });
  }
});

app.post('/api/analysis/run', (req, res) => {
  const actor = actorInfo(req);
  const { scenario_id, region_filter, data_mode, method, grid_resolution_m } = req.body || {};
  const scenarios = getScenarios();
  const scenario = scenarios.find((s) => s.id === scenario_id) || scenarios[0];
  if (!scenario) {
    return res.status(404).json({ error: 'Scenario not found.' });
  }

  const settings = getSettings();
  const mode: AppMode = data_mode === 'research' ? 'research' : data_mode === 'demonstration' ? 'demonstration' : settings.operating_mode;
  const region: 'all' | 'red_sea' | 'mediterranean' =
    region_filter === 'red_sea' || region_filter === 'mediterranean' ? region_filter : 'all';
  const resolution = Number(grid_resolution_m) || settings.grid_resolution_m;
  const evalMethod =
    method === 'WLC' || method === 'AHP-WLC' || method === 'Weighted Overlay'
      ? method
      : 'Weighted Overlay';

  const run = runSpatialSuitabilityAnalysis({
    scenario,
    sites: getCandidateSites(),
    criteria: getCriteria(),
    constraints: getConstraints(),
    datasets: getDatasets(),
    regionFilter: region,
    dataMode: mode,
    method: evalMethod,
    gridResolutionM: resolution,
    crs: settings.default_crs,
  });

  saveAnalysisRun(run);
  addAuditLog(
    actor.email,
    actor.role,
    'RUN_ANALYSIS',
    'analysis_run',
    run.id,
    `${scenario.code} | ${evalMethod} | ${mode} | ${run.total_cells} cells`
  );
  res.status(201).json(run);
});

app.post('/api/analysis/sensitivity', (req, res) => {
  const { scenario_id, region_filter, data_mode, steps } = req.body || {};
  const scenarios = getScenarios();
  const scenario = scenarios.find((s) => s.id === scenario_id) || scenarios[0];
  if (!scenario) {
    return res.status(404).json({ error: 'Scenario not found.' });
  }
  const settings = getSettings();
  const mode: AppMode = data_mode === 'research' ? 'research' : settings.operating_mode;
  const region: 'all' | 'red_sea' | 'mediterranean' =
    region_filter === 'red_sea' || region_filter === 'mediterranean' ? region_filter : 'all';

  const result = runSensitivityAnalysis(
    {
      scenario,
      sites: getCandidateSites(),
      criteria: getCriteria(),
      constraints: getConstraints(),
      datasets: getDatasets(),
      regionFilter: region,
      dataMode: mode,
      method: 'Weighted Overlay',
      gridResolutionM: 600,
      crs: settings.default_crs,
    },
    Array.isArray(steps) && steps.length > 0 ? steps.map(Number) : [-30, -20, -10, 10, 20, 30]
  );

  res.json(result);
});

// ===================== GEOSPATIAL EXPORTS (GeoJSON, GeoTIFF, GeoPackage) =====================
app.get('/api/runs/:id/export/geojson', (req, res) => {
  const run = getAnalysisRunById(req.params.id);
  if (!run) return res.status(404).json({ error: 'Analysis run not found.' });
  const fc = buildSuitabilityGeoJSON(run);
  res.setHeader('Content-Type', 'application/geo+json');
  res.setHeader('Content-Disposition', `attachment; filename="scope_${run.id}.geojson"`);
  return res.send(JSON.stringify(fc, null, 2));
});

app.get('/api/runs/:id/export/geotiff', (req, res) => {
  const run = getAnalysisRunById(req.params.id);
  if (!run) return res.status(404).json({ error: 'Analysis run not found.' });
  const tiffBuf = buildSuitabilityGeoTiff(run);
  res.setHeader('Content-Type', 'image/tiff');
  res.setHeader('Content-Disposition', `attachment; filename="scope_${run.id}_epsg4326.tif"`);
  return res.send(tiffBuf);
});

// ===================== AUTOMATED REPORTS =====================
app.post('/api/reports/generate', (req, res) => {
  const actor = actorInfo(req);
  const { analysis_run_id, site_id } = req.body || {};
  const run = analysis_run_id ? getAnalysisRunById(String(analysis_run_id)) : getAnalysisRuns(1)[0];
  if (!run) {
    return res.status(404).json({ error: 'No analysis run available. Run spatial suitability analysis first.' });
  }
  const site = getCandidateSites().find((s) => s.id === site_id) || getCandidateSites()[0];
  if (!site) {
    return res.status(404).json({ error: 'Candidate site not found.' });
  }
  try {
    const report = buildSiteReport(
      run,
      site,
      getDatasets(),
      getCriteria(),
      getConstraints(),
      actor.email
    );
    saveReport(report);
    addAuditLog(actor.email, actor.role, 'GENERATE_REPORT', 'report', report.id, `${site.site_code} (${run.id})`);
    return res.status(201).json(report);
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to generate report.' });
  }
});

// ===================== DATA SOURCES & OGC CONNECTOR =====================
app.post('/api/data-sources', (req, res) => {
  const actor = actorInfo(req);
  const body = req.body as Partial<DataSourceConfig>;
  if (!body.name || !body.endpoint_url) {
    return res.status(400).json({ error: 'Data source name and endpoint URL are required.' });
  }
  if (!isSafeExternalUrl(String(body.endpoint_url))) {
    return res.status(400).json({ error: 'Endpoint URL must be a valid public http/https URL.' });
  }
  const src: DataSourceConfig = {
    id: body.id || `src-${crypto.randomUUID().slice(0, 8)}`,
    name: String(body.name).trim().slice(0, 140),
    provider: String(body.provider || 'Custom OGC Provider').trim().slice(0, 120),
    protocol: body.protocol || 'OGC WMS',
    endpoint_url: String(body.endpoint_url).trim(),
    requires_credentials: Boolean(body.requires_credentials),
    connection_status: body.requires_credentials ? 'unavailable_unconfigured' : 'available',
    resolution: String(body.resolution || 'Service Dependent').slice(0, 60),
    temporal_coverage: String(body.temporal_coverage || 'Live Service').slice(0, 60),
    crs: String(body.crs || 'EPSG:3857 / EPSG:4326').slice(0, 60),
    attribution: String(body.attribution || body.provider || 'External OGC Service').slice(0, 140),
    limitations: String(body.limitations || 'Verify service metadata and datum alignment.').slice(0, 240),
  };
  upsertDataSource(src);
  addAuditLog(actor.email, actor.role, 'ADD_DATA_SOURCE', 'data_source', src.id, `${src.protocol}: ${src.name}`);
  res.status(201).json(src);
});

app.post('/api/data-sources/test-ogc', ogcProbeLimiter, async (req, res) => {
  const { endpoint_url, protocol } = req.body || {};
  if (!endpoint_url) {
    return res.status(400).json({
      reachable: false,
      error: 'Endpoint URL is required.',
    });
  }
  try {
    await assertPublicExternalUrl(String(endpoint_url));
    let probeUrl = String(endpoint_url);
    if (protocol === 'OGC WMS' && !probeUrl.toLowerCase().includes('request=')) {
      probeUrl += (probeUrl.includes('?') ? '&' : '?') + 'service=WMS&request=GetCapabilities';
    } else if (protocol === 'OGC WFS' && !probeUrl.toLowerCase().includes('request=')) {
      probeUrl += (probeUrl.includes('?') ? '&' : '?') + 'service=WFS&request=GetCapabilities';
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(probeUrl, {
      method: 'GET',
      redirect: 'error',
      signal: controller.signal,
    });
    clearTimeout(timer);
    return res.json({
      reachable: resp.ok,
      http_status: resp.status,
      content_type: resp.headers.get('content-type') || 'unknown',
    });
  } catch (err) {
    return res.status(400).json({
      reachable: false,
      error: err instanceof Error ? err.message : 'Endpoint unreachable or restricted.',
    });
  }
});

// ===================== REAL ELEVATION DEM TILE PROXY (AWS TERRARIUM 16-BIT RGB) =====================
const demTileCache = new Map<string, Buffer>();
const MAX_DEM_TILE_CACHE = 320;

app.get('/api/tiles/dem/:z/:x/:y.png', proxyRateLimiter, async (req, res) => {
  const z = Number.parseInt(req.params.z, 10);
  const x = Number.parseInt(req.params.x, 10);
  const y = Number.parseInt(req.params.y, 10);
  if (
    !Number.isInteger(z) ||
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    z < 0 ||
    z > 14 ||
    x < 0 ||
    y < 0 ||
    x >= 1 << z ||
    y >= 1 << z
  ) {
    return res.status(400).send('Invalid tile coordinates');
  }

  const key = `${z}/${x}/${y}`;
  const cached = demTileCache.get(key);
  if (cached) {
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(cached);
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const upstream = await fetch(
      `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!upstream.ok) {
      return res.status(upstream.status).send('DEM tile unavailable');
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (demTileCache.size >= MAX_DEM_TILE_CACHE) {
      const oldestKey = demTileCache.keys().next().value;
      if (oldestKey) demTileCache.delete(oldestKey);
    }
    demTileCache.set(key, buf);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(buf);
  } catch {
    return res.status(502).send('DEM tile fetch failed');
  }
});

// ===================== CORS-SAFE BASEMAP & SATELLITE TILE PROXY (ALLOWLISTED) =====================
const mapTileProxyCache = new Map<string, { buf: Buffer; contentType: string }>();
const MAX_MAP_TILE_CACHE = 480;
const ALLOWED_S2_YEARS = new Set(['2018', '2019', '2020', '2021', '2022', '2023', '2024']);

function tileToMercatorBbox(z: number, x: number, y: number): string {
  const originShift = 20037508.342789244;
  const n = Math.pow(2, z);
  const tileSpan = (2 * originShift) / n;
  const minX = -originShift + x * tileSpan;
  const maxX = -originShift + (x + 1) * tileSpan;
  const maxY = originShift - y * tileSpan;
  const minY = originShift - (y + 1) * tileSpan;
  return `${minX.toFixed(3)},${minY.toFixed(3)},${maxX.toFixed(3)},${maxY.toFixed(3)}`;
}

const LANDSAT_BAND_RULES: Record<string, string> = {
  natural: 'Natural Color with DRA',
  cir: 'Color Infrared with DRA',
  geology: 'Geology with DRA',
  bathymetric: 'Bathymetric with DRA',
  swir: 'Short-wave Infrared with DRA',
  agriculture: 'Agriculture with DRA',
};

app.get('/api/tiles/proxy', proxyRateLimiter, async (req, res) => {
  const source = String(req.query.source || '');
  const z = Number.parseInt(String(req.query.z ?? ''), 10);
  const x = Number.parseInt(String(req.query.x ?? ''), 10);
  const y = Number.parseInt(String(req.query.y ?? ''), 10);
  const rawYear = String(req.query.year || '2025');
  const rawDate = String(req.query.date || '2025-07-15');
  const rawBand = String(req.query.band || 'natural').toLowerCase();
  const safeBand = LANDSAT_BAND_RULES[rawBand] ? rawBand : 'natural';

  if (
    !Number.isInteger(z) ||
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    z < 0 ||
    z > 18 ||
    x < 0 ||
    y < 0 ||
    x >= Math.pow(2, z) ||
    y >= Math.pow(2, z)
  ) {
    return res.status(400).send('Invalid tile coordinates');
  }

  const parsedYear = Number.parseInt(rawYear, 10);
  const clampedYear = Number.isInteger(parsedYear) ? Math.min(2026, Math.max(1985, parsedYear)) : 2025;
  const safeS2Year = ALLOWED_S2_YEARS.has(rawYear)
    ? rawYear
    : clampedYear >= 2024
      ? '2024'
      : '2018';
  // Esri Living Atlas Sentinel-2 10m Land Cover spans 2017-2025 (2026 maps to latest 2025 mosaic)
  const livingAtlasYear = Math.min(2025, Math.max(2017, clampedYear));
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '2025-07-15';
  // NASA GIBS MODIS/OMPS imagery starts ~2000; clamp upstream GIBS date cleanly while honoring 1985-2026 UI
  const gibsYear = Math.min(2025, Math.max(2001, Number.parseInt(safeDate.slice(0, 4), 10) || 2024));
  const gibsDate = `${gibsYear}${safeDate.slice(4)}`;

  let upstreamUrl: string | null = null;
  switch (source) {
    case 'esri_imagery':
      upstreamUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
      break;
    case 'esri_topo':
      upstreamUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/${z}/${y}/${x}`;
      break;
    case 'esri_hillshade':
      upstreamUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/${z}/${y}/${x}`;
      break;
    case 'esri_ocean':
      upstreamUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/${z}/${y}/${x}`;
      break;
    case 'esri_dark':
      upstreamUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${y}/${x}`;
      break;
    case 'esri_hydro_ref':
      upstreamUrl = `https://tiles.arcgis.com/tiles/P3ePLMYs2RVChkJx/arcgis/rest/services/Esri_Hydro_Reference_Overlay/MapServer/tile/${z}/${y}/${x}`;
      break;
    case 'living_atlas_lulc': {
      // Official Esri Living Atlas Sentinel-2 10m Land Cover Explorer (2017–2025)
      const bbox3857 = tileToMercatorBbox(z, x, y);
      const tStart = Date.UTC(livingAtlasYear, 0, 1);
      const tEnd = Date.UTC(livingAtlasYear, 11, 31, 23, 59, 59);
      upstreamUrl = `https://ic.imagery1.arcgis.com/arcgis/rest/services/Sentinel2_10m_LandCover/ImageServer/exportImage?bbox=${bbox3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&time=${tStart},${tEnd}&f=image`;
      break;
    }
    case 'usgs_landsat':
    case 'usgs_landsat_hist': {
      // Live USGS EarthExplorer / NASA Landsat Multispectral ImageServer (1985–2026)
      // 1985–1998: Landsat 4/5 TM GLS | 1999–2012: Landsat 7 ETM+ GLS | 2013–2026: Landsat 8/9 OLI-TIRS
      const bbox3857 = tileToMercatorBbox(z, x, y);
      const rRule = encodeURIComponent(JSON.stringify({ rasterFunction: LANDSAT_BAND_RULES[safeBand] }));
      if (clampedYear <= 1998) {
        upstreamUrl = `https://landsat2.arcgis.com/arcgis/rest/services/LandsatGLS/MS/ImageServer/exportImage?bbox=${bbox3857}&bboxSR=3857&imageSR=3857&size=256,256&format=jpgpng&time=473385600000,883612799000&renderingRule=${rRule}&f=image`;
      } else if (clampedYear <= 2012) {
        upstreamUrl = `https://landsat2.arcgis.com/arcgis/rest/services/LandsatGLS/MS/ImageServer/exportImage?bbox=${bbox3857}&bboxSR=3857&imageSR=3857&size=256,256&format=jpgpng&time=915148800000,1356998399000&renderingRule=${rRule}&f=image`;
      } else {
        upstreamUrl = `https://landsat2.arcgis.com/arcgis/rest/services/Landsat8_Views/ImageServer/exportImage?bbox=${bbox3857}&bboxSR=3857&imageSR=3857&size=256,256&format=jpgpng&renderingRule=${rRule}&f=image`;
      }
      break;
    }
    case 's2_cloudless':
      upstreamUrl = `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-${safeS2Year}_3857/default/g/${z}/${y}/${x}.jpg`;
      break;
    case 'gibs_lst':
      upstreamUrl = `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_Land_Surface_Temp_Day/default/${gibsDate}/GoogleMapsCompatible_Level7/${Math.min(z, 7)}/${y}/${x}.png`;
      break;
    case 'gibs_ndvi':
      upstreamUrl = `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_NDVI_8Day/default/${gibsDate}/GoogleMapsCompatible_Level9/${Math.min(z, 9)}/${y}/${x}.png`;
      break;
    case 'gibs_aerosol':
      upstreamUrl = `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/OMPS_Aerosol_Index/default/${gibsDate}/GoogleMapsCompatible_Level6/${Math.min(z, 6)}/${y}/${x}.png`;
      break;
    case 'terrarium_dem':
      upstreamUrl = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Math.min(z, 14)}/${x}/${y}.png`;
      break;
    default:
      return res.status(400).send('Unsupported tile source');
  }

  const cacheKey = `${source}:${clampedYear}:${safeBand}:${gibsDate}:${z}/${x}/${y}`;
  const cached = mapTileProxyCache.get(cacheKey);
  if (cached) {
    res.setHeader('Content-Type', cached.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(cached.buf);
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7500);
    const upstream = await fetch(upstreamUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Scope-Coastal-Platform/1.0' },
    });
    clearTimeout(timer);
    if (!upstream.ok) {
      return res.status(upstream.status).send('Upstream tile unavailable');
    }
    const contentType = upstream.headers.get('content-type') || 'image/png';
    if (!contentType.startsWith('image/')) {
      return res.status(502).send('Non-image upstream response');
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (mapTileProxyCache.size >= MAX_MAP_TILE_CACHE) {
      const oldest = mapTileProxyCache.keys().next().value;
      if (oldest) mapTileProxyCache.delete(oldest);
    }
    mapTileProxyCache.set(cacheKey, { buf, contentType });
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(buf);
  } catch {
    return res.status(502).send('Tile proxy fetch failed');
  }
});

// ===================== LIVE WWF HYDROSHEDS VECTOR PROXY (HydroRIVERS Wadis & HydroBASINS Africa) =====================
const hydroShedsGeoCache = new Map<string, { ts: number; data: GeoJSON.FeatureCollection }>();
const HYDROSHEDS_TTL_MS = 30 * 60 * 1000;

function parseEgyptBboxParam(raw: string): [number, number, number, number] {
  const parts = raw.split(',').map((s) => Number(s.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
    return [24.6, 22.0, 36.8, 31.8];
  }
  const minLng = Math.max(24.0, Math.min(37.5, Math.min(parts[0], parts[2])));
  const maxLng = Math.max(24.0, Math.min(37.5, Math.max(parts[0], parts[2])));
  const minLat = Math.max(21.5, Math.min(32.5, Math.min(parts[1], parts[3])));
  const maxLat = Math.max(21.5, Math.min(32.5, Math.max(parts[1], parts[3])));
  return [
    Number(minLng.toFixed(2)),
    Number(minLat.toFixed(2)),
    Number(maxLng.toFixed(2)),
    Number(maxLat.toFixed(2)),
  ];
}

app.get('/api/hydrosheds/wadis', proxyRateLimiter, async (req, res) => {
  const bbox = parseEgyptBboxParam(String(req.query.bbox || '24.6,22.0,36.8,31.8'));
  const rawMinOrder = Number.parseInt(String(req.query.minOrder || '2'), 10);
  const minOrder = Number.isInteger(rawMinOrder) ? Math.min(6, Math.max(1, rawMinOrder)) : 2;
  const cacheKey = `rivers:${bbox.join(',')}:o${minOrder}`;
  const cached = hydroShedsGeoCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < HYDROSHEDS_TTL_MS) {
    return res.json(cached.data);
  }

  try {
    const qs = new URLSearchParams({
      where: `ORD_STRA >= ${minOrder}`,
      geometry: bbox.join(','),
      geometryType: 'esriGeometryEnvelope',
      inSR: '4326',
      spatialRel: 'esriSpatialRelIntersects',
      outFields: 'HYRIV_ID,ORD_STRA,LENGTH_KM,CATCH_SKM,UPLAND_SKM,DIS_AV_CMS,DIST_DN_KM,MAIN_RIV',
      orderByFields: 'ORD_STRA DESC,UPLAND_SKM DESC',
      outSR: '4326',
      resultRecordCount: '650',
      f: 'geojson',
    });
    const url = `https://services3.arcgis.com/jQx3MSUVUlE1Xz9I/arcgis/rest/services/HydroRIVERS_Africa_River_Network/FeatureServer/0/query?${qs.toString()}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9500);
    const upstream = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Scope-Coastal-Platform/1.0' },
    });
    clearTimeout(timer);
    if (!upstream.ok) {
      return res.status(502).json({ error: 'HydroSHEDS HydroRIVERS upstream unavailable.' });
    }
    const geojson = (await upstream.json()) as GeoJSON.FeatureCollection;
    const fc: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: Array.isArray(geojson.features) ? geojson.features : [],
    };
    if (hydroShedsGeoCache.size > 60) {
      const oldest = hydroShedsGeoCache.keys().next().value;
      if (oldest) hydroShedsGeoCache.delete(oldest);
    }
    hydroShedsGeoCache.set(cacheKey, { ts: Date.now(), data: fc });
    return res.json(fc);
  } catch {
    return res.status(502).json({ error: 'Failed to fetch live WWF HydroSHEDS river/wadi vectors.' });
  }
});

app.get('/api/hydrosheds/basins', proxyRateLimiter, async (req, res) => {
  const bbox = parseEgyptBboxParam(String(req.query.bbox || '24.6,22.0,36.8,31.8'));
  const cacheKey = `basins:${bbox.join(',')}`;
  const cached = hydroShedsGeoCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < HYDROSHEDS_TTL_MS) {
    return res.json(cached.data);
  }

  try {
    const qs = new URLSearchParams({
      where: '1=1',
      geometry: bbox.join(','),
      geometryType: 'esriGeometryEnvelope',
      inSR: '4326',
      spatialRel: 'esriSpatialRelIntersects',
      outFields: 'HYBAS_ID,PFAF_ID,SUB_AREA,UP_AREA,DIST_SINK,MAIN_BAS',
      outSR: '4326',
      resultRecordCount: '160',
      f: 'geojson',
    });
    const url = `https://services2.arcgis.com/wwKl7HyGwhVWeWyy/arcgis/rest/services/HydroBasins_Pfafstetter_Level7_with_lakes_Africa/FeatureServer/0/query?${qs.toString()}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9500);
    const upstream = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Scope-Coastal-Platform/1.0' },
    });
    clearTimeout(timer);
    if (!upstream.ok) {
      return res.status(502).json({ error: 'HydroSHEDS HydroBASINS upstream unavailable.' });
    }
    const geojson = (await upstream.json()) as GeoJSON.FeatureCollection;
    const fc: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: Array.isArray(geojson.features) ? geojson.features : [],
    };
    if (hydroShedsGeoCache.size > 60) {
      const oldest = hydroShedsGeoCache.keys().next().value;
      if (oldest) hydroShedsGeoCache.delete(oldest);
    }
    hydroShedsGeoCache.set(cacheKey, { ts: Date.now(), data: fc });
    return res.json(fc);
  } catch {
    return res.status(502).json({ error: 'Failed to fetch live WWF HydroSHEDS basins.' });
  }
});

// ===================== WAYBACK TEMPORAL IMAGERY, CLIMATE, HYDROLOGY & 12.5m DEM PROFILE =====================
app.get('/api/wayback/releases', async (_req, res) => {
  try {
    const releases = await getWaybackReleases();
    return res.json({ releases });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to fetch Wayback releases.' });
  }
});

app.get('/api/climate', async (req, res) => {
  const lat = Number(req.query.lat ?? 26.795);
  const lng = Number(req.query.lng ?? 33.94);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 21.0 || lat > 33.0 || lng < 24.0 || lng > 38.0) {
    return res.status(400).json({
      error: 'Invalid coordinates. Provide latitude (21.0–33.0) and longitude (24.0–38.0) within Egypt.',
    });
  }
  try {
    const report = await getCoastalClimate(lat, lng);
    return res.json(report);
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to fetch climate data.' });
  }
});

app.get('/api/governorates', (_req, res) => {
  return res.json({ governorates: EGYPT_COASTAL_GOVERNORATES });
});

app.get('/api/nasa-power/egypt', async (_req, res) => {
  try {
    const rows = await getNasaPowerAllEgypt();
    return res.json({
      source: 'NASA POWER API (LaRC Climatology)',
      count: rows.length,
      rows,
    });
  } catch (err) {
    return res
      .status(500)
      .json({ error: err instanceof Error ? err.message : 'Unable to fetch NASA POWER Egypt climatology.' });
  }
});

app.post('/api/governorates/:id/suitability', async (req, res) => {
  const gov = getGovernorateById(String(req.params.id || ''));
  if (!gov) {
    return res.status(404).json({ error: 'Egyptian coastal governorate not found.' });
  }
  const rawWeights = req.body?.weights && typeof req.body.weights === 'object' ? req.body.weights : {};
  try {
    const datasets = getDatasets();
    const result = await runGovernorateSuitabilityAnalysis(gov, rawWeights, datasets);
    return res.json(result);
  } catch (err) {
    return res
      .status(500)
      .json({ error: err instanceof Error ? err.message : 'Unable to compute governorate GIS suitability.' });
  }
});

app.post('/api/hydrology/analyze', async (req, res) => {
  const settings = getSettings();
  const mode: AppMode =
    req.body?.data_mode === 'research'
      ? 'research'
      : req.body?.data_mode === 'demonstration'
        ? 'demonstration'
        : settings.operating_mode;
  const gov =
    typeof req.body?.governorate_id === 'string' && req.body.governorate_id
      ? getGovernorateById(req.body.governorate_id) || undefined
      : undefined;
  const datasets = getDatasets().filter((d) => d.data_mode === mode);
  const sites = getCandidateSites().filter((s) => s.data_mode === mode);
  try {
    const summary = await computeHydrologyAnalysisAsync(datasets, sites, gov);
    return res.json(summary);
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Hydrology analysis failed.' });
  }
});

app.post('/api/dem/profile', async (req, res) => {
  const lat = Number(req.body?.lat ?? 26.795);
  const lng = Number(req.body?.lng ?? 33.94);
  const coastType = req.body?.coast_type === 'mediterranean' ? 'mediterranean' : 'red_sea';
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 21 || lat > 33 || lng < 24 || lng > 38) {
    return res.status(400).json({ error: 'Valid coordinates within Egypt are required.' });
  }
  try {
    const datasets = getDatasets();
    const { points, is_live_dem } = await computeDemProfileAsync(lat, lng, coastType, datasets);
    const has12m5 = datasets.some((d) => d.spatial_resolution.includes('12.5'));
    return res.json({
      points,
      is_live_dem,
      resolution: is_live_dem
        ? '12.5m ALOS PALSAR + Live DEM'
        : has12m5
          ? '12.5m ALOS PALSAR RTC'
          : '30m DEM',
    });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'DEM profile failed.' });
  }
});

// ===================== EARTH OBSERVATION (LULC, SENTINEL-1/2, LANDSAT, EMISSIONS & GEE) =====================
app.get('/api/earth-observation/analyze', async (req, res) => {
  try {
    const govId = typeof req.query.govId === 'string' && req.query.govId ? req.query.govId : undefined;
    const siteId = typeof req.query.siteId === 'string' && req.query.siteId ? req.query.siteId : undefined;
    const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
    const lng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
    const cloudPct = req.query.cloudPct !== undefined ? Number(req.query.cloudPct) : undefined;

    if (
      (lat !== undefined && (!Number.isFinite(lat) || lat < 21 || lat > 33)) ||
      (lng !== undefined && (!Number.isFinite(lng) || lng < 24 || lng > 38))
    ) {
      return res.status(400).json({ error: 'Coordinates must fall within Egypt (lat 21–33, lng 24–38).' });
    }

    const site = siteId ? getCandidateSites().find((s) => s.id === siteId) : undefined;
    const result = await analyzeEarthObservation({
      govId: site ? undefined : govId || 'gov-red-sea',
      site,
      lat,
      lng,
      startDate,
      endDate,
      cloudPct,
    });
    return res.json(result);
  } catch (err) {
    return res
      .status(500)
      .json({ error: err instanceof Error ? err.message : 'Earth Observation analysis failed.' });
  }
});

app.get('/api/earth-observation/egypt-matrix', async (_req, res) => {
  try {
    const rows = await getAllEgyptEoMatrix();
    return res.json({ count: rows.length, rows });
  } catch (err) {
    return res
      .status(500)
      .json({ error: err instanceof Error ? err.message : 'Unable to compute Egypt EO matrix.' });
  }
});

app.post('/api/gee/generate-script', (req, res) => {
  const { name, bbox, startDate, endDate, cloudPct, collections } = req.body || {};
  if (
    !Array.isArray(bbox) ||
    bbox.length !== 4 ||
    !bbox.every((n) => typeof n === 'number' && Number.isFinite(n))
  ) {
    return res.status(400).json({ error: 'Valid numeric bounding box [minLng, minLat, maxLng, maxLat] is required.' });
  }
  const scripts = generateGeeScripts({
    name: typeof name === 'string' ? name : 'Egypt_Coastal_Study_Area',
    bbox: bbox as [number, number, number, number],
    startDate: typeof startDate === 'string' ? startDate : undefined,
    endDate: typeof endDate === 'string' ? endDate : undefined,
    cloudPct: typeof cloudPct === 'number' ? cloudPct : undefined,
    collections: Array.isArray(collections) ? collections.map(String) : undefined,
  });
  return res.json(scripts);
});

// ===================== MULTI-FORMAT STUDY AREA & SUITABILITY EXPORT (SHP, KMZ, KML, GeoJSON, CSV, GEE) =====================
app.get('/api/export/study-areas', async (req, res) => {
  const rawScope = String(req.query.scope || 'all');
  const rawFormat = String(req.query.format || 'shapefile').toLowerCase();
  const runId = typeof req.query.runId === 'string' ? req.query.runId : undefined;

  const allowedScopes = new Set(['all', 'regions', 'governorates', 'sites', 'run']);
  const allowedFormats = new Set(['shapefile', 'kmz', 'kml', 'geojson', 'csv', 'gee']);

  const scope = (allowedScopes.has(rawScope) ? rawScope : 'all') as
    | 'all'
    | 'regions'
    | 'governorates'
    | 'sites'
    | 'run';
  const format = allowedFormats.has(rawFormat) ? rawFormat : 'shapefile';

  try {
    const settings = getSettings();
    const regions = getStudyRegions();
    const sites = getCandidateSites().filter((s) => s.data_mode === settings.operating_mode);
    const run = runId ? getAnalysisRunById(runId) : getAnalysisRuns(1)[0] || null;
    const features = collectStudyAreaFeatures({ scope, regions, sites, run });

    if (features.length === 0) {
      return res.status(404).json({ error: 'No spatial features available to export for the selected scope.' });
    }

    const baseName = `Scope_${scope}_${new Date().toISOString().slice(0, 10)}`;

    if (format === 'shapefile') {
      const zipBuf = await exportStudyAreasAsShapefileZip(features);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}_SHP.zip"`);
      return res.send(zipBuf);
    }

    if (format === 'kmz') {
      const kmzBuf = await exportStudyAreasAsKmz(features, `Scope (${scope})`);
      res.setHeader('Content-Type', 'application/vnd.google-earth.kmz');
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}.kmz"`);
      return res.send(kmzBuf);
    }

    if (format === 'kml') {
      const kmlText = buildKmlDocument(features, `Scope (${scope})`);
      res.setHeader('Content-Type', 'application/vnd.google-earth.kml+xml; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}.kml"`);
      return res.send(kmlText);
    }

    if (format === 'csv') {
      const csvText = exportStudyAreasAsCsvWkt(features);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}_WKT.csv"`);
      return res.send(csvText);
    }

    if (format === 'gee') {
      const geeJs = exportStudyAreasAsGeeScript(features);
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}_GEE.js"`);
      return res.send(geeJs);
    }

    const fc = exportStudyAreasAsGeoJson(features);
    res.setHeader('Content-Type', 'application/geo+json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}.geojson"`);
    return res.send(JSON.stringify(fc, null, 2));
  } catch (err) {
    return res
      .status(500)
      .json({ error: err instanceof Error ? err.message : 'Spatial export failed.' });
  }
});

// Ensure unknown API routes always return JSON 404 rather than HTML SPA fallback
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Error handler for multer/upload issues
app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    res.status(400).json({ error: err.message || 'Request failed.' });
  }
);

// ===================== VITE DEV / STATIC PROD SERVER =====================
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const viteModule = 'vite';
    const { createServer: createViteServer } = (await import(viteModule)) as typeof import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath, { maxAge: '7d', index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Scope — Sustainable planning through analysis of coastal environments listening on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer();
}

export default app;
