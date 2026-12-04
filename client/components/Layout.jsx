import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../App.jsx';
import { Icon } from './ui.jsx';
import { cx } from '../format.js';

const NAV = [
  {
    label: 'Operations',
    items: [
      { to: '/', icon: 'dashboard', label: 'Dashboard', end: true },
      { to: '/trips', icon: 'route', label: 'Trips' },
      { to: '/trucks', icon: 'truck', label: 'Fleet' },
      { to: '/drivers', icon: 'user', label: 'Drivers' },
      { to: '/fuel', icon: 'fuel', label: 'Fuel' },
      { to: '/maintenance', icon: 'wrench', label: 'Maintenance' },
      { to: '/empty-returns', icon: 'arrowRight', label: 'Empty returns' },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { to: '/analytics', icon: 'chart', label: 'Analytics' },
      { to: '/insights', icon: 'bulb', label: 'Profit insights' },
      { to: '/reports', icon: 'report', label: 'Reports' },
      { to: '/receivables', icon: 'wallet', label: 'Receivables' },
    ],
  },
  {
    label: 'Account',
    items: [{ to: '/settings', icon: 'settings', label: 'Settings & team' }],
  },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const initials = (user?.name || 'FQ')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="shell">
      {open && <div className="sidebar-scrim" onClick={() => setOpen(false)} />}
      <aside className={cx('sidebar', open && 'open')}>
        <div className="brand">
          <div className="brand-mark">FQ</div>
          <div>
            <div className="brand-name">FleetIQ</div>
            <div className="brand-sub">Profit intelligence</div>
          </div>
        </div>

        <nav className="nav">
          {NAV.map((group) => (
            <div key={group.label}>
              <div className="nav-label">{group.label}</div>
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => cx('nav-link', isActive && 'active')}
                  onClick={() => setOpen(false)}
                >
                  <Icon name={item.icon} />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="user-chip">
            <div className="avatar">{initials}</div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="user-name">{user?.name}</div>
              <div className="user-role">{user?.role}</div>
            </div>
            <button
              type="button"
              className="icon-btn"
              style={{ color: '#94a3b8' }}
              title="Sign out"
              aria-label="Sign out"
              onClick={async () => {
                await logout();
                navigate('/login');
              }}
            >
              <Icon name="logout" />
            </button>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button type="button" className="icon-btn hamburger" aria-label="Open menu" onClick={() => setOpen(true)}>
            <Icon name="menu" size={18} />
          </button>
          <div style={{ minWidth: 0 }}>
            <div className="topbar-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user?.companyName}
            </div>
            <div className="topbar-sub">
              {user?.isDemo || user?.company?.is_demo ? 'Demonstration workspace · sample data' : 'Live workspace'} · All amounts in KES
            </div>
          </div>
          <div className="topbar-actions">
            {(user?.isDemo || user?.company?.is_demo) && <span className="badge brand">DEMO DATA</span>}
            <span className="badge muted hide-sm">{user?.role}</span>
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
