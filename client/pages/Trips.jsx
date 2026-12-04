import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
  StatCard,
  StatusBadge,
  Textarea,
} from '../components/ui.jsx';
import { money, number, pct, shortDate, today } from '../format.js';

const STATUSES = ['scheduled', 'in_transit', 'delivered', 'cancelled'];

const BLANK = {
  truck_id: '',
  driver_id: '',
  origin: '',
  destination: '',
  cargo_type: '',
  cargo_tons: '',
  distance_km: '',
  departure_date: today(),
  return_date: '',
  status: 'scheduled',
  revenue: '',
  is_empty_return: false,
  empty_return_reason: '',
  notes: '',
};

export default function Trips() {
  const navigate = useNavigate();
  const [trips, setTrips] = useState([]);
  const [summary, setSummary] = useState({});
  const [trucks, setTrucks] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(BLANK);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [filters, setFilters] = useState({ status: '', truckId: '', empty: '', profitable: '', search: '' });

  const query = useMemo(() => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }, [filters]);

  async function load() {
    setLoading(true);
    try {
      const data = await api.get(`/trips${query}`);
      setTrips(data.trips || []);
      setSummary(data.summary || {});
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load trips');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    Promise.all([api.get('/trucks'), api.get('/drivers')])
      .then(([truckData, driverData]) => {
        setTrucks(truckData.trucks || []);
        setDrivers(driverData.drivers || []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [query]);

  async function save(e) {
    e.preventDefault();
    setFormError('');
    if (!form.truck_id) return setFormError('Choose the truck that made this trip.');
    if (!form.origin.trim() || !form.destination.trim()) return setFormError('Origin and destination are required.');
    if (!form.departure_date) return setFormError('Departure date is required.');
    if (form.return_date && form.return_date < form.departure_date) {
      return setFormError('Return date cannot be before the departure date.');
    }
    const payload = {
      truck_id: Number(form.truck_id),
      driver_id: form.driver_id ? Number(form.driver_id) : null,
      origin: form.origin.trim(),
      destination: form.destination.trim(),
      cargo_type: form.cargo_type.trim(),
      cargo_tons: form.cargo_tons ? Number(form.cargo_tons) : 0,
      distance_km: form.distance_km ? Number(form.distance_km) : 0,
      departure_date: form.departure_date,
      return_date: form.return_date || null,
      status: form.status,
      revenue: form.revenue ? Number(form.revenue) : 0,
      is_empty_return: Boolean(form.is_empty_return),
      empty_return_reason: form.is_empty_return ? form.empty_return_reason.trim() : '',
      notes: form.notes.trim(),
    };
    setSaving(true);
    try {
      const created = await api.post('/trips', payload);
      setNotice(`Trip ${created.trip?.trip_code || ''} recorded. Add expenses and fuel to see its true profit.`);
      setOpen(false);
      setForm(BLANK);
      await load();
      if (created.trip?.id) navigate(`/trips/${created.trip.id}`);
    } catch (err) {
      setFormError(err.message || 'Could not save the trip');
    } finally {
      setSaving(false);
    }
  }

  const columns = [
    {
      key: 'trip_code',
      header: 'Trip',
      render: (t) => (
        <div className="trip-cell">
          <span className="route mono">{t.trip_code}</span>
          <span className="meta">
            {t.origin} → {t.destination}
          </span>
        </div>
      ),
    },
    { key: 'departure_date', header: 'Departed', render: (t) => shortDate(t.departure_date) },
    { key: 'truck_reg', header: 'Truck', render: (t) => t.truck_reg || '—' },
    { key: 'driver_name', header: 'Driver', render: (t) => t.driver_name || '—' },
    { key: 'distance_km', header: 'Distance', align: 'right', render: (t) => `${number(t.distance_km)} km` },
    { key: 'revenue', header: 'Revenue', align: 'right', render: (t) => money(t.revenue) },
    { key: 'total_cost', header: 'Costs', align: 'right', render: (t) => money(t.total_cost) },
    {
      key: 'profit',
      header: 'Profit / loss',
      align: 'right',
      render: (t) => <Money value={t.profit} />,
    },
    { key: 'margin_pct', header: 'Margin', align: 'right', render: (t) => pct(t.margin_pct) },
    {
      key: 'flags',
      header: 'Status',
      render: (t) => (
        <div className="row wrap" style={{ gap: 4 }}>
          <StatusBadge value={t.status} />
          {Boolean(t.is_empty_return) && <Badge tone="warn">empty return</Badge>}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHead
        title="Trips"
        subtitle="Routes, cargo, revenue and delivery status"
        actions={
          <Button variant="primary" onClick={() => setOpen(true)}>
            <Icon name="plus" /> Record trip
          </Button>
        }
      />

      {error && <Alert tone="bad">{error}</Alert>}
      {notice && <Alert tone="good">{notice}</Alert>}

      <div className="grid cols-4 mb-16">
        <StatCard label="Trips shown" value={number(summary.trips ?? trips.length)} icon="route" />
        <StatCard label="Revenue" value={money(summary.revenue)} icon="wallet" />
        <StatCard label="Costs" value={money(summary.total_cost)} icon="chart" />
        <StatCard
          label="Profit"
          value={money(summary.profit)}
          icon="target"
          tone={(summary.profit ?? 0) >= 0 ? 'good' : 'bad'}
          hint={`${pct(summary.margin_pct)} margin`}
        />
      </div>

      <div className="toolbar">
        <div className="input-group" style={{ maxWidth: 260 }}>
          <Input
            placeholder="Search trip, route or cargo"
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
          />
        </div>
        <Select value={filters.status} onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s.replace(/_/g, ' ')}
            </option>
          ))}
        </Select>
        <Select value={filters.truckId} onChange={(e) => setFilters((f) => ({ ...f, truckId: e.target.value }))}>
          <option value="">All trucks</option>
          {trucks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.reg_no}
            </option>
          ))}
        </Select>
        <Select value={filters.profitable} onChange={(e) => setFilters((f) => ({ ...f, profitable: e.target.value }))}>
          <option value="">Any result</option>
          <option value="1">Profitable only</option>
          <option value="0">Loss-making only</option>
        </Select>
        <Select value={filters.empty} onChange={(e) => setFilters((f) => ({ ...f, empty: e.target.value }))}>
          <option value="">All trips</option>
          <option value="1">Empty returns only</option>
        </Select>
        <div className="spacer" />
        <Button onClick={load} disabled={loading}>
          <Icon name="refresh" /> Refresh
        </Button>
      </div>

      <Card flush>
        {loading ? (
          <Loading label="Loading trips…" />
        ) : (
          <DataTable
            columns={columns}
            rows={trips}
            onRowClick={(row) => navigate(`/trips/${row.id}`)}
            empty={
              <EmptyState
                title="No trips match this view"
                message="Record a trip to start calculating real profit and loss per delivery."
                icon="route"
                action={
                  <Button variant="primary" onClick={() => setOpen(true)}>
                    <Icon name="plus" /> Record trip
                  </Button>
                }
              />
            }
          />
        )}
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Record a trip"
        subtitle="Revenue entered here is what the client pays; costs are added on the trip page."
        wide
        footer={
          <>
            <Button type="button" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="trip-form" disabled={saving}>
              {saving ? 'Saving…' : 'Save trip'}
            </Button>
          </>
        }
      >
        {formError && <Alert tone="bad">{formError}</Alert>}
        <form id="trip-form" onSubmit={save}>
          <div className="form-grid">
            <Field label="Truck">
              <Select required value={form.truck_id} onChange={(e) => setForm((f) => ({ ...f, truck_id: e.target.value }))}>
                <option value="">Choose a truck</option>
                {trucks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.reg_no} · {number(t.capacity_tons, 1)} t
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Driver">
              <Select value={form.driver_id} onChange={(e) => setForm((f) => ({ ...f, driver_id: e.target.value }))}>
                <option value="">Unassigned</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Origin">
              <Input
                required
                value={form.origin}
                onChange={(e) => setForm((f) => ({ ...f, origin: e.target.value }))}
                placeholder="Mombasa"
              />
            </Field>
            <Field label="Destination">
              <Input
                required
                value={form.destination}
                onChange={(e) => setForm((f) => ({ ...f, destination: e.target.value }))}
                placeholder="Nairobi"
              />
            </Field>
            <Field label="Cargo type">
              <Input
                value={form.cargo_type}
                onChange={(e) => setForm((f) => ({ ...f, cargo_type: e.target.value }))}
                placeholder="Containerised cargo"
              />
            </Field>
            <Field label="Cargo weight (tonnes)">
              <Input
                type="number"
                step="0.1"
                min="0"
                value={form.cargo_tons}
                onChange={(e) => setForm((f) => ({ ...f, cargo_tons: e.target.value }))}
              />
            </Field>
            <Field label="Distance (km)">
              <Input
                type="number"
                step="0.1"
                min="0"
                value={form.distance_km}
                onChange={(e) => setForm((f) => ({ ...f, distance_km: e.target.value }))}
                placeholder="485"
              />
            </Field>
            <Field label="Trip revenue (KES)">
              <Input
                type="number"
                step="0.01"
                min="0"
                value={form.revenue}
                onChange={(e) => setForm((f) => ({ ...f, revenue: e.target.value }))}
                placeholder="185000"
              />
            </Field>
            <Field label="Departure date">
              <Input
                type="date"
                required
                value={form.departure_date}
                onChange={(e) => setForm((f) => ({ ...f, departure_date: e.target.value }))}
              />
            </Field>
            <Field label="Return date">
              <Input
                type="date"
                value={form.return_date}
                onChange={(e) => setForm((f) => ({ ...f, return_date: e.target.value }))}
              />
            </Field>
            <Field label="Delivery status">
              <Select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.replace(/_/g, ' ')}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Returned empty?" hint="Flags the truck as running back without cargo">
              <Select
                value={form.is_empty_return ? 'yes' : 'no'}
                onChange={(e) => setForm((f) => ({ ...f, is_empty_return: e.target.value === 'yes' }))}
              >
                <option value="no">No — cargo on both legs</option>
                <option value="yes">Yes — empty return</option>
              </Select>
            </Field>
            {form.is_empty_return && (
              <Field label="Why did it return empty?" span>
                <Input
                  value={form.empty_return_reason}
                  onChange={(e) => setForm((f) => ({ ...f, empty_return_reason: e.target.value }))}
                  placeholder="No backload available at destination"
                />
              </Field>
            )}
            <Field label="Notes" span>
              <Textarea value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
            </Field>
          </div>
        </form>
      </Modal>
    </>
  );
}
