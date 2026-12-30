'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { KeyRound, LogIn } from 'lucide-react';
import { useApp } from '@/lib/store';

export default function LoginPage() {
  const router = useRouter();
  const { login, forgotPassword, resetPassword } = useApp();

  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [isLocalReset, setIsLocalReset] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(email, password);
      router.push('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await forgotPassword(email);
      setMessage(res.message);
      if (res.devResetToken) {
        setResetToken(res.devResetToken);
        setIsLocalReset(false);
      } else {
        setIsLocalReset(true);
      }
      setMode('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initiate password reset.');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const msg = await resetPassword(isLocalReset ? email : resetToken, newPassword, isLocalReset);
      setMessage(msg);
      setMode('login');
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <div className="card" style={{ padding: '1.75rem' }}>
        <div style={{ textAlign: 'center', marginBottom: '1.25rem' }}>
          <div style={{ fontSize: '2rem', marginBottom: '0.35rem' }}>🏏</div>
          <h1 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 900 }}>
            {mode === 'login' ? 'Sign in to PitchCalc' : mode === 'forgot' ? 'Reset Password' : 'Set New Password'}
          </h1>
          <p className="muted" style={{ margin: '0.25rem 0 0', fontSize: '0.86rem' }}>
            {mode === 'login'
              ? 'Access your saved matches and history across devices.'
              : mode === 'forgot'
                ? 'Enter your email to generate a password reset code.'
                : 'Enter your reset code and choose a new password.'}
          </p>
        </div>

        {error && <div className="alert alert-error">{error}</div>}
        {message && <div className="alert alert-info">{message}</div>}

        {mode === 'login' && (
          <form onSubmit={handleLogin}>
            <div className="form-group">
              <label className="form-label" htmlFor="login-email">Email</label>
              <input
                id="login-email"
                type="email"
                required
                className="input"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="login-password">Password</label>
              <input
                id="login-password"
                type="password"
                required
                className="input"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <button type="submit" disabled={busy} className="btn btn-primary" style={{ width: '100%' }}>
              <LogIn size={16} />
              <span>{busy ? 'Signing in…' : 'Sign In'}</span>
            </button>
            <div className="row-between" style={{ marginTop: '1rem', fontSize: '0.85rem' }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ padding: 0 }}
                onClick={() => { setMode('forgot'); setError(null); setMessage(null); }}
              >
                Forgot password?
              </button>
              <Link href="/register" style={{ color: 'var(--pitch-700)', fontWeight: 700 }}>
                Create account
              </Link>
            </div>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={handleForgot}>
            <div className="form-group">
              <label className="form-label">Email</label>
              <input
                type="email"
                required
                className="input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </div>
            <button type="submit" disabled={busy} className="btn btn-primary" style={{ width: '100%' }}>
              <KeyRound size={16} />
              <span>{busy ? 'Generating…' : 'Send Reset Code'}</span>
            </button>
            <div style={{ textAlign: 'center', marginTop: '0.9rem' }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode('login')}>
                Back to sign in
              </button>
            </div>
          </form>
        )}

        {mode === 'reset' && (
          <form onSubmit={handleReset}>
            {!isLocalReset && (
              <div className="form-group">
                <label className="form-label">Reset Code</label>
                <input
                  type="text"
                  required
                  className="input"
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                />
              </div>
            )}
            <div className="form-group">
              <label className="form-label">New Password (6+ characters)</label>
              <input
                type="password"
                required
                minLength={6}
                className="input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            <button type="submit" disabled={busy} className="btn btn-primary" style={{ width: '100%' }}>
              Update Password
            </button>
            <div style={{ textAlign: 'center', marginTop: '0.9rem' }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode('login')}>
                Back to sign in
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
