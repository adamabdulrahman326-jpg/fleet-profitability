import { Router } from 'express';
import db from '../db.js';
import { requireAuth, requireWrite } from '../auth.js';
import { str, numOr, isoDate, fail, today } from '../lib/http.js';
import { MAINTENANCE_TYPES, maintenanceOverview } from '../lib/finance.js';

const router = Router();

router.get('/maintenance', requireAuth, (req, res) => {
  const { from, to, truckId } = req.query;
  const where = ['m.company_id = ?'];
  const params = [req.user.companyId];
  if (from) {
    where.push('m.performed_on >= ?');
    params.push(from);
  }
  if (to) {
    where.push('m.performed_on <= ?');
    params.push(to);
  }
  if (truckId) {
    where.push('m.truck_id = ?');
    params.push(Number(truckId));
  }
  const records = db
    .prepare(
      `SELECT m.*, t.reg_no AS truck_reg, t.make AS truck_make, t.model AS truck_model, t.odometer_km AS truck_odometer
       FROM maintenance m JOIN trucks t ON t.id = m.truck_id
       WHERE ${where.join(' AND ')} ORDER BY m.performed_on DESC, m.id DESC LIMIT 400`
    )
    .all(...params);
  const overview = maintenanceOverview(req.user.companyId);
  res.json({ records, overview });
});

router.post('/maintenance', requireWrite, (req, res) => {
  const body = req.body || {};
  const truck = db
    .prepare('SELECT * FROM trucks WHERE id = ? AND company_id = ?')
    .get(Number(body.truck_id), req.user.companyId);
  if (!truck) return fail(res, 400, 'Select a truck from your company');
  const cost = numOr(body.cost);
  if (cost < 0) return fail(res, 400, 'Cost cannot be negative');
  const performedOn = isoDate(body.performed_on) || today();
  const result = db
    .prepare(
      `INSERT INTO maintenance (company_id, truck_id, maintenance_type, description, cost, performed_on, downtime_days,
        odometer_km, vendor, next_service_km, next_service_date, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.user.companyId,
      truck.id,
      MAINTENANCE_TYPES.includes(str(body.maintenance_type)) ? str(body.maintenance_type) : 'service',
      str(body.description) || null,
      cost,
      performedOn,
      numOr(body.downtime_days),
      body.odometer_km ? numOr(body.odometer_km) : truck.odometer_km,
      str(body.vendor) || null,
      body.next_service_km ? numOr(body.next_service_km) : null,
      isoDate(body.next_service_date),
      ['completed', 'in_progress', 'scheduled'].includes(str(body.status)) ? str(body.status) : 'completed'
    );
  const downtime = numOr(body.downtime_days);
  if (downtime > 0 && str(body.status) !== 'scheduled') {
    db.prepare(`UPDATE trucks SET status = 'maintenance' WHERE id = ? AND status != 'inactive'`).run(truck.id);
  }
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

router.patch('/maintenance/:id', requireWrite, (req, res) => {
  const record = db
    .prepare('SELECT * FROM maintenance WHERE id = ? AND company_id = ?')
    .get(Number(req.params.id), req.user.companyId);
  if (!record) return fail(res, 404, 'Maintenance record not found');
  const body = req.body || {};
  const status = ['completed', 'in_progress', 'scheduled'].includes(str(body.status)) ? str(body.status) : record.status;
  db.prepare(
    `UPDATE maintenance SET maintenance_type = ?, description = ?, cost = ?, performed_on = ?, downtime_days = ?,
      odometer_km = ?, vendor = ?, next_service_km = ?, next_service_date = ?, status = ? WHERE id = ?`
  ).run(
    MAINTENANCE_TYPES.includes(str(body.maintenance_type)) ? str(body.maintenance_type) : record.maintenance_type,
    body.description !== undefined ? str(body.description) || null : record.description,
    body.cost !== undefined ? numOr(body.cost) : record.cost,
    body.performed_on !== undefined ? isoDate(body.performed_on) || record.performed_on : record.performed_on,
    body.downtime_days !== undefined ? numOr(body.downtime_days) : record.downtime_days,
    body.odometer_km !== undefined ? numOr(body.odometer_km) : record.odometer_km,
    body.vendor !== undefined ? str(body.vendor) || null : record.vendor,
    body.next_service_km !== undefined ? numOr(body.next_service_km) || null : record.next_service_km,
    body.next_service_date !== undefined ? isoDate(body.next_service_date) : record.next_service_date,
    status,
    record.id
  );
  if (status === 'completed') {
    const open = db
      .prepare(`SELECT COUNT(*) AS n FROM maintenance WHERE truck_id = ? AND status != 'completed'`)
      .get(record.truck_id).n;
    if (open === 0) {
      db.prepare(`UPDATE trucks SET status = 'available' WHERE id = ? AND status = 'maintenance'`).run(record.truck_id);
    }
  }
  res.json({ ok: true });
});

router.delete('/maintenance/:id', requireWrite, (req, res) => {
  const record = db
    .prepare('SELECT * FROM maintenance WHERE id = ? AND company_id = ?')
    .get(Number(req.params.id), req.user.companyId);
  if (!record) return fail(res, 404, 'Maintenance record not found');
  db.prepare('DELETE FROM maintenance WHERE id = ?').run(record.id);
  res.json({ ok: true });
});

export default router;
