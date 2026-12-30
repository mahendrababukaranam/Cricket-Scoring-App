'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Play, Plus, Trash2 } from 'lucide-react';
import type { MatchConfig, Player } from '@cricket/engine';
import { useApp } from '@/lib/store';

export default function SelectPlayersPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { ready, getMatch, saveMatch } = useApp();
  const match = getMatch(params.id);

  const [teamAPlayers, setTeamAPlayers] = useState<Player[]>([]);
  const [teamAXI, setTeamAXI] = useState<string[]>([]);
  const [teamBPlayers, setTeamBPlayers] = useState<Player[]>([]);
  const [teamBXI, setTeamBXI] = useState<string[]>([]);
  const [strikerId, setStrikerId] = useState('');
  const [nonStrikerId, setNonStrikerId] = useState('');
  const [bowlerId, setBowlerId] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!match) return;
    setTeamAPlayers(match.teamA.players);
    setTeamAXI(match.teamA.playingXIIds);
    setTeamBPlayers(match.teamB.players);
    setTeamBXI(match.teamB.playingXIIds);

    const batXI = match.battingFirstTeamId === 'A' ? match.teamA.playingXIIds : match.teamB.playingXIIds;
    const bowlXI = match.battingFirstTeamId === 'A' ? match.teamB.playingXIIds : match.teamA.playingXIIds;
    setStrikerId(batXI[0] ?? '');
    setNonStrikerId(batXI[1] ?? '');
    setBowlerId(bowlXI[0] ?? '');
  }, [match?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ready) return <div className="card">Loading…</div>;
  if (!match) return <div className="card">Match not found.</div>;

  const isABattingFirst = match.battingFirstTeamId === 'A';
  const batXIIds = isABattingFirst ? teamAXI : teamBXI;
  const bowlXIIds = isABattingFirst ? teamBXI : teamAXI;
  const batPlayers = (isABattingFirst ? teamAPlayers : teamBPlayers).filter((p) => batXIIds.includes(p.id));
  const bowlPlayers = (isABattingFirst ? teamBPlayers : teamAPlayers).filter((p) => bowlXIIds.includes(p.id));

  const toggleXI = (team: 'A' | 'B', id: string) => {
    if (team === 'A') {
      setTeamAXI((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 11 ? [...prev, id] : prev,
      );
    } else {
      setTeamBXI((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 11 ? [...prev, id] : prev,
      );
    }
  };

  const renamePlayer = (team: 'A' | 'B', id: string, name: string) => {
    const updater = (list: Player[]) => list.map((p) => (p.id === id ? { ...p, name } : p));
    if (team === 'A') setTeamAPlayers(updater);
    else setTeamBPlayers(updater);
  };

  const addPlayer = (team: 'A' | 'B') => {
    const id = `${match.id}-${team.toLowerCase()}-${Date.now()}`;
    const p: Player = { id, name: `${team === 'A' ? match.teamA.shortName : match.teamB.shortName} Player` };
    if (team === 'A') {
      setTeamAPlayers((prev) => [...prev, p]);
      if (teamAXI.length < 11) setTeamAXI((prev) => [...prev, id]);
    } else {
      setTeamBPlayers((prev) => [...prev, p]);
      if (teamBXI.length < 11) setTeamBXI((prev) => [...prev, id]);
    }
  };

  const removePlayer = (team: 'A' | 'B', id: string) => {
    if (team === 'A') {
      setTeamAPlayers((prev) => prev.filter((p) => p.id !== id));
      setTeamAXI((prev) => prev.filter((x) => x !== id));
    } else {
      setTeamBPlayers((prev) => prev.filter((p) => p.id !== id));
      setTeamBXI((prev) => prev.filter((x) => x !== id));
    }
  };

  const handleStartMatch = () => {
    if (teamAXI.length < 2 || teamBXI.length < 2) {
      setError('Each team needs at least 2 players in the Playing XI.');
      return;
    }
    const finalStriker = batPlayers.some((p) => p.id === strikerId) ? strikerId : batPlayers[0]?.id ?? '';
    const finalNonStriker = batPlayers.some((p) => p.id === nonStrikerId && p.id !== finalStriker)
      ? nonStrikerId
      : batPlayers.find((p) => p.id !== finalStriker)?.id ?? '';
    const finalBowler = bowlPlayers.some((p) => p.id === bowlerId) ? bowlerId : bowlPlayers[0]?.id ?? '';

    if (!finalStriker || !finalNonStriker || finalStriker === finalNonStriker || !finalBowler) {
      setError('Please select two distinct opening batters and an opening bowler.');
      return;
    }

    const updated: MatchConfig = {
      ...match,
      teamA: { ...match.teamA, players: teamAPlayers, playingXIIds: teamAXI },
      teamB: { ...match.teamB, players: teamBPlayers, playingXIIds: teamBXI },
      status: 'live',
      inningsSetups:
        match.inningsSetups.length > 0
          ? match.inningsSetups
          : [
              {
                inningsNumber: 1,
                battingTeamId: match.battingFirstTeamId,
                bowlingTeamId: match.battingFirstTeamId === 'A' ? 'B' : 'A',
                openingStrikerId: finalStriker,
                openingNonStrikerId: finalNonStriker,
                openingBowlerId: finalBowler,
              },
            ],
    };

    saveMatch(updated);
    router.push(`/matches/${match.id}`);
  };

  const renderRosterCard = (team: 'A' | 'B', name: string, players: Player[], xiIds: string[]) => (
    <div className="card">
      <div className="row-between" style={{ marginBottom: '0.85rem' }}>
        <div>
          <h2 className="card-title">{name}</h2>
          <p className="card-subtitle">Playing XI selected: {xiIds.length}/11</p>
        </div>
        <button type="button" className="btn btn-sm btn-secondary" onClick={() => addPlayer(team)}>
          <Plus size={14} /> Add Player
        </button>
      </div>
      <div className="stack-sm">
        {players.map((p, idx) => {
          const checked = xiIds.includes(p.id);
          return (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggleXI(team, p.id)}
                aria-label={`Include ${p.name} in Playing XI`}
              />
              <span className="soft tabular" style={{ width: 22, fontSize: '0.8rem', fontWeight: 700 }}>
                {idx + 1}.
              </span>
              <input
                className="input"
                style={{ padding: '0.45rem 0.65rem', fontSize: '0.88rem' }}
                value={p.name}
                onChange={(e) => renamePlayer(team, p.id, e.target.value)}
              />
              {players.length > 2 && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => removePlayer(team, p.id)}
                  title="Remove player"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="stack-lg">
      <div>
        <h1 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 900 }}>Select Players & Playing XI</h1>
        <p className="muted" style={{ margin: '0.2rem 0 0', fontSize: '0.88rem' }}>
          {match.name} · {match.teamA.name} vs {match.teamB.name} · Edit names, choose Playing XI, and pick openers.
        </p>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="grid-cards grid-cards-2">
        {renderRosterCard('A', match.teamA.name, teamAPlayers, teamAXI)}
        {renderRosterCard('B', match.teamB.name, teamBPlayers, teamBXI)}
      </div>

      {match.inningsSetups.length === 0 && (
        <div className="card">
          <h2 className="card-title" style={{ marginBottom: '0.85rem' }}>
            Opening Lineup ({isABattingFirst ? match.teamA.name : match.teamB.name} batting first)
          </h2>
          <div className="form-row form-row-3">
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Opening Striker</label>
              <select className="select" value={strikerId} onChange={(e) => setStrikerId(e.target.value)}>
                {batPlayers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Opening Non-Striker</label>
              <select className="select" value={nonStrikerId} onChange={(e) => setNonStrikerId(e.target.value)}>
                {batPlayers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Opening Bowler</label>
              <select className="select" value={bowlerId} onChange={(e) => setBowlerId(e.target.value)}>
                {bowlPlayers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-primary" onClick={handleStartMatch}>
          <Play size={16} />
          <span>{match.inningsSetups.length > 0 ? 'Save Roster & Return to Match' : 'Start Live Scoring'}</span>
        </button>
      </div>
    </div>
  );
}
