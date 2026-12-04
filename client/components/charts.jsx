import React from 'react';
import { compact, money, monthLabel } from '../format.js';

/**
 * Grouped bar chart with an optional profit line, drawn as plain SVG so the
 * bundle stays small and the chart is crisp on any screen.
 */
export function ComboChart({ data = [], height = 210, showLine = true }) {
  if (!data.length) return <div className="muted small">No data for this period.</div>;

  const width = 640;
  const pad = { top: 14, right: 8, bottom: 26, left: 8 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const values = data.flatMap((d) => [Number(d.revenue || 0), Number(d.cost || 0), Number(d.profit || 0)]);
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = max - min || 1;

  const groupW = innerW / data.length;
  const barW = Math.min(20, groupW / 3.4);
  const y = (v) => pad.top + innerH - ((v - min) / span) * innerH;
  const zeroY = y(0);

  const linePoints = data
    .map((d, i) => `${pad.left + groupW * i + groupW / 2},${y(Number(d.profit || 0))}`)
    .join(' ');

  return (
    <div>
      <svg className="chart-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Monthly revenue, cost and profit">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <line key={t} className="grid-line" x1={pad.left} x2={width - pad.right} y1={pad.top + innerH * t} y2={pad.top + innerH * t} />
        ))}
        {data.map((d, i) => {
          const cx = pad.left + groupW * i + groupW / 2;
          const rev = Number(d.revenue || 0);
          const cost = Number(d.cost || 0);
          return (
            <g key={d.month || i}>
              <rect
                x={cx - barW - 2}
                y={Math.min(y(rev), zeroY)}
                width={barW}
                height={Math.max(1, Math.abs(zeroY - y(rev)))}
                rx="3"
                fill="#6366f1"
                opacity="0.92"
              />
              <rect
                x={cx + 2}
                y={Math.min(y(cost), zeroY)}
                width={barW}
                height={Math.max(1, Math.abs(zeroY - y(cost)))}
                rx="3"
                fill="#f43f5e"
                opacity="0.72"
              />
              <text className="axis-text" x={cx} y={height - 8} textAnchor="middle">
                {monthLabel(d.month)}
              </text>
            </g>
          );
        })}
        {showLine && (
          <>
            <polyline points={linePoints} fill="none" stroke="#0f9f6e" strokeWidth="2" strokeLinejoin="round" />
            {data.map((d, i) => (
              <circle
                key={`p-${d.month || i}`}
                cx={pad.left + groupW * i + groupW / 2}
                cy={y(Number(d.profit || 0))}
                r="2.6"
                fill="#0f9f6e"
              />
            ))}
          </>
        )}
        <line className="grid-line" x1={pad.left} x2={width - pad.right} y1={zeroY} y2={zeroY} stroke="#cbd5e1" />
      </svg>
      <div className="chart-legend mt-8">
        <span>
          <i style={{ background: '#6366f1' }} /> Revenue
        </span>
        <span>
          <i style={{ background: '#f43f5e' }} /> Costs
        </span>
        {showLine && (
          <span>
            <i style={{ background: '#0f9f6e' }} /> Profit
          </span>
        )}
      </div>
    </div>
  );
}

export function BarList({ items = [], valueKey = 'value', labelKey = 'label', tone = '', format = money, empty }) {
  const max = Math.max(...items.map((i) => Math.abs(Number(i[valueKey] || 0))), 1);
  if (!items.length) return <div className="muted small">{empty || 'No data for this period.'}</div>;
  return (
    <div className="bars">
      {items.map((item, index) => {
        const value = Number(item[valueKey] || 0);
        const width = Math.max(2, (Math.abs(value) / max) * 100);
        return (
          <div className="bar-row" key={item.id ?? `${labelKey}-${index}`}>
            <span title={item[labelKey]} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {item[labelKey]}
            </span>
            <div className="bar-track">
              <div className={`bar-fill ${item.tone || tone}`} style={{ width: `${width}%` }} />
            </div>
            <span className="bar-value">{format(value)}</span>
          </div>
        );
      })}
    </div>
  );
}

export function Donut({ items = [], size = 168, thickness = 20, centerLabel, centerValue }) {
  const total = items.reduce((sum, i) => sum + Math.abs(Number(i.value || 0)), 0);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="row" style={{ gap: 18, flexWrap: 'wrap' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Cost breakdown">
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#eef2f7" strokeWidth={thickness} />
          {total > 0 &&
            items.map((item) => {
              const value = Math.abs(Number(item.value || 0));
              const length = (value / total) * circumference;
              const dash = `${length} ${circumference - length}`;
              const el = (
                <circle
                  key={item.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={item.color}
                  strokeWidth={thickness}
                  strokeDasharray={dash}
                  strokeDashoffset={-offset}
                  strokeLinecap="butt"
                />
              );
              offset += length;
              return el;
            })}
        </g>
        {centerValue && (
          <>
            <text x="50%" y="47%" textAnchor="middle" fontSize="15" fontWeight="700" fill="#0d1526">
              {centerValue}
            </text>
            <text x="50%" y="60%" textAnchor="middle" fontSize="9.5" fill="#64748b">
              {centerLabel}
            </text>
          </>
        )}
      </svg>
      <div style={{ display: 'grid', gap: 7, fontSize: 12.5, flex: 1, minWidth: 150 }}>
        {items.map((item) => (
          <div key={item.label} className="row" style={{ gap: 8 }}>
            <i style={{ width: 9, height: 9, borderRadius: 3, background: item.color, display: 'inline-block' }} />
            <span className="grow">{item.label}</span>
            <span className="muted nowrap">{compact(item.value)}</span>
          </div>
        ))}
        {!items.length && <span className="muted small">No costs recorded.</span>}
      </div>
    </div>
  );
}
