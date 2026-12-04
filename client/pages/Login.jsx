import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../App.jsx';
import { Alert, Button, Field, Input } from '../components/ui.jsx';

const POINTS = [
  'Profit and loss calculated for every single trip',
  'Fuel anomalies and siphoning risk flagged automatically',
  'Empty return trips priced in lost revenue',
  'Recommendations based on your own operating data',
];

export default function Login() {
  const { login, startDemo } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(form.email.trim(), form.password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message || 'Could not sign in');
    } finally {
      setBusy(false);
    }
  }

  async function demo() {
    setError('');
    setDemoBusy(true);
    try {
      await startDemo();
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message || 'Could not open the demo workspace');
    } finally {
      setDemoBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <section className="auth-hero">
        <div>
          <div className="row" style={{ gap: 10 }}>
            <div className="brand-mark">FQ</div>
            <div>
              <div className="brand-name">FleetIQ</div>
              <div className="brand-sub">Profit intelligence</div>
            </div>
          </div>
          <h1>Know exactly which trips make you money.</h1>
          <p className="lede">
            FleetIQ turns your trucks, trips, fuel and repairs into a clear profit picture for Kenyan cargo
            operators — in shillings, per trip, per truck and per route.
          </p>
          <ul className="auth-points">
            {POINTS.map((point) => (
              <li key={point}>
                <span className="dot">✓</span>
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="auth-hero-foot">All amounts in Kenyan Shillings (KES) · Built for Kenyan transport companies</div>
      </section>

      <section className="auth-panel">
        <h2>Sign in to FleetIQ</h2>
        <div className="sub">Enter your company account details to continue.</div>

        {error && <Alert tone="bad">{error}</Alert>}

        <form onSubmit={submit}>
          <Field label="Work email">
            <Input
              type="email"
              autoComplete="email"
              required
              value={form.email}
              onChange={update('email')}
              placeholder="you@company.co.ke"
            />
          </Field>
          <Field label="Password">
            <Input
              type="password"
              autoComplete="current-password"
              required
              value={form.password}
              onChange={update('password')}
              placeholder="••••••••"
            />
          </Field>
          <Button variant="primary" className="block" type="submit" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>

        <div className="auth-divider">or</div>

        <Button type="button" className="block" onClick={demo} disabled={demoBusy}>
          {demoBusy ? 'Preparing demo workspace…' : 'Explore the demo workspace'}
        </Button>
        <p className="tiny muted mt-8" style={{ textAlign: 'center' }}>
          The demo opens a separate workspace preloaded with clearly labelled sample data.
        </p>

        <div className="auth-alt">
          New to FleetIQ? <Link to="/signup">Create a company account</Link>
        </div>
      </section>
    </div>
  );
}
