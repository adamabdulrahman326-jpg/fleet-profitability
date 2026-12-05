import { Router } from 'express';
import db from '../db.js';
import { requireAuth, requireExport } from '../auth.js';
import { periodRange, previousRange, isoDate, str, toCsv, csvEscape } from '../lib/http.js';
import {
  listTrips,
  summarizeTrips,
  monthlySeries,
  costBreakdown,
  truckPerformance,
  driverPerformance,
  routePerformance,
  fuelAnalytics,
  maintenanceOverview,
  emptyReturnAnalysis,
  receivables,
  fleetOverview,
  labelise,
  num,
} from '../lib/finance.js';
import { buildInsights } from '../lib/insights.js';

const router = Router();

const round = (v) => Math.round(num(v) * 100) / 100;

function maintenanceCost(companyId, from, to) {
  const where = ['company_id = ?'];
  const params = [companyId];
  if (from) {
    where.push('performed_on >= ?');
    params.push(from);
  }
  if (to) {
    where.push('performed_on <= ?');
    params.push(to);
  }
  const row = db.prepare(`SELECT COALESCE(SUM(cost), 0) AS cost, COALESCE(SUM(downtime_days), 0) AS downtime FROM maintenance WHERE ${where.join(' AND ')}`).get(...params);
  return { cost: round(row.cost), downtime: round(row.downtime) };
}

function resolvePeriod(req) {
  const mode = str(req.query.period) || 'monthly';
  const anchor = isoDate(req.query.anchor) || undefined;
  const range = periodRange(mode === 'weekly' ? 'weekly' : 'monthly', anchor);
  const from = isoDate(req.query.from) || range.from;
  const to = isoDate(req.query.to) || range.to;
  return { mode: mode === 'weekly' ? 'weekly' : 'monthly', from, to };
}

function companySummary(companyId, from, to) {
  const trips = listTrips(companyId, { from, to });
  const operating = summarizeTrips(trips);
  const maint = maintenanceCost(companyId, from, to);
  const netProfit = round(operating.profit - maint.cost);
  return {
    ...operating,
    maintenance_cost: maint.cost,
    downtime_days: maint.downtime,
    net_profit: netProfit,
    net_margin_pct: operating.revenue > 0 ? round((netProfit / operating.revenue) * 100) : 0,
    total_cost_all: round(operating.total_cost + maint.cost),
  };
}

function pctChange(current, previous) {
  if (!previous) return current > 0 ? 100 : 0;
  return round(((current - previous) / Math.abs(previous)) * 100);
}

function alerts(companyId) {
  const out = [];
  const maint = maintenanceOverview(companyId);
  for (const item of maint.upcoming) {
    if (item.due) {
      out.push({
        type: 'maintenance',
        severity: 'critical',
        title: `Service overdue: ${item.truck_reg}`,
        detail: `${labelise(item.maintenance_type)} was due on ${item.next_service_date}`,
        link: '/maintenance',
      });
    } else if (item.due_soon) {
      out.push({
        type: 'maintenance',
        severity: 'warning',
        title: `Service due in ${item.days_until} days: ${item.truck_reg}`,
        detail: `${labelise(item.maintenance_type)} scheduled for ${item.next_service_date}`,
        link: '/maintenance',
      });
    }
  }
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const licenses = db
    .prepare(`SELECT name, license_expiry FROM drivers WHERE company_id = ? AND license_expiry IS NOT NULL AND license_expiry <= ?`)
    .all(companyId, soon);
  for (const driver of licenses) {
    const expired = driver.license_expiry < today;
    out.push({
      type: 'compliance',
      severity: expired ? 'critical' : 'warning',
      title: `${expired ? 'Licence expired' : 'Licence expiring'}: ${driver.name}`,
      detail: `Driving licence ${expired ? 'expired on' : 'expires on'} ${driver.license_expiry}`,
      link: '/drivers',
    });
  }
  const fuel = fuelAnalytics(companyId, {});
  if (fuel.totals.anomaly_count > 0) {
    out.push({
      type: 'fuel',
      severity: 'warning',
      title: `${fuel.totals.anomaly_count} fuel anomalies detected`,
      detail: `Estimated excess fuel spend of KES ${fuel.totals.excess_cost.toLocaleString('en-KE')}`,
      link: '/fuel',
    });
  }
  return out.slice(0, 6);
}

router.get('/dashboard', requireAuth, (req, res) => {
  const { mode, from, to } = resolvePeriod(req);
  const companyId = req.user.companyId;
  const summary = companySummary(companyId, from, to);
  const prev = previousRange(from, to);
  const previous = companySummary(companyId, prev.from, prev.to);
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setUTCDate(1);
  sixMonthsAgo.setUTCMonth(sixMonthsAgo.getUTCMonth() - 5);
  const series = monthlySeries(companyId, sixMonthsAgo.toISOString().slice(0, 10), to);
  const breakdown = costBreakdown(companyId, from, to);
  const trips = listTrips(companyId, { from, to });
  const fleet = fleetOverview(companyId);
  const insights = buildInsights(companyId, { from, to });
  const recv = receivables(companyId);
  const empty = emptyReturnAnalysis(companyId, from, to);

  res.json({
    period: { mode, from, to },
    previous_period: prev,
    summary,
    deltas: {
      revenue: pctChange(summary.revenue, previous.revenue),
      cost: pctChange(summary.total_cost_all, previous.total_cost_all),
      net_profit: pctChange(summary.net_profit, previous.net_profit),
      margin: round(summary.net_margin_pct - previous.net_margin_pct),
      trips: pctChange(summary.trips, previous.trips),
      fuel: pctChange(summary.fuel_cost, previous.fuel_cost),
    },
    series,
    breakdown,
    fleet,
    insights: insights.insights.slice(0, 3),
    receivables: { total: recv.total, count: recv.count, overdue_30: recv.overdue_30, buckets: recv.buckets },
    empty_returns: { totals: empty.totals, opportunities: empty.opportunities.slice(0, 3) },
    alerts: alerts(companyId),
    top_loss_trips: [...trips].filter((t) => t.profit < 0).sort((a, b) => a.profit - b.profit).slice(0, 5),
    top_routes: routePerformance(companyId, from, to).slice(0, 5),
    recent_trips: trips.slice(0, 8),
  });
});

router.get('/analytics', requireAuth, (req, res) => {
  const { mode, from, to } = resolvePeriod(req);
  const companyId = req.user.companyId;
  const summary = companySummary(companyId, from, to);
  const prev = previousRange(from, to);
  const previous = companySummary(companyId, prev.from, prev.to);
  res.json({
    period: { mode, from, to },
    previous_period: prev,
    summary,
    previous,
    series: monthlySeries(companyId, from, to),
    breakdown: costBreakdown(companyId, from, to),
    trucks: truckPerformance(companyId, from, to),
    drivers: driverPerformance(companyId, from, to),
    routes: routePerformance(companyId, from, to),
    fuel: fuelAnalytics(companyId, { from, to }),
    maintenance: maintenanceOverview(companyId),
    empty_returns: emptyReturnAnalysis(companyId, from, to),
    receivables: receivables(companyId),
  });
});

router.get('/insights', requireAuth, (req, res) => {
  const { from, to } = resolvePeriod(req);
  const result = buildInsights(req.user.companyId, { from, to });
  res.json({ period: { from, to }, ...result });
});

router.get('/reports', requireAuth, (req, res) => {
  const { mode, from, to } = resolvePeriod(req);
  const companyId = req.user.companyId;
  const summary = companySummary(companyId, from, to);
  const prev = previousRange(from, to);
  const previous = companySummary(companyId, prev.from, prev.to);
  const trips = listTrips(companyId, { from, to });
  const fuel = fuelAnalytics(companyId, { from, to });
  const maint = maintenanceOverview(companyId);
  const empty = emptyReturnAnalysis(companyId, from, to);
  const insights = buildInsights(companyId, { from, to });
  const periodLabel =
    mode === 'weekly'
      ? `Week of ${from} to ${to}`
      : new Date(`${from}T00:00:00Z`).toLocaleDateString('en-KE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  res.json({
    period: { mode, from, to, label: periodLabel },
    summary,
    previous,
    comparison: {
      revenue: pctChange(summary.revenue, previous.revenue),
      cost: pctChange(summary.total_cost_all, previous.total_cost_all),
      net_profit: pctChange(summary.net_profit, previous.net_profit),
      trips: pctChange(summary.trips, previous.trips),
    },
    trips: trips.map((t) => ({
      trip_code: t.trip_code,
      truck_reg: t.truck_reg,
      driver_name: t.driver_name,
      route: `${t.origin} → ${t.destination}`,
      departure_date: t.departure_date,
      status: t.status,
      revenue: t.revenue,
      total_cost: t.total_cost,
      profit: t.profit,
      margin_pct: t.margin_pct,
      outstanding: t.outstanding,
      is_empty_return: t.is_empty_return,
    })),
    routes: routePerformance(companyId, from, to),
    trucks: truckPerformance(companyId, from, to),
    drivers: driverPerformance(companyId, from, to),
    fuel: fuel.totals,
    fuel_anomalies: fuel.anomalies.slice(0, 8),
    maintenance: maint.totals,
    empty_returns: empty.totals,
    receivables: receivables(companyId),
    insights: insights.insights,
    loss_drivers: insights.loss_drivers,
  });
});

router.get('/reports/export', requireExport, (req, res) => {
  // Company financials must not sit in a browser or intermediary cache.
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  const { mode, from, to } = resolvePeriod(req);
  const companyId = req.user.companyId;
  const summary = companySummary(companyId, from, to);
  const trips = listTrips(companyId, { from, to });
  const header = [
    'Trip', 'Truck', 'Driver', 'Origin', 'Destination', 'Departure', 'Status',
    'Revenue (KES)', 'Fuel (KES)', 'Allowances (KES)', 'Other (KES)', 'Total cost (KES)',
    'Profit (KES)', 'Margin %', 'Outstanding (KES)', 'Empty return',
  ];
  const rows = trips.map((t) => [
    t.trip_code,
    t.truck_reg,
    t.driver_name || '',
    t.origin,
    t.destination,
    t.departure_date,
    t.status,
    t.revenue,
    t.fuel_cost,
    t.allowance_cost,
    t.other_cost,
    t.total_cost,
    t.profit,
    t.margin_pct,
    t.outstanding,
    t.is_empty_return ? 'Yes' : 'No',
  ]);
  const summaryRows = [
    ['Period', `${from} to ${to} (${mode})`],
    ['Trips', summary.trips],
    ['Revenue (KES)', summary.revenue],
    ['Operating cost (KES)', summary.total_cost],
    ['Maintenance cost (KES)', summary.maintenance_cost],
    ['Net profit (KES)', summary.net_profit],
    ['Net margin %', summary.net_margin_pct],
    ['Outstanding (KES)', summary.outstanding],
  ];
  const csv = [
    'FleetIQ report',
    summaryRows.map((r) => r.map(csvEscape).join(',')).join('\n'),
    '',
    header.map(csvEscape).join(','),
    rows.map((r) => r.map(csvEscape).join(',')).join('\n'),
  ].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="fleetiq-${mode}-report-${from}-to-${to}.csv"`);
  res.send(csv);
});

export default router;
