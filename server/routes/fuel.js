import { Router } from 'express';
import db from '../db.js';
import { requireAuth, requireWrite } from '../auth.js';
import { str, numOr, isoDate, fail, today } from '../lib/http.js';
import { fuelAnalytics } from '../lib/finance.js';

const router = Router();

function truckBelongs(companyId, truckId) {
  return db.prepare('SELECT * FROM trucks WHERE id = ? AND company_id = ?').get(Number(truckId), companyId);
}

router.get('/fuel', requireAuth, (req, res) => {
  const { from, to, truckId } = req.query;
  const where = ['f.company_id = ?'];
  const params = [req.user.companyId];
  if (from) {
    where.push('f.purchased_on >= ?');
    params.push(from);
  }
  if (to) {
    where.push('f.purchased_on <= ?');
    params.push(to);
  }
  if (truckId) {
    where.push('f.truck_id = ?');
    params.push(Number(truckId));
  }
  const purchases = db
    .prepare(
      `SELECT f.*, t.reg_no AS truck_reg, d.name AS driver_name, tr.trip_code, tr.origin, tr.destination
       FROM fuel_purchases f
       JOIN trucks t ON t.id = f.truck_id
       LEFT JOIN drivers d ON d.id = f.driver_id
       LEFT JOIN trips tr ON tr.id = f.trip_id
       WHERE ${where.join(' AND ')}
       ORDER BY f.purchased_on DESC, f.id DESC LIMIT 500`
    )
    .all(...params);
  const analytics = fuelAnalytics(req.user.companyId, { from, to, truckId });
  res.json({ purchases, analytics });
});

router.post('/fuel', requireWrite, (req, res) => {
  const body = req.body || {};
  const truck = truckBelongs(req.user.companyId, body.truck_id);
  if (!truck) return fail(res, 400, 'Select a truck from your company');
  const litres = numOr(body.litres);
  const unitPrice = numOr(body.unit_price);
  if (litres <= 0) return fail(res, 400, 'Litres must be greater than zero');
  if (unitPrice <= 0) return fail(res, 400, 'Unit price must be greater than zero');
  let tripId = null;
  if (body.trip_id) {
    const trip = db
      .prepare('SELECT id FROM trips WHERE id = ? AND company_id = ?')
      .get(Number(body.trip_id), req.user.companyId);
    if (!trip) return fail(res, 400, 'Selected trip does not belong to your company');
    tripId = trip.id;
  }
  let driverId = null;
  if (body.driver_id) {
    const driver = db
      .prepare('SELECT id FROM drivers WHERE id = ? AND company_id = ?')
      .get(Number(body.driver_id), req.user.companyId);
    if (!driver) return fail(res, 400, 'Selected driver does not belong to your company');
    driverId = driver.id;
  }
  const totalCost = body.total_cost ? numOr(body.total_cost) : Math.round(litres * unitPrice);
  const result = db
    .prepare(
      `INSERT INTO fuel_purchases (company_id, truck_id, trip_id, driver_id, purchased_on, litres, unit_price, total_cost, odometer_km, station, fuel_type, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.user.companyId,
      truck.id,
      tripId,
      driverId,
      isoDate(body.purchased_on) || today(),
      litres,
      unitPrice,
      totalCost,
      body.odometer_km ? numOr(body.odometer_km) : null,
      str(body.station) || null,
      ['diesel', 'petrol', 'adblue'].includes(str(body.fuel_type)) ? str(body.fuel_type) : 'diesel',
      str(body.notes) || null
    );
  if (body.odometer_km && numOr(body.odometer_km) > Number(truck.odometer_km || 0)) {
    db.prepare('UPDATE trucks SET odometer_km = ? WHERE id = ?').run(numOr(body.odometer_km), truck.id);
  }
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

router.delete('/fuel/:id', requireWrite, (req, res) => {
  const purchase = db
    .prepare('SELECT * FROM fuel_purchases WHERE id = ? AND company_id = ?')
    .get(Number(req.params.id), req.user.companyId);
  if (!purchase) return fail(res, 404, 'Fuel purchase not found');
  db.prepare('DELETE FROM fuel_purchases WHERE id = ?').run(purchase.id);
  res.json({ ok: true });
});

export default router;
