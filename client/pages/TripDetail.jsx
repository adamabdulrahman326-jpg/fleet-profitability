import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import {
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  Field,
  Icon,
  Input,
  Loading,
  Modal,
  Money,
  PageHead,
  Select,
  StatusBadge,
  Textarea,
} from '../components/ui.jsx';
import { labelise, money, number, pct, shortDate, today } from '../format.js';

const EXPENSE_CATEGORIES = [
  'fuel',
  'driver_allowance',
  'maintenance',
  'tolls',
  'police_checks',
  'loading_offloading',
  'insurance',
  'licensing',
  'parking',
  'weighbridge',
  'communication',
  'other',
];

const PAYMENT_METHODS = ['mpesa', 'bank_transfer', 'cash', 'cheque', 'other'];

const EXPENSE_BLANK = { category: 'tolls', amount: '', note: '', spent_on: today() };
const PAYMENT_BLANK = { amount: '', received_on: today(), method: 'mpesa', reference: '', note: '' };

import { useAuth } from '../App.jsx';

// Exporting is limited to owner, manager and accountant; viewers never see the control.
const EXPORT_ROLES = ['owner', 'manager', 'accountant'];

export default function TripDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canExport = EXPORT_ROLES.includes(user?.role);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [expenseOpen, setExpenseOpen] = useState(false);
  const [expenseForm, setExpenseForm] = useState(EXPENSE_BLANK);
  const [expenseError, setExpenseError] = useState('');
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentForm, setPaymentForm] = useState(PAYMENT_BLANK);
  const [paymentError, setPaymentError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await api.get(`/trips/${id}`);
      setData(res);
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load this trip');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [id]);

  if (loading) return <Loading label="Loading trip…" />;

  if (error) {
    return (
      <>
        <PageHead title="Trip" />
        <Alert tone="bad">{error}</Alert>
        <Button className="mt-12" onClick={() => navigate('/trips')}>
          Back to trips
        </Button>
      </>
    );
  }

  const trip = data?.trip || {};
  const expenses = data?.expenses || [];
  const payments = data?.payments || [];
  const allowances = data?.allowances || [];
  const fuel = data?.fuel || [];

  const revenue = Number(trip.revenue || 0);
  const totalCost = Number(trip.total_cost || 0);
  const profit = trip.profit !== undefined ? Number(trip.profit) : revenue - totalCost;
  const paid = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const balance = revenue - paid;

  async function addExpense(e) {
    e.preventDefault();
    setExpenseError('');
    if (!expenseForm.amount || Number(expenseForm.amount) <= 0) {
      setExpenseError('Enter an amount greater than zero.');
      return;
    }
    setBusy(true);
    try {
      await api.post(`/trips/${id}/expenses`, {
        category: expenseForm.category,
        amount: Number(expenseForm.amount),
        note: expenseForm.note.trim(),
        spent_on: expenseForm.spent_on || today(),
      });
      setExpenseOpen(false);
      setExpenseForm(EXPENSE_BLANK);
      setNotice('Expense added — trip profit recalculated.');
      await load();
    } catch (err) {
      setExpenseError(err.message || 'Could not add the expense');
    } finally {
      setBusy(false);
    }
  }

  async function addPayment(e) {
    e.preventDefault();
    setPaymentError('');
    if (!paymentForm.amount || Number(paymentForm.amount) <= 0) {
      setPaymentError('Enter an amount greater than zero.');
      return;
    }
    setBusy(true);
    try {
      await api.post(`/trips/${id}/payments`, {
        amount: Number(paymentForm.amount),
        received_on: paymentForm.received_on || today(),
        method: paymentForm.method,
        reference: paymentForm.reference.trim(),
        note: paymentForm.note.trim(),
      });
      setPaymentOpen(false);
      setPaymentForm(PAYMENT_BLANK);
      setNotice('Payment recorded against this trip.');
      await load();
    } catch (err) {
      setPaymentError(err.message || 'Could not record the payment');
    } finally {
      setBusy(false);
    }
  }

  async function deleteExpense(row) {
    if (!window.confirm('Delete this expense?')) return;
    try {
      await api.del(`/expenses/${row.id}`);
      await load();
    } catch (err) {
      setError(err.message || 'Could not delete the expense');
    }
  }

  async function deletePayment(row) {
    if (!window.confirm('Delete this payment?')) return;
    try {
      await api.del(`/payments/${row.id}`);
      await load();
    } catch (err) {
      setError(err.message || 'Could not delete the payment');
    }
  }

  async function updateStatus(status) {
    try {
      await api.patch(`/trips/${id}`, { status });
      setNotice(`Trip marked as ${status.replace(/_/g, ' ')}.`);
      await load();
    } catch (err) {
      setError(err.message || 'Could not update the trip status');
    }
  }

  return (
    <>
      <PageHead
        title={`${trip.trip_code || 'Trip'} · ${trip.origin} → ${trip.destination}`}
        subtitle={`Departed ${shortDate(trip.departure_date)}${trip.return_date ? ` · returned ${shortDate(trip.return_date)}` : ''}`}
        actions={
          <>
            <Button onClick={() => navigate('/trips')}>Back to trips</Button>
            {canExport && (
              <Button onClick={() => window.open(`/api/trips/${id}/export`, '_blank')}>
                <Icon name="download" /> Export CSV
              </Button>
            )}
          </>
        }
      />

      {notice && <Alert tone="good">{notice}</Alert>}

      <div className="grid cols-4 mb-16">
        <Card className="stat">
          <span className="stat-label">Trip revenue</span>
          <span className="stat-value">{money(revenue)}</span>
          <span className="stat-hint">
            {number(trip.distance_km)} km · {number(trip.cargo_tons, 1)} t
          </span>
        </Card>
        <Card className="stat">
          <span className="stat-label">Total costs</span>
          <span className="stat-value">{money(totalCost)}</span>
          <span className="stat-hint">
            Fuel {money(trip.fuel_cost)} · allowances {money(trip.allowance_cost)}
          </span>
        </Card>
        <Card className="stat">
          <span className="stat-label">{profit >= 0 ? 'Profit' : 'Loss'}</span>
          <span className={`stat-value ${profit >= 0 ? 'pos' : 'neg'}`}>{money(profit)}</span>
          <span className="stat-hint">{pct(trip.margin_pct)} margin</span>
        </Card>
        <Card className="stat">
          <span className="stat-label">Outstanding</span>
          <span className={`stat-value ${balance > 0 ? 'neg' : 'pos'}`}>{money(balance)}</span>
          <span className="stat-hint">{money(paid)} received so far</span>
        </Card>
      </div>

      <div className="grid side mb-16">
        <Card title="Trip profitability breakdown" subtitle="How this trip's revenue is consumed">
          <dl className="kv">
            <dt>Revenue</dt>
            <dd>{money(revenue)}</dd>
            <dt>Fuel</dt>
            <dd className="neg">−{money(trip.fuel_cost)}</dd>
            <dt>Driver allowances</dt>
            <dd className="neg">−{money(trip.allowance_cost)}</dd>
            <dt>Other trip expenses</dt>
            <dd className="neg">−{money(trip.other_cost)}</dd>
            <dt>Total cost</dt>
            <dd className="neg">−{money(totalCost)}</dd>
            <dt className="strong">{profit >= 0 ? 'Actual profit' : 'Actual loss'}</dt>
            <dd className={`strong ${profit >= 0 ? 'pos' : 'neg'}`}>{money(profit)}</dd>
            <dt>Cost per km</dt>
            <dd>{money(trip.cost_per_km)}</dd>
            <dt>Revenue per km</dt>
            <dd>{money(trip.revenue_per_km)}</dd>
            {trip.km_per_litre ? (
              <>
                <dt>Fuel efficiency</dt>
                <dd>{number(trip.km_per_litre, 2)} km/L</dd>
              </>
            ) : null}
          </dl>
        </Card>

        <div style={{ display: 'grid', gap: 16 }}>
          <Card title="Trip details" subtitle="Assignment and cargo">
            <dl className="kv">
              <dt>Truck</dt>
              <dd>{trip.truck_reg || '—'}</dd>
              <dt>Driver</dt>
              <dd>{trip.driver_name || '—'}</dd>
              <dt>Cargo</dt>
              <dd>
                {trip.cargo_type || '—'} {trip.cargo_tons ? `· ${number(trip.cargo_tons, 1)} t` : ''}
              </dd>
              <dt>Status</dt>
              <dd>
                <StatusBadge value={trip.status} />
              </dd>
              <dt>Empty return</dt>
              <dd>{trip.is_empty_return ? <Badge tone="warn">Yes</Badge> : 'No'}</dd>
              {trip.empty_return_reason && (
                <>
                  <dt>Reason</dt>
                  <dd>{trip.empty_return_reason}</dd>
                </>
              )}
            </dl>
            <div className="row wrap mt-12" style={{ gap: 6 }}>
              <Button className="sm" onClick={() => updateStatus('in_transit')}>
                Mark in transit
              </Button>
              <Button className="sm" onClick={() => updateStatus('delivered')}>
                Mark delivered
              </Button>
              <Button className="sm" onClick={() => updateStatus('cancelled')}>
                Cancel trip
              </Button>
            </div>
          </Card>

          {trip.notes && (
            <Card title="Notes">
              <p className="small">{trip.notes}</p>
            </Card>
          )}
        </div>
      </div>

      <Card
        title="Trip expenses"
        subtitle="Tolls, loading, police checks and other direct costs"
        className="mb-16"
        actions={
          <Button className="sm" onClick={() => setExpenseOpen(true)}>
            <Icon name="plus" /> Add expense
          </Button>
        }
        flush
      >
        <DataTable
          columns={[
            { key: 'spent_on', header: 'Date', render: (r) => shortDate(r.spent_on) },
            { key: 'category', header: 'Category', render: (r) => <Badge>{labelise(r.category)}</Badge> },
            { key: 'note', header: 'Note', render: (r) => r.note || '—' },
            { key: 'amount', header: 'Amount', align: 'right', render: (r) => money(r.amount) },
            {
              key: 'actions',
              header: '',
              align: 'right',
              render: (r) => (
                <button type="button" className="icon-btn" title="Delete expense" onClick={() => deleteExpense(r)}>
                  <Icon name="trash" />
                </button>
              ),
            },
          ]}
          rows={expenses}
          empty={<EmptyState title="No expenses recorded" message="Add fuel, tolls and other costs to get the true trip profit." icon="wallet" />}
        />
      </Card>

      <div className="grid cols-2 mb-16">
        <Card
          title="Payments received"
          subtitle="Track what the client has actually paid"
          actions={
            <Button className="sm" onClick={() => setPaymentOpen(true)}>
              <Icon name="plus" /> Record payment
            </Button>
          }
          flush
        >
          <DataTable
            columns={[
              { key: 'received_on', header: 'Received', render: (r) => shortDate(r.received_on) },
              { key: 'method', header: 'Method', render: (r) => labelise(r.method) },
              { key: 'reference', header: 'Reference', render: (r) => r.reference || '—' },
              { key: 'amount', header: 'Amount', align: 'right', render: (r) => money(r.amount) },
              {
                key: 'actions',
                header: '',
                align: 'right',
                render: (r) => (
                  <button type="button" className="icon-btn" title="Delete payment" onClick={() => deletePayment(r)}>
                    <Icon name="trash" />
                  </button>
                ),
              },
            ]}
            rows={payments}
            empty={<EmptyState title="No payments yet" message="Record payments as they come in to track outstanding balances." icon="wallet" />}
          />
        </Card>

        <Card title="Fuel bought for this trip" subtitle="Linked fuel purchases" flush>
          <DataTable
            columns={[
              { key: 'purchased_on', header: 'Date', render: (r) => shortDate(r.purchased_on) },
              { key: 'station', header: 'Station', render: (r) => r.station || '—' },
              { key: 'litres', header: 'Litres', align: 'right', render: (r) => number(r.litres, 1) },
              { key: 'unit_price', header: 'KES/L', align: 'right', render: (r) => number(r.unit_price, 2) },
              { key: 'total_cost', header: 'Cost', align: 'right', render: (r) => money(r.total_cost) },
            ]}
            rows={fuel}
            empty={<EmptyState title="No fuel linked" message="Record fuel purchases against this trip for accurate consumption." icon="fuel" />}
          />
        </Card>
      </div>

      {allowances.length > 0 && (
        <Card title="Driver allowances on this trip" flush>
          <DataTable
            columns={[
              { key: 'paid_on', header: 'Paid on', render: (r) => shortDate(r.paid_on) },
              { key: 'allowance_type', header: 'Type', render: (r) => <Badge>{labelise(r.allowance_type)}</Badge> },
              { key: 'note', header: 'Note', render: (r) => r.note || '—' },
              { key: 'amount', header: 'Amount', align: 'right', render: (r) => money(r.amount) },
            ]}
            rows={allowances}
          />
        </Card>
      )}

      <Modal
        open={expenseOpen}
        onClose={() => setExpenseOpen(false)}
        title="Add trip expense"
        footer={
          <>
            <Button type="button" onClick={() => setExpenseOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="expense-form" disabled={busy}>
              {busy ? 'Saving…' : 'Add expense'}
            </Button>
          </>
        }
      >
        {expenseError && <Alert tone="bad">{expenseError}</Alert>}
        <form id="expense-form" onSubmit={addExpense}>
          <Field label="Category">
            <Select value={expenseForm.category} onChange={(e) => setExpenseForm((f) => ({ ...f, category: e.target.value }))}>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {labelise(c)}
                </option>
              ))}
            </Select>
          </Field>
          <div className="form-grid">
            <Field label="Amount (KES)">
              <Input
                type="number"
                step="0.01"
                min="0"
                required
                value={expenseForm.amount}
                onChange={(e) => setExpenseForm((f) => ({ ...f, amount: e.target.value }))}
              />
            </Field>
            <Field label="Spent on">
              <Input
                type="date"
                value={expenseForm.spent_on}
                onChange={(e) => setExpenseForm((f) => ({ ...f, spent_on: e.target.value }))}
              />
            </Field>
          </div>
          <Field label="Note">
            <Textarea value={expenseForm.note} onChange={(e) => setExpenseForm((f) => ({ ...f, note: e.target.value }))} />
          </Field>
        </form>
      </Modal>

      <Modal
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        title="Record payment"
        subtitle={`Outstanding balance: ${money(balance)}`}
        footer={
          <>
            <Button type="button" onClick={() => setPaymentOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="payment-form" disabled={busy}>
              {busy ? 'Saving…' : 'Record payment'}
            </Button>
          </>
        }
      >
        {paymentError && <Alert tone="bad">{paymentError}</Alert>}
        <form id="payment-form" onSubmit={addPayment}>
          <div className="form-grid">
            <Field label="Amount (KES)">
              <Input
                type="number"
                step="0.01"
                min="0"
                required
                value={paymentForm.amount}
                onChange={(e) => setPaymentForm((f) => ({ ...f, amount: e.target.value }))}
              />
            </Field>
            <Field label="Received on">
              <Input
                type="date"
                value={paymentForm.received_on}
                onChange={(e) => setPaymentForm((f) => ({ ...f, received_on: e.target.value }))}
              />
            </Field>
            <Field label="Method">
              <Select value={paymentForm.method} onChange={(e) => setPaymentForm((f) => ({ ...f, method: e.target.value }))}>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {labelise(m)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Reference">
              <Input
                value={paymentForm.reference}
                onChange={(e) => setPaymentForm((f) => ({ ...f, reference: e.target.value }))}
                placeholder="M-PESA code"
              />
            </Field>
          </div>
          <Field label="Note">
            <Textarea value={paymentForm.note} onChange={(e) => setPaymentForm((f) => ({ ...f, note: e.target.value }))} />
          </Field>
        </form>
      </Modal>
    </>
  );
}
