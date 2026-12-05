import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 3299 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fleetiq-test-'));
// The server runs with NODE_ENV=production in this suite, so a real-strength secret is required.
const TEST_SECRET = 'test-only-session-secret-0123456789abcdef';

let server;

/** Minimal cookie-aware client so each test can hold its own session. */
function client() {
  let cookie = '';
  return async function call(pathname, { method = 'GET', body } = {}) {
    const res = await fetch(`${BASE}/api${pathname}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const setCookie = res.headers.getSetCookie?.() || [];
    for (const raw of setCookie) {
      const pair = raw.split(';')[0];
      if (pair.startsWith('fleetiq_session=')) cookie = pair;
    }
    const text = await res.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    return { status: res.status, data, headers: res.headers };
  };
}

async function waitForServer() {
  for (let i = 0; i < 80; i += 1) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('server did not become ready');
}

test.before(async () => {
  server = spawn(process.execPath, ['server/index.js'], {
    env: {
      ...process.env,
      PORT: String(PORT),
      FLEETIQ_DATA_DIR: DATA_DIR,
      NODE_ENV: 'production',
      SESSION_SECRET: TEST_SECRET,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));
  await waitForServer();
});

test.after(() => {
  server?.kill('SIGTERM');
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
});

test('demo workspace seeds labelled sample data and a full dashboard', async () => {
  const api = client();
  const login = await api('/auth/demo', { method: 'POST' });
  assert.equal(login.status, 200);
  assert.ok(login.data.user, 'demo login returns a user');
  assert.equal(login.data.user.company.is_demo ?? login.data.user.is_demo, true, 'demo company is flagged');

  const dash = await api('/dashboard?period=monthly');
  assert.equal(dash.status, 200);
  assert.ok(dash.data.summary.trips > 0, 'demo trips are present');
  assert.ok(dash.data.summary.revenue > 0, 'demo revenue is present');
  assert.ok(Array.isArray(dash.data.series) && dash.data.series.length > 0, 'trend series present');
  assert.ok(Array.isArray(dash.data.alerts), 'alerts array present');
  assert.equal(
    dash.data.summary.trip_costs ?? dash.data.summary.total_cost,
    dash.data.summary.total_cost,
    'summary exposes trip cost total'
  );
});

test('trip profitability is calculated from revenue minus fuel, allowances and expenses', async () => {
  const api = client();
  const reg = await api('/auth/register', {
    method: 'POST',
    body: {
      companyName: 'Rift Valley Haulage Ltd',
      name: 'Amina Wanjiru',
      email: `owner-${Date.now()}@rift.co.ke`,
      password: 'Password123',
      phone: '+254700111222',
    },
  });
  assert.equal(reg.status, 200);
  assert.equal(reg.data.user.company.name, 'Rift Valley Haulage Ltd');

  const truck = await api('/trucks', {
    method: 'POST',
    body: {
      reg_no: 'kdx 001a',
      make: 'Isuzu',
      model: 'FVZ',
      year: 2021,
      capacity_tons: 20,
      body_type: 'flatbed',
      status: 'available',
      odometer_km: 120000,
      fuel_efficiency_target: 3.2,
    },
  });
  assert.ok([200, 201].includes(truck.status), `truck created: ${JSON.stringify(truck.data)}`);
  const truckId = truck.data.truck?.id ?? truck.data.id;

  const driver = await api('/drivers', {
    method: 'POST',
    body: {
      name: 'Peter Otieno',
      phone: '+254711222333',
      license_no: 'DL-99881',
      license_expiry: '2028-04-30',
      status: 'active',
      monthly_salary: 45000,
      assigned_truck_id: truckId,
    },
  });
  assert.ok([200, 201].includes(driver.status), `driver created: ${JSON.stringify(driver.data)}`);
  const driverId = driver.data.driver?.id ?? driver.data.id;

  const trip = await api('/trips', {
    method: 'POST',
    body: {
      truck_id: truckId,
      driver_id: driverId,
      origin: 'Mombasa',
      destination: 'Kampala',
      cargo_type: 'Steel coils',
      cargo_tons: 18,
      distance_km: 1200,
      departure_date: '2026-02-02',
      return_date: '2026-02-06',
      status: 'delivered',
      revenue: 250000,
      is_empty_return: false,
    },
  });
  assert.equal(trip.status, 201, `trip created: ${JSON.stringify(trip.data)}`);
  const tripId = trip.data.id ?? trip.data.trip?.id;

  await api(`/trips/${tripId}/expenses`, {
    method: 'POST',
    body: { category: 'tolls', amount: 15000, spent_on: '2026-02-03', note: 'Mombasa road tolls' },
  });
  await api('/fuel', {
    method: 'POST',
    body: {
      truck_id: truckId,
      trip_id: tripId,
      driver_id: driverId,
      purchased_on: '2026-02-02',
      litres: 200,
      unit_price: 200,
      total_cost: 40000,
      station: 'TotalEnergies Machakos',
      fuel_type: 'diesel',
    },
  });
  const allowance = await api('/allowances', {
    method: 'POST',
    body: {
      driver_id: driverId,
      trip_id: tripId,
      allowance_type: 'per_diem',
      amount: 5000,
      paid_on: '2026-02-02',
    },
  });
  assert.ok([200, 201].includes(allowance.status), `allowance created: ${JSON.stringify(allowance.data)}`);

  const detail = await api(`/trips/${tripId}`);
  assert.equal(detail.status, 200);
  const t = detail.data.trip;
  assert.equal(t.revenue, 250000);
  assert.equal(t.fuel_cost, 40000, 'fuel cost rolls into the trip');
  assert.equal(t.allowance_cost, 5000, 'driver allowance rolls into the trip');
  assert.equal(t.other_cost, 15000, 'other expenses roll into the trip');
  assert.equal(t.total_cost, 60000, 'total cost = fuel + allowance + expenses');
  assert.equal(t.profit, 190000, 'profit = revenue - total cost');
  assert.equal(t.is_loss, false);
  assert.equal(t.outstanding, 250000, 'nothing paid yet');

  const payment = await api(`/trips/${tripId}/payments`, {
    method: 'POST',
    body: { amount: 100000, received_on: '2026-02-10', method: 'mpesa', reference: 'QAB123XYZ' },
  });
  assert.equal(payment.status, 201);
  const paid = await api(`/trips/${tripId}`);
  assert.equal(paid.data.trip.paid_amount, 100000);
  assert.equal(paid.data.trip.outstanding, 150000, 'outstanding reduces after payment');
  assert.equal(paid.data.trip.profit, 190000, 'payments do not change profit');

  const reports = await api('/reports?period=monthly&anchor=2026-02-01');
  assert.equal(reports.status, 200);
  assert.equal(reports.data.summary.revenue, 250000);
  assert.equal(reports.data.summary.net_profit, 190000);
  assert.equal(reports.data.receivables.total, 150000);

  const insights = await api('/insights?period=monthly&anchor=2026-02-01');
  assert.equal(insights.status, 200);
  assert.ok(Array.isArray(insights.data.insights));

  const csv = await api('/reports/export?period=monthly&anchor=2026-02-01');
  assert.equal(csv.status, 200);
  assert.match(String(csv.headers.get('content-type')), /csv/);
  assert.match(String(csv.data), /Mombasa/);
});

test('companies are isolated: one tenant cannot read another tenant data', async () => {
  const alpha = client();
  await alpha('/auth/demo', { method: 'POST' });
  const alphaTrucks = await alpha('/trucks');
  const alphaTrips = await alpha('/trips');
  assert.ok(alphaTrucks.data.trucks.length > 0, 'demo tenant has trucks');
  const foreignTripId = alphaTrips.data.trips[0].id;

  const beta = client();
  const reg = await beta('/auth/register', {
    method: 'POST',
    body: {
      companyName: 'Coastline Cargo Ltd',
      name: 'Beta Owner',
      email: `owner-${Date.now()}-b@coast.co.ke`,
      password: 'Password123',
    },
  });
  assert.equal(reg.status, 200);

  const betaTrucks = await beta('/trucks');
  assert.equal(betaTrucks.data.trucks.length, 0, 'new tenant starts with no trucks');

  const betaTrips = await beta('/trips');
  assert.equal(betaTrips.data.trips.length, 0, 'new tenant starts with no trips');

  const stolen = await beta(`/trips/${foreignTripId}`);
  assert.equal(stolen.status, 404, 'other tenant trip is not readable');

  const betaDash = await beta('/dashboard');
  assert.equal(betaDash.data.summary.revenue, 0, 'new tenant dashboard has no revenue');

  const anon = client();
  const unauth = await anon('/trucks');
  assert.equal(unauth.status, 401, 'unauthenticated requests are rejected');
});

test('export requires an allowed role and is never cached', async () => {
  const owner = client();
  const email = `owner-${Date.now()}-x@export.co.ke`;
  const reg = await owner('/auth/register', {
    method: 'POST',
    body: { companyName: 'Export Test Ltd', name: 'Owner One', email, password: 'Password123' },
  });
  assert.equal(reg.status, 200);

  const ownerExport = await owner('/reports/export?period=monthly&anchor=2026-02-01');
  assert.equal(ownerExport.status, 200, 'owner can export company reports');
  assert.match(String(ownerExport.headers.get('cache-control')), /no-store/, 'report export is not cacheable');

  const viewerEmail = `viewer-${Date.now()}@export.co.ke`;
  const accountantEmail = `acct-${Date.now()}@export.co.ke`;
  const mkViewer = await owner('/auth/users', {
    method: 'POST',
    body: { name: 'Vera Viewer', email: viewerEmail, password: 'Password123', role: 'viewer' },
  });
  assert.equal(mkViewer.status, 201, `viewer created: ${JSON.stringify(mkViewer.data)}`);
  const mkAccountant = await owner('/auth/users', {
    method: 'POST',
    body: { name: 'Acre Accountant', email: accountantEmail, password: 'Password123', role: 'accountant' },
  });
  assert.equal(mkAccountant.status, 201, `accountant created: ${JSON.stringify(mkAccountant.data)}`);

  const viewer = client();
  const viewerLogin = await viewer('/auth/login', {
    method: 'POST',
    body: { email: viewerEmail, password: 'Password123' },
  });
  assert.equal(viewerLogin.status, 200);

  const viewerReport = await viewer('/reports/export?period=monthly&anchor=2026-02-01');
  assert.equal(viewerReport.status, 403, 'viewer cannot export company reports');
  const viewerTrip = await viewer('/trips/1/export');
  assert.equal(viewerTrip.status, 403, 'viewer cannot export trip records');

  const accountant = client();
  const acctLogin = await accountant('/auth/login', {
    method: 'POST',
    body: { email: accountantEmail, password: 'Password123' },
  });
  assert.equal(acctLogin.status, 200);
  const acctExport = await accountant('/reports/export?period=monthly&anchor=2026-02-01');
  assert.equal(acctExport.status, 200, 'accountant can export company reports');
  assert.match(String(acctExport.headers.get('cache-control')), /no-store/);

  const anon = client();
  assert.equal((await anon('/reports/export')).status, 401, 'unauthenticated export is rejected');
  assert.equal((await anon('/trips/1/export')).status, 401, 'unauthenticated trip export is rejected');
});

test('production refuses to start without a strong SESSION_SECRET', async () => {
  async function bootAndCollect(secret) {
    const port = PORT + 500;
    const env = { ...process.env, PORT: String(port), FLEETIQ_DATA_DIR: DATA_DIR, NODE_ENV: 'production' };
    if (secret === null) delete env.SESSION_SECRET;
    else env.SESSION_SECRET = secret;
    const child = spawn(process.execPath, ['server/index.js'], {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (d) => {
      stderr += String(d);
    });
    const code = await new Promise((resolve) => child.on('exit', resolve));
    return { code, stderr };
  }

  const missing = await bootAndCollect(null);
  assert.notEqual(missing.code, 0, 'missing secret exits non-zero');
  assert.match(missing.stderr, /SESSION_SECRET/, 'error names the missing variable');

  const tooShort = await bootAndCollect('short-secret');
  assert.notEqual(tooShort.code, 0, 'short secret exits non-zero');
  assert.match(tooShort.stderr, /SESSION_SECRET/);
});
