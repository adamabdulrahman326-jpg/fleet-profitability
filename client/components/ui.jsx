import React, { useEffect } from 'react';
import { cx, labelise, statusTone, money } from '../format.js';

/* ---------------------------------- icons --------------------------------- */

const ICONS = {
  dashboard: 'M3 13h8V3H3v10zm10 8h8V11h-8v10zM3 21h8v-6H3v6zM13 3v6h8V3h-8z',
  truck: 'M1 3h15v13H1zM16 8h4l3 3v5h-7V8zM5.5 19a2 2 0 1 0 0-.01M18.5 19a2 2 0 1 0 0-.01',
  route: 'M6 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 7a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM9 16h6a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h3',
  fuel: 'M3 22V4a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v18M3 12h10M17 8l3 3v7a2 2 0 0 1-4 0v-4h-3',
  wrench: 'M14.7 6.3a4 4 0 1 0 5 5L21 12l-9 9-3-3 9-9-1.3 1.3zM6 21l-3-3 8-8',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  chart: 'M18 20V10M12 20V4M6 20v-6',
  bulb: 'M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z',
  report: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zM14 2v6h6M8 13h8M8 17h5',
  wallet: 'M21 12V7H5a2 2 0 0 1 0-4h14v4M3 5v14a2 2 0 0 0 2 2h16v-5M18 12a2 2 0 0 0 0 4h4v-4h-4z',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-2.82 1.17V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 7 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 2.6 15H2.5a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6V4.5a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1.82 1.51',
  plus: 'M12 5v14M5 12h14',
  close: 'M18 6 6 18M6 6l12 12',
  menu: 'M3 6h18M3 12h18M3 18h18',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  alert: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  check: 'M20 6 9 17l-5-5',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  arrowUp: 'M12 19V5M5 12l7-7 7 7',
  arrowDown: 'M12 5v14M19 12l-7 7-7-7',
  arrowRight: 'M5 12h14M12 5l7 7-7 7',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z',
  trash: 'M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6',
  eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  refresh: 'M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15',
  building: 'M3 21h18M5 21V7l7-4 7 4v14M9 9h1M14 9h1M9 13h1M14 13h1M9 17h1M14 17h1',
  target: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  scale: 'M12 3v18M5 7h14M7 7 4 14h6L7 7zM17 7l-3 7h6l-3-7z',
};

export function Icon({ name, size = 16, ...rest }) {
  const path = ICONS[name] || ICONS.dashboard;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <path d={path} />
    </svg>
  );
}

/* ---------------------------------- cards --------------------------------- */

export function Card({ title, subtitle, actions, children, className, flush = false, bodyClass }) {
  return (
    <section className={cx('card', className)}>
      {(title || actions) && (
        <header className="card-head">
          <div>
            {title && <div className="card-title">{title}</div>}
            {subtitle && <div className="card-sub">{subtitle}</div>}
          </div>
          {actions && <div className="spacer">{actions}</div>}
        </header>
      )}
      <div className={cx('card-body', flush && 'flush', bodyClass)}>{children}</div>
    </section>
  );
}

export function StatCard({ label, value, hint, delta, deltaInverse, tone, icon }) {
  const deltaClass = delta === undefined || delta === null ? null : Number(delta) >= 0 ? 'up' : 'down';
  return (
    <div className={cx('stat', tone)}>
      <div className="stat-label">
        {icon && <Icon name={icon} size={13} />}
        {label}
      </div>
      <div className="stat-value">{value}</div>
      {(hint || delta !== undefined) && (
        <div className="stat-foot">
          {delta !== undefined && delta !== null && (
            <span className={cx('delta', deltaClass, deltaInverse && 'inverse')}>
              {Number(delta) >= 0 ? '▲' : '▼'} {Math.abs(Number(delta)).toFixed(1)}%
            </span>
          )}
          {hint && <span className="stat-hint">{hint}</span>}
        </div>
      )}
    </div>
  );
}

export function Badge({ tone, children, className }) {
  return <span className={cx('badge', tone, className)}>{children}</span>;
}

export function StatusBadge({ value }) {
  return <Badge tone={statusTone[value] || 'muted'}>{labelise(value)}</Badge>;
}

/* --------------------------------- buttons -------------------------------- */

export function Button({ variant = 'default', size, children, className, ...rest }) {
  return (
    <button type="button" className={cx('btn', variant !== 'default' && variant, size && size, className)} {...rest}>
      {children}
    </button>
  );
}

/* --------------------------------- inputs --------------------------------- */

export function Field({ label, hint, error, children, span }) {
  return (
    <div className={cx('field', span === 2 && 'span-2')}>
      {label && <label>{label}</label>}
      {children}
      {hint && !error && <span className="hint">{hint}</span>}
      {error && <span className="error">{error}</span>}
    </div>
  );
}

export function Input({ error, ...rest }) {
  return <input className="input" aria-invalid={error ? 'true' : undefined} {...rest} />;
}

export function Select({ error, children, ...rest }) {
  return (
    <select className="select" aria-invalid={error ? 'true' : undefined} {...rest}>
      {children}
    </select>
  );
}

export function Textarea(props) {
  return <textarea className="textarea" {...props} />;
}

/* ---------------------------------- modal --------------------------------- */

export function Modal({ open, title, subtitle, onClose, children, footer, wide }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={cx('modal', wide && 'wide')} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <div>
            <h2>{title}</h2>
            {subtitle && <div className="card-sub">{subtitle}</div>}
          </div>
          <button type="button" className="icon-btn" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

/* --------------------------------- tables --------------------------------- */

export function DataTable({ columns, rows, empty, keyField = 'id', onRowClick }) {
  if (!rows || rows.length === 0) {
    return empty || <EmptyState title="Nothing here yet" message="Records will appear here once you add them." />;
  }
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key} className={cx(col.align === 'right' && 'num')} style={col.width ? { width: col.width } : undefined}>
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr
              key={row[keyField] ?? index}
              className={cx(onRowClick && 'row-link')}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              {columns.map((col) => (
                <td key={col.key} className={cx(col.align === 'right' && 'num', col.className)}>
                  {col.render ? col.render(row) : row[col.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function EmptyState({ title, message, action, icon = 'chart' }) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon name={icon} size={19} />
      </div>
      <div className="empty-title">{title}</div>
      {message && <p className="empty-msg">{message}</p>}
      {action}
    </div>
  );
}

export function Loading({ label = 'Loading data…' }) {
  return (
    <div className="loading">
      <div className="spinner" />
      <span className="small">{label}</span>
    </div>
  );
}

export function Alert({ tone = 'info', children }) {
  return <div className={cx('alert', tone)}>{children}</div>;
}

/* ------------------------------- page header ------------------------------ */

export function PageHead({ title, subtitle, actions, children }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <div className="sub">{subtitle}</div>}
      </div>
      {children}
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

export function Money({ value, className, sign, cents }) {
  return <span className={cx(className, Number(value) < 0 && 'neg')}>{money(value, { sign, cents })}</span>;
}
