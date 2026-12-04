import React from 'react';

export function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function periodQuery({ period = 'monthly', month = currentMonth() } = {}) {
  const params = new URLSearchParams({ period, anchor: `${month}-01` });
  return `?${params.toString()}`;
}

export default function PeriodBar({ period, setPeriod, month, setMonth }) {
  return (
    <div className="row" style={{ gap: 8 }}>
      <div className="pill-tabs" role="group" aria-label="Report period">
        <button type="button" className={period === 'monthly' ? 'active' : ''} onClick={() => setPeriod('monthly')}>
          Monthly
        </button>
        <button type="button" className={period === 'weekly' ? 'active' : ''} onClick={() => setPeriod('weekly')}>
          Weekly
        </button>
      </div>
      <input
        className="input"
        type="month"
        aria-label="Reporting month"
        value={month}
        onChange={(e) => e.target.value && setMonth(e.target.value)}
        style={{ width: 152 }}
      />
    </div>
  );
}
