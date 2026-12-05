import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { Alert, Badge, Button, Card, DataTable, EmptyState, Icon, Loading, PageHead, StatCard, StatusBadge } from '../components/ui.jsx';
import { money, number, pct, shortDate, today } from '../format.js';
import PeriodBar, { currentMonth, periodQuery } from '../components/PeriodBar.jsx';
import { useAuth } from '../App.jsx';

// Exporting is limited to owner, manager and accountant; viewers never see the control.
const EXPORT_ROLES = ['owner', 'manager', 'accountant'];

export default function Reports() {
  const { user } = useAuth();
  const canExport = EXPORT_ROLES.includes(user?.role);
  const [period, setPeriod] = useState('monthly');
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const query = period === 'weekly' ? `?period=weekly&anchor=${today()}` : periodQuery({ period, month });

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api
      .get(`/reports${query}`)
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
  }, [query]);

  const summary = data?.summary || {};
  const comparison = data?.comparison || {};
  const trips = data?.trips || [];
  const routes = data?.routes || [];
  const trucks = data?.trucks || [];
  const drivers = data?.drivers || [];
  const fuel = data?.fuel || {};
  const maintenance = data?.maintenance || {};
  const empty = data?.empty_returns || {};
  const receivables = data?.receivables || {};

  const tripColumns = [
    { key: 'trip_code', header: 'Trip' },
    { key: 'truck_reg', header: 'Truck' },
    { key: 'driver_name', header: 'Driver' },
    { key: 'route', header: 'Route' },
    { key: 'departure_date', header: 'Date', render: (r) => shortDate(r.departure_date) },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge value={r.status} /> },
    { key: 'revenue', header: 'Revenue', align: 'right', render: (r) => money(r.revenue) },
    { key: 'total_cost', header: 'Cost', align: 'right', render: (r) => money(r.total_cost) },
    { key: 'profit', header: 'Profit', align: 'right', render: (r) => <span className={r.profit < 0 ? 'neg' : ''}>{money(r.profit)}</span> },
    { key: 'margin_pct', header: 'Margin', align: 'right', render: (r) => pct(r.margin_pct) },
    { key: 'outstanding', header: 'Outstanding', align: 'right', render: (r) => money(r.outstanding) },
  ];

  const routeColumns = [
    { key: 'route', header: 'Route', render: (r) => r.route || `${r.origin} → ${r.destination}` },
    { key: 'trips', header: 'Trips', align: 'right' },
    { key: 'revenue', header: 'Revenue', align: 'right', render: (r) => money(r.revenue) },
    { key: 'cost', header: 'Cost', align: 'right', render: (r) => money(r.cost) },
    { key: 'profit', header: 'Profit', align: 'right', render: (r) => <span className={r.profit < 0 ? 'neg' : ''}>{money(r.profit)}</span> },
    { key: 'margin_pct', header: 'Margin', align: 'right', render: (r) => pct(r.margin_pct) },
  ];

  return (
    <>
      <PageHead
        title="Reports"
        subtitle={data?.period?.label ? `Financial and operational report · ${data.period.label}` : 'Weekly and monthly financial and operational reports.'}
        actions={
          <div className="row" style={{ gap: 8 }}>
            <PeriodBar period={period} setPeriod={setPeriod} month={month} setMonth={setMonth} />
            {canExport && (
              <a className="btn" href={`/api/reports/export${query}`} download>
                <Icon name="download" /> Export CSV
              </a>
            )}
          </div>
        }
      />

      {error && <Alert tone="bad">{error}</Alert>}
      {loading && !data ? (
        <Loading />
      ) : (
        <>
          <div className="grid cols-4">
            <StatCard label="Revenue" value={money(summary.revenue)} delta={comparison.revenue} hint="vs previous period" icon="wallet" />
            <StatCard label="Total cost" value={money(summary.total_cost_all)} delta={comparison.cost} deltaInverse hint="vs previous period" icon="fuel" />
            <StatCard
              label="Net profit"
              value={money(summary.net_profit)}
              delta={comparison.net_profit}
              hint={`${pct(summary.net_margin_pct)} net margin`}
              tone={summary.net_profit < 0 ? 'bad' : 'good'}
              icon="chart"
            />
            <StatCard label="Trips" value={number(summary.trips)} delta={comparison.trips} hint="vs previous period" icon="route" />
          </div>

          <div className="grid cols-2">
            <Card title="Financial summary" subtitle="Profit and loss for the reporting period.">
              <div className="kv">
                <div>
                  <span className="muted small">Trip revenue</span>
                  <div className="stat-value">{money(summary.revenue)}</div>
                </div>
                <div>
                  <span className="muted small">Fuel</span>
                  <div className="stat-value">{money(summary.fuel_cost)}</div>
                </div>
                <div>
                  <span className="muted small">Driver allowances</span>
                  <div className="stat-value">{money(summary.allowance_cost)}</div>
                </div>
                <div>
                  <span className="muted small">Other trip expenses</span>
                  <div className="stat-value">{money(summary.other_cost)}</div>
                </div>
                <div>
                  <span className="muted small">Maintenance</span>
                  <div className="stat-value">{money(summary.maintenance_cost)}</div>
                </div>
                <div>
                  <span className="muted small">Net profit</span>
                  <div className={summary.net_profit < 0 ? 'stat-value neg' : 'stat-value'}>{money(summary.net_profit)}</div>
                </div>
              </div>
            </Card>

            <Card title="Operational summary" subtitle="How the fleet performed.">
              <div className="kv">
                <div>
                  <span className="muted small">Loss-making trips</span>
                  <div className="stat-value neg">{number(summary.loss_trips)}</div>
                </div>
                <div>
                  <span className="muted small">Loss amount</span>
                  <div className="stat-value neg">{money(summary.loss_amount)}</div>
                </div>
                <div>
                  <span className="muted small">Empty return trips</span>
                  <div className="stat-value">{number(empty.empty_trips)}</div>
                </div>
                <div>
                  <span className="muted small">Empty running cost</span>
                  <div className="stat-value">{money(empty.empty_cost)}</div>
                </div>
                <div>
                  <span className="muted small">Fuel purchases</span>
                  <div className="stat-value">{money(fuel.cost)}</div>
                </div>
                <div>
                  <span className="muted small">Maintenance jobs</span>
                  <div className="stat-value">{number(maintenance.jobs)}</div>
                </div>
              </div>
            </Card>
          </div>

          <Card title="Route profitability" subtitle="Which corridors earn and which ones drain cash." flush>
            <DataTable columns={routeColumns} rows={routes} keyField="route" />
          </Card>

          <Card title="Trip register" subtitle="Every trip in the reporting period with its calculated profit." flush>
            <DataTable
              columns={tripColumns}
              rows={trips}
              keyField="trip_code"
              empty={<EmptyState title="No trips in this period" message="Choose another month, or record trips to build your report." icon="route" />}
            />
          </Card>

          <div className="grid cols-2">
            <Card title="Truck performance" subtitle="Profit by vehicle." flush>
              <DataTable
                columns={[
                  { key: 'reg_no', header: 'Truck' },
                  { key: 'trips', header: 'Trips', align: 'right' },
                  { key: 'revenue', header: 'Revenue', align: 'right', render: (r) => money(r.revenue) },
                  { key: 'profit', header: 'Profit', align: 'right', render: (r) => <span className={r.profit < 0 ? 'neg' : ''}>{money(r.profit)}</span> },
                  { key: 'margin_pct', header: 'Margin', align: 'right', render: (r) => pct(r.margin_pct) },
                ]}
                rows={trucks}
                keyField="truck_id"
              />
            </Card>
            <Card title="Driver performance" subtitle="Profit contribution by driver." flush>
              <DataTable
                columns={[
                  { key: 'name', header: 'Driver' },
                  { key: 'trips', header: 'Trips', align: 'right' },
                  { key: 'revenue', header: 'Revenue', align: 'right', render: (r) => money(r.revenue) },
                  { key: 'profit', header: 'Profit', align: 'right', render: (r) => <span className={r.profit < 0 ? 'neg' : ''}>{money(r.profit)}</span> },
                  { key: 'loss_trips', header: 'Loss trips', align: 'right' },
                ]}
                rows={drivers}
                keyField="driver_id"
              />
            </Card>
          </div>

          <Card title="Recommendations from this period" subtitle="Generated from the figures above.">
            {(data?.insights || []).length === 0 ? (
              <div className="muted small">No findings for this period.</div>
            ) : (
              <ul className="insight-list">
                {data.insights.slice(0, 6).map((item, i) => (
                  <li key={item.id || i} className="insight">
                    <div className="insight-head">
                      <Badge tone={item.severity === 'critical' || item.severity === 'high' ? 'bad' : 'info'}>{item.category}</Badge>
                      <strong>{item.title}</strong>
                      <span className="neg">{money(item.impact)}</span>
                    </div>
                    <p className="small muted">{item.action}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Outstanding payments" subtitle="Money owed to you for completed trips.">
            <div className="kv">
              <div>
                <span className="muted small">Total outstanding</span>
                <div className="stat-value">{money(receivables.total)}</div>
              </div>
              <div>
                <span className="muted small">Unpaid trips</span>
                <div className="stat-value">{number(receivables.count)}</div>
              </div>
              <div>
                <span className="muted small">Over 30 days</span>
                <div className="stat-value neg">{money(receivables.overdue_30)}</div>
              </div>
            </div>
            <Link className="small" to="/receivables">
              Open receivables →
            </Link>
          </Card>
        </>
      )}
    </>
  );
}
