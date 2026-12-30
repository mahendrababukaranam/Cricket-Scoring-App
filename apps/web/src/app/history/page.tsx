'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Calendar, CheckCircle2, PlayCircle, Trash2, Trophy } from 'lucide-react';
import { useApp } from '@/lib/store';

export default function HistoryPage() {
  const { matchStates, deleteMatchById } = useApp();
  const [filter, setFilter] = useState<'all' | 'ongoing' | 'completed'>('all');

  const filtered = matchStates.filter((ms) => {
    if (filter === 'ongoing') return ms.status !== 'completed';
    if (filter === 'completed') return ms.status === 'completed';
    return true;
  });

  return (
    <div className="stack-lg">
      <div className="row-between">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 900 }}>Match History</h1>
          <p className="muted" style={{ margin: '0.2rem 0 0', fontSize: '0.88rem' }}>
            Reopen any completed or ongoing match scorecard.
          </p>
        </div>
        <div className="row-wrap">
          {(['all', 'ongoing', 'completed'] as const).map((f) => (
            <button
              key={f}
              type="button"
              className={`btn btn-sm ${filter === f ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setFilter(f)}
              style={{ textTransform: 'capitalize' }}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>
          <p className="muted" style={{ margin: '0 0 1rem' }}>No matches found for this filter.</p>
          <Link href="/matches/new" className="btn btn-primary">Create Match</Link>
        </div>
      ) : (
        <div className="stack-md">
          {filtered.map((ms) => (
            <div key={ms.match.id} className="card">
              <div className="row-between" style={{ marginBottom: '0.6rem' }}>
                <div className="row-wrap">
                  <span className={`badge ${ms.status === 'completed' ? 'badge-done' : ms.status === 'innings_break' ? 'badge-break' : 'badge-live'}`}>
                    {ms.status === 'completed' ? <CheckCircle2 size={11} /> : <PlayCircle size={11} />}
                    {ms.status === 'completed' ? 'Completed' : ms.status === 'innings_break' ? 'Innings Break' : ms.status === 'setup' ? 'Setup' : 'Ongoing'}
                  </span>
                  <span className="soft" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                    {ms.match.format}
                    {ms.match.oversPerInnings ? ` · ${ms.match.oversPerInnings} ov` : ''}
                  </span>
                </div>
                <span className="soft" style={{ fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Calendar size={12} />
                  {new Date(ms.match.createdAt).toLocaleDateString()}
                </span>
              </div>

              <div className="row-between" style={{ alignItems: 'flex-start' }}>
                <div style={{ flex: 1, minWidth: 220 }}>
                  <h3 className="card-title">{ms.match.name}</h3>
                  <p className="card-subtitle">{ms.match.teamA.name} vs {ms.match.teamB.name}</p>
                  <div style={{ marginTop: '0.55rem', fontSize: '0.84rem', fontWeight: 700, color: 'var(--pitch-700)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Trophy size={13} /> {ms.result.summary}
                  </div>
                </div>

                <div className="stack-sm" style={{ minWidth: 190 }}>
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
              </div>

              <div className="row-between" style={{ marginTop: '0.9rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border)' }}>
                <div className="row-wrap">
                  <Link href={`/matches/${ms.match.id}`} className="btn btn-primary btn-sm">
                    {ms.status === 'completed' ? 'Open Match' : 'Resume Scoring'}
                  </Link>
                  <Link href={`/matches/${ms.match.id}?tab=batting`} className="btn btn-secondary btn-sm">
                    Scorecard
                  </Link>
                  <Link href={`/matches/${ms.match.id}?tab=overs`} className="btn btn-secondary btn-sm">
                    Over Summary
                  </Link>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    if (window.confirm(`Delete "${ms.match.name}" permanently?`)) {
                      deleteMatchById(ms.match.id);
                    }
                  }}
                >
                  <Trash2 size={15} /> Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
