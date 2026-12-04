import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { Alert, Badge, Card, DataTable, EmptyState, Loading, PageHead, StatCard } from '../components/ui.jsx';
import { money, number, pct, shortDate } from '../format.js';
import PeriodBar, { currentMonth, periodQuery } from '../components/PeriodBar.jsx';

export default function EmptyReturns() {
  const [period, setPeriod] = useState('monthly');
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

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

  const block = data?.empty_returns || {};
  const totals = block.totals || {};
  const trips = block.trips || block.worst_trips || [];
  const opportunities = block.opportunities || [];

  const columns = [
    {
      key: 'trip_code',
      header: 'Trip',
      render: (r) => <Link to={`/trips/${r.id}`}>{r.trip_code}</Link>,
    },
    { key: 'route', header: 'Route', render: (r) => `${r.origin} → ${r.destination}` },
    { key: 'departure_date', header: 'Date', render: (r) => shortDate(r.departure_date) },
    { key: 'distance_km', header: 'Distance', align: 'right', render: (r) => `${number(r.distance_km)} km` },
    { key: 'total_cost', header: 'Cost incurred', align: 'right', render: (r) => money(r.total_cost) },
    { key: 'revenue', header: 'Revenue earned', align: 'right', render: (r) => money(r.revenue) },
    {
      key: 'empty_return_reason',
      header: 'Reason',
      render: (r) => r.empty_return_reason || <span className="muted">Not recorded</span>,
    },
  ];

  return (
    <>
      <PageHead
        title="Empty return trips"
        subtitle="Trucks driving back without cargo still burn fuel and pay allowances. This is what that costs you."
        actions={<PeriodBar period={period} setPeriod={setPeriod} month={month} setMonth={setMonth} />}
      />

      {error && <Alert tone="bad">{error}</Alert>}

      {loading && !data ? (
        <Loading />
      ) : (
        <>
          <div className="grid cols-4">
            <StatCard
              label="Empty return trips"
              value={number(totals.empty_trips)}
              hint={`${pct(totals.empty_share_pct)} of ${number(totals.total_trips)} trips`}
              icon="route"
              tone="warn"
            />
            <StatCard
              label="Empty kilometres"
              value={`${number(totals.empty_km)} km`}
              hint="Distance covered with no revenue"
              icon="truck"
            />
            <StatCard
              label="Cost of empty running"
              value={money(totals.empty_cost)}
              hint="Fuel, allowances and expenses on empty legs"
              icon="fuel"
              tone="bad"
            />
            <StatCard
              label="Lost revenue opportunity"
              value={money(totals.lost_revenue_opportunity)}
              hint={`At ${money(totals.loaded_revenue_per_km)} per loaded km`}
              icon="wallet"
            />
          </div>

          <Card
            title="What empty running does to your margin"
            subtitle="Every empty leg is a trip that consumed money and returned nothing."
          >
            <div className="kv">
              <div>
                <span className="muted small">Net impact on profit</span>
                <div className="stat-value neg">{money(totals.net_impact)}</div>
              </div>
              <div>
                <span className="muted small">Empty share of all trips</span>
                <div className="stat-value">{pct(totals.empty_share_pct)}</div>
              </div>
              <div>
                <span className="muted small">Average cost per empty trip</span>
                <div className="stat-value">
                  {money(totals.empty_trips ? totals.empty_cost / totals.empty_trips : 0)}
                </div>
              </div>
            </div>
          </Card>

          <Card
            title="Opportunities to improve utilisation"
            subtitle="Concrete ways to turn empty return legs into revenue."
          >
            {opportunities.length === 0 ? (
              <EmptyState
                icon="check"
                title="No empty return exposure in this period"
                message="Either no truck returned empty, or the trips have not been flagged yet."
              />
            ) : (
              <ul className="insight-list">
                {opportunities.map((op, i) => (
                  <li key={op.id || i} className="insight">
                    <div className="insight-head">
                      <Badge tone={op.severity === 'high' ? 'bad' : 'info'}>{op.category || 'Opportunity'}</Badge>
                      <strong>{op.title}</strong>
                    </div>
                    {op.detail && <p className="small muted">{op.detail}</p>}
                    {op.impact !== undefined && (
                      <div className="small">
                        Recoverable value: <strong>{money(op.impact)}</strong>
                      </div>
                    )}
                    {op.action && <div className="small muted">Action: {op.action}</div>}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card
            title="Empty return trips in this period"
            subtitle="Flag any trip as an empty return from its trip page to keep this analysis accurate."
            flush
          >
            <DataTable columns={columns} rows={trips} empty={<EmptyState title="No empty returns recorded" message="Flag a trip as an empty return to track it here." icon="route" />} />
          </Card>
        </>
      )}
    </>
  );
}
