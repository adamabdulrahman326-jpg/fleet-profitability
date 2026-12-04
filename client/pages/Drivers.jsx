import React, { useEffect, useMemo, useState } from 'react';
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
  PageHead,
  Select,
  StatCard,
  StatusBadge,
  Textarea,
} from '../components/ui.jsx';
import { money, number, shortDate, today } from '../format.js';

const BLANK = {
  name: '',
  phone: '',
  license_no: '',
  license_expiry: '',
  status: 'active',
  monthly_salary: '',
  assigned_truck_id: '',
  hired_on: '',
  notes: '',
};

const ALLOWANCE_BLANK = {
  driver_id: '',
  trip_id: '',
  allowance_type: 'per_diem',
  amount: '',
  paid_on: today(),
  note: '',
};

const ALLOWANCE_TYPES = ['per_diem', 'advance', 'bonus', 'other'];

export default function Drivers() {
  const [drivers, setDrivers] = useState([]);
  const [trucks, setTrucks] = useState([]);
  const [trips, setTrips] = useState([]);
  const [allowances, setAllowances] = useState([]);
  const [allowanceTotal, setAllowanceTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(BLANK);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [allowanceOpen, setAllowanceOpen] = useState(false);
  const [allowanceForm, setAllowanceForm] = useState(ALLOWANCE_BLANK);
  const [allowanceError, setAllowanceError] = useState('');
  const [allowanceSaving, setAllowanceSaving] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const [driverData, truckData, allowanceData, tripData] = await Promise.all([
        api.get('/drivers'),
        api.get('/trucks'),
        api.get('/allowances'),
        api.get('/trips'),
      ]);
      setDrivers(driverData.drivers || []);
      setTrucks(truckData.trucks || []);
      setAllowances(allowanceData.allowances || []);
      setAllowanceTotal(allowanceData.total || 0);
      setTrips((tripData.trips || []).slice(0, 40));
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load drivers');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const truckLabel = useMemo(() => {
    const map = new Map(trucks.map((t) => [t.id, t.reg_no]));
    return (id) => map.get(id) || '—';
  }, [trucks]);

  const driverLabel = useMemo(() => {
    const map = new Map(drivers.map((d) => [d.id, d.name]));
    return (id) => map.get(id) || '—';
  }, [drivers]);

  function openAdd() {
    setEditing(null);
    setForm(BLANK);
    setFormError('');
    setOpen(true);
  }

  function openEdit(driver) {
    setEditing(driver);
    setForm({
      name: driver.name || '',
      phone: driver.phone || '',
      license_no: driver.license_no || '',
      license_expiry: driver.license_expiry ? String(driver.license_expiry).slice(0, 10) : '',
      status: driver.status || 'active',
      monthly_salary: driver.monthly_salary ?? '',
      assigned_truck_id: driver.assigned_truck_id || '',
      hired_on: driver.hired_on ? String(driver.hired_on).slice(0, 10) : '',
      notes: driver.notes || '',
    });
    setFormError('');
    setOpen(true);
  }

  async function save(e) {
    e.preventDefault();
    setFormError('');
    if (!form.name.trim()) {
      setFormError('Driver name is required.');
      return;
    }
    const payload = {
      name: form.name.trim(),
      phone: form.phone.trim(),
      license_no: form.license_no.trim(),
      license_expiry: form.license_expiry || null,
      status: form.status,
      monthly_salary: form.monthly_salary ? Number(form.monthly_salary) : 0,
      assigned_truck_id: form.assigned_truck_id ? Number(form.assigned_truck_id) : null,
      hired_on: form.hired_on || null,
      notes: form.notes.trim(),
    };
    setSaving(true);
    try {
      if (editing) {
        await api.patch(`/drivers/${editing.id}`, payload);
        setNotice(`${payload.name} updated.`);
      } else {
        await api.post('/drivers', payload);
        setNotice(`${payload.name} added to your team.`);
      }
      setOpen(false);
      await load();
    } catch (err) {
      setFormError(err.message || 'Could not save the driver');
    } finally {
      setSaving(false);
    }
  }

  async function remove(driver) {
    if (!window.confirm(`Remove ${driver.name}? Their recorded trips and allowances remain in your history.`)) return;
    try {
      await api.del(`/drivers/${driver.id}`);
      setNotice(`${driver.name} removed.`);
      await load();
    } catch (err) {
      setError(err.message || 'Could not remove the driver');
    }
  }

  function openAllowance(driver) {
    setAllowanceForm({ ...ALLOWANCE_BLANK, driver_id: driver ? String(driver.id) : '' });
    setAllowanceError('');
    setAllowanceOpen(true);
  }

  async function saveAllowance(e) {
    e.preventDefault();
    setAllowanceError('');
    if (!allowanceForm.driver_id) {
      setAllowanceError('Choose a driver.');
      return;
    }
    if (!allowanceForm.amount || Number(allowanceForm.amount) <= 0) {
      setAllowanceError('Allowance amount must be greater than zero.');
      return;
    }
    setAllowanceSaving(true);
    try {
      await api.post('/allowances', {
        driver_id: Number(allowanceForm.driver_id),
        trip_id: allowanceForm.trip_id ? Number(allowanceForm.trip_id) : null,
        allowance_type: allowanceForm.allowance_type,
        amount: Number(allowanceForm.amount),
        paid_on: allowanceForm.paid_on || today(),
        note: allowanceForm.note.trim(),
      });
      setNotice('Allowance recorded and included in trip costs.');
      setAllowanceOpen(false);
      await load();
    } catch (err) {
      setAllowanceError(err.message || 'Could not record the allowance');
    } finally {
      setAllowanceSaving(false);
    }
  }

  async function removeAllowance(row) {
    if (!window.confirm('Delete this allowance record?')) return;
    try {
      await api.del(`/allowances/${row.id}`);
      await load();
    } catch (err) {
      setError(err.message || 'Could not delete the allowance');
    }
  }

  const columns = [
    {
      key: 'name',
      header: 'Driver',
      render: (d) => (
        <div className="trip-cell">
          <span className="route">{d.name}</span>
          <span className="meta">{d.phone || 'No phone on file'}</span>
        </div>
      ),
    },
    { key: 'license_no', header: 'Licence', render: (d) => <span className="mono">{d.license_no || '—'}</span> },
    {
      key: 'license_expiry',
      header: 'Licence expiry',
      render: (d) => (d.license_expiry ? shortDate(d.license_expiry) : '—'),
    },
    { key: 'assigned_truck_id', header: 'Assigned truck', render: (d) => truckLabel(d.assigned_truck_id) },
    { key: 'monthly_salary', header: 'Salary', align: 'right', render: (d) => (d.monthly_salary ? money(d.monthly_salary) : '—') },
    { key: 'status', header: 'Status', render: (d) => <StatusBadge value={d.status} /> },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (d) => (
        <div className="row" style={{ gap: 2, justifyContent: 'flex-end' }}>
          <button type="button" className="icon-btn" title="Record allowance" onClick={() => openAllowance(d)}>
            <Icon name="wallet" />
          </button>
          <button type="button" className="icon-btn" title="Edit driver" onClick={() => openEdit(d)}>
            <Icon name="edit" />
          </button>
          <button type="button" className="icon-btn" title="Remove driver" onClick={() => remove(d)}>
            <Icon name="trash" />
          </button>
        </div>
      ),
    },
  ];

  const allowanceColumns = [
    { key: 'paid_on', header: 'Paid on', render: (r) => shortDate(r.paid_on) },
    { key: 'driver_id', header: 'Driver', render: (r) => driverLabel(r.driver_id) },
    {
      key: 'allowance_type',
      header: 'Type',
      render: (r) => <Badge>{String(r.allowance_type || '').replace(/_/g, ' ')}</Badge>,
    },
    { key: 'amount', header: 'Amount', align: 'right', render: (r) => money(r.amount) },
    { key: 'note', header: 'Note', render: (r) => r.note || '—' },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (r) => (
        <button type="button" className="icon-btn" title="Delete allowance" onClick={() => removeAllowance(r)}>
          <Icon name="trash" />
        </button>
      ),
    },
  ];

  return (
    <>
      <PageHead
        title="Drivers"
        subtitle="Crew, assignments and allowances"
        actions={
          <>
            <Button onClick={() => openAllowance(null)}>
              <Icon name="wallet" /> Record allowance
            </Button>
            <Button variant="primary" onClick={openAdd}>
              <Icon name="plus" /> Add driver
            </Button>
          </>
        }
      />

      {error && <Alert tone="bad">{error}</Alert>}
      {notice && <Alert tone="good">{notice}</Alert>}

      <div className="grid cols-4 mb-16">
        <StatCard label="Drivers" value={number(drivers.length)} icon="user" />
        <StatCard
          label="Active"
          value={number(drivers.filter((d) => d.status === 'active').length)}
          icon="check"
          tone="good"
        />
        <StatCard
          label="Licences expiring soon"
          value={number(
            drivers.filter((d) => {
              if (!d.license_expiry) return false;
              const days = (new Date(d.license_expiry) - new Date()) / 86400000;
              return days <= 30;
            }).length
          )}
          icon="alert"
          tone="bad"
        />
        <StatCard label="Allowances paid" value={money(allowanceTotal)} icon="wallet" />
      </div>

      <Card flush className="mb-16">
        {loading ? (
          <Loading label="Loading drivers…" />
        ) : (
          <DataTable
            columns={columns}
            rows={drivers}
            empty={
              <EmptyState
                title="No drivers yet"
                message="Add drivers so you can assign them to trips and track allowances."
                icon="user"
                action={
                  <Button variant="primary" onClick={openAdd}>
                    <Icon name="plus" /> Add driver
                  </Button>
                }
              />
            }
          />
        )}
      </Card>

      <Card title="Allowance records" subtitle="Per-diems, advances and bonuses charged to trips" flush>
        <DataTable
          columns={allowanceColumns}
          rows={allowances.slice(0, 25)}
          empty={<EmptyState title="No allowances recorded" message="Allowances you record will appear here." icon="wallet" />}
        />
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Add a driver'}
        subtitle="Assign a truck and keep licence details current."
        wide
        footer={
          <>
            <Button type="button" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="driver-form" disabled={saving}>
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Add driver'}
            </Button>
          </>
        }
      >
        {formError && <Alert tone="bad">{formError}</Alert>}
        <form id="driver-form" onSubmit={save}>
          <div className="form-grid">
            <Field label="Full name">
              <Input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Peter Otieno" />
            </Field>
            <Field label="Phone">
              <Input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="+254 7xx xxx xxx" />
            </Field>
            <Field label="Driving licence number">
              <Input value={form.license_no} onChange={(e) => setForm((f) => ({ ...f, license_no: e.target.value }))} />
            </Field>
            <Field label="Licence expiry">
              <Input
                type="date"
                value={form.license_expiry}
                onChange={(e) => setForm((f) => ({ ...f, license_expiry: e.target.value }))}
              />
            </Field>
            <Field label="Assigned truck">
              <Select
                value={form.assigned_truck_id}
                onChange={(e) => setForm((f) => ({ ...f, assigned_truck_id: e.target.value }))}
              >
                <option value="">No assignment</option>
                {trucks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.reg_no}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Monthly salary (KES)">
              <Input
                type="number"
                min="0"
                value={form.monthly_salary}
                onChange={(e) => setForm((f) => ({ ...f, monthly_salary: e.target.value }))}
                placeholder="45000"
              />
            </Field>
            <Field label="Status">
              <Select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
                <option value="inactive">Inactive</option>
              </Select>
            </Field>
            <Field label="Hired on">
              <Input
                type="date"
                max={today()}
                value={form.hired_on}
                onChange={(e) => setForm((f) => ({ ...f, hired_on: e.target.value }))}
              />
            </Field>
            <Field label="Notes" span>
              <Textarea value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
            </Field>
          </div>
        </form>
      </Modal>

      <Modal
        open={allowanceOpen}
        onClose={() => setAllowanceOpen(false)}
        title="Record driver allowance"
        subtitle="Allowances are added to the trip's costs and reduce trip profit."
        footer={
          <>
            <Button type="button" onClick={() => setAllowanceOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="allowance-form" disabled={allowanceSaving}>
              {allowanceSaving ? 'Saving…' : 'Record allowance'}
            </Button>
          </>
        }
      >
        {allowanceError && <Alert tone="bad">{allowanceError}</Alert>}
        <form id="allowance-form" onSubmit={saveAllowance}>
          <Field label="Driver">
            <Select
              required
              value={allowanceForm.driver_id}
              onChange={(e) => setAllowanceForm((f) => ({ ...f, driver_id: e.target.value }))}
            >
              <option value="">Choose a driver</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Link to trip" hint="Optional — linking charges the allowance to that trip">
            <Select value={allowanceForm.trip_id} onChange={(e) => setAllowanceForm((f) => ({ ...f, trip_id: e.target.value }))}>
              <option value="">Not linked to a trip</option>
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.trip_code} · {t.origin} → {t.destination}
                </option>
              ))}
            </Select>
          </Field>
          <div className="form-grid">
            <Field label="Type">
              <Select
                value={allowanceForm.allowance_type}
                onChange={(e) => setAllowanceForm((f) => ({ ...f, allowance_type: e.target.value }))}
              >
                {ALLOWANCE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.replace(/_/g, ' ')}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Amount (KES)">
              <Input
                type="number"
                min="0"
                step="0.01"
                required
                value={allowanceForm.amount}
                onChange={(e) => setAllowanceForm((f) => ({ ...f, amount: e.target.value }))}
              />
            </Field>
            <Field label="Paid on">
              <Input
                type="date"
                value={allowanceForm.paid_on}
                onChange={(e) => setAllowanceForm((f) => ({ ...f, paid_on: e.target.value }))}
              />
            </Field>
            <Field label="Note">
              <Input value={allowanceForm.note} onChange={(e) => setAllowanceForm((f) => ({ ...f, note: e.target.value }))} />
            </Field>
          </div>
        </form>
      </Modal>
    </>
  );
}
