import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { api } from './api.js';
import Layout from './components/Layout.jsx';
import { Loading } from './components/ui.jsx';
import Login from './pages/Login.jsx';
import Signup from './pages/Signup.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Trucks from './pages/Trucks.jsx';
import Drivers from './pages/Drivers.jsx';
import Trips from './pages/Trips.jsx';
import TripDetail from './pages/TripDetail.jsx';
import Fuel from './pages/Fuel.jsx';
import Maintenance from './pages/Maintenance.jsx';
import EmptyReturns from './pages/EmptyReturns.jsx';
import Analytics from './pages/Analytics.jsx';
import Insights from './pages/Insights.jsx';
import Reports from './pages/Reports.jsx';
import Receivables from './pages/Receivables.jsx';
import Settings from './pages/Settings.jsx';

const AuthContext = createContext(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // The API reports the demo flag on the company; expose it on the session user
  // so the shell can label sample-data workspaces everywhere.
  const normaliseUser = useCallback((raw) => {
    if (!raw) return null;
    return { ...raw, isDemo: !!(raw.company?.is_demo ?? raw.is_demo) };
  }, []);

  const loadUser = useCallback(async () => {
    try {
      const data = await api.get('/auth/me');
      setUser(normaliseUser(data.user));
      return data.user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, [normaliseUser]);

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  const value = useMemo(
    () => ({
      user,
      setUser,
      loading,
      refresh: loadUser,
      login: async (email, password) => {
        const data = await api.post('/auth/login', { email, password });
        setUser(normaliseUser(data.user));
        return data.user;
      },
      register: async (payload) => {
        const data = await api.post('/auth/register', payload);
        setUser(normaliseUser(data.user));
        return data.user;
      },
      startDemo: async () => {
        const data = await api.post('/auth/demo', {});
        setUser(normaliseUser(data.user));
        return data.user;
      },
      logout: async () => {
        try {
          await api.post('/auth/logout', {});
        } finally {
          setUser(null);
        }
      },
    }),
    [user, loading, loadUser, normaliseUser]
  );

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <Loading label="Starting FleetIQ…" />
      </div>
    );
  }

  return (
    <AuthContext.Provider value={value}>
      <Routes>
        <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
        <Route path="/signup" element={user ? <Navigate to="/" replace /> : <Signup />} />
        <Route
          element={
            <RequireAuth>
              <Layout />
            </RequireAuth>
          }
        >
          <Route path="/" element={<Dashboard />} />
          <Route path="/trips" element={<Trips />} />
          <Route path="/trips/:id" element={<TripDetail />} />
          <Route path="/trucks" element={<Trucks />} />
          <Route path="/drivers" element={<Drivers />} />
          <Route path="/fuel" element={<Fuel />} />
          <Route path="/maintenance" element={<Maintenance />} />
          <Route path="/empty-returns" element={<EmptyReturns />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/insights" element={<Insights />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/receivables" element={<Receivables />} />
          <Route path="/settings" element={<Settings />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </AuthContext.Provider>
  );
}

function RequireAuth({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

function NotFound() {
  return (
    <div className="auth-wrap" style={{ display: 'grid', placeItems: 'center' }}>
      <div style={{ textAlign: 'center', padding: 40 }}>
        <h1>Page not found</h1>
        <p className="muted mt-8">The page you are looking for does not exist.</p>
        <a className="btn primary mt-16" href="/" style={{ display: 'inline-flex' }}>
          Back to dashboard
        </a>
      </div>
    </div>
  );
}
