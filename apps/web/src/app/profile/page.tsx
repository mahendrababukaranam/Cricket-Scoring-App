'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { LogOut, RefreshCw, Save, User as UserIcon } from 'lucide-react';
import type { MatchFormat } from '@cricket/engine';
import { useApp } from '@/lib/store';

export default function ProfilePage() {
  const { user, logout, updateProfile, syncStatus, syncNow, matchStates } = useApp();
  const [name, setName] = useState(user?.name ?? '');
  const [preferredFormat, setPreferredFormat] = useState<MatchFormat>(user?.preferredFormat ?? 'T20');
  const [newPassword, setNewPassword] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setPreferredFormat(user.preferredFormat);
    }
  }, [user]);

  if (!user) {
    return (
      <div className="auth-wrap">
        <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>
          <UserIcon size={36} style={{ color: 'var(--pitch-600)', marginBottom: '0.5rem' }} />
          <h2 style={{ margin: '0 0 0.4rem' }}>Sign in to manage your profile</h2>
          <p className="muted" style={{ margin: '0 0 1.2rem', fontSize: '0.88rem' }}>
            Sync your saved matches and history across Web, Android, and iOS.
          </p>
          <div className="row-wrap" style={{ justifyContent: 'center' }}>
            <Link href="/login" className="btn btn-primary">Sign In</Link>
            <Link href="/register" className="btn btn-secondary">Register</Link>
          </div>
        </div>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateProfile({
      name: name.trim() || user.name,
      preferredFormat,
      ...(newPassword.length >= 6 ? { newPassword } : {}),
    });
    setNewPassword('');
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div style={{ maxWidth: 680, margin: '0 auto' }} className="stack-lg">
      <div className="card">
        <div className="row-between">
          <div>
            <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 900 }}>User Profile</h1>
            <p className="muted" style={{ margin: '0.2rem 0 0', fontSize: '0.86rem' }}>{user.email}</p>
          </div>
          <button type="button" className="btn btn-danger btn-sm" onClick={logout}>
            <LogOut size={15} /> Log out
          </button>
        </div>

        <div className="stat-strip" style={{ borderTopColor: 'var(--border)', marginTop: '1rem' }}>
          <div className="stat-box" style={{ background: 'var(--surface-alt)', border: '1px solid var(--border)' }}>
            <div className="stat-label" style={{ color: 'var(--text-muted)' }}>Saved Matches</div>
            <div className="stat-value tabular" style={{ color: 'var(--text)' }}>{matchStates.length}</div>
          </div>
          <div className="stat-box" style={{ background: 'var(--surface-alt)', border: '1px solid var(--border)' }}>
            <div className="stat-label" style={{ color: 'var(--text-muted)' }}>Sync Status</div>
            <div className="stat-value" style={{ color: syncStatus === 'synced' ? 'var(--pitch-700)' : 'var(--accent-six)' }}>
              {syncStatus === 'synced' ? 'Online' : syncStatus === 'syncing' ? 'Syncing' : 'Offline'}
            </div>
          </div>
        </div>
      </div>

      <form className="card" onSubmit={handleSave}>
        <h2 className="card-title" style={{ marginBottom: '0.9rem' }}>Account Settings</h2>
        {saved && <div className="alert alert-success">Profile saved successfully.</div>}

        <div className="form-group">
          <label className="form-label">Display Name</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
        </div>

        <div className="form-group">
          <label className="form-label">Default Match Format</label>
          <select
            className="select"
            value={preferredFormat}
            onChange={(e) => setPreferredFormat(e.target.value as MatchFormat)}
          >
            <option value="T10">T10 (10 Overs)</option>
            <option value="T20">T20 (20 Overs)</option>
            <option value="ODI">ODI (50 Overs)</option>
            <option value="TEST">Test (Unlimited Overs)</option>
            <option value="CUSTOM">Custom Overs</option>
          </select>
        </div>

        <div className="form-group">
          <label className="form-label">New Password (leave blank to keep current)</label>
          <input
            type="password"
            className="input"
            minLength={6}
            placeholder="6+ characters"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
        </div>

        <div className="row-wrap">
          <button type="submit" className="btn btn-primary">
            <Save size={16} /> Save Profile
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => void syncNow()}>
            <RefreshCw size={15} /> Sync Across Devices
          </button>
        </div>
      </form>
    </div>
  );
}
