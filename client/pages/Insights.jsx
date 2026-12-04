import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { Alert, Badge, Card, EmptyState, Loading, PageHead, StatCard } from '../components/ui.jsx';
import { money, number, pct } from '../format.js';
import PeriodBar, { currentMonth, periodQuery } from '../components/PeriodBar.jsx';

const TONE = {
  critical: 'bad',
  high: 'bad',
  warning: 'warn',
  medium: 'warn',
  low: 'info',
  opportunity: 'info',
  good: 'good',
};

export default function Insights() {
  const [period, setPeriod] = useState('monthly');
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api
      .get(`/insights${periodQuery({ period, month })}`)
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

  const insights = data?.insights || [];
  const lossDrivers = data?.loss_drivers || [];
  const totals = data?.totals || {};

  return (
    <>
      <PageHead
        title="Profit insights"
        subtitle="The biggest sources of financial loss in your operation, with the action to take on each one."
        actions={<PeriodBar period={period} setPeriod={setPeriod} month={month} setMonth={setMonth} />}
      />

      {error && <Alert tone="bad">{error}</Alert>}
      {loading && !data ? (
        <Loading />
      ) : (
        <>
          <div className="grid cols-4">
            <StatCard label="Findings" value={number(insights.length)} hint="Generated from your own trip data" icon="bulb" />
            <StatCard label="Net profit" value={money(totals.net_profit ?? totals.profit)} hint="For the selected period" tone={(totals.net_profit ?? 0) < 0 ? 'bad' : 'good'} icon="chart" />
            <StatCard label="Loss-making trips" value={number(totals.loss_trips)} hint={money(totals.loss_amount)} tone="bad" icon="alert" />
            <StatCard label="Margin" value={pct(totals.margin_pct ?? totals.net_margin_pct)} hint="Net margin for the period" icon="target" />
          </div>

          {insights.length === 0 ? (
            <Card title="No findings yet">
              <EmptyState
                title="Record a few trips first"
                message="Insights are generated from your trips, fuel purchases, maintenance and receivables. Add records and they will appear here."
                icon="bulb"
              />
            </Card>
          ) : (
            <div className="grid cols-2">
              {insights.map((item, i) => (
                <Card
                  key={item.id || i}
                  title={item.title}
                  subtitle={item.category}
                  actions={<Badge tone={TONE[item.severity] || 'muted'}>{item.severity}</Badge>}
                >
                  <p className="small">{item.detail}</p>
                  {item.evidence && <p className="small muted">{item.evidence}</p>}
                  <div className="kv">
                    <div>
                      <span className="muted small">Financial impact</span>
                      <div className="stat-value">{money(item.impact)}</div>
                    </div>
                  </div>
                  {item.action && (
                    <Alert tone="info">
                      <strong>Do this:</strong> {item.action}
                    </Alert>
                  )}
                </Card>
              ))}
            </div>
          )}

          <Card
            title="Where profit is leaking"
            subtitle="Ranked contributors to lost profit in this period."
          >
            {lossDrivers.length === 0 ? (
              <div className="muted small">No loss drivers detected for this period.</div>
            ) : (
              <ul className="insight-list">
                {lossDrivers.map((d, i) => (
                  <li key={d.id || d.label || i} className="insight">
                    <div className="insight-head">
                      <strong>{d.label || d.title}</strong>
                      <span className="neg">{money(d.amount ?? d.impact)}</span>
                    </div>
                    {d.detail && <p className="small muted">{d.detail}</p>}
                    {d.link && (
                      <Link className="small" to={d.link}>
                        Review records →
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </>
  );
}
