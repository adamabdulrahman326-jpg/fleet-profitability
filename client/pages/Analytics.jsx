import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Alert, Card, DataTable, Loading, PageHead, StatCard } from '../components/ui.jsx';
import { BarList, ComboChart, Donut } from '../components/charts.jsx';
import { money, number, pct } from '../format.js';
import PeriodBar, { currentMonth, periodQuery } from '../components/PeriodBar.jsx';

const COLORS = ['#4338ca', '#0ea5e9', '#f59e0b', '#e11d48', '#059669', '#7c3aed'];

export default function Analytics() {
  const [period, setPeriod] = useState('monthly');
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('trucks');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api
      .get(`/analytics${periodQuery({ period, month })}`)
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError('');
      })
      .catch((e) => {
        if (alive) setError(e.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [period, month]);

  const summary = data?.summary || {};
  const series = data?.series || [];
  const breakdown = data?.breakdown || [];
  const routes = data?.top_routes || [];
  const trucks = data?.trucks || [];
  const drivers = data?.drivers || [];

  const truckColumns = [
    { key: 'reg_no', header: 'Truck' },
    { key: 'trips', header: 'Trips', align: 'right' },
    { key: 'revenue', header: 'Revenue', align: 'right', render: (r) => money(r.revenue) },
    { key: 'total_cost', header: 'Total cost', align: 'right', render: (r) => money(r.total_cost) },
    { key: 'maintenance_cost', header: 'Maintenance', align: 'right', render: (r) => money(r.maintenance_cost) },
    {
      key: 'profit',
      header: 'Profit',
      align: 'right',
      render: (r) => <span className={r.profit < 0 ? 'neg' : ''}>{money(r.profit)}</span>,
    },
    { key: 'margin_pct', header: 'Margin', align: 'right', render: (r) => pct(r.margin_pct) },
    { key: 'km_per_litre', header: 'km/l', align: 'right', render: (r) => number(r.km_per_litre) },
    { key: 'cost_per_km', header: 'Cost/km', align: 'right', render: (r) => money(r.cost_per_km) },
    { key: 'utilisation', header: 'Capacity use', align: 'right', render: (r) => pct(r.capacity_utilisation_pct) },
    { key: 'downtime_days', header: 'Downtime', align: 'right', render: (r) => `${number(r.downtime_days)} d` },
  ];

  const driverColumns = [
    { key: 'name', header: 'Driver' },
    { key: 'trips', header: 'Trips', align: 'right' },
    { key: 'revenue', header: 'Revenue', align: 'right', render: (r) => money(r.revenue) },
    { key: 'allowances', header: 'Allowances', align: 'right', render: (r) => money(r.allowances) },
    { key: 'profit', header: 'Profit contribution', align: 'right', render: (r) => <span className={r.profit < 0 ? 'neg' : ''}>{money(r.profit)}</span> },
    { key: 'km_per_litre', header: 'km/l', align: 'right', render: (r) => number(r.km_per_litre) },
    { key: 'loss_trips', header: 'Loss trips', align: 'right' },
    { key: 'empty_trips', header: 'Empty returns', align: 'right' },
  ];

  const routeColumns = [
    { key: 'route', header: 'Route', render: (r) => r.route || `${r.origin} → ${r.destination}` },
    { key: 'trips', header: 'Trips', align: 'right' },
    { key: 'revenue', header: 'Revenue', align: 'right', render: (r) => money(r.revenue) },
    { key: 'cost', header: 'Cost', align: 'right', render: (r) => money(r.cost) },
    { key: 'profit', header: 'Profit', align: 'right', render: (r) => <span className={r.profit < 0 ? 'neg' : ''}>{money(r.profit)}</span> },
    { key: 'margin_pct', header: 'Margin', align: 'right', render: (r) => pct(r.margin_pct) },
    { key: 'avg_profit', header: 'Avg profit', align: 'right', render: (r) => money(r.avg_profit) },
    { key: 'empty_trips', header: 'Empty', align: 'right' },
  ];

  return (
    <>
      <PageHead
        title="Financial analytics"
        subtitle="Revenue, cost and profit performance across the fleet, drivers and routes."
        actions={<PeriodBar period={period} setPeriod={setPeriod} month={month} setMonth={setMonth} />}
      />

      {error && <Alert tone="bad">{error}</Alert>}
      {loading && !data ? (
        <Loading />
      ) : (
        <>
          <div className="grid cols-4">
            <StatCard label="Revenue" value={money(summary.revenue)} hint={`${number(summary.trips)} trips`} icon="wallet" />
            <StatCard label="Total expenses" value={money(summary.total_cost_all)} hint="Trips plus maintenance" icon="fuel" />
            <StatCard
              label="Net profit"
              value={money(summary.net_profit)}
              hint={`${pct(summary.net_margin_pct)} net margin`}
              tone={summary.net_profit < 0 ? 'bad' : 'good'}
              icon="chart"
            />
            <StatCard label="Cost per km" value={money(summary.cost_per_km)} hint={`Revenue/km ${money(summary.revenue_per_km)}`} icon="truck" />
          </div>

          <div className="grid cols-2">
            <Card title="Revenue, cost and profit trend" subtitle="Monthly performance across the last months of activity.">
              <ComboChart data={series} height={240} />
            </Card>
            <Card title="Where the money goes" subtitle="Share of total spend by category.">
              <Donut
                items={breakdown.map((b, i) => ({ label: b.label, value: b.amount, color: COLORS[i % COLORS.length] }))}
                centerLabel="Total cost"
                centerValue={money(summary.total_cost_all)}
              />
              <BarList items={breakdown.map((b) => ({ id: b.key, label: b.label, value: b.amount }))} valueKey="value" />
            </Card>
          </div>

          <Card title="Most profitable routes" subtitle="Ranked by profit contribution in this period.">
            <BarList
              items={routes.slice(0, 8).map((r, i) => ({
                id: r.route || i,
                label: r.route || `${r.origin} → ${r.destination}`,
                value: r.profit,
                tone: r.profit < 0 ? 'bad' : '',
              }))}
            />
          </Card>

          <div className="pill-tabs" role="tablist" aria-label="Performance tables">
            <button type="button" className={tab === 'trucks' ? 'active' : ''} onClick={() => setTab('trucks')}>
              Trucks
            </button>
            <button type="button" className={tab === 'drivers' ? 'active' : ''} onClick={() => setTab('drivers')}>
              Drivers
            </button>
            <button type="button" className={tab === 'routes' ? 'active' : ''} onClick={() => setTab('routes')}>
              Routes
            </button>
          </div>

          <Card
            title={tab === 'trucks' ? 'Truck profitability' : tab === 'drivers' ? 'Driver performance' : 'Route performance'}
            subtitle="Every figure is calculated from your recorded trips, fuel, allowances and maintenance."
            flush
          >
            {tab === 'trucks' && <DataTable columns={truckColumns} rows={trucks} keyField="truck_id" />}
            {tab === 'drivers' && <DataTable columns={driverColumns} rows={drivers} keyField="driver_id" />}
            {tab === 'routes' && <DataTable columns={routeColumns} rows={routes} keyField="route" />}
          </Card>
        </>
      )}
    </>
  );
}
