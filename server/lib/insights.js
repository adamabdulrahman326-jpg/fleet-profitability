import {
  listTrips,
  summarizeTrips,
  fuelAnalytics,
  maintenanceOverview,
  emptyReturnAnalysis,
  receivables,
  truckPerformance,
  routePerformance,
  costBreakdown,
  num,
  labelise,
} from './finance.js';

const round = (v) => Math.round(num(v));

/**
 * Rule-based business intelligence over the company's real records.
 * Every insight carries the money impact, the evidence and one recommended action.
 */
export function buildInsights(companyId, filters = {}) {
  const trips = listTrips(companyId, filters);
  const totals = summarizeTrips(trips);
  const fuel = fuelAnalytics(companyId, filters);
  const maintenance = maintenanceOverview(companyId);
  const empty = emptyReturnAnalysis(companyId, filters.from, filters.to);
  const receivable = receivables(companyId);
  const trucks = truckPerformance(companyId, filters.from, filters.to);
  const routes = routePerformance(companyId, filters.from, filters.to);
  const breakdown = costBreakdown(companyId, filters.from, filters.to);
  const insights = [];

  const push = (insight) => insights.push({ ...insight, impact: round(insight.impact) });

  if (trips.length === 0) {
    return {
      generated_at: new Date().toISOString(),
      totals,
      insights: [
        {
          id: 'no-data',
          severity: 'info',
          category: 'data',
          title: 'No trip records in this period',
          detail: 'FleetIQ analyses real records only. Add trucks, drivers and trips, or load the labelled demo dataset to explore the platform.',
          impact: 0,
          action: 'Record your first trip under Trip Management.',
          evidence: [],
        },
      ],
      loss_drivers: [],
    };
  }

  /* 1. Loss-making trips */
  const lossTrips = trips.filter((t) => t.profit < 0);
  if (lossTrips.length) {
    const worst = [...lossTrips].sort((a, b) => a.profit - b.profit)[0];
    push({
      id: 'loss-trips',
      severity: totals.profit < 0 ? 'critical' : lossTrips.length / trips.length > 0.2 ? 'warning' : 'info',
      category: 'profitability',
      title: `${lossTrips.length} of ${trips.length} trips ran at a loss`,
      detail: `Loss-making trips destroyed KES ${Math.abs(round(totals.loss_amount)).toLocaleString('en-KE')} of margin. The worst is ${worst.trip_code} (${worst.origin} → ${worst.destination}) at KES ${Math.abs(round(worst.profit)).toLocaleString('en-KE')} loss.`,
      impact: Math.abs(totals.loss_amount),
      action: `Re-price or re-plan ${worst.origin} → ${worst.destination}; costs are KES ${round(worst.cost_per_km)}/km against revenue of KES ${round(worst.revenue_per_km)}/km.`,
      evidence: lossTrips.slice(0, 5).map((t) => ({
        label: t.trip_code,
        value: `KES ${round(t.profit).toLocaleString('en-KE')}`,
        meta: `${t.origin} → ${t.destination}`,
      })),
    });
  } else {
    push({
      id: 'loss-trips',
      severity: 'good',
      category: 'profitability',
      title: 'Every trip in this period was profitable',
      detail: `All ${trips.length} trips returned a positive margin, averaging KES ${round(totals.avg_profit_per_trip).toLocaleString('en-KE')} per trip.`,
      impact: 0,
      action: 'Protect margins by keeping fuel and maintenance cost per km flat as volume grows.',
      evidence: [],
    });
  }

  /* 2. Fuel anomalies */
  if (fuel.totals.anomaly_count > 0) {
    push({
      id: 'fuel-anomalies',
      severity: fuel.totals.excess_cost > fuel.totals.cost * 0.05 ? 'critical' : 'warning',
      category: 'fuel',
      title: `${fuel.totals.anomaly_count} unusual fuel transactions detected`,
      detail: `Flagged purchases point to roughly KES ${round(fuel.totals.excess_cost).toLocaleString('en-KE')} of excess fuel spend (${fuel.totals.litres.toLocaleString('en-KE')} L purchased at an average KES ${fuel.totals.avg_price}/L).`,
      impact: fuel.totals.excess_cost,
      action: 'Verify odometer readings and station receipts for the flagged fills, then set a fuel card limit per truck.',
      evidence: fuel.anomalies.slice(0, 5).map((a) => ({
        label: `${a.truck_reg} · ${a.purchased_on}`,
        value: `KES ${round(a.excess_cost).toLocaleString('en-KE')}`,
        meta: `${a.label}: ${a.detail}`,
      })),
    });
  }

  /* 3. Fuel efficiency gaps */
  const inefficient = trucks.filter((t) => t.km_per_litre > 0 && t.trips > 0).sort((a, b) => a.km_per_litre - b.km_per_litre);
  if (inefficient.length >= 2) {
    const worst = inefficient[0];
    const best = inefficient[inefficient.length - 1];
    if (best.km_per_litre > worst.km_per_litre * 1.2) {
      const gapLitres = worst.distance_km > 0 ? worst.distance_km / worst.km_per_litre - worst.distance_km / best.km_per_litre : 0;
      const avgPrice = fuel.totals.avg_price || 0;
      push({
        id: 'fuel-efficiency',
        severity: 'warning',
        category: 'fuel',
        title: `${worst.reg_no} burns far more fuel than the fleet best`,
        detail: `${worst.reg_no} achieves ${worst.km_per_litre} km/L while ${best.reg_no} achieves ${best.km_per_litre} km/L on comparable work.`,
        impact: gapLitres * avgPrice,
        action: `Inspect ${worst.reg_no} for injector, tyre pressure and driver behaviour issues; matching ${best.reg_no} would save about ${round(gapLitres)} L.`,
        evidence: inefficient.slice(0, 5).map((t) => ({
          label: t.reg_no,
          value: `${t.km_per_litre} km/L`,
          meta: `${round(t.fuel_litres)} L · ${round(t.distance_km)} km`,
        })),
      });
    }
  }

  /* 4. Empty returns */
  if (empty.totals.empty_trips > 0) {
    push({
      id: 'empty-returns',
      severity: empty.totals.empty_share_pct > 15 ? 'critical' : 'warning',
      category: 'utilisation',
      title: `${empty.totals.empty_trips} trucks returned empty (${empty.totals.empty_share_pct}% of trips)`,
      detail: `Empty legs burned KES ${empty.totals.empty_cost.toLocaleString('en-KE')} in direct cost and gave up an estimated KES ${empty.totals.lost_revenue_opportunity.toLocaleString('en-KE')} of revenue at KES ${empty.totals.loaded_revenue_per_km}/km.`,
      impact: empty.totals.net_impact,
      action: empty.opportunities[0]
        ? `Find backloads for ${empty.opportunities[0].route} — ${empty.opportunities[0].trips} empty runs covering ${empty.opportunities[0].distance_km} km.`
        : 'Match return legs with backloads before releasing a truck.',
      evidence: empty.opportunities.slice(0, 5).map((o) => ({
        label: o.route,
        value: `KES ${round(o.cost).toLocaleString('en-KE')}`,
        meta: `${o.trips} empty trips · ${o.distance_km} km`,
      })),
    });
  }

  /* 5. Maintenance concentration and overdue service */
  if (maintenance.upcoming.filter((u) => u.due).length) {
    const overdue = maintenance.upcoming.filter((u) => u.due);
    push({
      id: 'service-overdue',
      severity: 'critical',
      category: 'maintenance',
      title: `${overdue.length} vehicle service${overdue.length > 1 ? 's' : ''} overdue`,
      detail: `Overdue servicing drives breakdowns and downtime. Total recorded maintenance spend is KES ${maintenance.totals.cost.toLocaleString('en-KE')} across ${maintenance.totals.jobs} jobs with ${maintenance.totals.downtime_days} downtime days.`,
      impact: maintenance.totals.avg_cost,
      action: `Book ${overdue.slice(0, 3).map((o) => o.truck_reg).join(', ')} for service before their next dispatch.`,
      evidence: overdue.slice(0, 5).map((o) => ({
        label: o.truck_reg,
        value: `${Math.abs(o.days_until)} days overdue`,
        meta: `${labelise(o.maintenance_type)} due ${o.next_service_date}`,
      })),
    });
  }
  const maintTrucks = trucks.filter((t) => t.maintenance_cost > 0).sort((a, b) => b.maintenance_cost - a.maintenance_cost);
  if (maintTrucks.length >= 2) {
    const top = maintTrucks[0];
    const totalMaint = maintTrucks.reduce((s, t) => s + t.maintenance_cost, 0);
    const share = (top.maintenance_cost / totalMaint) * 100;
    if (share > 45) {
      push({
        id: 'maintenance-concentration',
        severity: 'warning',
        category: 'maintenance',
        title: `${top.reg_no} absorbs ${round(share)}% of maintenance spend`,
        detail: `KES ${top.maintenance_cost.toLocaleString('en-KE')} of KES ${round(totalMaint).toLocaleString('en-KE')} went to one truck, with ${top.downtime_days} downtime days.`,
        impact: top.maintenance_cost * 0.25,
        action: `Get a repair-or-replace assessment for ${top.reg_no} and compare its cost per km (KES ${top.cost_per_km}) with the fleet.`,
        evidence: maintTrucks.slice(0, 5).map((t) => ({
          label: t.reg_no,
          value: `KES ${round(t.maintenance_cost).toLocaleString('en-KE')}`,
          meta: `${t.maintenance_jobs} jobs · ${t.downtime_days} days down`,
        })),
      });
    }
  }

  /* 6. Receivables */
  if (receivable.total > 0) {
    const overdueShare = totals.revenue > 0 ? (receivable.overdue_30 / totals.revenue) * 100 : 0;
    push({
      id: 'receivables',
      severity: overdueShare > 25 ? 'critical' : 'warning',
      category: 'cashflow',
      title: `KES ${receivable.total.toLocaleString('en-KE')} still unpaid across ${receivable.count} trips`,
      detail: `KES ${receivable.overdue_30.toLocaleString('en-KE')} has been outstanding for more than 30 days, equal to ${round(overdueShare)}% of period revenue.`,
      impact: receivable.overdue_30,
      action: 'Chase the 30+ day invoices first and require a deposit for clients with repeated late payment.',
      evidence: receivable.items.slice(0, 5).map((r) => ({
        label: `${r.trip_code} · ${r.destination}`,
        value: `KES ${round(r.outstanding).toLocaleString('en-KE')}`,
        meta: `${r.days_outstanding} days outstanding`,
      })),
    });
  }

  /* 7. Truck utilisation */
  const idle = trucks.filter((t) => t.trips === 0);
  const lowUtil = trucks.filter((t) => t.trips > 0 && t.capacity_utilisation_pct < 70);
  if (idle.length) {
    push({
      id: 'idle-trucks',
      severity: 'warning',
      category: 'utilisation',
      title: `${idle.length} truck${idle.length > 1 ? 's' : ''} earned nothing in this period`,
      detail: `${idle.map((t) => t.reg_no).join(', ')} recorded no trips. Every idle truck still carries insurance, parking and depreciation.`,
      impact: idle.length * (totals.avg_profit_per_trip || 0),
      action: 'Assign idle trucks to your highest-margin route or hire them out on a short contract.',
      evidence: idle.slice(0, 5).map((t) => ({ label: t.reg_no, value: '0 trips', meta: t.status })),
    });
  }
  if (lowUtil.length) {
    const avg = round(lowUtil.reduce((s, t) => s + t.capacity_utilisation_pct, 0) / lowUtil.length);
    push({
      id: 'capacity-utilisation',
      severity: 'info',
      category: 'utilisation',
      title: `Average load factor of ${avg}% on ${lowUtil.length} trucks`,
      detail: `These trucks run below 70% of their carrying capacity, so you pay full trip cost for part of the load.`,
      impact: 0,
      action: 'Consolidate part-loads on the same corridor or renegotiate rates to reflect the tonnage actually carried.',
      evidence: lowUtil.slice(0, 5).map((t) => ({
        label: t.reg_no,
        value: `${t.capacity_utilisation_pct}% loaded`,
        meta: `${t.capacity_tons} t capacity`,
      })),
    });
  }

  /* 8. Cost concentration */
  const biggest = breakdown[0];
  if (biggest && totals.total_cost > 0 && biggest.share_pct > 45) {
    push({
      id: 'cost-concentration',
      severity: 'info',
      category: 'cost',
      title: `${biggest.label} is ${biggest.share_pct}% of all costs`,
      detail: `KES ${biggest.amount.toLocaleString('en-KE')} of KES ${totals.total_cost.toLocaleString('en-KE')} total cost sits in one category. Small efficiency gains here move profit fastest.`,
      impact: biggest.amount * 0.05,
      action: `Target a 5% reduction in ${biggest.label.toLowerCase()} — worth about KES ${round(biggest.amount * 0.05).toLocaleString('en-KE')} per period.`,
      evidence: breakdown.slice(0, 5).map((b) => ({
        label: b.label,
        value: `KES ${round(b.amount).toLocaleString('en-KE')}`,
        meta: `${b.share_pct}% of costs`,
      })),
    });
  }

  /* 9. Route concentration / weakest corridor */
  const losingRoutes = routes.filter((r) => r.profit < 0);
  if (losingRoutes.length) {
    const worstRoute = losingRoutes.sort((a, b) => a.profit - b.profit)[0];
    push({
      id: 'losing-routes',
      severity: 'warning',
      category: 'profitability',
      title: `${worstRoute.route} loses money on every trip`,
      detail: `${worstRoute.trips} trips earned KES ${worstRoute.revenue.toLocaleString('en-KE')} against KES ${worstRoute.cost.toLocaleString('en-KE')} of cost (${worstRoute.margin_pct}% margin).`,
      impact: Math.abs(worstRoute.profit),
      action: `Quote ${worstRoute.route} at no less than KES ${round(worstRoute.cost / Math.max(worstRoute.trips, 1) / 0.85).toLocaleString('en-KE')} per trip to hold an 15% margin.`,
      evidence: losingRoutes.slice(0, 5).map((r) => ({
        label: r.route,
        value: `KES ${round(r.profit).toLocaleString('en-KE')}`,
        meta: `${r.trips} trips · ${r.margin_pct}% margin`,
      })),
    });
  }

  /* 10. Driver allowance outliers */
  const allowanceShare = totals.revenue > 0 ? (totals.allowance_cost / totals.revenue) * 100 : 0;
  if (allowanceShare > 8) {
    push({
      id: 'allowances',
      severity: 'info',
      category: 'cost',
      title: `Driver allowances are ${round(allowanceShare)}% of revenue`,
      detail: `KES ${totals.allowance_cost.toLocaleString('en-KE')} of allowances were paid in this period. Industry practice keeps this under 8%.`,
      impact: totals.allowance_cost - totals.revenue * 0.08,
      action: 'Move to a fixed per-diem rate per route and require a signed trip sheet before paying advances.',
      evidence: [],
    });
  }

  const severityOrder = { critical: 0, warning: 1, info: 2, good: 3 };
  const sorted = insights.sort(
    (a, b) => severityOrder[a.severity] - severityOrder[b.severity] || b.impact - a.impact
  );

  const lossDrivers = [
    ...breakdown.map((b) => ({ label: b.label, amount: b.amount, kind: 'cost' })),
    { label: 'Empty return legs', amount: empty.totals.net_impact, kind: 'loss' },
    { label: 'Loss-making trips', amount: Math.abs(totals.loss_amount), kind: 'loss' },
    { label: 'Fuel anomalies', amount: fuel.totals.excess_cost, kind: 'loss' },
  ]
    .filter((d) => d.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 8);

  return {
    generated_at: new Date().toISOString(),
    period: { from: filters.from || null, to: filters.to || null },
    totals,
    insights: sorted,
    loss_drivers: lossDrivers,
    addressable: round(
      sorted.filter((i) => ['critical', 'warning'].includes(i.severity)).reduce((s, i) => s + i.impact, 0)
    ),
  };
}
