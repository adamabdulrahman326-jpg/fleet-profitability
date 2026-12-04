import React, { useEffect, useState } from 'react';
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
  Textarea,
} from '../components/ui.jsx';
import { labelise, money, number, shortDate, today } from '../format.js';

const TYPES = ['service', 'repair', 'tyres', 'body_work', 'inspection', 'other'];
const STATUSES = ['completed', 'in_progress', 'scheduled'];

const BLANK = {
  truck_id: '',
  maintenance_type: 'service',
  description: '',
  cost: '',
  performed_on: today(),
  downtime_days: '',
  odometer_km: '',
  vendor: '',
  next_service_km: '',
  next_service_date: '',
  status: 'completed',
};

export default function Maintenance() {
  const [records, setRecords] = useState([]);
  const [overview, setOverview] = useState({});
  const [trucks, setTrucks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(BLANK);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [truckFilter, setTruckFilter] = useState('');

  async function load() {
    setLoading(true);
    try {
      const qs = truckFilter ? `?truckId=${truckFilter}` : '';
      const data = await api.get(`/maintenance${qs}`);
      setRecords(data.records || []);
      setOverview(data.overview || {});
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load maintenance records');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    api
      .get('/trucks')
      .then((data) => setTrucks(data.trucks || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [truckFilter]);

  const totals = overview.totals || {};
  const upcoming = overview.upcoming || [];
  const byType = overview.by_type || [];

  async function save(e) {
    e.preventDefault();
    setFormError('');
    if (!form.truck_id) return setFormError('Choose the truck that was serviced.');
    if (!form.description.trim()) return setFormError('Describe the work done.');
    setSaving(true);
    try {
      await api.post('/maintenance', {
        truck_id: Number(form.truck_id),
        maintenance_type: form.maintenance_type,
        description: form.description.trim(),
        cost: form.cost ? Number(form.cost) : 0,
        performed_on: form.performed_on || today(),
        downtime_days: form.downtime_days ? Number(form.downtime_days) : 0,
        odometer_km: form.odometer_km ? Number(form.odometer_km) : null,
        vendor: form.vendor.trim(),
        next_service_km: form.next_service_km ? Number(form.next_service_km) : null,
        next_service_date: form.next_service_date || null,
        status: form.status,
      });
      setNotice('Maintenance record saved.');
      setOpen(false);
      setForm(BLANK);
      await load();
    } catch (err) {
      setFormError(err.message || 'Could not save the record');
    } finally {
      setSaving(false);
    }
  }

  async function remove(row) {
    if (!window.confirm('Delete this maintenance record?')) return;
    try {
      await api.del(`/maintenance/${row.id}`);
      await load();
    } catch (err) {
      setError(err.message || 'Could not delete the record');
    }
  }

  async function markCompleted(row) {
    try {
      await api.patch(`/maintenance/${row.id}`, { status: 'completed' });
      await load();
    } catch (err) {
      setError(err.message || 'Could not update the record');
    }
  }

  return (
    <>
      <PageHead
        title="Maintenance"
        subtitle="Repairs, servicing schedules and vehicle downtime"
        actions={
          <Button variant="primary" onClick={() => setOpen(true)}>
            <Icon name="plus" /> Add record
          </Button>
        }
      />

      {error && <Alert tone="bad">{error}</Alert>}
      {notice && <Alert tone="good">{notice}</Alert>}

      <div className="grid cols-4 mb-16">
        <StatCard label="Jobs recorded" value={number(totals.jobs ?? records.length)} icon="wrench" />
        <StatCard label="Maintenance spend" value={money(totals.cost)} icon="wallet" tone="bad" />
        <StatCard label="Downtime" value={`${number(totals.downtime_days, 1)} days`} icon="clock" />
        <StatCard label="Average cost per job" value={money(totals.avg_cost)} icon="chart" />
      </div>

      {upcoming.length > 0 && (
        <Card title="Service due" subtitle="Scheduled work and services approaching" className="mb-16" flush>
          <DataTable
            columns={[
              { key: 'reg_no', header: 'Truck', render: (r) => <span className="mono">{r.reg_no || r.truck_reg}</span> },
              { key: 'maintenance_type', header: 'Type', render: (r) => <Badge>{labelise(r.maintenance_type)}</Badge> },
              {
                key: 'due',
                header: 'Due',
                render: (r) => (
                  <span className={r.due_soon ? 'neg strong' : ''}>
                    {r.due || (r.next_service_date ? shortDate(r.next_service_date) : r.next_service_km ? `${number(r.next_service_km)} km` : '—')}
                  </span>
                ),
              },
              {
                key: 'days_until',
                header: 'Timing',
                align: 'right',
                render: (r) =>
                  r.days_until !== undefined && r.days_until !== null ? (
                    r.days_until < 0 ? (
                      <Badge tone="bad">overdue</Badge>
                    ) : (
                      <span className="small">{number(r.days_until, 0)} days</span>
                    )
                  ) : (
                    <span className="small">{r.km_until ? `${number(r.km_until)} km left` : '—'}</span>
                  ),
              },
            ]}
            rows={upcoming}
          />
        </Card>
      )}

      <div className="toolbar">
        <Select value={truckFilter} onChange={(e) => setTruckFilter(e.target.value)} style={{ maxWidth: 220 }}>
          <option value="">All trucks</option>
          {trucks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.reg_no}
            </option>
          ))}
        </Select>
        <div className="spacer" />
        <Button onClick={load} disabled={loading}>
          <Icon name="refresh" /> Refresh
        </Button>
      </div>

      <Card flush className="mb-16">
        {loading ? (
          <Loading label="Loading maintenance history…" />
        ) : (
          <DataTable
            columns={[
              { key: 'performed_on', header: 'Date', render: (r) => shortDate(r.performed_on) },
              {
                key: 'truck_reg',
                header: 'Truck',
                render: (r) => (
                  <div className="trip-cell">
                    <span className="route mono">{r.truck_reg}</span>
                    <span className="meta">{[r.truck_make, r.truck_model].filter(Boolean).join(' ')}</span>
                  </div>
                ),
              },
              { key: 'maintenance_type', header: 'Type', render: (r) => <Badge>{labelise(r.maintenance_type)}</Badge> },
              { key: 'description', header: 'Work done', render: (r) => <span className="small">{r.description || '—'}</span> },
              { key: 'vendor', header: 'Vendor', render: (r) => r.vendor || '—' },
              { key: 'downtime_days', header: 'Downtime', align: 'right', render: (r) => `${number(r.downtime_days, 1)} d` },
              { key: 'cost', header: 'Cost', align: 'right', render: (r) => money(r.cost) },
              { key: 'status', header: 'Status', render: (r) => <Badge tone={r.status === 'completed' ? 'good' : 'warn'}>{labelise(r.status)}</Badge> },
              {
                key: 'actions',
                header: '',
                align: 'right',
                render: (r) => (
                  <div className="row" style={{ gap: 2, justifyContent: 'flex-end' }}>
                    {r.status !== 'completed' && (
                      <button type="button" className="icon-btn" title="Mark completed" onClick={() => markCompleted(r)}>
                        <Icon name="check" />
                      </button>
                    )}
                    <button type="button" className="icon-btn" title="Delete record" onClick={() => remove(r)}>
                      <Icon name="trash" />
                    </button>
                  </div>
                ),
              },
            ]}
            rows={records}
            empty={
              <EmptyState
                title="No maintenance recorded"
                message="Log services and repairs so downtime and maintenance costs are included in profitability."
                icon="wrench"
                action={
                  <Button variant="primary" onClick={() => setOpen(true)}>
                    <Icon name="plus" /> Add record
                  </Button>
                }
              />
            }
          />
        )}
      </Card>

      {byType.length > 0 && (
        <Card title="Spend by maintenance type" subtitle="Where workshop money goes" flush>
          <DataTable
            columns={[
              { key: 'type', header: 'Type', render: (r) => labelise(r.type || r.maintenance_type) },
              { key: 'jobs', header: 'Jobs', align: 'right', render: (r) => number(r.jobs ?? r.count) },
              { key: 'cost', header: 'Cost', align: 'right', render: (r) => money(r.cost) },
              { key: 'downtime_days', header: 'Downtime', align: 'right', render: (r) => `${number(r.downtime_days, 1)} d` },
            ]}
            rows={byType}
          />
        </Card>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add maintenance record"
        subtitle="Downtime days are used when assessing truck availability."
        wide
        footer={
          <>
            <Button type="button" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="maintenance-form" disabled={saving}>
              {saving ? 'Saving…' : 'Save record'}
            </Button>
          </>
        }
      >
        {formError && <Alert tone="bad">{formError}</Alert>}
        <form id="maintenance-form" onSubmit={save}>
          <div className="form-grid">
            <Field label="Truck">
              <Select required value={form.truck_id} onChange={(e) => setForm((f) => ({ ...f, truck_id: e.target.value }))}>
                <option value="">Choose a truck</option>
                {trucks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.reg_no}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Type">
              <Select value={form.maintenance_type} onChange={(e) => setForm((f) => ({ ...f, maintenance_type: e.target.value }))}>
                {TYPES.map((t) => (
                  <option key={t} value={t}>
                    {labelise(t)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Cost (KES)">
              <Input
                type="number"
                step="0.01"
                min="0"
                value={form.cost}
                onChange={(e) => setForm((f) => ({ ...f, cost: e.target.value }))}
                placeholder="48000"
              />
            </Field>
            <Field label="Performed on">
              <Input
                type="date"
                value={form.performed_on}
                onChange={(e) => setForm((f) => ({ ...f, performed_on: e.target.value }))}
              />
            </Field>
            <Field label="Downtime (days)">
              <Input
                type="number"
                step="0.5"
                min="0"
                value={form.downtime_days}
                onChange={(e) => setForm((f) => ({ ...f, downtime_days: e.target.value }))}
                placeholder="2"
              />
            </Field>
            <Field label="Odometer at service (km)">
              <Input
                type="number"
                min="0"
                value={form.odometer_km}
                onChange={(e) => setForm((f) => ({ ...f, odometer_km: e.target.value }))}
              />
            </Field>
            <Field label="Vendor / garage">
              <Input value={form.vendor} onChange={(e) => setForm((f) => ({ ...f, vendor: e.target.value }))} placeholder="Isuzu Kenya" />
            </Field>
            <Field label="Status">
              <Select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {labelise(s)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Next service at (km)">
              <Input
                type="number"
                min="0"
                value={form.next_service_km}
                onChange={(e) => setForm((f) => ({ ...f, next_service_km: e.target.value }))}
              />
            </Field>
            <Field label="Next service date">
              <Input
                type="date"
                value={form.next_service_date}
                onChange={(e) => setForm((f) => ({ ...f, next_service_date: e.target.value }))}
              />
            </Field>
            <Field label="Work done" span>
              <Textarea
                required
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Full service, brake pads replaced, oil change"
              />
            </Field>
          </div>
        </form>
      </Modal>
    </>
  );
}
