import React, { useEffect, useState } from 'react';
import { api, canAdmin } from '../services/api';

export default function AdminPanel({ mode = 'health' }) {
  const [health, setHealth] = useState(null);
  const [users, setUsers] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ username: '', password: '', role: 'Demo' });

  const load = async () => {
    setError('');
    try {
      if (mode === 'health') {
        setHealth(await api.getSystemHealthDetail());
      } else if (canAdmin()) {
        setUsers((await api.getUsers()).users || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load administration data.');
    }
  };

  useEffect(() => {
    load();
  }, [mode]);

  const createUser = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.createUser(form);
      setForm({ username: '', password: '', role: 'Demo' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create user.');
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'health') {
    return (
      <section className="enterprise-page">
        <div className="page-heading">
          <div><span className="eyebrow">ADMINISTRATION</span><h1>System Health</h1></div>
        </div>
        {error && <div className="assistant-error" role="alert">{error}</div>}
        {health ? (
          <div className="workspace-grid">
            <div className="card">
              <div className="card-header"><h3>Service status</h3><span>{health.status || 'Checking'}</span></div>
              <div className="status-rows">
                <div><span>Database</span><b>{health.database_backend || health.database || '—'}</b></div>
                <div><span>Model</span><b>{health.model_loaded ? 'Loaded' : 'Unavailable'}</b></div>
                <div><span>Data origin</span><b>{health.synthetic_data ? 'Synthetic' : 'Not declared'}</b></div>
              </div>
            </div>
          </div>
        ) : <p role="status">Loading system health…</p>}
      </section>
    );
  }

  return (
    <section className="enterprise-page">
      <div className="page-heading">
        <div><span className="eyebrow">ADMINISTRATION</span><h1>User Management</h1></div>
      </div>
      {!canAdmin() ? (
        <p role="alert">Administrator access is required to manage users.</p>
      ) : (
        <>
          {error && <div className="assistant-error" role="alert">{error}</div>}
          <form className="card" onSubmit={createUser} style={{ padding: '16px', display: 'grid', gap: '12px' }}>
            <h3>Create account</h3>
            <input
              required
              minLength={1}
              maxLength={100}
              value={form.username}
              onChange={(event) => setForm({ ...form, username: event.target.value })}
              placeholder="Username"
            />
            <input
              required
              minLength={12}
              maxLength={256}
              type="password"
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              placeholder="Password (12+ characters)"
            />
            <select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>
              {['Demo','Engineer','Researcher','Administrator'].map((role) => <option key={role}>{role}</option>)}
            </select>
            <button className="primary-btn" disabled={busy}>{busy ? 'Creating…' : 'Create user'}</button>
          </form>
          <div className="card" style={{ marginTop: '16px', padding: '16px' }}>
            <h3>Existing accounts</h3>
            {users.map((user) => (
              <div key={user.username} className="status-rows">
                <div><span>{user.username}</span><b>{user.role}</b></div>
              </div>
            ))}
            {!users.length && <p>No accounts returned.</p>}
          </div>
        </>
      )}
    </section>
  );
}
