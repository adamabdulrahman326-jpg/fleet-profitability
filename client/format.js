const KES = new Intl.NumberFormat('en-KE', {
  style: 'currency',
  currency: 'KES',
  maximumFractionDigits: 0,
});

const KES2 = new Intl.NumberFormat('en-KE', {
  style: 'currency',
  currency: 'KES',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function money(value, { cents = false, sign = false } = {}) {
  const n = Number(value || 0);
  const formatted = (cents ? KES2 : KES).format(Math.abs(n));
  if (n < 0) return `-${formatted}`;
  if (sign && n > 0) return `+${formatted}`;
  return formatted;
}

export function compact(value) {
  const n = Number(value || 0);
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}KES ${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2)}M`;
  if (abs >= 1_000) return `${sign}KES ${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}K`;
  return `${sign}KES ${abs.toFixed(0)}`;
}

export function number(value, digits = 0) {
  return new Intl.NumberFormat('en-KE', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Number(value || 0));
}

export function pct(value, digits = 1) {
  return `${Number(value || 0).toFixed(digits)}%`;
}

export function signedPct(value) {
  const n = Number(value || 0);
  return `${n > 0 ? '+' : ''}${n.toFixed(1)}%`;
}

export function dateLabel(value) {
  if (!value) return '—';
  const d = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function shortDate(value) {
  if (!value) return '—';
  const d = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });
}

export function monthLabel(value) {
  if (!value) return '—';
  const d = new Date(`${value}-01T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' });
}

export function today() {
  return new Date().toISOString().slice(0, 10);
}

export function labelise(value) {
  return String(value || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export const statusTone = {
  available: 'good',
  on_trip: 'info',
  maintenance: 'warn',
  inactive: 'muted',
  delivered: 'good',
  in_transit: 'info',
  planned: 'muted',
  cancelled: 'bad',
  active: 'good',
  suspended: 'warn',
  completed: 'good',
  in_progress: 'info',
  scheduled: 'muted',
  critical: 'bad',
  warning: 'warn',
  info: 'info',
  positive: 'good',
};

export function cx(...parts) {
  return parts.filter(Boolean).join(' ');
}

export function monthOptions(count = 6) {
  const out = [];
  const now = new Date();
  for (let i = 0; i < count; i += 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push({ value: d.toISOString().slice(0, 10), label: d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) });
  }
  return out;
}
