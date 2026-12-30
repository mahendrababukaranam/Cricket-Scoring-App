'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  History,
  PlayCircle,
  PlusCircle,
  Trash2,
  Trophy,
} from 'lucide-react';
import { useApp } from '@/lib/store';

export default function DashboardPage() {
  const { ready, user, matchStates, deleteMatchById } = useApp();

  if (!ready) {
    return <div className="card">Loading PitchCalc…</div>;
  }

  const ongoing = matchStates.filter((m) => m.status !== 'completed');
  const completed = matchStates.filter((m) => m.status === 'completed');

  return (
    <div className="stack-lg">
      {/* Hero Banner */}
      <section className="scoreboard-hero" style={{ padding: '1.65rem' }}>
        <div className="scoreboard-main" style={{ alignItems: 'center' }}>
          <div>
            <div style={{ color: '#a7f3d0', fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em' }}>
              {user ? `Welcome back, ${user.name}` : 'Personal Cricket Scorer'}
            </div>
            <h1 style={{ margin: '0.3rem 0 0.4rem', fontSize: 'clamp(1.6rem, 4vw, 2.2rem)', fontWeight: 900, letterSpacing: '-0.02em' }}>
              Cricket Score Calculator
            </h1>
            <p style={{ margin: 0, color: '#d1fae5', fontSize: '0.92rem', maxWidth: 520 }}>
              Accurate ball-by-ball and over-by-over scoring powered by MCC Laws of Cricket — works offline and syncs across your devices.
            </p>
          </div>
          <div className="row-wrap">
            <Link href="/matches/new" className="btn btn-amber">
              <PlusCircle size={18} />
              <span>Create Match</span>
            </Link>
            {!user && (
              <Link href="/login" className="btn btn-secondary">
                Sign In / Register
              </Link>
            )}
          </div>
        </div>

        <div className="stat-strip">
          <div className="stat-box">
            <div className="stat-label">Total Matches</div>
            <div className="stat-value tabular">{matchStates.length}</div>
          </div>
          <div className="stat-box">
            <div className="stat-label">Ongoing</div>
            <div className="stat-value tabular">{ongoing.length}</div>
          </div>
          <div className="stat-box">
            <div className="stat-label">Completed</div>
            <div className="stat-value tabular">{completed.length}</div>
          </div>
          <div className="stat-box">
            <div className="stat-label">Default Format</div>
            <div className="stat-value">{user?.preferredFormat ?? 'T20'}</div>
          </div>
        </div>
      </section>

      {/* Ongoing Matches */}
      <section className="stack-md">
        <div className="row-between">
          <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>Ongoing Matches</h2>
          <Link href="/matches/new" className="btn btn-sm btn-primary">
            <PlusCircle size={15} /> New Match
          </Link>
        </div>

        {ongoing.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: '2rem 1rem' }}>
            <PlayCircle size={32} style={{ color: 'var(--pitch-600)', marginBottom: '0.5rem' }} />
            <h3 style={{ margin: '0 0 0.35rem' }}>No ongoing matches</h3>
            <p className="muted" style={{ margin: '0 0 1rem', fontSize: '0.88rem' }}>
              Start scoring a T10, T20, ODI, Test, or custom overs match in seconds.
            </p>
            <Link href="/matches/new" className="btn btn-primary">
              <PlusCircle size={16} /> Create Your First Match
            </Link>
          </div>
        ) : (
          <div className="grid-cards grid-cards-2">
            {ongoing.map((ms) => {
              const inn = ms.currentInnings;
              return (
                <div key={ms.match.id} className="card">
                  <div className="row-between" style={{ marginBottom: '0.6rem' }}>
                    <span className={`badge ${ms.status === 'innings_break' ? 'badge-break' : ms.status === 'setup' ? 'badge-setup' : 'badge-live'}`}>
                      {ms.status === 'innings_break' ? 'Innings Break' : ms.status === 'setup' ? 'Setup' : 'Live'}
                    </span>
                    <span className="soft" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                      {ms.match.format}
                      {ms.match.oversPerInnings ? ` · ${ms.match.oversPerInnings} ov` : ''}
                    </span>
                  </div>
                  <h3 className="card-title">{ms.match.name}</h3>
                  <p className="card-subtitle" style={{ marginBottom: '0.75rem' }}>
                    {ms.match.teamA.name} vs {ms.match.teamB.name}
                  </p>

                  {inn ? (
                    <div
                      style={{
                        background: 'var(--surface-alt)',
                        border: '1px solid var(--border)',
                        borderRadius: 10,
                        padding: '0.65rem 0.85rem',
                        marginBottom: '0.85rem',
                      }}
                    >
                      <div className="row-between">
                        <strong>{inn.battingTeamName}</strong>
                        <span className="tabular" style={{ fontSize: '1.15rem', fontWeight: 900 }}>
                          {inn.totalRuns}/{inn.totalWickets}{' '}
                          <span className="muted" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                            ({inn.oversDisplay})
                          </span>
                        </span>
                      </div>
                      <div className="muted" style={{ fontSize: '0.78rem', marginTop: 4 }}>
                        {ms.result.summary}
                      </div>
                    </div>
                  ) : (
                    <p className="muted" style={{ fontSize: '0.84rem', marginBottom: '0.85rem' }}>
                      Select players and opening lineup to start scoring.
                    </p>
                  )}

                  <div className="row-between">
                    <Link
                      href={ms.status === 'setup' ? `/matches/${ms.match.id}/players` : `/matches/${ms.match.id}`}
                      className="btn btn-primary btn-sm"
                    >
                      <span>{ms.status === 'setup' ? 'Select Players' : 'Resume Scoring'}</span>
                      <ArrowRight size={14} />
                    </Link>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        if (window.confirm(`Delete "${ms.match.name}"?`)) {
                          deleteMatchById(ms.match.id);
                        }
                      }}
                      title="Delete match"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent Completed Matches */}
      <section className="stack-md">
        <div className="row-between">
          <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>Recent Completed Matches</h2>
          <Link href="/history" className="btn btn-sm btn-secondary">
            <History size={14} /> View All History
          </Link>
        </div>

        {completed.length === 0 ? (
          <div className="card">
            <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
              Completed matches will appear here with full scorecards and results.
            </p>
          </div>
        ) : (
          <div className="grid-cards grid-cards-2">
            {completed.slice(0, 4).map((ms) => (
              <Link key={ms.match.id} href={`/matches/${ms.match.id}?tab=result`} className="card">
                <div className="row-between" style={{ marginBottom: '0.45rem' }}>
                  <span className="badge badge-done">
                    <CheckCircle2 size={11} /> Completed
                  </span>
                  <span className="soft" style={{ fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Calendar size={12} /> {new Date(ms.match.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <h3 className="card-title">{ms.match.name}</h3>
                <div className="stack-sm" style={{ marginTop: '0.6rem' }}>
                  {ms.innings.map((inn) => (
                    <div key={inn.inningsNumber} className="row-between" style={{ fontSize: '0.88rem' }}>
                      <span>{inn.battingTeamName}</span>
                      <strong className="tabular">
                        {inn.totalRuns}/{inn.totalWickets}{' '}
                        <span className="muted" style={{ fontWeight: 600 }}>({inn.oversDisplay})</span>
                      </strong>
                    </div>
                  ))}
                </div>
                <div style={{ marginTop: '0.65rem', fontSize: '0.82rem', fontWeight: 700, color: 'var(--pitch-700)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Trophy size={13} /> {ms.result.summary}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
