import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../App.jsx';
import { Alert, Button, Field, Input } from '../components/ui.jsx';

export default function Signup() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ companyName: '', name: '', email: '', phone: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (form.password.length < 8) {
      setError('Choose a password with at least 8 characters.');
      return;
    }
    setBusy(true);
    try {
      await register({
        companyName: form.companyName.trim(),
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
      });
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message || 'Could not create the account');
    } finally {
      setBusy(false);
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
          <h1>Run your fleet on numbers, not guesswork.</h1>
          <p className="lede">
            Each company gets a completely separate workspace. Your trucks, trips, drivers and financials are
            never mixed with another operator&apos;s data.
          </p>
          <ul className="auth-points">
            <li>
              <span className="dot">✓</span>
              <span>Register trucks, drivers and trips in minutes</span>
            </li>
            <li>
              <span className="dot">✓</span>
              <span>Automatic profit or loss on every trip</span>
            </li>
            <li>
              <span className="dot">✓</span>
              <span>Weekly and monthly reports you can export</span>
            </li>
            <li>
              <span className="dot">✓</span>
              <span>Role-based access for owners and operations staff</span>
            </li>
          </ul>
        </div>
        <div className="auth-hero-foot">Your first sign-in becomes the company owner account.</div>
      </section>

      <section className="auth-panel">
        <h2>Create your company account</h2>
        <div className="sub">Start with an empty workspace and add your real fleet data.</div>

        {error && <Alert tone="bad">{error}</Alert>}

        <form onSubmit={submit}>
          <Field label="Company name">
            <Input
              required
              value={form.companyName}
              onChange={update('companyName')}
              placeholder="e.g. Rift Valley Logistics Ltd"
            />
          </Field>
          <Field label="Your full name">
            <Input required value={form.name} onChange={update('name')} placeholder="e.g. Grace Wanjiru" />
          </Field>
          <Field label="Work email">
            <Input
              type="email"
              required
              autoComplete="email"
              value={form.email}
              onChange={update('email')}
              placeholder="you@company.co.ke"
            />
          </Field>
          <Field label="Phone" hint="Optional, used for account contact">
            <Input value={form.phone} onChange={update('phone')} placeholder="+254 7xx xxx xxx" />
          </Field>
          <Field label="Password" hint="At least 8 characters">
            <Input
              type="password"
              required
              autoComplete="new-password"
              value={form.password}
              onChange={update('password')}
              placeholder="••••••••"
            />
          </Field>
          <Button variant="primary" className="block" type="submit" disabled={busy}>
            {busy ? 'Creating workspace…' : 'Create workspace'}
          </Button>
        </form>

        <div className="auth-alt">
          Already have an account? <Link to="/login">Sign in</Link>
        </div>
      </section>
    </div>
  );
}
