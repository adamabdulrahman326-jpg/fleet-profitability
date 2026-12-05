import { Router } from 'express';
import db from '../db.js';
import { requireAuth, requireWrite, requireExport } from '../auth.js';
import { str, numOr, isoDate, fail, required, today, toCsv } from '../lib/http.js';
import {
  TRIP_STATUSES,
  EXPENSE_CATEGORIES,
  listTrips,
  getTrip,
  summarizeTrips,
  decorateTrip,
} from '../lib/finance.js';

const router = Router();

function nextTripCode(companyId) {
  const row = db
    .prepare(
      `SELECT COALESCE(MAX(CAST(SUBSTR(trip_code, 5) AS INTEGER)), 0) AS max_seq
       FROM trips WHERE company_id = ? AND trip_code LIKE 'TRP-%'`
    )
    .get(companyId);
  return `TRP-${String(Number(row.max_seq) + 1).padStart(4, '0')}`;
}

function assertTruck(companyId, truckId) {
  return db.prepare('SELECT * FROM trucks WHERE id = ? AND company_id = ?').get(Number(truckId), companyId);
}

function assertDriver(companyId, driverId) {
  if (!driverId) return null;
  return db.prepare('SELECT * FROM drivers WHERE id = ? AND company_id = ?').get(Number(driverId), companyId);
}

function syncTruckStatus(companyId, truckId) {
  if (!truckId) return;
  const truck = db.prepare('SELECT status FROM trucks WHERE id = ? AND company_id = ?').get(truckId, companyId);
  if (!truck || truck.status === 'maintenance' || truck.status === 'inactive') return;
  const active = db
    .prepare(`SELECT COUNT(*) AS n FROM trips WHERE truck_id = ? AND status = 'in_transit'`)
    .get(truckId).n;
  const next = active > 0 ? 'on_trip' : 'available';
  if (next !== truck.status) db.prepare('UPDATE trucks SET status = ? WHERE id = ?').run(next, truckId);
}

/* --------------------------------- trips --------------------------------- */

router.get('/trips', requireAuth, (req, res) => {
  const { from, to, status, truckId, driverId, empty, profitable, search } = req.query;
  let trips = listTrips(req.user.companyId, { from, to, status, truckId, driverId, empty, profitable });
  if (str(search)) {
    const q = str(search).toLowerCase();
    trips = trips.filter((t) =>
      [t.trip_code, t.origin, t.destination, t.truck_reg, t.driver_name, t.cargo_type]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }
  res.json({ trips, summary: summarizeTrips(trips) });
});

router.get('/trips/:id', requireAuth, (req, res) => {
  const trip = getTrip(req.user.companyId, req.params.id);
  if (!trip) return fail(res, 404, 'Trip not found');
  const expenses = db
    .prepare('SELECT * FROM trip_expenses WHERE trip_id = ? AND company_id = ? ORDER BY spent_on, id')
    .all(trip.id, req.user.companyId);
  const payments = db
    .prepare('SELECT * FROM payments WHERE trip_id = ? AND company_id = ? ORDER BY received_on, id')
    .all(trip.id, req.user.companyId);
  const allowances = db
    .prepare('SELECT * FROM driver_allowances WHERE trip_id = ? AND company_id = ? ORDER BY paid_on, id')
    .all(trip.id, req.user.companyId);
  const fuel = db
    .prepare('SELECT * FROM fuel_purchases WHERE trip_id = ? AND company_id = ? ORDER BY purchased_on, id')
    .all(trip.id, req.user.companyId);
  res.json({ trip, expenses, payments, allowances, fuel });
});

router.post('/trips', requireWrite, (req, res) => {
  const body = req.body || {};
  const missing = required(body, ['truck_id', 'origin', 'destination', 'departure_date']);
  if (missing.length) return fail(res, 400, `Missing required fields: ${missing.join(', ')}`);
  const truck = assertTruck(req.user.companyId, body.truck_id);
  if (!truck) return fail(res, 400, 'Selected truck does not belong to your company');
  const driver = assertDriver(req.user.companyId, body.driver_id);
  if (body.driver_id && !driver) return fail(res, 400, 'Selected driver does not belong to your company');
  const departure = isoDate(body.departure_date);
  if (!departure) return fail(res, 400, 'Departure date must be YYYY-MM-DD');
  const status = TRIP_STATUSES.includes(str(body.status)) ? str(body.status) : 'planned';
  const isEmpty = body.is_empty_return === true || body.is_empty_return === 1 || body.is_empty_return === 'true';
  const cargoTons = isEmpty ? 0 : numOr(body.cargo_tons);
  if (cargoTons > Number(truck.capacity_tons)) {
    return fail(res, 400, `Cargo ${cargoTons}t exceeds ${truck.reg_no} capacity of ${truck.capacity_tons}t`);
  }
  const revenue = isEmpty ? numOr(body.revenue) : numOr(body.revenue);
  const result = db
    .prepare(
      `INSERT INTO trips (company_id, trip_code, truck_id, driver_id, origin, destination, cargo_type, cargo_tons,
        distance_km, departure_date, return_date, status, revenue, is_empty_return, empty_return_reason, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.user.companyId,
      str(body.trip_code) || nextTripCode(req.user.companyId),
      truck.id,
      driver ? driver.id : null,
      str(body.origin),
      str(body.destination),
      isEmpty ? 'Empty return' : str(body.cargo_type) || null,
      cargoTons,
      numOr(body.distance_km),
      departure,
      isoDate(body.return_date),
      status,
      revenue,
      isEmpty ? 1 : 0,
      isEmpty ? str(body.empty_return_reason) || null : null,
      str(body.notes) || null
    );
  const id = Number(result.lastInsertRowid);
  syncTruckStatus(req.user.companyId, truck.id);
  res.status(201).json({ id, trip: getTrip(req.user.companyId, id) });
});

router.patch('/trips/:id', requireWrite, (req, res) => {
  const existing = db
    .prepare('SELECT * FROM trips WHERE id = ? AND company_id = ?')
    .get(Number(req.params.id), req.user.companyId);
  if (!existing) return fail(res, 404, 'Trip not found');
  const body = req.body || {};
  const truck = body.truck_id ? assertTruck(req.user.companyId, body.truck_id) : { id: existing.truck_id };
  if (!truck) return fail(res, 400, 'Selected truck does not belong to your company');
  let driverId = existing.driver_id;
  if (body.driver_id !== undefined) {
    if (body.driver_id === null || body.driver_id === '') driverId = null;
    else {
      const driver = assertDriver(req.user.companyId, body.driver_id);
      if (!driver) return fail(res, 400, 'Selected driver does not belong to your company');
      driverId = driver.id;
    }
  }
  const isEmpty =
    body.is_empty_return !== undefined
      ? body.is_empty_return === true || body.is_empty_return === 1 || body.is_empty_return === 'true'
      : !!existing.is_empty_return;
  const status = TRIP_STATUSES.includes(str(body.status)) ? str(body.status) : existing.status;
  db.prepare(
    `UPDATE trips SET truck_id = ?, driver_id = ?, origin = ?, destination = ?, cargo_type = ?, cargo_tons = ?,
      distance_km = ?, departure_date = ?, return_date = ?, status = ?, revenue = ?, is_empty_return = ?,
      empty_return_reason = ?, notes = ? WHERE id = ?`
  ).run(
    truck.id,
    driverId,
    str(body.origin) || existing.origin,
    str(body.destination) || existing.destination,
    body.cargo_type !== undefined ? str(body.cargo_type) || null : existing.cargo_type,
    body.cargo_tons !== undefined ? numOr(body.cargo_tons) : existing.cargo_tons,
    body.distance_km !== undefined ? numOr(body.distance_km) : existing.distance_km,
    body.departure_date !== undefined ? isoDate(body.departure_date) || existing.departure_date : existing.departure_date,
    body.return_date !== undefined ? isoDate(body.return_date) : existing.return_date,
    status,
    body.revenue !== undefined ? numOr(body.revenue) : existing.revenue,
    isEmpty ? 1 : 0,
    isEmpty ? (body.empty_return_reason !== undefined ? str(body.empty_return_reason) || null : existing.empty_return_reason) : null,
    body.notes !== undefined ? str(body.notes) || null : existing.notes,
    existing.id
  );
  syncTruckStatus(req.user.companyId, truck.id);
  syncTruckStatus(req.user.companyId, existing.truck_id);
  res.json({ ok: true, trip: getTrip(req.user.companyId, existing.id) });
});

router.delete('/trips/:id', requireWrite, (req, res) => {
  const existing = db
    .prepare('SELECT * FROM trips WHERE id = ? AND company_id = ?')
    .get(Number(req.params.id), req.user.companyId);
  if (!existing) return fail(res, 404, 'Trip not found');
  db.prepare('DELETE FROM trips WHERE id = ?').run(existing.id);
  syncTruckStatus(req.user.companyId, existing.truck_id);
  res.json({ ok: true });
});

router.get('/trips/:id/export', requireExport, (req, res) => {
  // Trip profitability is company financial data; keep it out of any cache.
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  const trip = getTrip(req.user.companyId, req.params.id);
  if (!trip) return fail(res, 404, 'Trip not found');
  const rows = [
    { label: 'Trip code', value: trip.trip_code },
    { label: 'Truck', value: trip.truck_reg },
    { label: 'Driver', value: trip.driver_name || '-' },
    { label: 'Route', value: `${trip.origin} to ${trip.destination}` },
    { label: 'Departure', value: trip.departure_date },
    { label: 'Status', value: trip.status },
    { label: 'Revenue (KES)', value: trip.revenue },
    { label: 'Fuel (KES)', value: trip.fuel_cost },
    { label: 'Driver allowance (KES)', value: trip.allowance_cost },
    { label: 'Other expenses (KES)', value: trip.other_cost },
    { label: 'Total cost (KES)', value: trip.total_cost },
    { label: 'Profit / loss (KES)', value: trip.profit },
    { label: 'Margin %', value: trip.margin_pct },
    { label: 'Outstanding (KES)', value: trip.outstanding },
  ];
  const csv = toCsv(
    [
      { key: 'label', label: 'Item' },
      { key: 'value', label: 'Value' },
    ],
    rows
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${trip.trip_code}-profitability.csv"`);
  res.send(csv);
});

/* ------------------------------- expenses -------------------------------- */

router.post('/trips/:id/expenses', requireWrite, (req, res) => {
  const trip = db
    .prepare('SELECT * FROM trips WHERE id = ? AND company_id = ?')
    .get(Number(req.params.id), req.user.companyId);
  if (!trip) return fail(res, 404, 'Trip not found');
  const body = req.body || {};
  const missing = required(body, ['category', 'amount']);
  if (missing.length) return fail(res, 400, 'Category and amount are required');
  const category = EXPENSE_CATEGORIES.includes(str(body.category)) ? str(body.category) : 'other';
  const amount = numOr(body.amount);
  if (amount <= 0) return fail(res, 400, 'Expense amount must be greater than zero');
  const result = db
    .prepare(
      `INSERT INTO trip_expenses (company_id, trip_id, category, amount, note, spent_on) VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(req.user.companyId, trip.id, category, amount, str(body.note) || null, isoDate(body.spent_on) || today());
  res.status(201).json({ id: Number(result.lastInsertRowid), trip: getTrip(req.user.companyId, trip.id) });
});

router.delete('/expenses/:id', requireWrite, (req, res) => {
  const expense = db
    .prepare('SELECT * FROM trip_expenses WHERE id = ? AND company_id = ?')
    .get(Number(req.params.id), req.user.companyId);
  if (!expense) return fail(res, 404, 'Expense not found');
  db.prepare('DELETE FROM trip_expenses WHERE id = ?').run(expense.id);
  res.json({ ok: true, trip: getTrip(req.user.companyId, expense.trip_id) });
});

/* -------------------------------- payments ------------------------------- */

router.post('/trips/:id/payments', requireWrite, (req, res) => {
  const trip = db
    .prepare('SELECT * FROM trips WHERE id = ? AND company_id = ?')
    .get(Number(req.params.id), req.user.companyId);
  if (!trip) return fail(res, 404, 'Trip not found');
  const body = req.body || {};
  const amount = numOr(body.amount);
  if (amount <= 0) return fail(res, 400, 'Payment amount must be greater than zero');
  const result = db
    .prepare(
      `INSERT INTO payments (company_id, trip_id, amount, received_on, method, reference, note) VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.user.companyId,
      trip.id,
      amount,
      isoDate(body.received_on) || today(),
      ['mpesa', 'bank_transfer', 'cash', 'cheque', 'credit_note'].includes(str(body.method)) ? str(body.method) : 'mpesa',
      str(body.reference) || null,
      str(body.note) || null
    );
  res.status(201).json({ id: Number(result.lastInsertRowid), trip: getTrip(req.user.companyId, trip.id) });
});

router.delete('/payments/:id', requireWrite, (req, res) => {
  const payment = db
    .prepare('SELECT * FROM payments WHERE id = ? AND company_id = ?')
    .get(Number(req.params.id), req.user.companyId);
  if (!payment) return fail(res, 404, 'Payment not found');
  db.prepare('DELETE FROM payments WHERE id = ?').run(payment.id);
  res.json({ ok: true, trip: getTrip(req.user.companyId, payment.trip_id) });
});

/* ------------------------------- allowances ------------------------------ */

router.get('/allowances', requireAuth, (req, res) => {
  const allowances = db
    .prepare(
      `SELECT a.*, d.name AS driver_name, t.trip_code, t.origin, t.destination
       FROM driver_allowances a
       JOIN drivers d ON d.id = a.driver_id
       LEFT JOIN trips t ON t.id = a.trip_id
       WHERE a.company_id = ? ORDER BY a.paid_on DESC, a.id DESC LIMIT 300`
    )
    .all(req.user.companyId);
  const total = allowances.reduce((sum, a) => sum + Number(a.amount), 0);
  res.json({ allowances, total });
});

router.post('/allowances', requireWrite, (req, res) => {
  const body = req.body || {};
  const driver = db
    .prepare('SELECT * FROM drivers WHERE id = ? AND company_id = ?')
    .get(Number(body.driver_id), req.user.companyId);
  if (!driver) return fail(res, 400, 'Select a driver from your company');
  const amount = numOr(body.amount);
  if (amount <= 0) return fail(res, 400, 'Allowance amount must be greater than zero');
  let tripId = null;
  if (body.trip_id) {
    const trip = db
      .prepare('SELECT id FROM trips WHERE id = ? AND company_id = ?')
      .get(Number(body.trip_id), req.user.companyId);
    if (!trip) return fail(res, 400, 'Selected trip does not belong to your company');
    tripId = trip.id;
  }
  const result = db
    .prepare(
      `INSERT INTO driver_allowances (company_id, driver_id, trip_id, allowance_type, amount, paid_on, note)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.user.companyId,
      driver.id,
      tripId,
      ['per_diem', 'advance', 'bonus', 'other'].includes(str(body.allowance_type)) ? str(body.allowance_type) : 'per_diem',
      amount,
      isoDate(body.paid_on) || today(),
      str(body.note) || null
    );
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

router.delete('/allowances/:id', requireWrite, (req, res) => {
  const allowance = db
    .prepare('SELECT * FROM driver_allowances WHERE id = ? AND company_id = ?')
    .get(Number(req.params.id), req.user.companyId);
  if (!allowance) return fail(res, 404, 'Allowance not found');
  db.prepare('DELETE FROM driver_allowances WHERE id = ?').run(allowance.id);
  res.json({ ok: true });
});

export default router;
