import db from '../db.js';

/**
 * Deterministic pseudo-random generator so the demo dataset is reproducible.
 */
function makeRng(seed) {
  let s = Math.abs(Math.floor(seed)) % 2147483647 || 42;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (date, days) => {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
};
const round100 = (n) => Math.round(n / 100) * 100;

const TRUCKS = [
  { reg_no: 'KDA 412M', make: 'Isuzu', model: 'FVR 34', year: 2021, capacity_tons: 12, body_type: 'flatbed', status: 'available', odometer_km: 248300, fuel_efficiency_target: 3.1 },
  { reg_no: 'KCB 883T', make: 'Mitsubishi', model: 'Fuso FI', year: 2019, capacity_tons: 8, body_type: 'flatbed', status: 'available', odometer_km: 314600, fuel_efficiency_target: 3.4 },
  { reg_no: 'KDD 275K', make: 'Mercedes-Benz', model: 'Actros 2644', year: 2022, capacity_tons: 25, body_type: 'container', status: 'on_trip', odometer_km: 171900, fuel_efficiency_target: 2.6 },
  { reg_no: 'KCE 190P', make: 'Scania', model: 'G410', year: 2020, capacity_tons: 28, body_type: 'container', status: 'available', odometer_km: 224500, fuel_efficiency_target: 2.7 },
  { reg_no: 'KDF 604R', make: 'Tata', model: 'Prima 2528', year: 2018, capacity_tons: 22, body_type: 'tipper', status: 'maintenance', odometer_km: 401200, fuel_efficiency_target: 2.4 },
  { reg_no: 'KDB 337L', make: 'Hino', model: '500 FG', year: 2023, capacity_tons: 10, body_type: 'flatbed', status: 'available', odometer_km: 98200, fuel_efficiency_target: 3.2 },
];

const DRIVERS = [
  { name: 'Peter Mwangi', phone: '+254 712 445 901', license_no: 'DL-KE-884201', license_expiry: '2027-04-18', monthly_salary: 48000, truck: 'KDA 412M' },
  { name: 'Grace Achieng', phone: '+254 721 338 774', license_no: 'DL-KE-771045', license_expiry: '2026-11-02', monthly_salary: 52000, truck: 'KDD 275K' },
  { name: 'Samuel Kiprono', phone: '+254 733 902 118', license_no: 'DL-KE-660233', license_expiry: '2026-08-30', monthly_salary: 55000, truck: 'KCE 190P' },
  { name: 'John Mutua', phone: '+254 705 664 220', license_no: 'DL-KE-512870', license_expiry: '2027-01-14', monthly_salary: 46000, truck: 'KCB 883T' },
  { name: 'Halima Abdi', phone: '+254 799 112 506', license_no: 'DL-KE-903117', license_expiry: '2026-06-21', monthly_salary: 50000, truck: 'KDB 337L' },
];

const ROUTES = [
  { origin: 'Nairobi', destination: 'Mombasa', km: 485, rate: 12.5, tolls: 3200, empty_chance: 0.14 },
  { origin: 'Mombasa', destination: 'Nairobi', km: 485, rate: 11.8, tolls: 3200, empty_chance: 0.2 },
  { origin: 'Nairobi', destination: 'Kisumu', km: 350, rate: 13.4, tolls: 1400, empty_chance: 0.18 },
  { origin: 'Kisumu', destination: 'Nairobi', km: 350, rate: 11.2, tolls: 1400, empty_chance: 0.24 },
  { origin: 'Nairobi', destination: 'Eldoret', km: 312, rate: 13.0, tolls: 1200, empty_chance: 0.12 },
  { origin: 'Nairobi', destination: 'Nakuru', km: 160, rate: 14.2, tolls: 600, empty_chance: 0.08 },
  { origin: 'Nakuru', destination: 'Malaba', km: 285, rate: 12.1, tolls: 1500, empty_chance: 0.16 },
  { origin: 'Nairobi', destination: 'Garissa', km: 367, rate: 15.5, tolls: 400, empty_chance: 0.1 },
  { origin: 'Mombasa', destination: 'Malaba', km: 890, rate: 10.4, tolls: 5600, empty_chance: 0.22 },
  { origin: 'Thika', destination: 'Nanyuki', km: 155, rate: 13.8, tolls: 300, empty_chance: 0.05 },
];

const CARGO = ['General cargo', 'Maize flour', 'Cement bags', 'Steel coils', 'Petroleum products', 'Containerised imports', 'Fertiliser', 'Sugar'];

export function clearDemoData(companyId) {
  const tables = ['payments', 'driver_allowances', 'trip_expenses', 'fuel_purchases', 'maintenance', 'trips', 'drivers', 'trucks'];
  db.transaction(() => {
    for (const table of tables) {
      db.prepare(`DELETE FROM ${table} WHERE company_id = ? AND is_demo = 1`).run(companyId);
    }
  })();
  return { cleared: true };
}

export function seedDemoData(companyId) {
  const rand = makeRng(companyId * 7919 + 13);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const between = (min, max) => min + rand() * (max - min);
  const today = new Date(`${iso(new Date())}T00:00:00Z`);

  const counts = { trucks: 0, drivers: 0, trips: 0, fuel: 0, expenses: 0, allowances: 0, maintenance: 0, payments: 0 };

  db.transaction(() => {
    const truckIds = {};
    for (const truck of TRUCKS) {
      const res = db
        .prepare(
          `INSERT INTO trucks (company_id, reg_no, make, model, year, capacity_tons, body_type, status, odometer_km, fuel_efficiency_target, acquired_on, is_demo)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
        )
        .run(
          companyId,
          truck.reg_no,
          truck.make,
          truck.model,
          truck.year,
          truck.capacity_tons,
          truck.body_type,
          truck.status,
          truck.odometer_km,
          truck.fuel_efficiency_target,
          `${truck.year}-06-15`
        );
      truckIds[truck.reg_no] = Number(res.lastInsertRowid);
      counts.trucks += 1;
    }

    const driverIds = {};
    for (const driver of DRIVERS) {
      const res = db
        .prepare(
          `INSERT INTO drivers (company_id, name, phone, license_no, license_expiry, status, monthly_salary, assigned_truck_id, hired_on, is_demo)
           VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, 1)`
        )
        .run(
          companyId,
          driver.name,
          driver.phone,
          driver.license_no,
          driver.license_expiry,
          driver.monthly_salary,
          truckIds[driver.truck],
          '2022-02-01'
        );
      driverIds[driver.name] = Number(res.lastInsertRowid);
      counts.drivers += 1;
    }

    const truckList = TRUCKS.map((t) => ({ ...t, id: truckIds[t.reg_no] }));
    const driverList = DRIVERS.map((d) => ({ ...d, id: driverIds[d.name] }));
    const odometers = new Map(truckList.map((t) => [t.id, t.odometer_km]));
    const lastFuelOdometer = new Map();

    const insertTrip = db.prepare(
      `INSERT INTO trips (company_id, trip_code, truck_id, driver_id, origin, destination, cargo_type, cargo_tons, distance_km,
        departure_date, return_date, status, revenue, is_empty_return, empty_return_reason, notes, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );
    const insertExpense = db.prepare(
      `INSERT INTO trip_expenses (company_id, trip_id, category, amount, note, spent_on, is_demo) VALUES (?, ?, ?, ?, ?, ?, 1)`
    );
    const insertFuel = db.prepare(
      `INSERT INTO fuel_purchases (company_id, truck_id, trip_id, driver_id, purchased_on, litres, unit_price, total_cost, odometer_km, station, fuel_type, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'diesel', 1)`
    );
    const insertAllowance = db.prepare(
      `INSERT INTO driver_allowances (company_id, driver_id, trip_id, allowance_type, amount, paid_on, note, is_demo)
       VALUES (?, ?, ?, 'per_diem', ?, ?, 'Trip per diem', 1)`
    );
    const insertPayment = db.prepare(
      `INSERT INTO payments (company_id, trip_id, amount, received_on, method, reference, is_demo) VALUES (?, ?, ?, ?, ?, ?, 1)`
    );
    const insertMaintenance = db.prepare(
      `INSERT INTO maintenance (company_id, truck_id, maintenance_type, description, cost, performed_on, downtime_days, odometer_km, vendor, next_service_km, next_service_date, status, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', 1)`
    );

    let tripSeq = 0;
    const startDate = addDays(today, -175);

    for (let day = 0; day <= 175; day += 2) {
      if (rand() < 0.32) continue;
      const departure = addDays(startDate, day);
      const truck = pick(truckList);
      const driver = driverList.find((d) => d.truck === truck.reg_no) || pick(driverList);
      const route = pick(ROUTES);
      const isEmpty = rand() < route.empty_chance;
      const daysAgo = Math.round((today - departure) / 86400000);

      const distance = Math.round(route.km * between(0.97, 1.04));
      const tons = isEmpty ? 0 : Math.min(truck.capacity_tons, Math.round(between(0.55, 1) * truck.capacity_tons * 10) / 10);
      const rateVariance = between(0.88, 1.12);
      const revenue = isEmpty ? 0 : round100(distance * tons * route.rate * rateVariance);
      const returnDate = iso(addDays(departure, Math.ceil(distance / 400) + 1));
      let status = 'delivered';
      if (daysAgo < 2) status = 'in_transit';
      else if (daysAgo < 6 && rand() < 0.5) status = 'in_transit';
      else if (rand() < 0.03) status = 'cancelled';

      tripSeq += 1;
      const tripCode = `TRP-${String(tripSeq).padStart(4, '0')}`;
      const trip = insertTrip.run(
        companyId,
        tripCode,
        truck.id,
        driver.id,
        route.origin,
        route.destination,
        isEmpty ? 'Empty return' : pick(CARGO),
        tons,
        distance,
        iso(departure),
        returnDate,
        status,
        revenue,
        isEmpty ? 1 : 0,
        isEmpty ? pick(['No backload available', 'Client cancelled return load', 'Truck repositioning', 'Off-season demand']) : null,
        null
      );
      const tripId = Number(trip.lastInsertRowid);
      counts.trips += 1;

      // Fuel: one or two fills along the route.
      const fills = distance > 600 ? 2 : 1;
      let fuelLitresTotal = 0;
      for (let f = 0; f < fills; f += 1) {
        const segmentKm = distance / fills;
        const litres = Math.round((segmentKm / truck.fuel_efficiency_target) * between(0.98, 1.16) * 10) / 10;
        fuelLitresTotal += litres;
        const unitPrice = Math.round(between(178, 197) * 100) / 100;
        const previous = lastFuelOdometer.get(truck.id) || odometers.get(truck.id) - segmentKm;
        const odo = Math.round(previous + segmentKm);
        lastFuelOdometer.set(truck.id, odo);
        insertFuel.run(
          companyId,
          truck.id,
          tripId,
          driver.id,
          iso(addDays(departure, f)),
          litres,
          unitPrice,
          Math.round(litres * unitPrice),
          odo,
          pick(['TotalEnergies Nairobi West', 'Shell Mlolongo', 'Rubis Nakuru', 'Vivo Salgaa', 'Petro Mombasa Road', 'Total Malaba']),
          'diesel'
        );
        counts.fuel += 1;
      }

      // Trip expenses (fuel is recorded through Fuel Intelligence, not here).
      const expenseRows = [];
      if (route.tolls) expenseRows.push(['tolls', Math.round(route.tolls * between(0.9, 1.15)), 'Highway tolls']);
      if (!isEmpty) {
        expenseRows.push(['loading', round100(between(1800, 4200)), 'Loading at origin']);
        expenseRows.push(['offloading', round100(between(1500, 3800)), 'Offloading at destination']);
      }
      if (rand() < 0.35) expenseRows.push(['police', round100(between(300, 1200)), 'Weighbridge / police checkpoint']);
      if (rand() < 0.25) expenseRows.push(['parking', round100(between(300, 900)), 'Overnight parking']);
      if (rand() < 0.12) expenseRows.push(['repairs', round100(between(2500, 12000)), 'Roadside repair']);
      for (const [category, amount, note] of expenseRows) {
        insertExpense.run(companyId, tripId, category, amount, note, iso(addDays(departure, 1)));
        counts.expenses += 1;
      }

      // Driver per diem scales with trip length.
      const perDiem = round100(2200 + distance * between(2.4, 4.2));
      insertAllowance.run(companyId, driver.id, tripId, perDiem, iso(addDays(departure, 1)));
      counts.allowances += 1;

      // Payments: most clients settle, some partially, a few not at all.
      if (revenue > 0 && status === 'delivered') {
        const roll = rand();
        let paid = 0;
        if (roll < 0.62) paid = revenue;
        else if (roll < 0.85) paid = round100(revenue * between(0.25, 0.75));
        if (paid > 0) {
          insertPayment.run(
            companyId,
            tripId,
            paid,
            iso(addDays(departure, Math.ceil(distance / 400) + Math.ceil(between(3, 32)))),
            pick(['mpesa', 'bank_transfer', 'cheque', 'cash']),
            `RCP-${tripSeq}`
          );
          counts.payments += 1;
        }
      }

      const odo = odometers.get(truck.id) || 0;
      odometers.set(truck.id, Math.round(odo + distance));
    }

    // A few deliberate fuel anomalies so the intelligence engine has evidence.
    const anomalyTrips = db
      .prepare(`SELECT id, truck_id, driver_id, departure_date FROM trips WHERE company_id = ? AND is_demo = 1 ORDER BY id DESC LIMIT 3`)
      .all(companyId);
    anomalyTrips.forEach((trip, index) => {
      if (index === 0) {
        insertFuel.run(companyId, trip.truck_id, trip.id, trip.driver_id, trip.departure_date, 210, 238.5, Math.round(210 * 238.5), null, 'Highway Filling Station (unbranded)', 'diesel');
      } else if (index === 1) {
        insertFuel.run(companyId, trip.truck_id, trip.id, trip.driver_id, trip.departure_date, 320, 191.2, Math.round(320 * 191.2), null, 'TotalEnergies Machakos', 'diesel');
      } else {
        insertFuel.run(companyId, trip.truck_id, trip.id, trip.driver_id, trip.departure_date, 155, 224.0, Math.round(155 * 224), null, 'Roadside Vendor', 'diesel');
      }
      counts.fuel += 1;
    });

    // Maintenance history and service schedules.
    const maintenancePlan = [
      ['KDA 412M', 'service', 'Full service, oil and filters', 28500, 120, 2, 'Isuzu Kenya - Industrial Area', 255000, iso(addDays(today, 18))],
      ['KCB 883T', 'tyres', 'Six new drive tyres', 96000, 95, 3, 'Bridgestone Auto Centre', 320000, iso(addDays(today, 40))],
      ['KDD 275K', 'repair', 'Gearbox overhaul', 285000, 60, 11, 'Mercedes-Benz Kenya', 180000, iso(addDays(today, 25))],
      ['KCE 190P', 'service', 'Major service and brake pads', 74000, 45, 4, 'Scania Kenya Workshop', 230000, iso(addDays(today, -6))],
      ['KDF 604R', 'repair', 'Suspension rebuild and welding', 168000, 30, 14, 'Tata Motors Service', 405000, iso(addDays(today, -12))],
      ['KDB 337L', 'inspection', 'Annual NTSA inspection', 18500, 20, 1, 'NTSA Likoni Inspection Centre', 105000, iso(addDays(today, 60))],
      ['KDA 412M', 'tyres', 'Four retreaded tyres', 62000, 150, 2, 'Auto Tyre Services', null, null],
      ['KCE 190P', 'service', 'Oil and filter change', 21000, 20, 1, 'Scania Kenya Workshop', 235000, null],
    ];
    for (const [reg, type, description, cost, daysAgo, downtime, vendor, nextKm, nextDate] of maintenancePlan) {
      insertMaintenance.run(
        companyId,
        truckIds[reg],
        type,
        description,
        cost,
        iso(addDays(today, -daysAgo)),
        downtime,
        null,
        vendor,
        nextKm,
        nextDate
      );
      counts.maintenance += 1;
    }
  })();

  return counts;
}
