import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import {
  Alert,
  Button,
  Card,
  DataTable,
  EmptyState,
  Field,
  Input,
  Loading,
  Modal,
  PageHead,
  Select,
  StatCard,
} from '../components/ui.jsx';
import { money, number, shortDate, today } from '../format.js';

const METHODS = ['mpesa', 'bank_transfer', 'cash', 'cheque'];

function daysSince(dateStr) {
  if (!dateStr) return 0;
  const then = new Date(`${dateStr}T00:00:00Z`).getTime();
  return Math.max(0, Math.round((Date.now() - then) / 86400000));
}

export default function Receivables() {
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [target, setTarget] = useState(null);
  const [form, setForm] = useState({ amount: '', received_on: today(), method: 'mpesa', reference: '', note: '' });
  const [saving, setSaving] = useState(false);

  const load = () =>
    api
      .get('/trips')
      .then((d) => {
        setTrips(d.trips || []);
        setError('');
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));

  useEffect(() => {
    load();
  }, []);

  const outstanding = useMemo(
    () => trips.filter((t) => Number(t.outstanding) > 0 && t.status !== 'cancelled'),
    [trips]
  );

  const totals = useMemo(() => {
    const total = outstanding.reduce((s, t) => s + Number(t.outstanding || 0), 0);
    const overdue = outstanding.filter((t) => daysSince(t.departure_date) > 30).reduce((s, t) => s + Number(t.outstanding || 0), 0);
    const notStarted = outstanding.filter((t) => daysSince(t.departure_date) <= 30).reduce((s, t) => s + Number(t.outstanding || 0), 0);
    return { total, overdue, notStarted, count: outstanding.length };
  }, [outstanding]);

  const openPayment = (trip) => {
    setTarget(trip);
    setForm({ amount: String(trip.outstanding || ''), received_on: today(), method: 'mpesa', reference: '', note: '' });
    setNotice('');
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!target) return;
    setSaving(true);
    try {
      await api.post(`/trips/${target.id}/payments`, {
        amount: Number(form.amount),
        received_on: form.received_on,
        method: form.method,
        reference: form.reference || null,
        note: form.note || null,
      });
      setTarget(null);
      setNotice(`Payment recorded against ${target.trip_code}.`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    {
      key: 'trip_code',
      header: 'Trip',
      render: (r) => <Link to={`/trips/${r.id}`}>{r.trip_code}</Link>,
    },
    { key: 'truck_reg', header: 'Truck' },
    { key: 'driver_name', header: 'Driver' },
    { key: 'route', header: 'Route', render: (r) => `${r.origin} → ${r.destination}` },
    { key: 'departure_date', header: 'Date', render: (r) => shortDate(r.departure_date) },
    { key: 'revenue', header: 'Revenue', align: 'right', render: (r) => money(r.revenue) },
    { key: 'paid_amount', header: 'Paid', align: 'right', render: (r) => money(r.paid_amount) },
    { key: 'outstanding', header: 'Outstanding', align: 'right', render: (r) => <strong className="neg">{money(r.outstanding)}</strong> },
    {
      key: 'age',
      header: 'Age',
      align: 'right',
      render: (r) => {
        const days = daysSince(r.departure_date);
        return <span className={days > 30 ? 'neg' : ''}>{days} d</span>;
      },
    },
    {
      key: 'action',
      header: '',
      align: 'right',
      render: (r) => (
        <Button size="sm" onClick={() => openPayment(r)}>
          Record payment
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHead
        title="Receivables"
        subtitle="Outstanding payments per trip, with ageing so you know what to chase first."
      />

      {error && <Alert tone="bad">{error}</Alert>}
      {notice && <Alert tone="good">{notice}</Alert>}

      {loading ? (
        <Loading />
      ) : (
        <>
          <div className="grid cols-4">
            <StatCard label="Total outstanding" value={money(totals.total)} hint={`${number(totals.count)} unpaid trips`} icon="wallet" tone="warn" />
            <StatCard label="Within 30 days" value={money(totals.notStarted)} hint="Recently completed" icon="clock" />
            <StatCard label="Over 30 days" value={money(totals.overdue)} hint="Chase these first" icon="alert" tone="bad" />
            <StatCard
              label="Average balance"
              value={money(totals.count ? totals.total / totals.count : 0)}
              hint="Per unpaid trip"
              icon="scale"
            />
          </div>

          <Card
            title="Unpaid trips"
            subtitle="Record a payment here and the trip's profit, dashboard and reports update immediately."
            flush
          >
            <DataTable
              columns={columns}
              rows={outstanding}
              keyField="id"
              empty={<EmptyState icon="check" title="Everything is paid up" message="No trip currently has an outstanding balance." />}
            />
          </Card>
        </>
      )}

      <Modal
        open={!!target}
        title={target ? `Record payment · ${target.trip_code}` : 'Record payment'}
        subtitle={target ? `Outstanding balance ${money(target.outstanding)}` : undefined}
        onClose={() => setTarget(null)}
        footer={
          <>
            <Button onClick={() => setTarget(null)}>Cancel</Button>
            <Button variant="primary" onClick={submit} disabled={saving}>
              {saving ? 'Saving…' : 'Save payment'}
            </Button>
          </>
        }
      >
        <form className="form-grid" onSubmit={submit}>
          <Field label="Amount received (KES)">
            <Input
              type="number"
              min="0"
              step="0.01"
              required
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
            />
          </Field>
          <Field label="Received on">
            <Input type="date" required value={form.received_on} onChange={(e) => setForm({ ...form, received_on: e.target.value })} />
          </Field>
          <Field label="Method">
            <Select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {m.replace('_', ' ')}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Reference" hint="M-Pesa code, cheque or transfer reference">
            <Input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
          </Field>
          <Field label="Note" span={2}>
            <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </Field>
        </form>
      </Modal>
    </>
  );
}
