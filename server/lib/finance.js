import db from '../db.js';

export const num = (v) => (v === null || v === undefined || v === '' ? 0 : Number(v));
const round = (v, d = 2) => Math.round(num(v) * 10 ** d) / 10 ** d;
const pct = (part, whole) => (num(whole) > 0 ? round((num(part) / num(whole)) * 100, 1) : 0);

export const TRIP_STATUSES = ['planned', 'in_transit', 'delivered', 'cancelled'];
export const TRUCK_STATUSES = ['available', 'on_trip', 'maintenance', 'inactive'];
export const EXPENSE_CATEGORIES = [
  'tolls',
  'loading',
  'offloading',
  'parking',
  'police',
  'repairs',
  'insurance',
  'permit',
  'tracking',
  'other',
];
export const ALLOWANCE_TYPES = ['per_diem', 'advance', 'bonus', 'other'];
export const MAINTENANCE_TYPES = ['service', 'repair', 'tyres', 'inspection', 'bodywork'];

/* --------------------------- trip profitability --------------------------- */

const TRIP_SELECT = `
  SELECT t.*,
         tr.reg_no AS truck_reg, tr.make AS truck_make, tr.model AS truck_model,
         tr.capacity_tons AS truck_capacity, tr.fuel_efficiency_target,
         d.name AS driver_name,
         (SELECT COALESCE(SUM(f.total_cost), 0) FROM fuel_purchases f
            WHERE f.trip_id = t.id AND f.company_id = t.company_id) AS fuel_cost,
         (SELECT COALESCE(SUM(f.litres), 0) FROM fuel_purchases f
            WHERE f.trip_id = t.id AND f.company_id = t.company_id) AS fuel_litres,
         (SELECT COALESCE(SUM(a.amount), 0) FROM driver_allowances a
            WHERE a.trip_id = t.id AND a.company_id = t.company_id) AS allowance_cost,
         (SELECT COALESCE(SUM(e.amount), 0) FROM trip_expenses e
            WHERE e.trip_id = t.id AND e.company_id = t.company_id) AS other_cost,
         (SELECT COALESCE(SUM(p.amount), 0) FROM payments p
            WHERE p.trip_id = t.id AND p.company_id = t.company_id) AS paid_amount,
         (SELECT COUNT(*) FROM trip_expenses e
            WHERE e.trip_id = t.id AND e.company_id = t.company_id) AS expense_count
  FROM trips t
  JOIN trucks tr ON tr.id = t.truck_id
  LEFT JOIN drivers d ON d.id = t.driver_id
`;

export function decorateTrip(row) {
  const revenue = round(row.revenue);
  const fuelCost = round(row.fuel_cost);
  const allowanceCost = round(row.allowance_cost);
  const otherCost = round(row.other_cost);
  const totalCost = round(fuelCost + allowanceCost + otherCost);
  const profit = round(revenue - totalCost);
  const paid = round(row.paid_amount);
  const distance = round(row.distance_km);
  const capacity = round(row.truck_capacity);
  const cargoTons = round(row.cargo_tons);
  return {
    ...row,
    revenue,
    fuel_cost: fuelCost,
    fuel_litres: round(row.fuel_litres, 1),
    allowance_cost: allowanceCost,
    other_cost: otherCost,
    total_cost: totalCost,
    profit,
    margin_pct: pct(profit, revenue),
    cost_per_km: distance > 0 ? round(totalCost / distance) : 0,
    revenue_per_km: distance > 0 ? round(revenue / distance) : 0,
    km_per_litre: row.fuel_litres > 0 ? round(distance / row.fuel_litres, 2) : 0,
    capacity_utilisation_pct: capacity > 0 ? pct(cargoTons, capacity) : 0,
    paid_amount: paid,
    outstanding: round(Math.max(revenue - paid, 0)),
    is_loss: profit < 0,
    is_empty_return: !!row.is_empty_return,
  };
}

export function listTrips(companyId, filters = {}) {
  const where = ['t.company_id = ?'];
  const params = [companyId];
  if (filters.from) {
    where.push('t.departure_date >= ?');
    params.push(filters.from);
  }
  if (filters.to) {
    where.push('t.departure_date <= ?');
    params.push(filters.to);
  }
  if (filters.status && TRIP_STATUSES.includes(filters.status)) {
    where.push('t.status = ?');
    params.push(filters.status);
  }
  if (filters.truckId) {
    where.push('t.truck_id = ?');
    params.push(Number(filters.truckId));
  }
  if (filters.driverId) {
    where.push('t.driver_id = ?');
    params.push(Number(filters.driverId));
  }
  if (filters.empty === 'only') where.push('t.is_empty_return = 1');
  if (filters.empty === 'exclude') where.push('t.is_empty_return = 0');
  const sql = `${TRIP_SELECT} WHERE ${where.join(' AND ')} ORDER BY t.departure_date DESC, t.id DESC`;
  let rows = db.prepare(sql).all(...params).map(decorateTrip);
  if (filters.profitable === 'loss') rows = rows.filter((r) => r.profit < 0);
  if (filters.profitable === 'profit') rows = rows.filter((r) => r.profit > 0);
  return rows;
}

export function getTrip(companyId, id) {
  const row = db.prepare(`${TRIP_SELECT} WHERE t.company_id = ? AND t.id = ?`).get(companyId, Number(id));
  return row ? decorateTrip(row) : null;
}

export function summarizeTrips(rows) {
  const totals = rows.reduce(
    (acc, r) => {
      acc.revenue += r.revenue;
      acc.fuel_cost += r.fuel_cost;
      acc.allowance_cost += r.allowance_cost;
      acc.other_cost += r.other_cost;
      acc.total_cost += r.total_cost;
      acc.profit += r.profit;
      acc.distance_km += num(r.distance_km);
      acc.fuel_litres += r.fuel_litres;
      acc.paid += r.paid_amount;
      acc.outstanding += r.outstanding;
      if (r.profit < 0) {
        acc.loss_trips += 1;
        acc.loss_amount += r.profit;
      }
      if (r.is_empty_return) {
        acc.empty_trips += 1;
        acc.empty_cost += r.total_cost - r.revenue;
        acc.empty_km += num(r.distance_km);
      }
      return acc;
    },
    {
      trips: rows.length,
      revenue: 0,
      fuel_cost: 0,
      allowance_cost: 0,
      other_cost: 0,
      total_cost: 0,
      profit: 0,
      distance_km: 0,
      fuel_litres: 0,
      paid: 0,
      outstanding: 0,
      loss_trips: 0,
      loss_amount: 0,
      empty_trips: 0,
      empty_cost: 0,
      empty_km: 0,
    }
  );
  return {
    ...totals,
    revenue: round(totals.revenue),
    fuel_cost: round(totals.fuel_cost),
    allowance_cost: round(totals.allowance_cost),
    other_cost: round(totals.other_cost),
    total_cost: round(totals.total_cost),
    profit: round(totals.profit),
    margin_pct: pct(totals.profit, totals.revenue),
    distance_km: round(totals.distance_km, 1),
    fuel_litres: round(totals.fuel_litres, 1),
    km_per_litre: totals.fuel_litres > 0 ? round(totals.distance_km / totals.fuel_litres, 2) : 0,
    paid: round(totals.paid),
    outstanding: round(totals.outstanding),
    loss_amount: round(totals.loss_amount),
    empty_cost: round(totals.empty_cost),
    empty_km: round(totals.empty_km, 1),
    avg_profit_per_trip: totals.trips > 0 ? round(totals.profit / totals.trips) : 0,
    cost_per_km: totals.distance_km > 0 ? round(totals.total_cost / totals.distance_km) : 0,
    revenue_per_km: totals.distance_km > 0 ? round(totals.revenue / totals.distance_km) : 0,
  };
}

/* ------------------------------- breakdowns ------------------------------- */

export function monthlySeries(companyId, from, to) {
  const where = ['company_id = ?'];
  const params = [companyId];
  if (from) {
    where.push('departure_date >= ?');
    params.push(from);
  }
  if (to) {
    where.push('departure_date <= ?');
    params.push(to);
  }
  const trips = db
    .prepare(
      `SELECT * FROM trips WHERE ${where.join(' AND ')} AND status != 'cancelled' ORDER BY departure_date`
    )
    .all(...params);
  const costs = db
    .prepare(
      `SELECT substr(spent_on, 1, 7) AS month, category, SUM(amount) AS amount
       FROM trip_expenses WHERE company_id = ? GROUP BY month, category`
    )
    .all(companyId);
  const fuel = db
    .prepare(
      `SELECT substr(purchased_on, 1, 7) AS month, SUM(total_cost) AS cost, SUM(litres) AS litres
       FROM fuel_purchases WHERE company_id = ? GROUP BY month`
    )
    .all(companyId);
  const allow = db
    .prepare(
      `SELECT substr(paid_on, 1, 7) AS month, SUM(amount) AS amount
       FROM driver_allowances WHERE company_id = ? GROUP BY month`
    )
    .all(companyId);
  const maint = db
    .prepare(
      `SELECT substr(performed_on, 1, 7) AS month, SUM(cost) AS cost
       FROM maintenance WHERE company_id = ? GROUP BY month`
    )
    .all(companyId);

  const months = new Map();
  const bucket = (month) => {
    if (!months.has(month)) {
      months.set(month, {
        month,
        revenue: 0,
        trip_costs: 0,
        fuel_cost: 0,
        allowance_cost: 0,
        maintenance_cost: 0,
        trips: 0,
        distance_km: 0,
      });
    }
    return months.get(month);
  };

  for (const t of trips) {
    const b = bucket(String(t.departure_date).slice(0, 7));
    b.revenue += num(t.revenue);
    b.trips += 1;
    b.distance_km += num(t.distance_km);
  }
  for (const c of costs) bucket(c.month).trip_costs += num(c.amount);
  for (const f of fuel) bucket(f.month).fuel_cost += num(f.cost);
  for (const a of allow) bucket(a.month).allowance_cost += num(a.amount);
  for (const m of maint) bucket(m.month).maintenance_cost += num(m.cost);

  return [...months.values()]
    .filter((b) => (!from || b.month >= from.slice(0, 7)) && (!to || b.month <= to.slice(0, 7)))
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((b) => {
      const operating = b.fuel_cost + b.allowance_cost + b.trip_costs;
      const total = operating + b.maintenance_cost;
      return {
        month: b.month,
        revenue: round(b.revenue),
        costs: round(total),
        operating_costs: round(operating),
        fuel_cost: round(b.fuel_cost),
        allowance_cost: round(b.allowance_cost),
        trip_costs: round(b.trip_costs),
        maintenance_cost: round(b.maintenance_cost),
        profit: round(b.revenue - total),
        margin_pct: pct(b.revenue - total, b.revenue),
        trips: b.trips,
        distance_km: round(b.distance_km, 1),
      };
    });
}

export function costBreakdown(companyId, from, to) {
  const range = (col) => {
    const where = ['company_id = ?'];
    const params = [companyId];
    if (from) {
      where.push(`${col} >= ?`);
      params.push(from);
    }
    if (to) {
      where.push(`${col} <= ?`);
      params.push(to);
    }
    return { clause: where.join(' AND '), params };
  };

  const fuel = range('purchased_on');
  const fuelRows = db
    .prepare(
      `SELECT COALESCE(f.station, 'Fuel') AS label, SUM(f.total_cost) AS amount
       FROM fuel_purchases f WHERE ${fuel.clause} GROUP BY label`
    )
    .all(...fuel.params);

  const exp = range('spent_on');
  const expenseRows = db
    .prepare(
      `SELECT category AS label, SUM(amount) AS amount FROM trip_expenses
       WHERE ${exp.clause} GROUP BY category`
    )
    .all(...exp.params);

  const allow = range('paid_on');
  const allowanceRows = db
    .prepare(
      `SELECT allowance_type AS label, SUM(amount) AS amount FROM driver_allowances
       WHERE ${allow.clause} GROUP BY allowance_type`
    )
    .all(...allow.params);

  const maint = range('performed_on');
  const maintenanceRows = db
    .prepare(
      `SELECT maintenance_type AS label, SUM(cost) AS amount FROM maintenance
       WHERE ${maint.clause} GROUP BY maintenance_type`
    )
    .all(...maint.params);

  const fuelTotal = fuelRows.reduce((s, r) => s + num(r.amount), 0);
  const items = [
    { key: 'fuel', label: 'Fuel (diesel)', amount: round(fuelTotal) },
    { key: 'allowances', label: 'Driver allowances', amount: round(allowanceRows.reduce((s, r) => s + num(r.amount), 0)) },
    ...expenseRows.map((r) => ({ key: `expense:${r.label}`, label: labelise(r.label), amount: round(r.amount) })),
    ...maintenanceRows.map((r) => ({ key: `maintenance:${r.label}`, label: `Maintenance · ${labelise(r.label)}`, amount: round(r.amount) })),
  ].filter((i) => i.amount > 0);

  const total = items.reduce((s, i) => s + i.amount, 0);
  return items
    .map((i) => ({ ...i, share_pct: pct(i.amount, total) }))
    .sort((a, b) => b.amount - a.amount);
}

export function labelise(value) {
  return String(value || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function truckPerformance(companyId, from, to) {
  const trips = listTrips(companyId, { from, to });
  const trucks = db.prepare('SELECT * FROM trucks WHERE company_id = ? ORDER BY reg_no').all(companyId);
  const maint = db
    .prepare(
      `SELECT truck_id, SUM(cost) AS cost, SUM(downtime_days) AS downtime, COUNT(*) AS jobs
       FROM maintenance WHERE company_id = ? ${from ? 'AND performed_on >= ?' : ''} ${
        to ? 'AND performed_on <= ?' : ''
      } GROUP BY truck_id`
    )
    .all(companyId, ...[from, to].filter(Boolean));
  const maintByTruck = new Map(maint.map((m) => [m.truck_id, m]));

  return trucks.map((truck) => {
    const rows = trips.filter((t) => t.truck_id === truck.id);
    const s = summarizeTrips(rows);
    const m = maintByTruck.get(truck.id) || { cost: 0, downtime: 0, jobs: 0 };
    return {
      truck_id: truck.id,
      reg_no: truck.reg_no,
      make: truck.make,
      model: truck.model,
      status: truck.status,
      capacity_tons: truck.capacity_tons,
      trips: s.trips,
      revenue: s.revenue,
      total_cost: round(s.total_cost + num(m.cost)),
      operating_cost: s.total_cost,
      maintenance_cost: round(m.cost),
      downtime_days: round(m.downtime, 1),
      maintenance_jobs: m.jobs,
      profit: round(s.profit - num(m.cost)),
      margin_pct: pct(s.profit - num(m.cost), s.revenue),
      distance_km: s.distance_km,
      fuel_litres: s.fuel_litres,
      km_per_litre: s.km_per_litre,
      cost_per_km: s.distance_km > 0 ? round((s.total_cost + num(m.cost)) / s.distance_km) : 0,
      capacity_utilisation_pct: rows.length
        ? round(rows.reduce((a, r) => a + r.capacity_utilisation_pct, 0) / rows.length, 1)
        : 0,
      empty_trips: s.empty_trips,
      empty_cost: s.empty_cost,
    };
  });
}

export function driverPerformance(companyId, from, to) {
  const trips = listTrips(companyId, { from, to });
  const drivers = db.prepare('SELECT * FROM drivers WHERE company_id = ? ORDER BY name').all(companyId);
  return drivers.map((driver) => {
    const rows = trips.filter((t) => t.driver_id === driver.id);
    const s = summarizeTrips(rows);
    return {
      driver_id: driver.id,
      name: driver.name,
      status: driver.status,
      phone: driver.phone,
      license_no: driver.license_no,
      license_expiry: driver.license_expiry,
      assigned_truck_id: driver.assigned_truck_id,
      monthly_salary: round(driver.monthly_salary),
      trips: s.trips,
      revenue: s.revenue,
      allowances: s.allowance_cost,
      fuel_litres: s.fuel_litres,
      km_per_litre: s.km_per_litre,
      distance_km: s.distance_km,
      profit: s.profit,
      loss_trips: s.loss_trips,
      empty_trips: s.empty_trips,
    };
  });
}

export function routePerformance(companyId, from, to) {
  const trips = listTrips(companyId, { from, to });
  const map = new Map();
  for (const t of trips) {
    const key = `${t.origin} → ${t.destination}`;
    if (!map.has(key)) {
      map.set(key, { route: key, origin: t.origin, destination: t.destination, trips: 0, revenue: 0, cost: 0, profit: 0, distance_km: 0, empty_trips: 0 });
    }
    const r = map.get(key);
    r.trips += 1;
    r.revenue += t.revenue;
    r.cost += t.total_cost;
    r.profit += t.profit;
    r.distance_km += num(t.distance_km);
    if (t.is_empty_return) r.empty_trips += 1;
  }
  return [...map.values()]
    .map((r) => ({
      ...r,
      revenue: round(r.revenue),
      cost: round(r.cost),
      profit: round(r.profit),
      distance_km: round(r.distance_km, 1),
      margin_pct: pct(r.profit, r.revenue),
      avg_profit: round(r.profit / r.trips),
    }))
    .sort((a, b) => b.profit - a.profit);
}

/* --------------------------------- fuel ---------------------------------- */

export function fuelAnalytics(companyId, filters = {}) {
  const where = ['f.company_id = ?'];
  const params = [companyId];
  if (filters.from) {
    where.push('f.purchased_on >= ?');
    params.push(filters.from);
  }
  if (filters.to) {
    where.push('f.purchased_on <= ?');
    params.push(filters.to);
  }
  if (filters.truckId) {
    where.push('f.truck_id = ?');
    params.push(Number(filters.truckId));
  }
  const rows = db
    .prepare(
      `SELECT f.*, tr.reg_no AS truck_reg, tr.fuel_efficiency_target,
              t.trip_code, t.distance_km AS trip_distance, t.origin, t.destination
       FROM fuel_purchases f
       JOIN trucks tr ON tr.id = f.truck_id
       LEFT JOIN trips t ON t.id = f.trip_id
       WHERE ${where.join(' AND ')}
       ORDER BY f.purchased_on DESC, f.id DESC`
    )
    .all(...params)
    .map((r) => ({
      ...r,
      litres: round(r.litres, 2),
      unit_price: round(r.unit_price, 2),
      total_cost: round(r.total_cost),
      price_per_litre: r.litres > 0 ? round(num(r.total_cost) / num(r.litres), 2) : 0,
      anomalies: [],
    }));

  // Price outliers against the company's own median price.
  const prices = rows.map((r) => r.price_per_litre).filter((p) => p > 0).sort((a, b) => a - b);
  const medianPrice = prices.length ? prices[Math.floor(prices.length / 2)] : 0;

  // Per-truck purchase size and consumption baselines.
  const byTruck = new Map();
  for (const r of rows) {
    if (!byTruck.has(r.truck_id)) byTruck.set(r.truck_id, []);
    byTruck.get(r.truck_id).push(r);
  }
  for (const [truckId, list] of byTruck) {
    const litresSorted = list.map((r) => r.litres).filter((l) => l > 0).sort((a, b) => a - b);
    const medianLitres = litresSorted.length ? litresSorted[Math.floor(litresSorted.length / 2)] : 0;
    const ordered = [...list].sort((a, b) => String(a.purchased_on).localeCompare(String(b.purchased_on)) || a.id - b.id);
    let previousOdometer = null;
    for (const r of ordered) {
      if (medianPrice > 0 && r.price_per_litre > medianPrice * 1.12) {
        r.anomalies.push({
          type: 'price',
          label: 'Price above market',
          detail: `KES ${r.price_per_litre}/L vs company median KES ${medianPrice}/L`,
          excess_cost: round((r.price_per_litre - medianPrice) * r.litres),
        });
      }
      if (medianLitres > 0 && r.litres > medianLitres * 1.6) {
        r.anomalies.push({
          type: 'volume',
          label: 'Unusually large fill',
          detail: `${r.litres} L vs truck median ${medianLitres} L`,
          excess_cost: round((r.litres - medianLitres) * r.price_per_litre),
        });
      }
      if (previousOdometer !== null && r.odometer_km && r.odometer_km > previousOdometer) {
        const km = r.odometer_km - previousOdometer;
        const kmPerLitre = r.litres > 0 ? km / r.litres : 0;
        const target = num(r.fuel_efficiency_target);
        if (kmPerLitre > 0 && kmPerLitre < 1.6) {
          r.anomalies.push({
            type: 'consumption',
            label: 'Very poor consumption',
            detail: `${round(kmPerLitre, 2)} km/L over ${round(km, 0)} km — possible leak or siphoning`,
            excess_cost: target > 0 ? round(Math.max((km / target) - r.litres, 0) * r.price_per_litre) : 0,
          });
        } else if (target > 0 && kmPerLitre < target * 0.75) {
          r.anomalies.push({
            type: 'consumption',
            label: 'Below efficiency target',
            detail: `${round(kmPerLitre, 2)} km/L vs ${target} km/L target`,
            excess_cost: round(Math.max((km / target) - r.litres, 0) * r.price_per_litre),
          });
        }
      }
      if (r.odometer_km) previousOdometer = r.odometer_km;
    }
  }

  const totalLitres = rows.reduce((s, r) => s + r.litres, 0);
  const totalCost = rows.reduce((s, r) => s + r.total_cost, 0);
  const anomalies = rows.flatMap((r) => r.anomalies.map((a) => ({ ...a, purchase_id: r.id, truck_reg: r.truck_reg, purchased_on: r.purchased_on, litres: r.litres })));

  const perTruck = [...byTruck.entries()].map(([truckId, list]) => {
    const litres = list.reduce((s, r) => s + r.litres, 0);
    const cost = list.reduce((s, r) => s + r.total_cost, 0);
    const tripKm = list.reduce((s, r) => s + num(r.trip_distance), 0);
    return {
      truck_id: truckId,
      reg_no: list[0].truck_reg,
      purchases: list.length,
      litres: round(litres, 1),
      cost: round(cost),
      avg_price: litres > 0 ? round(cost / litres, 2) : 0,
      trip_km: round(tripKm, 1),
      km_per_litre: litres > 0 && tripKm > 0 ? round(tripKm / litres, 2) : 0,
      target: num(list[0].fuel_efficiency_target),
      anomaly_count: list.reduce((s, r) => s + r.anomalies.length, 0),
      excess_cost: round(list.reduce((s, r) => s + r.anomalies.reduce((a, x) => a + num(x.excess_cost), 0), 0)),
    };
  });

  return {
    purchases: rows,
    totals: {
      purchases: rows.length,
      litres: round(totalLitres, 1),
      cost: round(totalCost),
      avg_price: totalLitres > 0 ? round(totalCost / totalLitres, 2) : 0,
      median_price: round(medianPrice, 2),
      anomaly_count: anomalies.length,
      excess_cost: round(anomalies.reduce((s, a) => s + num(a.excess_cost), 0)),
    },
    anomalies: anomalies.sort((a, b) => num(b.excess_cost) - num(a.excess_cost)),
    per_truck: perTruck.sort((a, b) => b.excess_cost - a.excess_cost || b.cost - a.cost),
  };
}

/* ------------------------------ maintenance ------------------------------ */

export function maintenanceOverview(companyId) {
  const rows = db
    .prepare(
      `SELECT m.*, tr.reg_no AS truck_reg, tr.odometer_km AS truck_odometer
       FROM maintenance m JOIN trucks tr ON tr.id = m.truck_id
       WHERE m.company_id = ? ORDER BY m.performed_on DESC, m.id DESC`
    )
    .all(companyId)
    .map((r) => ({ ...r, cost: round(r.cost), downtime_days: round(r.downtime_days, 1) }));

  const today = new Date().toISOString().slice(0, 10);
  const upcoming = db
    .prepare(
      `SELECT m.*, tr.reg_no AS truck_reg, tr.odometer_km AS truck_odometer
       FROM maintenance m JOIN trucks tr ON tr.id = m.truck_id
       WHERE m.company_id = ? AND m.next_service_date IS NOT NULL
       ORDER BY m.next_service_date ASC`
    )
    .all(companyId)
    .filter((r) => r.next_service_date)
    .map((r) => {
      const days = Math.round((new Date(r.next_service_date) - new Date(today)) / 86400000);
      return {
        ...r,
        cost: round(r.cost),
        days_until: days,
        due: days <= 0,
        due_soon: days > 0 && days <= 14,
        km_until: r.next_service_km && r.truck_odometer ? round(r.next_service_km - r.truck_odometer, 0) : null,
      };
    });

  const totalCost = rows.reduce((s, r) => s + r.cost, 0);
  const downtime = rows.reduce((s, r) => s + r.downtime_days, 0);
  const byType = new Map();
  for (const r of rows) {
    const key = r.maintenance_type;
    if (!byType.has(key)) byType.set(key, { type: key, label: labelise(key), cost: 0, jobs: 0, downtime: 0 });
    const b = byType.get(key);
    b.cost += r.cost;
    b.jobs += 1;
    b.downtime += r.downtime_days;
  }
  return {
    records: rows,
    totals: {
      jobs: rows.length,
      cost: round(totalCost),
      downtime_days: round(downtime, 1),
      avg_cost: rows.length ? round(totalCost / rows.length) : 0,
    },
    by_type: [...byType.values()].map((b) => ({ ...b, cost: round(b.cost), downtime: round(b.downtime, 1) })).sort((a, b) => b.cost - a.cost),
    upcoming,
  };
}

/* ---------------------------- empty returns ------------------------------ */

export function emptyReturnAnalysis(companyId, from, to) {
  const all = listTrips(companyId, { from, to });
  const empty = all.filter((t) => t.is_empty_return);
  const loaded = all.filter((t) => !t.is_empty_return);
  const loadedRevenuePerKm = (() => {
    const km = loaded.reduce((s, t) => s + num(t.distance_km), 0);
    const revenue = loaded.reduce((s, t) => s + t.revenue, 0);
    return km > 0 ? revenue / km : 0;
  })();
  const cost = empty.reduce((s, t) => s + (t.total_cost - t.revenue), 0);
  const emptyKm = empty.reduce((s, t) => s + num(t.distance_km), 0);

  const routeMap = new Map();
  for (const t of empty) {
    const key = `${t.origin} → ${t.destination}`;
    if (!routeMap.has(key)) {
      routeMap.set(key, { route: key, origin: t.origin, destination: t.destination, trips: 0, cost: 0, distance_km: 0, trucks: new Set() });
    }
    const r = routeMap.get(key);
    r.trips += 1;
    r.cost += t.total_cost - t.revenue;
    r.distance_km += num(t.distance_km);
    r.trucks.add(t.truck_reg);
  }

  const opportunities = [...routeMap.values()]
    .map((r) => ({
      route: r.route,
      origin: r.origin,
      destination: r.destination,
      trips: r.trips,
      cost: round(r.cost),
      distance_km: round(r.distance_km, 1),
      lost_revenue: round(r.distance_km * loadedRevenuePerKm),
      trucks: [...r.trucks],
    }))
    .sort((a, b) => b.cost - a.cost);

  return {
    trips: empty,
    totals: {
      empty_trips: empty.length,
      total_trips: all.length,
      empty_share_pct: pct(empty.length, all.length),
      empty_km: round(emptyKm, 1),
      empty_cost: round(cost),
      lost_revenue_opportunity: round(emptyKm * loadedRevenuePerKm),
      loaded_revenue_per_km: round(loadedRevenuePerKm),
      net_impact: round(cost + emptyKm * loadedRevenuePerKm),
    },
    opportunities,
    worst_trips: [...empty].sort((a, b) => a.profit - b.profit).slice(0, 10),
  };
}

/* ------------------------------- receivables ----------------------------- */

export function receivables(companyId) {
  const trips = listTrips(companyId, {});
  const today = new Date();
  const outstanding = trips
    .filter((t) => t.outstanding > 0 && t.status !== 'cancelled')
    .map((t) => {
      const due = t.return_date || t.departure_date;
      const days = due ? Math.round((today - new Date(due)) / 86400000) : 0;
      return {
        trip_id: t.id,
        trip_code: t.trip_code,
        origin: t.origin,
        destination: t.destination,
        departure_date: t.departure_date,
        revenue: t.revenue,
        paid: t.paid_amount,
        outstanding: t.outstanding,
        days_outstanding: days,
        bucket: days > 60 ? '60+' : days > 30 ? '31-60' : days > 0 ? '1-30' : 'current',
      };
    })
    .sort((a, b) => b.outstanding - a.outstanding);
  const buckets = { current: 0, '1-30': 0, '31-60': 0, '60+': 0 };
  for (const r of outstanding) buckets[r.bucket] += r.outstanding;
  return {
    items: outstanding,
    total: round(outstanding.reduce((s, r) => s + r.outstanding, 0)),
    count: outstanding.length,
    buckets: Object.entries(buckets).map(([bucket, amount]) => ({ bucket, amount: round(amount) })),
    overdue_30: round(outstanding.filter((r) => r.days_outstanding > 30).reduce((s, r) => s + r.outstanding, 0)),
  };
}

/* --------------------------------- fleet --------------------------------- */

export function fleetOverview(companyId) {
  const trucks = db.prepare('SELECT * FROM trucks WHERE company_id = ? ORDER BY reg_no').all(companyId);
  const byStatus = {};
  for (const t of trucks) byStatus[t.status] = (byStatus[t.status] || 0) + 1;
  const trips = listTrips(companyId, {});
  const utilisation = trucks.map((t) => {
    const rows = trips.filter((x) => x.truck_id === t.id);
    const days = rows.reduce((s, r) => {
      if (!r.return_date) return s + 1;
      const d = Math.round((new Date(r.return_date) - new Date(r.departure_date)) / 86400000);
      return s + Math.max(d, 1);
    }, 0);
    return {
      truck_id: t.id,
      reg_no: t.reg_no,
      trips: rows.length,
      active_days: days,
      revenue: round(rows.reduce((s, r) => s + r.revenue, 0)),
    };
  });
  return {
    trucks: trucks.map((t) => ({ ...t, capacity_tons: round(t.capacity_tons), odometer_km: round(t.odometer_km, 1) })),
    total: trucks.length,
    by_status: byStatus,
    utilisation,
  };
}
