'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import {
  FORMAT_RULES,
  getFormatRules,
  resolveBattingFirstTeamId,
} from '@cricket/engine';
import type { MatchConfig, MatchFormat, Player, TossDecision } from '@cricket/engine';
import { useApp } from '@/lib/store';

function defaultRoster(prefix: string, teamShort: string): Player[] {
  return Array.from({ length: 11 }, (_, i) => ({
    id: `${prefix}-${i + 1}`,
    name: `${teamShort} Player ${i + 1}`,
  }));
}

export default function CreateMatchPage() {
  const router = useRouter();
  const { user, saveMatch } = useApp();

  const [matchName, setMatchName] = useState('Weekend Match');
  const [teamAName, setTeamAName] = useState('Team Alpha');
  const [teamBName, setTeamBName] = useState('Team Beta');
  const [format, setFormat] = useState<MatchFormat>(user?.preferredFormat ?? 'T20');
  const [overs, setOvers] = useState<number>(
    FORMAT_RULES[user?.preferredFormat ?? 'T20'].oversPerInnings ?? 20,
  );
  const [tossWinner, setTossWinner] = useState<'A' | 'B'>('A');
  const [tossDecision, setTossDecision] = useState<TossDecision>('bat');
  const [freeHitOnNoBall, setFreeHitOnNoBall] = useState(true);
  const [venue, setVenue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleFormatChange = (next: MatchFormat) => {
    setFormat(next);
    const rules = FORMAT_RULES[next];
    if (rules.oversPerInnings !== null) setOvers(rules.oversPerInnings);
    setFreeHitOnNoBall(rules.freeHitOnNoBall);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchName.trim() || !teamAName.trim() || !teamBName.trim()) {
      setError('Please enter match name and both team names.');
      return;
    }
    if (format !== 'TEST' && (!Number.isFinite(overs) || overs < 1)) {
      setError('Overs must be at least 1.');
      return;
    }

    const rules = getFormatRules(format, format === 'TEST' ? null : overs);
    const id = 'match-' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now());
    const now = new Date().toISOString();
    const shortA = teamAName.trim().slice(0, 3).toUpperCase();
    const shortB = teamBName.trim().slice(0, 3).toUpperCase();
    const playersA = defaultRoster(`${id}-a`, shortA);
    const playersB = defaultRoster(`${id}-b`, shortB);
    const battingFirstTeamId = resolveBattingFirstTeamId(tossWinner, tossDecision);

    const match: MatchConfig = {
      id,
      userId: user?.id,
      name: matchName.trim(),
      format,
      oversPerInnings: rules.oversPerInnings,
      maxInnings: rules.maxInnings,
      maxOversPerBowler: rules.maxOversPerBowler,
      freeHitOnNoBall,
      tossWinnerTeamId: tossWinner,
      tossDecision,
      battingFirstTeamId,
      venue: venue.trim() || undefined,
      teamA: {
        id: 'A',
        name: teamAName.trim(),
        shortName: shortA,
        players: playersA,
        playingXIIds: playersA.map((p) => p.id),
      },
      teamB: {
        id: 'B',
        name: teamBName.trim(),
        shortName: shortB,
        players: playersB,
        playingXIIds: playersB.map((p) => p.id),
      },
      createdAt: now,
      updatedAt: now,
      status: 'setup',
      inningsSetups: [],
      deliveries: [],
      version: 1,
    };

    saveMatch(match);
    router.push(`/matches/${id}/players`);
  };

  const battingFirstName = resolveBattingFirstTeamId(tossWinner, tossDecision) === 'A' ? teamAName : teamBName;

  return (
    <div style={{ maxWidth: 720, margin: '0 auto' }} className="stack-lg">
      <div>
        <h1 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 900 }}>Create Match</h1>
        <p className="muted" style={{ margin: '0.2rem 0 0', fontSize: '0.88rem' }}>
          Configure format, overs, teams, and toss. You will select players next.
        </p>
      </div>

      <form className="card stack-md" onSubmit={handleCreate}>
        {error && <div className="alert alert-error" style={{ marginBottom: 0 }}>{error}</div>}

        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label">Match Name</label>
          <input
            className="input"
            required
            value={matchName}
            onChange={(e) => setMatchName(e.target.value)}
            placeholder="Sunday Club Friendly"
          />
        </div>

        <div className="form-row form-row-2">
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Team A Name</label>
            <input
              className="input"
              required
              value={teamAName}
              onChange={(e) => setTeamAName(e.target.value)}
              placeholder="Mumbai Strikers"
            />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Team B Name</label>
            <input
              className="input"
              required
              value={teamBName}
              onChange={(e) => setTeamBName(e.target.value)}
              placeholder="Delhi Royals"
            />
          </div>
        </div>

        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label">Match Format</label>
          <div className="row-wrap">
            {(['T10', 'T20', 'ODI', 'TEST', 'CUSTOM'] as MatchFormat[]).map((f) => (
              <button
                key={f}
                type="button"
                className={`btn btn-sm ${format === f ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => handleFormatChange(f)}
              >
                {FORMAT_RULES[f].label}
              </button>
            ))}
          </div>
        </div>

        <div className="form-row form-row-2">
          {format !== 'TEST' && (
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Number of Overs per Innings</label>
              <input
                type="number"
                min={1}
                max={200}
                className="input"
                value={overs}
                onChange={(e) => setOvers(Math.max(1, Number(e.target.value)))}
              />
            </div>
          )}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Venue (optional)</label>
            <input
              className="input"
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              placeholder="Central Oval"
            />
          </div>
        </div>

        <div className="form-row form-row-2">
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Toss Winner</label>
            <select
              className="select"
              value={tossWinner}
              onChange={(e) => setTossWinner(e.target.value as 'A' | 'B')}
            >
              <option value="A">{teamAName || 'Team A'}</option>
              <option value="B">{teamBName || 'Team B'}</option>
            </select>
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Toss Decision</label>
            <select
              className="select"
              value={tossDecision}
              onChange={(e) => setTossDecision(e.target.value as TossDecision)}
            >
              <option value="bat">Choose to Bat</option>
              <option value="bowl">Choose to Bowl</option>
            </select>
          </div>
        </div>

        <div className="alert alert-info" style={{ marginBottom: 0 }}>
          Batting First: <strong>{battingFirstName || 'Team A'}</strong>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.88rem', fontWeight: 700, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={freeHitOnNoBall}
            onChange={(e) => setFreeHitOnNoBall(e.target.checked)}
          />
          Award Free Hit following No-Balls (ICC Playing Conditions)
        </label>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" className="btn btn-primary">
            <span>Next: Select Players & Playing XI</span>
            <ArrowRight size={16} />
          </button>
        </div>
      </form>
    </div>
  );
}
