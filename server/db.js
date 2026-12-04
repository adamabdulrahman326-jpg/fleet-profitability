import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import initSqlJs from 'sql.js';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const DATA_DIR = process.env.FLEETIQ_DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
export const DB_PATH = process.env.FLEETIQ_DB || path.join(DATA_DIR, 'fleetiq.db');

function wasmPath() {
  const candidates = [
    path.join(path.dirname(require.resolve('sql.js')), 'sql-wasm.wasm'),
    path.join(__dirname, '..', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('Could not locate sql-wasm.wasm from the sql.js package');
}

const SQL = await initSqlJs({ wasmBinary: fs.readFileSync(wasmPath()) });

const fileBytes = fs.existsSync(DB_PATH) ? fs.readFileSync(DB_PATH) : null;
const raw = fileBytes && fileBytes.length ? new SQL.Database(fileBytes) : new SQL.Database();
raw.run('PRAGMA foreign_keys = ON;');

/* ---------------------------- persistence ---------------------------- */

let saveTimer = null;
let dirty = false;

export function flush() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (!dirty) return;
  const bytes = Buffer.from(raw.export());
  const tmp = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmp, bytes);
  fs.renameSync(tmp, DB_PATH);
  dirty = false;
}

function scheduleSave() {
  dirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flush();
  }, 20);
  if (typeof saveTimer.unref === 'function') saveTimer.unref();
}

for (const signal of ['SIGINT', 'SIGTERM', 'exit']) {
  process.on(signal, () => {
    try {
      flush();
    } catch {
      /* ignore shutdown flush errors */
    }
  });
}

/* ------------------------------ adapter ------------------------------ */

function normalize(value) {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') return value;
  return String(value);
}

function all(sql, params) {
  const stmt = raw.prepare(sql);
  try {
    if (params.length) stmt.bind(params.map(normalize));
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    return rows;
  } finally {
    stmt.free();
  }
}

function run(sql, params) {
  raw.run(sql, params.map(normalize));
  const changes = raw.getRowsModified();
  const res = raw.exec('SELECT last_insert_rowid() AS id');
  const lastInsertRowid = res?.[0]?.values?.[0]?.[0] ?? null;
  scheduleSave();
  return { changes, lastInsertRowid };
}

const db = {
  /** Execute one or more statements, no parameters. */
  exec(sql) {
    raw.exec(sql);
    scheduleSave();
  },
  prepare(sql) {
    return {
      all: (...params) => all(sql, params),
      get: (...params) => all(sql, params)[0],
      run: (...params) => run(sql, params),
    };
  },
  /** Runs fn inside a transaction and returns its result. */
  transaction(fn) {
    return (...args) => {
      raw.run('BEGIN');
      try {
        const result = fn(...args);
        raw.run('COMMIT');
        scheduleSave();
        return result;
      } catch (err) {
        try {
          raw.run('ROLLBACK');
        } catch {
          /* rollback best effort */
        }
        throw err;
      }
    };
  },
  pragma() {
    return [];
  },
  flush,
  path: DB_PATH,
};

const SCHEMA = `
CREATE TABLE IF NOT EXISTS companies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kra_pin TEXT,
  phone TEXT,
  email TEXT,
  currency TEXT NOT NULL DEFAULT 'KES',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'owner',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS trucks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  reg_no TEXT NOT NULL,
  make TEXT,
  model TEXT,
  year INTEGER,
  capacity_tons REAL NOT NULL DEFAULT 0,
  body_type TEXT NOT NULL DEFAULT 'flatbed',
  status TEXT NOT NULL DEFAULT 'available',
  odometer_km REAL NOT NULL DEFAULT 0,
  fuel_efficiency_target REAL,
  acquired_on TEXT,
  notes TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (company_id, reg_no)
);

CREATE TABLE IF NOT EXISTS drivers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT,
  license_no TEXT,
  license_expiry TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  monthly_salary REAL NOT NULL DEFAULT 0,
  assigned_truck_id INTEGER REFERENCES trucks(id) ON DELETE SET NULL,
  hired_on TEXT,
  notes TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS trips (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  trip_code TEXT NOT NULL,
  truck_id INTEGER NOT NULL REFERENCES trucks(id) ON DELETE RESTRICT,
  driver_id INTEGER REFERENCES drivers(id) ON DELETE SET NULL,
  origin TEXT NOT NULL,
  destination TEXT NOT NULL,
  cargo_type TEXT,
  cargo_tons REAL NOT NULL DEFAULT 0,
  distance_km REAL NOT NULL DEFAULT 0,
  departure_date TEXT NOT NULL,
  return_date TEXT,
  status TEXT NOT NULL DEFAULT 'planned',
  revenue REAL NOT NULL DEFAULT 0,
  is_empty_return INTEGER NOT NULL DEFAULT 0,
  empty_return_reason TEXT,
  notes TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS trip_expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  note TEXT,
  spent_on TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fuel_purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  truck_id INTEGER NOT NULL REFERENCES trucks(id) ON DELETE CASCADE,
  trip_id INTEGER REFERENCES trips(id) ON DELETE SET NULL,
  driver_id INTEGER REFERENCES drivers(id) ON DELETE SET NULL,
  purchased_on TEXT NOT NULL,
  litres REAL NOT NULL DEFAULT 0,
  unit_price REAL NOT NULL DEFAULT 0,
  total_cost REAL NOT NULL DEFAULT 0,
  odometer_km REAL,
  station TEXT,
  fuel_type TEXT NOT NULL DEFAULT 'diesel',
  notes TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS driver_allowances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  driver_id INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  trip_id INTEGER REFERENCES trips(id) ON DELETE CASCADE,
  allowance_type TEXT NOT NULL DEFAULT 'per_diem',
  amount REAL NOT NULL DEFAULT 0,
  paid_on TEXT NOT NULL,
  note TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS maintenance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  truck_id INTEGER NOT NULL REFERENCES trucks(id) ON DELETE CASCADE,
  maintenance_type TEXT NOT NULL DEFAULT 'service',
  description TEXT,
  cost REAL NOT NULL DEFAULT 0,
  performed_on TEXT NOT NULL,
  downtime_days REAL NOT NULL DEFAULT 0,
  odometer_km REAL,
  vendor TEXT,
  next_service_km REAL,
  next_service_date TEXT,
  status TEXT NOT NULL DEFAULT 'completed',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  amount REAL NOT NULL DEFAULT 0,
  received_on TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT 'mpesa',
  reference TEXT,
  note TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_trucks_company ON trucks(company_id);
CREATE INDEX IF NOT EXISTS idx_drivers_company ON drivers(company_id);
CREATE INDEX IF NOT EXISTS idx_trips_company_date ON trips(company_id, departure_date);
CREATE INDEX IF NOT EXISTS idx_trips_truck ON trips(truck_id);
CREATE INDEX IF NOT EXISTS idx_expenses_trip ON trip_expenses(trip_id);
CREATE INDEX IF NOT EXISTS idx_expenses_company ON trip_expenses(company_id);
CREATE INDEX IF NOT EXISTS idx_fuel_company_date ON fuel_purchases(company_id, purchased_on);
CREATE INDEX IF NOT EXISTS idx_fuel_truck ON fuel_purchases(truck_id);
CREATE INDEX IF NOT EXISTS idx_allow_company ON driver_allowances(company_id);
CREATE INDEX IF NOT EXISTS idx_maint_company ON maintenance(company_id, performed_on);
CREATE INDEX IF NOT EXISTS idx_payments_trip ON payments(trip_id);
CREATE INDEX IF NOT EXISTS idx_users_company ON users(company_id);
`;

db.exec(SCHEMA);
flush();

export default db;
