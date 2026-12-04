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
  Textarea,
} from '../components/ui.jsx';
import { labelise, money, number, pct, shortDate, today } from '../format.js';

const BLANK = {
  truck_id: '',
  trip_id: '',
  driver_id: '',
  purchased_on: today(),
  litres: '',
  unit_price: '',
  total_cost: '',
  odometer_km: '',
  station: '',
  fuel_type: 'diesel',
  notes: '',
};

export default function Fuel() {
  const [purchases, setPurchases] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [trucks, setTrucks] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [trips, setTrips] = useState([]);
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
      const data = await api.get(`/fuel${qs}`);
      setPurchases(data.purchases || []);
      setAnalytics(data.analytics || data.totals || null);
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load fuel data');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    Promise.all([api.get('/trucks'), api.get('/drivers'), api.get('/trips')])
      .then(([t, d, tr]) => {
        setTrucks(t.trucks || []);
        setDrivers(d.drivers || []);
        setTrips((tr.trips || []).slice(0, 60));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [truckFilter]);

  const totals = analytics?.totals || analytics || {};
  const anomalies = analytics?.anomalies || [];

  const suggestedCost = useMemo(() => {
    const litres = Number(form.litres || 0);
    const price = Number(form.unit_price || 0);
    return litres > 0 && price > 0 ? Math.round(litres * price) : 0;
  }, [form.litres, form.unit_price]);

  async function save(e) {
    e.preventDefault();
    setFormError('');
    if (!form.truck_id) return setFormError('Choose the truck that was fuelled.');
    if (!form.litres || Number(form.litres) <= 0) return setFormError('Litres must be greater than zero.');
    const unitPrice = Number(form.unit_price || 0);
    const totalCost = Number(form.total_cost || suggestedCost);
    if (totalCost <= 0) return setFormError('Enter the total cost or a price per litre.');
    setSaving(true);
    try {
      await api.post('/fuel', {
        truck_id: Number(form.truck_id),
        trip_id: form.trip_id ? Number(form.trip_id) : null,
        driver_id: form.driver_id ? Number(form.driver_id) : null,
        purchased_on: form.purchased_on || today(),
        litres: Number(form.litres),
        unit_price: unitPrice || totalCost / Number(form.litres),
        total_cost: totalCost,
        odometer_km: form.odometer_km ? Number(form.odometer_km) : null,
        station: form.station.trim(),
        fuel_type: form.fuel_type,
        notes: form.notes.trim(),
      });
      setNotice('Fuel purchase recorded.');
      setOpen(false);
      setForm(BLANK);
      await load();
    } catch (err) {
      setFormError(err.message || 'Could not save the fuel purchase');
    } finally {
      setSaving(false);
    }
  }

  async function remove(row) {
    if (!window.confirm('Delete this fuel purchase?')) return;
    try {
      await api.del(`/fuel/${row.id}`);
      await load();
    } catch (err) {
      setError(err.message || 'Could not delete the purchase');
    }
  }

  return (
    <>
      <PageHead
        title="Fuel intelligence"
        subtitle="Purchases, consumption and unusual expenditure"
        actions={
          <Button variant="primary" onClick={() => setOpen(true)}>
            <Icon name="plus" /> Record fuel
          </Button>
        }
      />

      {error && <Alert tone="bad">{error}</Alert>}
      {notice && <Alert tone="good">{notice}</Alert>}

      <div className="grid cols-4 mb-16">
        <StatCard label="Fuel spend" value={money(totals.cost)} icon="fuel" hint={`${number(totals.purchases ?? purchases.length)} purchases`} />
        <StatCard label="Litres bought" value={number(totals.litres, 0)} icon="chart" hint={`Avg ${number(totals.avg_price, 2)} KES/L`} />
        <StatCard
          label="Suspicious purchases"
          value={number(totals.anomaly_count ?? anomalies.length)}
          icon="alert"
          tone={(totals.anomaly_count ?? anomalies.length) > 0 ? 'bad' : 'good'}
          hint="Priced above the market range"
        />
        <StatCard label="Excess spend flagged" value={money(totals.excess_cost)} icon="wallet" tone="bad" />
      </div>

      {anomalies.length > 0 && (
        <Card title="Unusual fuel expenditure" subtitle="Purchases priced well above the going rate for that period" className="mb-16" flush>
          <DataTable
            columns={[
              { key: 'purchased_on', header: 'Date', render: (r) => shortDate(r.purchased_on) },
              { key: 'truck_reg', header: 'Truck', render: (r) => r.truck_reg || '—' },
              { key: 'station', header: 'Station', render: (r) => r.station || '—' },
              { key: 'litres', header: 'Litres', align: 'right', render: (r) => number(r.litres, 1) },
              { key: 'unit_price', header: 'KES/L', align: 'right', render: (r) => number(r.unit_price, 2) },
              { key: 'total_cost', header: 'Cost', align: 'right', render: (r) => money(r.total_cost) },
              {
                key: 'reason',
                header: 'Why flagged',
                render: (r) => <span className="small">{r.reason || r.anomaly_reason || 'Above median price'}</span>,
              },
            ]}
            rows={anomalies}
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
          <Loading label="Loading fuel purchases…" />
        ) : (
          <DataTable
            columns={[
              { key: 'purchased_on', header: 'Date', render: (r) => shortDate(r.purchased_on) },
              {
                key: 'truck_reg',
                header: 'Truck',
                render: (r) => (
                  <div className="trip-cell">
                    <span className="route mono">{r.truck_reg}</span>
                    <span className="meta">{r.trip_code ? `${r.trip_code} · ${r.origin} → ${r.destination}` : 'No trip linked'}</span>
                  </div>
                ),
              },
              { key: 'station', header: 'Station', render: (r) => r.station || '—' },
              { key: 'litres', header: 'Litres', align: 'right', render: (r) => number(r.litres, 1) },
              { key: 'unit_price', header: 'KES/L', align: 'right', render: (r) => number(r.unit_price, 2) },
              { key: 'total_cost', header: 'Cost', align: 'right', render: (r) => money(r.total_cost) },
              { key: 'odometer_km', header: 'Odometer', align: 'right', render: (r) => (r.odometer_km ? `${number(r.odometer_km)} km` : '—') },
              {
                key: 'actions',
                header: '',
                align: 'right',
                render: (r) => (
                  <button type="button" className="icon-btn" title="Delete purchase" onClick={() => remove(r)}>
                    <Icon name="trash" />
                  </button>
                ),
              },
            ]}
            rows={purchases}
            empty={
              <EmptyState
                title="No fuel purchases yet"
                message="Record fuel to measure consumption per truck and catch overpriced purchases."
                icon="fuel"
                action={
                  <Button variant="primary" onClick={() => setOpen(true)}>
                    <Icon name="plus" /> Record fuel
                  </Button>
                }
              />
            }
          />
        )}
      </Card>

      {(analytics?.per_truck || []).length > 0 && (
        <Card title="Consumption by truck" subtitle="Efficiency against each truck's target" flush>
          <DataTable
            columns={[
              { key: 'reg_no', header: 'Truck', render: (r) => <span className="mono">{r.reg_no}</span> },
              { key: 'litres', header: 'Litres', align: 'right', render: (r) => number(r.litres, 1) },
              { key: 'cost', header: 'Fuel cost', align: 'right', render: (r) => money(r.cost) },
              { key: 'km_per_litre', header: 'km/L', align: 'right', render: (r) => (r.km_per_litre ? number(r.km_per_litre, 2) : '—') },
              {
                key: 'target',
                header: 'Target',
                align: 'right',
                render: (r) => (r.target ? `${number(r.target, 2)} km/L` : '—'),
              },
              {
                key: 'status',
                header: 'Assessment',
                render: (r) =>
                  r.target && r.km_per_litre ? (
                    r.km_per_litre >= r.target ? (
                      <Badge tone="good">on target</Badge>
                    ) : (
                      <Badge tone="bad">below target</Badge>
                    )
                  ) : (
                    <Badge>no target</Badge>
                  ),
              },
            ]}
            rows={analytics.per_truck}
          />
        </Card>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Record fuel purchase"
        subtitle="Link fuel to a trip to include it in that trip's profitability."
        wide
        footer={
          <>
            <Button type="button" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="fuel-form" disabled={saving}>
              {saving ? 'Saving…' : 'Record fuel'}
            </Button>
          </>
        }
      >
        {formError && <Alert tone="bad">{formError}</Alert>}
        <form id="fuel-form" onSubmit={save}>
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
            <Field label="Link to trip" hint="Optional">
              <Select value={form.trip_id} onChange={(e) => setForm((f) => ({ ...f, trip_id: e.target.value }))}>
                <option value="">Not linked</option>
                {trips.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.trip_code} · {t.origin} → {t.destination}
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
            <Field label="Purchased on">
              <Input
                type="date"
                value={form.purchased_on}
                onChange={(e) => setForm((f) => ({ ...f, purchased_on: e.target.value }))}
              />
            </Field>
            <Field label="Litres">
              <Input
                type="number"
                step="0.01"
                min="0"
                required
                value={form.litres}
                onChange={(e) => setForm((f) => ({ ...f, litres: e.target.value }))}
                placeholder="210"
              />
            </Field>
            <Field label="Price per litre (KES)">
              <Input
                type="number"
                step="0.01"
                min="0"
                value={form.unit_price}
                onChange={(e) => setForm((f) => ({ ...f, unit_price: e.target.value }))}
                placeholder="192.5"
              />
            </Field>
            <Field label="Total cost (KES)" hint={suggestedCost ? `Suggested: ${money(suggestedCost)}` : undefined}>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={form.total_cost}
                onChange={(e) => setForm((f) => ({ ...f, total_cost: e.target.value }))}
                placeholder={suggestedCost ? String(suggestedCost) : '40425'}
              />
            </Field>
            <Field label="Odometer (km)">
              <Input
                type="number"
                min="0"
                value={form.odometer_km}
                onChange={(e) => setForm((f) => ({ ...f, odometer_km: e.target.value }))}
              />
            </Field>
            <Field label="Station">
              <Input value={form.station} onChange={(e) => setForm((f) => ({ ...f, station: e.target.value }))} placeholder="TotalEnergies Mlolongo" />
            </Field>
            <Field label="Fuel type">
              <Select value={form.fuel_type} onChange={(e) => setForm((f) => ({ ...f, fuel_type: e.target.value }))}>
                <option value="diesel">Diesel</option>
                <option value="petrol">Petrol</option>
              </Select>
            </Field>
            <Field label="Notes" span>
              <Textarea value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
            </Field>
          </div>
        </form>
      </Modal>
    </>
  );
}
