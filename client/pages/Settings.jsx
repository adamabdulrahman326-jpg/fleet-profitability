import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import {
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  Field,
  Input,
  Loading,
  PageHead,
  Select,
} from '../components/ui.jsx';
import { labelise, shortDate } from '../format.js';

export default function Settings() {
  const { user } = useAuth();
  const isOwner = user?.role === 'owner';

  const [company, setCompany] = useState(null);
  const [companyForm, setCompanyForm] = useState({ name: '', kra_pin: '', phone: '', email: '', currency: 'KES' });
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState(['owner', 'admin', 'manager', 'viewer']);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [member, setMember] = useState({ name: '', email: '', password: '', role: 'viewer' });
  const [pwd, setPwd] = useState({ currentPassword: '', newPassword: '' });
  const [busy, setBusy] = useState('');

  const load = async () => {
    try {
      const [c, u] = await Promise.all([api.get('/auth/company'), api.get('/auth/users')]);
      setCompany(c.company);
      setCompanyForm({
        name: c.company?.name || '',
        kra_pin: c.company?.kra_pin || '',
        phone: c.company?.phone || '',
        email: c.company?.email || '',
        currency: c.company?.currency || 'KES',
      });
      setUsers(u.users || []);
      if (Array.isArray(u.roles) && u.roles.length) setRoles(u.roles);
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const saveCompany = async (e) => {
    e.preventDefault();
    setBusy('company');
    try {
      await api.patch('/auth/company', companyForm);
      setNotice('Company profile updated.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };

  const addMember = async (e) => {
    e.preventDefault();
    setBusy('member');
    try {
      await api.post('/auth/users', member);
      setMember({ name: '', email: '', password: '', role: 'viewer' });
      setNotice('Team member added.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };

  const changeRole = async (row, role) => {
    setBusy(`role-${row.id}`);
    try {
      await api.patch(`/auth/users/${row.id}`, { name: row.name, role });
      setNotice(`${row.name} is now ${labelise(role)}.`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };

  const removeMember = async (row) => {
    if (!window.confirm(`Remove ${row.name} from this workspace?`)) return;
    setBusy(`del-${row.id}`);
    try {
      await api.delete(`/auth/users/${row.id}`);
      setNotice('Team member removed.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    setBusy('pwd');
    try {
      await api.post('/auth/password', pwd);
      setPwd({ currentPassword: '', newPassword: '' });
      setNotice('Password changed.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };

  const columns = [
    { key: 'name', header: 'Name' },
    { key: 'email', header: 'Email' },
    {
      key: 'role',
      header: 'Role',
      render: (r) =>
        isOwner ? (
          <Select
            value={r.role}
            disabled={busy === `role-${r.id}`}
            onChange={(e) => changeRole(r, e.target.value)}
            aria-label={`Role for ${r.name}`}
          >
            {roles.map((role) => (
              <option key={role} value={role}>
                {labelise(role)}
              </option>
            ))}
          </Select>
        ) : (
          <Badge tone="info">{labelise(r.role)}</Badge>
        ),
    },
    { key: 'created_at', header: 'Added', render: (r) => shortDate(r.created_at) },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (r) =>
        isOwner && r.id !== user?.id ? (
          <Button size="sm" variant="ghost" disabled={busy === `del-${r.id}`} onClick={() => removeMember(r)}>
            Remove
          </Button>
        ) : null,
    },
  ];

  return (
    <>
      <PageHead title="Settings & team" subtitle="Company profile, team access and your own password." />

      {error && <Alert tone="bad">{error}</Alert>}
      {notice && <Alert tone="good">{notice}</Alert>}

      {loading ? (
        <Loading />
      ) : (
        <>
          {company?.is_demo ? (
            <Alert tone="warn">
              This workspace is a demonstration company. Its trucks, trips and expenses are sample records, clearly
              marked as demo data, and are kept separate from any company you create.
            </Alert>
          ) : null}

          <div className="grid cols-2">
            <Card title="Company profile" subtitle="Shown on reports and used across the workspace.">
              <form className="form-grid" onSubmit={saveCompany}>
                <Field label="Company name" span={2}>
                  <Input
                    required
                    value={companyForm.name}
                    disabled={!isOwner}
                    onChange={(e) => setCompanyForm({ ...companyForm, name: e.target.value })}
                  />
                </Field>
                <Field label="KRA PIN">
                  <Input
                    value={companyForm.kra_pin}
                    disabled={!isOwner}
                    onChange={(e) => setCompanyForm({ ...companyForm, kra_pin: e.target.value })}
                  />
                </Field>
                <Field label="Phone">
                  <Input
                    value={companyForm.phone}
                    disabled={!isOwner}
                    onChange={(e) => setCompanyForm({ ...companyForm, phone: e.target.value })}
                  />
                </Field>
                <Field label="Email">
                  <Input
                    type="email"
                    value={companyForm.email}
                    disabled={!isOwner}
                    onChange={(e) => setCompanyForm({ ...companyForm, email: e.target.value })}
                  />
                </Field>
                <Field label="Currency">
                  <Input value={companyForm.currency} disabled onChange={() => {}} />
                </Field>
                {isOwner && (
                  <Field span={2}>
                    <Button variant="primary" type="submit" disabled={busy === 'company'}>
                      {busy === 'company' ? 'Saving…' : 'Save company profile'}
                    </Button>
                  </Field>
                )}
              </form>
            </Card>

            <Card title="Your password" subtitle={`Signed in as ${user?.email}`}>
              <form className="form-grid" onSubmit={changePassword}>
                <Field label="Current password" span={2}>
                  <Input
                    type="password"
                    required
                    value={pwd.currentPassword}
                    onChange={(e) => setPwd({ ...pwd, currentPassword: e.target.value })}
                  />
                </Field>
                <Field label="New password" hint="At least 8 characters" span={2}>
                  <Input
                    type="password"
                    required
                    minLength={8}
                    value={pwd.newPassword}
                    onChange={(e) => setPwd({ ...pwd, newPassword: e.target.value })}
                  />
                </Field>
                <Field span={2}>
                  <Button variant="primary" type="submit" disabled={busy === 'pwd'}>
                    {busy === 'pwd' ? 'Updating…' : 'Change password'}
                  </Button>
                </Field>
              </form>
            </Card>
          </div>

          <Card title="Team access" subtitle="Roles control what each person can change." flush>
            <DataTable columns={columns} rows={users} keyField="id" />
          </Card>

          {isOwner && (
            <Card title="Add a team member" subtitle="Owners and admins can manage records; viewers have read-only access.">
              <form className="form-grid" onSubmit={addMember}>
                <Field label="Full name">
                  <Input required value={member.name} onChange={(e) => setMember({ ...member, name: e.target.value })} />
                </Field>
                <Field label="Email">
                  <Input
                    type="email"
                    required
                    value={member.email}
                    onChange={(e) => setMember({ ...member, email: e.target.value })}
                  />
                </Field>
                <Field label="Temporary password" hint="At least 8 characters">
                  <Input
                    type="password"
                    required
                    minLength={8}
                    value={member.password}
                    onChange={(e) => setMember({ ...member, password: e.target.value })}
                  />
                </Field>
                <Field label="Role">
                  <Select value={member.role} onChange={(e) => setMember({ ...member, role: e.target.value })}>
                    {roles.map((role) => (
                      <option key={role} value={role}>
                        {labelise(role)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field span={2}>
                  <Button variant="primary" type="submit" disabled={busy === 'member'}>
                    {busy === 'member' ? 'Adding…' : 'Add team member'}
                  </Button>
                </Field>
              </form>
            </Card>
          )}
        </>
      )}
    </>
  );
}
