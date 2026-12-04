import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import {
  Alert,
  Button,
  Card,
  DataTable,
  EmptyState,
  Field,
  Icon,
  Input,
  Loading,
  Modal,
  PageHead,
  Select,
  StatCard,
  StatusBadge,
  Textarea,
} from '../components/ui.jsx';
import { money, number, shortDate, today } from '../format.js';

const BODY_TYPES = ['flatbed', 'closed_body', 'tipper', 'tanker', 'refrigerated', 'container', 'lowbed'];
const STATUSES = ['available', 'on_trip', 'maintenance', 'inactive'];

const BLANK = {
  reg_no: '',
  make: '',
  model: '',
  year: '',
  capacity_tons: '',
  body_type: 'flatbed',
  status: 'available',
  odometer_km: '',
  fuel_efficiency_target: '',
  acquired_on: '',
  notes: '',
};

export default function Trucks() {
  const [trucks, setTrucks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(BLANK);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');

  async function load() {
    setLoading(true);
    try {
      const data = await api.get('/trucks');
      setTrucks(data.trucks || []);
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load trucks');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function openAdd() {
    setEditing(null);
    setForm(BLANK);
    setFormError('');
    setOpen(true);
  }

  function openEdit(truck) {
    setEditing(truck);
    setForm({
      reg_no: truck.reg_no || '',
      make: truck.make || '',
      model: truck.model || '',
      year: truck.year || '',
      capacity_tons: truck.capacity_tons ?? '',
      body_type: truck.body_type || 'flatbed',
      status: truck.status || 'available',
      odometer_km: truck.odometer_km ?? '',
      fuel_efficiency_target: truck.fuel_efficiency_target ?? '',
      acquired_on: truck.acquired_on ? String(truck.acquired_on).slice(0, 10) : '',
      notes: truck.notes || '',
    });
    setFormError('');
    setOpen(true);
  }

  async function save(e) {
    e.preventDefault();
    setFormError('');
    if (!form.reg_no.trim()) {
      setFormError('Registration number is required.');
      return;
    }
    if (!form.capacity_tons || Number(form.capacity_tons) <= 0) {
      setFormError('Carrying capacity must be greater than zero.');
      return;
    }
    const payload = {
      reg_no: form.reg_no.trim().toUpperCase(),
      make: form.make.trim(),
      model: form.model.trim(),
      year: form.year ? Number(form.year) : null,
      capacity_tons: Number(form.capacity_tons),
      body_type: form.body_type,
      status: form.status,
      odometer_km: form.odometer_km ? Number(form.odometer_km) : 0,
      fuel_efficiency_target: form.fuel_efficiency_target ? Number(form.fuel_efficiency_target) : 0,
      acquired_on: form.acquired_on || null,
      notes: form.notes.trim(),
    };
    setSaving(true);
    try {
      if (editing) {
        await api.patch(`/trucks/${editing.id}`, payload);
        setNotice(`${payload.reg_no} updated.`);
      } else {
        await api.post('/trucks', payload);
        setNotice(`${payload.reg_no} added to your fleet.`);
      }
      setOpen(false);
      await load();
    } catch (err) {
      setFormError(err.message || 'Could not save the truck');
    } finally {
      setSaving(false);
    }
  }

  async function remove(truck) {
    if (!window.confirm(`Remove ${truck.reg_no} from the fleet? Trips already recorded stay in your history.`)) return;
    try {
      await api.del(`/trucks/${truck.id}`);
      setNotice(`${truck.reg_no} removed.`);
      await load();
    } catch (err) {
      setError(err.message || 'Could not remove the truck');
    }
  }

  const filtered = trucks.filter((t) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [t.reg_no, t.make, t.model, t.body_type, t.status].join(' ').toLowerCase().includes(q);
  });

  const counts = trucks.reduce((acc, t) => ({ ...acc, [t.status]: (acc[t.status] || 0) + 1 }), {});
  const capacity = trucks.reduce((sum, t) => sum + Number(t.capacity_tons || 0), 0);

  const columns = [
    {
      key: 'reg_no',
      header: 'Registration',
      render: (t) => (
        <div className="trip-cell">
          <span className="route mono">{t.reg_no}</span>
          <span className="meta">
            {[t.make, t.model].filter(Boolean).join(' ') || 'Vehicle details pending'}
          </span>
        </div>
      ),
    },
    { key: 'body_type', header: 'Body', render: (t) => <span style={{ textTransform: 'capitalize' }}>{String(t.body_type || '').replace(/_/g, ' ')}</span> },
    { key: 'capacity_tons', header: 'Capacity', align: 'right', render: (t) => `${number(t.capacity_tons, 1)} t` },
    { key: 'odometer_km', header: 'Odometer', align: 'right', render: (t) => `${number(t.odometer_km)} km` },
    {
      key: 'fuel_efficiency_target',
      header: 'Target',
      align: 'right',
      render: (t) => (t.fuel_efficiency_target ? `${number(t.fuel_efficiency_target, 2)} km/L` : '—'),
    },
    { key: 'status', header: 'Status', render: (t) => <StatusBadge value={t.status} /> },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (t) => (
        <div className="row" style={{ gap: 2, justifyContent: 'flex-end' }}>
          <button type="button" className="icon-btn" title="Edit truck" onClick={() => openEdit(t)}>
            <Icon name="edit" />
          </button>
          <button type="button" className="icon-btn" title="Remove truck" onClick={() => remove(t)}>
            <Icon name="trash" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHead
        title="Fleet"
        subtitle="Trucks, carrying capacity and availability"
        actions={
          <Button variant="primary" onClick={openAdd}>
            <Icon name="plus" /> Add truck
          </Button>
        }
      />

      {error && <Alert tone="bad">{error}</Alert>}
      {notice && <Alert tone="good">{notice}</Alert>}

      <div className="grid cols-4 mb-16">
        <StatCard label="Trucks registered" value={number(trucks.length)} icon="truck" />
        <StatCard label="Available now" value={number(counts.available || 0)} icon="check" tone="good" />
        <StatCard label="On trip" value={number(counts.on_trip || 0)} icon="route" />
        <StatCard label="In maintenance" value={number(counts.maintenance || 0)} icon="wrench" tone="bad" hint={`${number(capacity, 1)} t total capacity`} />
      </div>

      <div className="toolbar">
        <div className="input-group" style={{ maxWidth: 320 }}>
          <Input placeholder="Search registration, make or body type" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="spacer" />
        <Button onClick={load} disabled={loading}>
          <Icon name="refresh" /> Refresh
        </Button>
      </div>

      <Card flush>
        {loading ? (
          <Loading label="Loading fleet…" />
        ) : (
          <DataTable
            columns={columns}
            rows={filtered}
            empty={
              <EmptyState
                title="No trucks registered yet"
                message="Add your first truck to start recording trips, fuel and maintenance against it."
                icon="truck"
                action={
                  <Button variant="primary" onClick={openAdd}>
                    <Icon name="plus" /> Add truck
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
        title={editing ? `Edit ${editing.reg_no}` : 'Add a truck'}
        subtitle="Registration and capacity drive trip profitability calculations."
        wide
        footer={
          <>
            <Button onClick={() => setOpen(false)} type="button">
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="truck-form" disabled={saving}>
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Add truck'}
            </Button>
          </>
        }
      >
        {formError && <Alert tone="bad">{formError}</Alert>}
        <form id="truck-form" onSubmit={save}>
          <div className="form-grid">
            <Field label="Registration number">
              <Input
                required
                value={form.reg_no}
                onChange={(e) => setForm((f) => ({ ...f, reg_no: e.target.value }))}
                placeholder="KDA 123X"
              />
            </Field>
            <Field label="Status">
              <Select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.replace(/_/g, ' ')}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Make">
              <Input value={form.make} onChange={(e) => setForm((f) => ({ ...f, make: e.target.value }))} placeholder="Isuzu" />
            </Field>
            <Field label="Model">
              <Input value={form.model} onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))} placeholder="FVZ 34" />
            </Field>
            <Field label="Year of manufacture">
              <Input
                type="number"
                min="1970"
                max="2100"
                value={form.year}
                onChange={(e) => setForm((f) => ({ ...f, year: e.target.value }))}
                placeholder="2019"
              />
            </Field>
            <Field label="Carrying capacity (tonnes)">
              <Input
                type="number"
                step="0.1"
                min="0"
                required
                value={form.capacity_tons}
                onChange={(e) => setForm((f) => ({ ...f, capacity_tons: e.target.value }))}
                placeholder="12"
              />
            </Field>
            <Field label="Body type">
              <Select value={form.body_type} onChange={(e) => setForm((f) => ({ ...f, body_type: e.target.value }))}>
                {BODY_TYPES.map((b) => (
                  <option key={b} value={b}>
                    {b.replace(/_/g, ' ')}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Current odometer (km)">
              <Input
                type="number"
                min="0"
                value={form.odometer_km}
                onChange={(e) => setForm((f) => ({ ...f, odometer_km: e.target.value }))}
                placeholder="184000"
              />
            </Field>
            <Field label="Fuel efficiency target (km/L)" hint="Used to flag poor consumption">
              <Input
                type="number"
                step="0.01"
                min="0"
                value={form.fuel_efficiency_target}
                onChange={(e) => setForm((f) => ({ ...f, fuel_efficiency_target: e.target.value }))}
                placeholder="3.2"
              />
            </Field>
            <Field label="Acquired on">
              <Input
                type="date"
                max={today()}
                value={form.acquired_on}
                onChange={(e) => setForm((f) => ({ ...f, acquired_on: e.target.value }))}
              />
            </Field>
            <Field label="Notes" span>
              <Textarea
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="Insurance, tracker, trailer details…"
              />
            </Field>
          </div>
        </form>
      </Modal>
    </>
  );
}
