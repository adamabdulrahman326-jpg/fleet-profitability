import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const DATA_DIR = process.env.FLEETIQ_DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
export const DB_PATH = process.env.FLEETIQ_DB || path.join(DATA_DIR, 'fleetiq.db');

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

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

export default db;
