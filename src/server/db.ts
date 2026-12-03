import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AnalysisRun,
  AuditLogEntry,
  AuthUser,
  CandidateSite,
  DataSourceConfig,
  ExclusionConstraint,
  ProjectSettings,
  ReportRecord,
  ScenarioConfig,
  SpatialDataset,
  StudyRegion,
  SuitabilityCriterion,
  UserRole,
} from '../shared/types.ts';
import {
  DEFAULT_SETTINGS,
  SEED_CANDIDATE_SITES,
  SEED_CRITERIA,
  SEED_DATA_SOURCES,
  SEED_DATASETS,
  SEED_EXCLUSION_CONSTRAINTS,
  SEED_SCENARIOS,
  SEED_STUDY_REGIONS,
} from './seedData.ts';
import {
  EXTRA_DATA_SOURCES,
  EXTRA_DEM12M5_WADI_FEATURES,
  SEED_ALOS_12M5_DATASET,
  SEED_HYDRO_BASINS_DATASET,
} from './hydroClimateService.ts';

const DATA_DIR = process.env.DATA_DIR?.trim()
  ? path.resolve(process.env.DATA_DIR.trim())
  : process.env.VERCEL
    ? path.join('/tmp', 'scope-data')
    : path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'nexus_coast_360.db');
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Initialize relational schema
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL,
    organization TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS project_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    payload TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS study_regions (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    payload TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS candidate_sites (
    id TEXT PRIMARY KEY,
    region_id TEXT NOT NULL,
    site_code TEXT NOT NULL UNIQUE,
    data_mode TEXT NOT NULL,
    payload TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS spatial_datasets (
    id TEXT PRIMARY KEY,
    data_mode TEXT NOT NULL,
    category TEXT NOT NULL,
    payload TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS criteria (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    category TEXT NOT NULL,
    payload TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS exclusion_constraints (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    data_mode TEXT NOT NULL,
    payload TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS scenarios (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    payload TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS analysis_runs (
    id TEXT PRIMARY KEY,
    scenario_id TEXT NOT NULL,
    data_mode TEXT NOT NULL,
    created_at TEXT NOT NULL,
    payload TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    analysis_run_id TEXT NOT NULL,
    site_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    payload TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS data_sources (
    id TEXT PRIMARY KEY,
    payload TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_email TEXT NOT NULL,
    role TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    details TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
`);

// Seed initial data idempotently if empty
function seedIfEmpty() {
  const settingsRow = db.prepare('SELECT payload FROM project_settings WHERE id = 1').get() as
    | { payload: string }
    | undefined;
  if (!settingsRow) {
    db.prepare('INSERT INTO project_settings (id, payload) VALUES (1, ?)').run(
      JSON.stringify(DEFAULT_SETTINGS)
    );
  } else {
    try {
      const existing = JSON.parse(settingsRow.payload) as ProjectSettings;
      if (
        existing.project_code === 'NC360-EGY-2026' ||
        existing.project_name_en === 'Egypt Sustainable Coastal Tourism Village Site Selection'
      ) {
        const migrated: ProjectSettings = {
          ...existing,
          project_code: DEFAULT_SETTINGS.project_code,
          project_name_en: DEFAULT_SETTINGS.project_name_en,
          project_name_ar: DEFAULT_SETTINGS.project_name_ar,
        };
        db.prepare('UPDATE project_settings SET payload = ? WHERE id = 1').run(
          JSON.stringify(migrated)
        );
      }
    } catch {
      // keep existing payload if malformed
    }
  }

  const regionCount = (db.prepare('SELECT COUNT(*) as c FROM study_regions').get() as { c: number }).c;
  if (regionCount === 0) {
    const stmt = db.prepare('INSERT INTO study_regions (id, code, payload) VALUES (?, ?, ?)');
    for (const r of SEED_STUDY_REGIONS) {
      stmt.run(r.id, r.code, JSON.stringify(r));
    }
  }

  const siteCount = (db.prepare('SELECT COUNT(*) as c FROM candidate_sites').get() as { c: number }).c;
  if (siteCount === 0) {
    const stmt = db.prepare(
      'INSERT INTO candidate_sites (id, region_id, site_code, data_mode, payload) VALUES (?, ?, ?, ?, ?)'
    );
    for (const s of SEED_CANDIDATE_SITES) {
      stmt.run(s.id, s.region_id, s.site_code, s.data_mode, JSON.stringify(s));
    }
  }

  const dsCount = (db.prepare('SELECT COUNT(*) as c FROM spatial_datasets').get() as { c: number }).c;
  if (dsCount === 0) {
    const stmt = db.prepare(
      'INSERT INTO spatial_datasets (id, data_mode, category, payload) VALUES (?, ?, ?, ?)'
    );
    for (const d of SEED_DATASETS) {
      stmt.run(d.id, d.data_mode, d.category, JSON.stringify(d));
    }
  }

  const critCount = (db.prepare('SELECT COUNT(*) as c FROM criteria').get() as { c: number }).c;
  if (critCount === 0) {
    const stmt = db.prepare('INSERT INTO criteria (id, code, category, payload) VALUES (?, ?, ?, ?)');
    for (const c of SEED_CRITERIA) {
      stmt.run(c.id, c.code, c.category, JSON.stringify(c));
    }
  }

  const excCount = (db.prepare('SELECT COUNT(*) as c FROM exclusion_constraints').get() as { c: number }).c;
  if (excCount === 0) {
    const stmt = db.prepare(
      'INSERT INTO exclusion_constraints (id, code, data_mode, payload) VALUES (?, ?, ?, ?)'
    );
    for (const e of SEED_EXCLUSION_CONSTRAINTS) {
      stmt.run(e.id, e.code, e.data_mode, JSON.stringify(e));
    }
  }

  const scenCount = (db.prepare('SELECT COUNT(*) as c FROM scenarios').get() as { c: number }).c;
  if (scenCount === 0) {
    const stmt = db.prepare('INSERT INTO scenarios (id, code, payload) VALUES (?, ?, ?)');
    for (const sc of SEED_SCENARIOS) {
      stmt.run(sc.id, sc.code, JSON.stringify(sc));
    }
  }

  const srcCount = (db.prepare('SELECT COUNT(*) as c FROM data_sources').get() as { c: number }).c;
  if (srcCount === 0) {
    const stmt = db.prepare('INSERT INTO data_sources (id, payload) VALUES (?, ?)');
    for (const src of SEED_DATA_SOURCES) {
      stmt.run(src.id, JSON.stringify(src));
    }
  }
}

function upgradeSeedEnrichments() {
  // 1) Safely enrich seeded DEM & Wadi datasets if stored rows lack GeoJSON or need expanded All-Egypt Strahler 1-5 tributaries
  const enrichIds = ['ds-dem-copernicus', 'ds-hydro-wadis'];
  for (const id of enrichIds) {
    const seedDs = SEED_DATASETS.find((d) => d.id === id);
    if (!seedDs) continue;
    const row = db.prepare('SELECT payload FROM spatial_datasets WHERE id = ?').get(id) as
      | { payload: string }
      | undefined;
    if (row) {
      const existing = JSON.parse(row.payload) as SpatialDataset;
      const needsGeo = !existing.geojson || !existing.geojson.features?.length;
      const needsWadiAllEgypt = id === 'ds-hydro-wadis' && (existing.geojson?.features?.length || 0) < 34;
      if (needsGeo || needsWadiAllEgypt) {
        const mergedWadiGeo =
          id === 'ds-hydro-wadis' && seedDs.geojson
            ? {
                type: 'FeatureCollection' as const,
                features: [...seedDs.geojson.features, ...EXTRA_DEM12M5_WADI_FEATURES],
              }
            : seedDs.geojson;
        db.prepare('UPDATE spatial_datasets SET payload = ? WHERE id = ?').run(
          JSON.stringify({
            ...existing,
            name:
              id === 'ds-hydro-wadis'
                ? 'All-Egypt Coastal Wadi Network — Strahler 1–5 (شبكة الأودية الهيدرولوجية لكل سواحل مصر DEM 12.5m)'
                : seedDs.name,
            spatial_resolution: id === 'ds-hydro-wadis' ? '12.5m Derived (HydroSHEDS + D8)' : existing.spatial_resolution,
            geometry_type: id === 'ds-hydro-wadis' ? 'LineString (Strahler 1–5)' : seedDs.geometry_type,
            feature_count: mergedWadiGeo?.features.length || seedDs.feature_count,
            attribute_fields: seedDs.attribute_fields,
            bbox: id === 'ds-hydro-wadis' ? [25.18, 23.75, 35.65, 31.62] : seedDs.bbox,
            geojson: mergedWadiGeo,
            is_bound_to_analysis: seedDs.is_bound_to_analysis,
            bound_summary: seedDs.bound_summary,
            validation_messages: seedDs.validation_messages,
          }),
          id
        );
      }
    }
  }

  // 2) Insert or upgrade ALOS PALSAR 12.5m DEM and D8 Watershed Basins & Pour Points for All-Egypt coverage
  const insertDs = db.prepare(
    'INSERT OR IGNORE INTO spatial_datasets (id, data_mode, category, payload) VALUES (?, ?, ?, ?)'
  );
  for (const extraDs of [SEED_ALOS_12M5_DATASET, SEED_HYDRO_BASINS_DATASET]) {
    const existingRow = db.prepare('SELECT payload FROM spatial_datasets WHERE id = ?').get(extraDs.id) as
      | { payload: string }
      | undefined;
    if (!existingRow) {
      insertDs.run(extraDs.id, extraDs.data_mode, extraDs.category, JSON.stringify(extraDs));
    } else {
      const existing = JSON.parse(existingRow.payload) as SpatialDataset;
      const existingCount = existing.geojson?.features?.length || 0;
      const targetCount = extraDs.geojson?.features?.length || 0;
      if (existingCount < targetCount) {
        db.prepare('UPDATE spatial_datasets SET payload = ? WHERE id = ?').run(
          JSON.stringify(extraDs),
          extraDs.id
        );
      }
    }
  }

  // 3) Insert any newly added Esri ArcGIS, ALOS 12.5m, Wayback, NASA POWER, HydroSHEDS & GloFAS sources idempotently
  const insertSrc = db.prepare('INSERT OR IGNORE INTO data_sources (id, payload) VALUES (?, ?)');
  for (const src of [...SEED_DATA_SOURCES, ...EXTRA_DATA_SOURCES]) {
    insertSrc.run(src.id, JSON.stringify(src));
  }
}

seedIfEmpty();
upgradeSeedEnrichments();

// ---- Password Hashing (scrypt) & In-Memory Bearer Sessions ----
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(user: AuthUser): string {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  const expiresAt = Date.now() + 24 * 60 * 60 * 1000;
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
    tokenHash,
    user.id,
    expiresAt
  );
  return token;
}

export function getSessionUser(token: string | undefined): AuthUser | null {
  if (!token) return null;
  const tokenHash = hashSessionToken(token);
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.role, u.organization, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as (AuthUser & { expires_at: number }) | undefined;
  if (!row) return null;
  if (Date.now() > row.expires_at) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  return {
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    role: row.role,
    organization: row.organization,
  };
}

export function revokeSession(token: string | undefined): void {
  if (!token) return;
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashSessionToken(token));
}

export function hasAnyUsers(): boolean {
  const row = db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number };
  return row.c > 0;
}

export function createUser(
  email: string,
  fullName: string,
  password: string,
  role: UserRole,
  organization: string
): AuthUser {
  const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = hashPassword(password);
  const createdAt = new Date().toISOString();
  db.prepare(
    'INSERT INTO users (id, email, full_name, role, organization, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, normalizedEmail, fullName.trim(), role, organization.trim(), passwordHash, createdAt);

  return { id, email: normalizedEmail, full_name: fullName.trim(), role, organization: organization.trim() };
}

export function authenticateUser(email: string, password: string): AuthUser | null {
  const row = db
    .prepare('SELECT id, email, full_name, role, organization, password_hash FROM users WHERE email = ?')
    .get(email.trim().toLowerCase()) as
    | { id: string; email: string; full_name: string; role: UserRole; organization: string; password_hash: string }
    | undefined;
  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return null;
  return {
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    role: row.role,
    organization: row.organization,
  };
}

export function listUsers(): AuthUser[] {
  const rows = db
    .prepare('SELECT id, email, full_name, role, organization FROM users ORDER BY created_at ASC')
    .all() as AuthUser[];
  return rows;
}

// ---- Audit Logs ----
export function addAuditLog(
  userEmail: string,
  role: string,
  action: string,
  entityType: string,
  entityId: string,
  details: string
): void {
  db.prepare(
    'INSERT INTO audit_logs (user_email, role, action, entity_type, entity_id, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(userEmail, role, action, entityType, entityId, details, new Date().toISOString());
}

export function getAuditLogs(limit = 60): AuditLogEntry[] {
  return db
    .prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?')
    .all(limit) as AuditLogEntry[];
}

// ---- Settings ----
export function getSettings(): ProjectSettings {
  const row = db.prepare('SELECT payload FROM project_settings WHERE id = 1').get() as { payload: string };
  return JSON.parse(row.payload) as ProjectSettings;
}

export function updateSettings(next: ProjectSettings): ProjectSettings {
  db.prepare('UPDATE project_settings SET payload = ? WHERE id = 1').run(JSON.stringify(next));
  return next;
}

// ---- Study Regions ----
export function getStudyRegions(): StudyRegion[] {
  const rows = db.prepare('SELECT payload FROM study_regions').all() as Array<{ payload: string }>;
  return rows.map((r) => JSON.parse(r.payload) as StudyRegion);
}

// ---- Candidate Sites ----
export function getCandidateSites(mode?: string): CandidateSite[] {
  const rows = mode
    ? (db.prepare('SELECT payload FROM candidate_sites WHERE data_mode = ?').all(mode) as Array<{
        payload: string;
      }>)
    : (db.prepare('SELECT payload FROM candidate_sites').all() as Array<{ payload: string }>);
  return rows.map((r) => JSON.parse(r.payload) as CandidateSite);
}

export function upsertCandidateSite(site: CandidateSite): CandidateSite {
  db.prepare(
    `INSERT INTO candidate_sites (id, region_id, site_code, data_mode, payload)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET region_id = excluded.region_id, site_code = excluded.site_code, data_mode = excluded.data_mode, payload = excluded.payload`
  ).run(site.id, site.region_id, site.site_code, site.data_mode, JSON.stringify(site));
  return site;
}

export function deleteCandidateSite(id: string): boolean {
  const info = db.prepare('DELETE FROM candidate_sites WHERE id = ?').run(id);
  return info.changes > 0;
}

// ---- Spatial Datasets ----
export function getDatasets(mode?: string): SpatialDataset[] {
  const rows = mode
    ? (db.prepare('SELECT payload FROM spatial_datasets WHERE data_mode = ?').all(mode) as Array<{
        payload: string;
      }>)
    : (db.prepare('SELECT payload FROM spatial_datasets').all() as Array<{ payload: string }>);
  return rows.map((r) => JSON.parse(r.payload) as SpatialDataset);
}

export function insertDataset(ds: SpatialDataset): SpatialDataset {
  db.prepare(
    `INSERT INTO spatial_datasets (id, data_mode, category, payload)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET data_mode = excluded.data_mode, category = excluded.category, payload = excluded.payload`
  ).run(ds.id, ds.data_mode, ds.category, JSON.stringify(ds));
  return ds;
}

export function deleteDataset(id: string): boolean {
  const info = db.prepare('DELETE FROM spatial_datasets WHERE id = ?').run(id);
  return info.changes > 0;
}

// ---- Criteria ----
export function getCriteria(): SuitabilityCriterion[] {
  const rows = db.prepare('SELECT payload FROM criteria').all() as Array<{ payload: string }>;
  return rows.map((r) => JSON.parse(r.payload) as SuitabilityCriterion);
}

export function upsertCriterion(criterion: SuitabilityCriterion): SuitabilityCriterion {
  db.prepare(
    `INSERT INTO criteria (id, code, category, payload)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET code = excluded.code, category = excluded.category, payload = excluded.payload`
  ).run(criterion.id, criterion.code, criterion.category, JSON.stringify(criterion));
  return criterion;
}

export function deleteCriterion(id: string): boolean {
  const info = db.prepare('DELETE FROM criteria WHERE id = ?').run(id);
  return info.changes > 0;
}

// ---- Exclusion Constraints ----
export function getConstraints(mode?: string): ExclusionConstraint[] {
  const rows = mode
    ? (db.prepare('SELECT payload FROM exclusion_constraints WHERE data_mode = ?').all(mode) as Array<{
        payload: string;
      }>)
    : (db.prepare('SELECT payload FROM exclusion_constraints').all() as Array<{ payload: string }>);
  return rows.map((r) => JSON.parse(r.payload) as ExclusionConstraint);
}

export function upsertConstraint(c: ExclusionConstraint): ExclusionConstraint {
  db.prepare(
    `INSERT INTO exclusion_constraints (id, code, data_mode, payload)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET code = excluded.code, data_mode = excluded.data_mode, payload = excluded.payload`
  ).run(c.id, c.code, c.data_mode, JSON.stringify(c));
  return c;
}

export function deleteConstraint(id: string): boolean {
  const info = db.prepare('DELETE FROM exclusion_constraints WHERE id = ?').run(id);
  return info.changes > 0;
}

// ---- Scenarios ----
export function getScenarios(): ScenarioConfig[] {
  const rows = db.prepare('SELECT payload FROM scenarios').all() as Array<{ payload: string }>;
  return rows.map((r) => JSON.parse(r.payload) as ScenarioConfig);
}

export function upsertScenario(sc: ScenarioConfig): ScenarioConfig {
  db.prepare(
    `INSERT INTO scenarios (id, code, payload)
     VALUES (?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET code = excluded.code, payload = excluded.payload`
  ).run(sc.id, sc.code, JSON.stringify(sc));
  return sc;
}

export function deleteScenario(id: string): boolean {
  const info = db.prepare('DELETE FROM scenarios WHERE id = ?').run(id);
  return info.changes > 0;
}

// ---- Analysis Runs ----
export function getAnalysisRuns(limit = 20): AnalysisRun[] {
  const rows = db
    .prepare('SELECT payload FROM analysis_runs ORDER BY created_at DESC LIMIT ?')
    .all(limit) as Array<{ payload: string }>;
  return rows.map((r) => JSON.parse(r.payload) as AnalysisRun);
}

export function getAnalysisRunById(id: string): AnalysisRun | null {
  const row = db.prepare('SELECT payload FROM analysis_runs WHERE id = ?').get(id) as
    | { payload: string }
    | undefined;
  return row ? (JSON.parse(row.payload) as AnalysisRun) : null;
}

export function saveAnalysisRun(run: AnalysisRun): AnalysisRun {
  db.prepare(
    'INSERT INTO analysis_runs (id, scenario_id, data_mode, created_at, payload) VALUES (?, ?, ?, ?, ?)'
  ).run(run.id, run.scenario_id, run.data_mode, run.created_at, JSON.stringify(run));
  return run;
}

// ---- Reports ----
export function getReports(): ReportRecord[] {
  const rows = db.prepare('SELECT payload FROM reports ORDER BY created_at DESC').all() as Array<{
    payload: string;
  }>;
  return rows.map((r) => JSON.parse(r.payload) as ReportRecord);
}

export function saveReport(report: ReportRecord): ReportRecord {
  db.prepare(
    'INSERT INTO reports (id, analysis_run_id, site_id, created_at, payload) VALUES (?, ?, ?, ?, ?)'
  ).run(report.id, report.analysis_run_id, report.site_id, report.created_at, JSON.stringify(report));
  return report;
}

// ---- Data Sources ----
export function getDataSources(): DataSourceConfig[] {
  const rows = db.prepare('SELECT payload FROM data_sources').all() as Array<{ payload: string }>;
  return rows.map((r) => JSON.parse(r.payload) as DataSourceConfig);
}

export function upsertDataSource(src: DataSourceConfig): DataSourceConfig {
  db.prepare(
    `INSERT INTO data_sources (id, payload) VALUES (?, ?)
     ON CONFLICT(id) DO UPDATE SET payload = excluded.payload`
  ).run(src.id, JSON.stringify(src));
  return src;
}
