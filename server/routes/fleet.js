import { Router } from 'express';
import db from '../db.js';
import { requireAuth, requireWrite } from '../auth.js';
import { str, numOr, isoDate, fail, required, today } from '../lib/http.js';
import { TRUCK_STATUSES } from '../lib/finance.js';

const router = Router();

/* --------------------------------- trucks -------------------------------- */

router.get('/trucks', requireAuth, (req, res) => {
  const trucks = db
    .prepare(
      `SELECT t.*,
              (SELECT COUNT(*) FROM trips tr WHERE tr.truck_id = t.id) AS trip_count,
              (SELECT d.name FROM drivers d WHERE d.assigned_truck_id = t.id ORDER BY d.id LIMIT 1) AS assigned_driver,
              (SELECT MAX(m.next_service_date) FROM maintenance m WHERE m.truck_id = t.id) AS next_service_date,
              (SELECT COALESCE(SUM(f.total_cost), 0) FROM fuel_purchases f WHERE f.truck_id = t.id) AS lifetime_fuel_cost,
              (SELECT COALESCE(SUM(m.cost), 0) FROM maintenance m WHERE m.truck_id = t.id) AS lifetime_maintenance_cost
       FROM trucks t WHERE t.company_id = ? ORDER BY t.reg_no`
    )
    .all(req.user.companyId);
  res.json({ trucks });
});

router.post('/trucks', requireWrite, (req, res) => {
  const body = req.body || {};
  const missing = required(body, ['reg_no', 'capacity_tons']);
  if (missing.length) return fail(res, 400, `Missing required fields: ${missing.join(', ')}`);
  const regNo = str(body.reg_no).toUpperCase();
  const status = TRUCK_STATUSES.includes(str(body.status)) ? str(body.status) : 'available';
  if (db.prepare('SELECT id FROM trucks WHERE company_id = ? AND reg_no = ?').get(req.user.companyId, regNo)) {
    return fail(res, 409, `Truck ${regNo} is already registered`);
  }
  const result = db
    .prepare(
      `INSERT INTO trucks (company_id, reg_no, make, model, year, capacity_tons, body_type, status, odometer_km, fuel_efficiency_target, acquired_on, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.user.companyId,
      regNo,
      str(body.make) || null,
      str(body.model) || null,
      body.year ? numOr(body.year) : null,
      numOr(body.capacity_tons),
      str(body.body_type) || 'flatbed',
      status,
      numOr(body.odometer_km),
      body.fuel_efficiency_target ? numOr(body.fuel_efficiency_target) : null,
      isoDate(body.acquired_on),
      str(body.notes) || null
    );
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

router.patch('/trucks/:id', requireWrite, (req, res) => {
  const id = Number(req.params.id);
  const truck = db.prepare('SELECT * FROM trucks WHERE id = ? AND company_id = ?').get(id, req.user.companyId);
  if (!truck) return fail(res, 404, 'Truck not found');
  const body = req.body || {};
  const status = TRUCK_STATUSES.includes(str(body.status)) ? str(body.status) : truck.status;
  const regNo = str(body.reg_no) ? str(body.reg_no).toUpperCase() : truck.reg_no;
  const clash = db
    .prepare('SELECT id FROM trucks WHERE company_id = ? AND reg_no = ? AND id != ?')
    .get(req.user.companyId, regNo, id);
  if (clash) return fail(res, 409, `Truck ${regNo} is already registered`);
  db.prepare(
    `UPDATE trucks SET reg_no = ?, make = ?, model = ?, year = ?, capacity_tons = ?, body_type = ?, status = ?,
       odometer_km = ?, fuel_efficiency_target = ?, acquired_on = ?, notes = ? WHERE id = ?`
  ).run(
    regNo,
    str(body.make) || truck.make,
    str(body.model) || truck.model,
    body.year !== undefined ? numOr(body.year) : truck.year,
    body.capacity_tons !== undefined ? numOr(body.capacity_tons) : truck.capacity_tons,
    str(body.body_type) || truck.body_type,
    status,
    body.odometer_km !== undefined ? numOr(body.odometer_km) : truck.odometer_km,
    body.fuel_efficiency_target !== undefined ? numOr(body.fuel_efficiency_target) || null : truck.fuel_efficiency_target,
    body.acquired_on !== undefined ? isoDate(body.acquired_on) : truck.acquired_on,
    body.notes !== undefined ? str(body.notes) || null : truck.notes,
    id
  );
  res.json({ ok: true });
});

router.delete('/trucks/:id', requireWrite, (req, res) => {
  const id = Number(req.params.id);
  const truck = db.prepare('SELECT * FROM trucks WHERE id = ? AND company_id = ?').get(id, req.user.companyId);
  if (!truck) return fail(res, 404, 'Truck not found');
  const trips = db.prepare('SELECT COUNT(*) AS n FROM trips WHERE truck_id = ?').get(id).n;
  if (trips > 0) {
    return fail(res, 409, `${truck.reg_no} has ${trips} trips recorded. Set it to inactive instead of deleting it.`);
  }
  db.prepare('DELETE FROM trucks WHERE id = ?').run(id);
  res.json({ ok: true });
});

/* -------------------------------- drivers -------------------------------- */

router.get('/drivers', requireAuth, (req, res) => {
  const drivers = db
    .prepare(
      `SELECT d.*, t.reg_no AS assigned_truck_reg,
              (SELECT COUNT(*) FROM trips tr WHERE tr.driver_id = d.id) AS trip_count,
              (SELECT COALESCE(SUM(a.amount), 0) FROM driver_allowances a WHERE a.driver_id = d.id) AS total_allowances,
              (SELECT COALESCE(SUM(tr.revenue), 0) FROM trips tr WHERE tr.driver_id = d.id) AS lifetime_revenue
       FROM drivers d LEFT JOIN trucks t ON t.id = d.assigned_truck_id
       WHERE d.company_id = ? ORDER BY d.name`
    )
    .all(req.user.companyId);
  res.json({ drivers });
});

router.post('/drivers', requireWrite, (req, res) => {
  const body = req.body || {};
  const missing = required(body, ['name']);
  if (missing.length) return fail(res, 400, 'Driver name is required');
  const truckId = body.assigned_truck_id ? Number(body.assigned_truck_id) : null;
  if (truckId && !db.prepare('SELECT id FROM trucks WHERE id = ? AND company_id = ?').get(truckId, req.user.companyId)) {
    return fail(res, 400, 'Selected truck does not belong to your company');
  }
  const result = db
    .prepare(
      `INSERT INTO drivers (company_id, name, phone, license_no, license_expiry, status, monthly_salary, assigned_truck_id, hired_on, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.user.companyId,
      str(body.name),
      str(body.phone) || null,
      str(body.license_no) || null,
      isoDate(body.license_expiry),
      ['active', 'suspended', 'inactive'].includes(str(body.status)) ? str(body.status) : 'active',
      numOr(body.monthly_salary),
      truckId,
      isoDate(body.hired_on) || today(),
      str(body.notes) || null
    );
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

router.patch('/drivers/:id', requireWrite, (req, res) => {
  const id = Number(req.params.id);
  const driver = db.prepare('SELECT * FROM drivers WHERE id = ? AND company_id = ?').get(id, req.user.companyId);
  if (!driver) return fail(res, 404, 'Driver not found');
  const body = req.body || {};
  const truckId =
    body.assigned_truck_id === null || body.assigned_truck_id === '' || body.assigned_truck_id === undefined
      ? driver.assigned_truck_id
      : Number(body.assigned_truck_id);
  if (truckId && !db.prepare('SELECT id FROM trucks WHERE id = ? AND company_id = ?').get(truckId, req.user.companyId)) {
    return fail(res, 400, 'Selected truck does not belong to your company');
  }
  db.prepare(
    `UPDATE drivers SET name = ?, phone = ?, license_no = ?, license_expiry = ?, status = ?, monthly_salary = ?,
       assigned_truck_id = ?, hired_on = ?, notes = ? WHERE id = ?`
  ).run(
    str(body.name) || driver.name,
    body.phone !== undefined ? str(body.phone) || null : driver.phone,
    body.license_no !== undefined ? str(body.license_no) || null : driver.license_no,
    body.license_expiry !== undefined ? isoDate(body.license_expiry) : driver.license_expiry,
    ['active', 'suspended', 'inactive'].includes(str(body.status)) ? str(body.status) : driver.status,
    body.monthly_salary !== undefined ? numOr(body.monthly_salary) : driver.monthly_salary,
    body.assigned_truck_id !== undefined ? truckId : driver.assigned_truck_id,
    body.hired_on !== undefined ? isoDate(body.hired_on) : driver.hired_on,
    body.notes !== undefined ? str(body.notes) || null : driver.notes,
    id
  );
  res.json({ ok: true });
});

router.delete('/drivers/:id', requireWrite, (req, res) => {
  const id = Number(req.params.id);
  const driver = db.prepare('SELECT * FROM drivers WHERE id = ? AND company_id = ?').get(id, req.user.companyId);
  if (!driver) return fail(res, 404, 'Driver not found');
  const trips = db.prepare('SELECT COUNT(*) AS n FROM trips WHERE driver_id = ?').get(id).n;
  if (trips > 0) {
    return fail(res, 409, `${driver.name} has ${trips} trips recorded. Mark the driver inactive instead of deleting.`);
  }
  db.prepare('DELETE FROM drivers WHERE id = ?').run(id);
  res.json({ ok: true });
});

export default router;
