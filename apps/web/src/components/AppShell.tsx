'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  History,
  LayoutDashboard,
  PlusCircle,
  RefreshCw,
  User,
} from 'lucide-react';
import { useApp } from '@/lib/store';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, syncStatus, syncNow, toast } = useApp();

  const navItems = [
    { href: '/', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/matches/new', label: 'New Match', icon: PlusCircle },
    { href: '/history', label: 'History', icon: History },
    { href: '/profile', label: 'Profile', icon: User },
  ];

  const isAuthPage = pathname === '/login' || pathname === '/register';

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <Link href="/" className="brand">
            <span className="brand-mark" aria-hidden="true">🏏</span>
            <span>PitchCalc</span>
          </Link>

          {!isAuthPage && (
            <nav className="nav-links" aria-label="Primary navigation">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === '/'
                    ? pathname === '/'
                    : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`nav-link${active ? ' active' : ''}`}
                  >
                    <Icon size={16} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          )}

          <div className="topbar-right">
            <button
              type="button"
              onClick={() => void syncNow()}
              className={`sync-pill${syncStatus === 'offline' ? ' offline' : ''}`}
              title="Click to sync offline changes now"
            >
              {syncStatus === 'syncing' ? (
                <RefreshCw size={12} />
              ) : (
                <span className="sync-dot" />
              )}
              <span>
                {syncStatus === 'syncing'
                  ? 'Syncing…'
                  : syncStatus === 'synced'
                    ? 'Synced'
                    : 'Offline'}
              </span>
            </button>
            {user ? (
              <Link href="/profile" className="nav-link" style={{ padding: '0.35rem 0.6rem' }}>
                <User size={16} />
                <span style={{ maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {user.name.split(' ')[0]}
                </span>
              </Link>
            ) : (
              !isAuthPage && (
                <Link href="/login" className="btn btn-sm btn-secondary">
                  Sign in
                </Link>
              )
            )}
          </div>
        </div>
      </header>

      <main className="main-container">{children}</main>

      {!isAuthPage && (
        <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`mobile-nav-item${active ? ' active' : ''}`}
              >
                <Icon size={19} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
