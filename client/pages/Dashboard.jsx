import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import {
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  Icon,
  Loading,
  Money,
  PageHead,
  StatCard,
  StatusBadge,
} from '../components/ui.jsx';
import { BarList, ComboChart, Donut } from '../components/charts.jsx';
import { labelise, money, number, pct, shortDate } from '../format.js';
import PeriodBar, { currentMonth, periodQuery } from '../components/PeriodBar.jsx';

const COLORS = ['#4338ca', '#0ea5e9', '#f59e0b', '#10b981', '#f43f5e', '#8b5cf6', '#14b8a6'];

const SEVERITY_TONE = { critical: 'bad', warning: 'warn', positive: 'good', info: 'info' };

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [period, setPeriod] = useState('monthly');
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api
      .get(`/dashboard${periodQuery({ period, month })}`)
      .then((res) => {
        if (!alive) return;
        setData(res);
        setError('');
      })
      .catch((err) => alive && setError(err.message || 'Could not load the dashboard'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [period, month]);

  const summary = data?.summary || {};
  const deltas = data?.deltas || {};
  const fleet = data?.fleet || {};
  const empty = data?.empty_returns?.totals || {};
  const receivables = data?.receivables || {};

  const series = useMemo(
    () =>
      (data?.series || []).map((s) => ({
        month: s.month,
        revenue: s.revenue,
        cost: s.costs,
        profit: s.profit,
      })),
    [data]
  );

  const donutItems = useMemo(
    () =>
      (data?.breakdown || []).slice(0, 7).map((item, index) => ({
        label: item.label,
        value: item.amount,
        color: COLORS[index % COLORS.length],
      })),
    [data]
  );

  if (loading && !data) return <Loading label="Loading profit dashboard…" />;
  if (error) {
    return (
      <>
        <PageHead title="Profit dashboard" />
        <Alert tone="bad">{error}</Alert>
      </>
    );
  }

  const tripColumns = [
    {
      key: 'trip_code',
      header: 'Trip',
      render: (r) => (
        <div className="trip-cell">
          <span className="route mono">{r.trip_code}</span>
          <span className="meta">
            {r.origin} → {r.destination}
          </span>
        </div>
      ),
    },
    { key: 'truck_reg', header: 'Truck', render: (r) => r.truck_reg || '—' },
    { key: 'revenue', header: 'Revenue', align: 'right', render: (r) => money(r.revenue) },
    {
      key: 'profit',
      header: 'Profit / loss',
      align: 'right',
      render: (r) => <Money value={r.profit} className={r.profit >= 0 ? 'pos' : 'neg'} />,
    },
  ];

  const routeColumns = [
    { key: 'route', header: 'Route', render: (r) => <span className="strong">{r.route}</span> },
    { key: 'trips', header: 'Trips', align: 'right', render: (r) => number(r.trips) },
    { key: 'revenue', header: 'Revenue', align: 'right', render: (r) => money(r.revenue) },
    { key: 'profit', header: 'Profit', align: 'right', render: (r) => <Money value={r.profit} /> },
    { key: 'margin_pct', header: 'Margin', align: 'right', render: (r) => pct(r.margin_pct) },
  ];

  return (
    <>
      {user?.isDemo && (
        <div className="demo-banner">
          <Icon name="bulb" size={15} />
          <span>
            You are viewing a demonstration workspace. Every figure below comes from clearly labelled sample data,
            not your real operations.
          </span>
        </div>
      )}

      <PageHead
        title="Profit dashboard"
        subtitle={`${data?.period?.from ? shortDate(data.period.from) : ''} – ${
          data?.period?.to ? shortDate(data.period.to) : ''
        } · all amounts in KES`}
        actions={<PeriodBar period={period} setPeriod={setPeriod} month={month} setMonth={setMonth} />}
      />

      <div className="grid cols-4 mb-16">
        <StatCard
          label="Trip revenue"
          value={money(summary.revenue)}
          icon="route"
          delta={deltas.revenue}
          hint={`${number(summary.trips)} trips recorded`}
        />
        <StatCard
          label="Net profit"
          value={money(summary.net_profit)}
          icon="chart"
          tone={summary.net_profit >= 0 ? 'good' : 'bad'}
          delta={deltas.net_profit}
          hint={`${pct(summary.net_margin_pct)} net margin`}
        />
        <StatCard
          label="Total costs"
          value={money(summary.total_cost_all)}
          icon="wallet"
          delta={deltas.cost}
          deltaInverse
          hint={`Fuel ${money(summary.fuel_cost)}`}
        />
        <StatCard
          label="Outstanding payments"
          value={money(summary.outstanding)}
          icon="clock"
          hint={`${number(receivables.count)} unpaid trips`}
        />
      </div>

      <div className="grid side mb-16">
        <Card title="Revenue, cost and profit trend" subtitle="Last six months of operating performance">
          <ComboChart data={series} height={230} />
        </Card>
        <Card title="Where the money goes" subtitle="Cost mix for the selected period">
          <Donut
            items={donutItems}
            centerValue={money(summary.total_cost_all)}
            centerLabel="Total cost"
            size={158}
            thickness={19}
          />
        </Card>
      </div>

      <div className="grid cols-4 mb-16">
        <StatCard label="Fuel spend" value={money(summary.fuel_cost)} icon="fuel" delta={deltas.fuel} deltaInverse hint={`${pct(summary.cost_per_km ? 100 : 0)}`} />
        <StatCard
          label="Maintenance"
          value={money(summary.maintenance_cost)}
          icon="wrench"
          hint={`${number(summary.downtime_days, 1)} downtime days`}
        />
        <StatCard
          label="Empty return cost"
          value={money(summary.empty_cost)}
          icon="arrowRight"
          tone="bad"
          hint={`${number(summary.empty_trips)} empty trips`}
        />
        <StatCard
          label="Loss-making trips"
          value={number(summary.loss_trips)}
          icon="alert"
          tone="bad"
          hint={`${money(summary.loss_amount)} lost`}
        />
      </div>

      {(data?.alerts || []).length > 0 && (
        <Card title="Attention needed" subtitle="Signals detected from your current data" className="mb-16">
          <div style={{ display: 'grid', gap: 8 }}>
            {data.alerts.map((alert, index) => (
              <Alert key={`${alert.type}-${index}`} tone={SEVERITY_TONE[alert.severity] || 'info'}>
                <div>
                  <strong>{alert.title}</strong>
                  <div className="small">{alert.detail}</div>
                  {alert.link && (
                    <button type="button" className="btn ghost sm mt-8" onClick={() => navigate(alert.link)}>
                      Review <Icon name="arrowRight" size={13} />
                    </button>
                  )}
                </div>
              </Alert>
            ))}
          </div>
        </Card>
      )}

      <div className="grid cols-2 mb-16">
        <Card title="Biggest loss-making trips" subtitle="Fix pricing or cost control on these runs" flush>
          <DataTable
            columns={tripColumns}
            rows={data?.top_loss_trips || []}
            keyField="id"
            onRowClick={(row) => navigate(`/trips/${row.id}`)}
            empty={<EmptyState title="No loss-making trips" message="Every trip in this period is profitable." icon="check" />}
          />
        </Card>
        <Card title="Route profitability" subtitle="Average profit per route" flush>
          <DataTable
            columns={routeColumns}
            rows={(data?.top_routes || []).slice(0, 6)}
            keyField="route"
            empty={<EmptyState title="No routes yet" message="Record a trip to see route performance." />}
          />
        </Card>
      </div>

      <div className="grid side mb-16">
        <Card title="Recent trips" subtitle="Latest activity" flush>
          <DataTable
            columns={[
              ...tripColumns,
              {
                key: 'status',
                header: 'Status',
                render: (r) => <StatusBadge value={r.status} />,
              },
            ]}
            rows={(data?.recent_trips || []).slice(0, 6)}
            keyField="id"
            onRowClick={(row) => navigate(`/trips/${row.id}`)}
            empty={<EmptyState title="No trips yet" message="Add your first trip to start tracking profitability." icon="route" />}
          />
        </Card>

        <div style={{ display: 'grid', gap: 16 }}>
          <Card title="Fleet snapshot" subtitle={`${number(fleet.total)} trucks registered`}>
            <div className="row wrap" style={{ gap: 8, marginBottom: 12 }}>
              {Object.entries(fleet.by_status || {}).map(([status, count]) => (
                <Badge key={status} tone={status === 'available' ? 'good' : status === 'maintenance' ? 'warn' : 'muted'}>
                  {labelise(status)} · {count}
                </Badge>
              ))}
            </div>
            <BarList
              items={(fleet.utilisation || [])
                .slice()
                .sort((a, b) => b.revenue - a.revenue)
                .slice(0, 5)
                .map((t) => ({ label: t.reg_no, value: t.revenue }))}
              empty="No truck revenue yet."
            />
          </Card>

          <Card title="Empty returns" subtitle="Idle running is your silent loss">
            <dl className="kv">
              <dt>Empty trips</dt>
              <dd>
                {number(empty.empty_trips)} of {number(empty.total_trips)}
              </dd>
              <dt>Empty distance</dt>
              <dd>{number(empty.empty_km, 0)} km</dd>
              <dt>Cost of empty running</dt>
              <dd>{money(empty.empty_cost)}</dd>
              <dt>Lost revenue opportunity</dt>
              <dd className="neg">{money(empty.lost_revenue_opportunity)}</dd>
            </dl>
            <Button className="mt-12" onClick={() => navigate('/empty-returns')}>
              Analyse empty returns
            </Button>
          </Card>
        </div>
      </div>
    </>
  );
}
