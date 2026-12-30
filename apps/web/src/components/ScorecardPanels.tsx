'use client';

import React from 'react';
import { Pencil, Trophy } from 'lucide-react';
import type { InningsState, MatchState, ProcessedDelivery } from '@cricket/engine';
import { BallBadge } from './BallBadge';

export function BattingScorecard({ innings }: { innings: InningsState }) {
  return (
    <div className="stack-lg">
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">{innings.battingTeamName} Batting</h3>
            <p className="card-subtitle tabular">
              {innings.totalRuns}/{innings.totalWickets} ({innings.oversDisplay} ov) · RR {innings.runRate.toFixed(2)}
            </p>
          </div>
        </div>

        <div className="table-wrap">
          <table className="cricket-table">
            <thead>
              <tr>
                <th>Batter</th>
                <th>Dismissal</th>
                <th className="num">R</th>
                <th className="num">B</th>
                <th className="num">4s</th>
                <th className="num">6s</th>
                <th className="num">SR</th>
              </tr>
            </thead>
            <tbody>
              {innings.battingScorecard.map((b) => (
                <tr key={b.playerId}>
                  <td style={{ fontWeight: b.isCurrentlyBatting ? 800 : 600, whiteSpace: 'nowrap' }}>
                    {b.name}
                    {b.isOnStrike ? ' *' : ''}
                  </td>
                  <td className="muted" style={{ fontSize: '0.82rem' }}>
                    {b.status === 'yet_to_bat' ? 'Yet to bat' : b.dismissalText}
                  </td>
                  <td className="num" style={{ fontWeight: 800 }}>{b.runs}</td>
                  <td className="num muted">{b.balls}</td>
                  <td className="num muted">{b.fours}</td>
                  <td className="num muted">{b.sixes}</td>
                  <td className="num muted">{b.balls > 0 ? b.strikeRate.toFixed(1) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div
          style={{
            marginTop: '1rem',
            paddingTop: '0.85rem',
            borderTop: '1px solid var(--border)',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: '0.75rem',
            fontSize: '0.88rem',
          }}
        >
          <div>
            <strong>Extras: {innings.extras.total}</strong>{' '}
            <span className="muted tabular">
              (wd {innings.extras.wides}, nb {innings.extras.noBalls}, b {innings.extras.byes}, lb {innings.extras.legByes}
              {innings.extras.penalty > 0 ? `, pen ${innings.extras.penalty}` : ''})
            </span>
          </div>
          <div className="tabular">
            <strong>
              Total: {innings.totalRuns}/{innings.totalWickets}
            </strong>{' '}
            <span className="muted">({innings.oversDisplay} overs)</span>
          </div>
        </div>
      </div>

      {/* Fall of Wickets */}
      <div className="card">
        <h3 className="card-title" style={{ marginBottom: '0.75rem' }}>Fall of Wickets</h3>
        {innings.fallOfWickets.length === 0 ? (
          <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>No wickets fallen yet.</p>
        ) : (
          <div className="row-wrap">
            {innings.fallOfWickets.map((fow) => (
              <div
                key={fow.wicketNumber}
                style={{
                  background: 'var(--surface-alt)',
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  padding: '0.45rem 0.7rem',
                  fontSize: '0.82rem',
                }}
              >
                <strong className="tabular">{fow.score}/{fow.wicketNumber}</strong>{' '}
                <span>{fow.dismissedBatterName}</span>{' '}
                <span className="muted tabular">({fow.overs})</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Partnerships */}
      <div className="card">
        <h3 className="card-title" style={{ marginBottom: '0.75rem' }}>Partnerships</h3>
        {innings.partnerships.length === 0 ? (
          <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>No partnerships recorded yet.</p>
        ) : (
          <div className="stack-sm">
            {innings.partnerships.map((p) => (
              <div
                key={`${p.number}-${p.batter1Id}-${p.batter2Id}`}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr auto 1fr',
                  alignItems: 'center',
                  gap: '0.65rem',
                  padding: '0.6rem 0.75rem',
                  borderRadius: 10,
                  background: p.isUnbroken ? 'var(--pitch-50)' : 'var(--surface-alt)',
                  border: `1px solid ${p.isUnbroken ? 'var(--pitch-600)' : 'var(--border)'}`,
                  fontSize: '0.84rem',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700 }}>{p.batter1Name}</div>
                  <div className="muted tabular">{p.batter1Runs} ({p.batter1Balls})</div>
                </div>
                <div style={{ textAlign: 'center' }}>
                  <div className="tabular" style={{ fontWeight: 900, fontSize: '0.95rem' }}>
                    {p.runs}{p.isUnbroken ? '*' : ''} <span className="muted" style={{ fontWeight: 600 }}>({p.balls})</span>
                  </div>
                  <div className="soft" style={{ fontSize: '0.7rem' }}>
                    {p.isUnbroken ? 'Active' : p.wicketLabel}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 700 }}>{p.batter2Name}</div>
                  <div className="muted tabular">{p.batter2Runs} ({p.batter2Balls})</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function BowlingScorecard({ innings }: { innings: InningsState }) {
  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h3 className="card-title">{innings.bowlingTeamName} Bowling</h3>
          <p className="card-subtitle tabular">
            Extras conceded: {innings.extras.total} (wd {innings.extras.wides}, nb {innings.extras.noBalls})
          </p>
        </div>
      </div>

      {innings.bowlingScorecard.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>No overs bowled yet.</p>
      ) : (
        <div className="table-wrap">
          <table className="cricket-table">
            <thead>
              <tr>
                <th>Bowler</th>
                <th className="num">O</th>
                <th className="num">M</th>
                <th className="num">R</th>
                <th className="num">W</th>
                <th className="num">Econ</th>
                <th className="num">WD</th>
                <th className="num">NB</th>
              </tr>
            </thead>
            <tbody>
              {innings.bowlingScorecard.map((bw) => (
                <tr key={bw.playerId}>
                  <td style={{ fontWeight: bw.playerId === innings.currentBowlerId ? 800 : 600, whiteSpace: 'nowrap' }}>
                    {bw.name}
                    {bw.playerId === innings.currentBowlerId && !innings.isComplete ? ' *' : ''}
                  </td>
                  <td className="num">{bw.overs}</td>
                  <td className="num muted">{bw.maidens}</td>
                  <td className="num">{bw.runs}</td>
                  <td className="num" style={{ fontWeight: 800, color: bw.wickets > 0 ? 'var(--accent-wicket)' : 'inherit' }}>
                    {bw.wickets}
                  </td>
                  <td className="num muted">{bw.legalBalls > 0 ? bw.economy.toFixed(2) : '—'}</td>
                  <td className="num muted">{bw.wides}</td>
                  <td className="num muted">{bw.noBalls}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function OverByOverSummary({
  innings,
  onEditDelivery,
}: {
  innings: InningsState;
  onEditDelivery?: (delivery: ProcessedDelivery) => void;
}) {
  if (innings.overs.length === 0) {
    return (
      <div className="card">
        <h3 className="card-title">Over-by-Over Summary</h3>
        <p className="muted" style={{ marginTop: '0.5rem' }}>
          No deliveries recorded yet. Score the first ball to see over breakdowns.
        </p>
      </div>
    );
  }

  return (
    <div className="stack-md">
      {[...innings.overs].reverse().map((over) => (
        <div
          key={over.overNumber}
          className={`over-card${!over.isComplete ? ' current' : ''}`}
        >
          <div className="row-between" style={{ marginBottom: '0.65rem' }}>
            <div>
              <strong style={{ fontSize: '0.98rem' }}>
                Over {over.overNumber}
              </strong>{' '}
              <span className="muted" style={{ fontSize: '0.85rem' }}>
                · {over.bowlerName}
              </span>{' '}
              {over.isMaiden && (
                <span className="badge badge-live" style={{ marginLeft: '0.3rem' }}>
                  Maiden
                </span>
              )}
              {!over.isComplete && (
                <span className="badge badge-break" style={{ marginLeft: '0.3rem' }}>
                  In progress
                </span>
              )}
            </div>
            <div className="tabular" style={{ fontWeight: 800, fontSize: '0.9rem' }}>
              {over.runs} {over.runs === 1 ? 'run' : 'runs'}
              {over.wickets > 0 ? `, ${over.wickets} wkt` : ''}
              {over.extras > 0 ? `, ${over.extras} ext` : ''}
              <span className="muted" style={{ marginLeft: '0.55rem', fontWeight: 700 }}>
                Total: {over.scoreAfterOver}
              </span>
            </div>
          </div>

          <div className="ball-row">
            {over.deliveries.map((d) => (
              <div key={d.event.clientEventId} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                <BallBadge
                  delivery={d}
                  onClick={onEditDelivery ? () => onEditDelivery(d) : undefined}
                />
              </div>
            ))}
          </div>

          {onEditDelivery && (
            <div className="soft" style={{ fontSize: '0.74rem', marginTop: '0.55rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Pencil size={11} /> Tap any ball to edit that delivery
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export function MatchResultPanel({ matchState }: { matchState: MatchState }) {
  return (
    <div className="stack-lg">
      <div
        className="scoreboard-hero"
        style={{ textAlign: 'center', padding: '2rem 1.25rem' }}
      >
        <div style={{ position: 'relative', zIndex: 1 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: '50%',
              background: 'rgba(245, 158, 11, 0.22)',
              color: '#fcd34d',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '0.75rem',
            }}
          >
            <Trophy size={28} />
          </div>
          <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.65rem', fontWeight: 900 }}>
            {matchState.result.summary}
          </h2>
          <p style={{ margin: 0, color: '#a7f3d0', fontSize: '0.92rem' }}>
            {matchState.match.name} · {matchState.match.format}
            {matchState.match.oversPerInnings ? ` (${matchState.match.oversPerInnings} ov)` : ''}
          </p>
        </div>
      </div>

      <div className="grid-cards grid-cards-2">
        {matchState.innings.map((inn) => (
          <div key={inn.inningsNumber} className="card">
            <div className="row-between">
              <div>
                <div className="soft" style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase' }}>
                  Innings {inn.inningsNumber}
                </div>
                <h3 className="card-title" style={{ marginTop: 2 }}>{inn.battingTeamName}</h3>
              </div>
              <div className="tabular" style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '1.75rem', fontWeight: 900 }}>
                  {inn.totalRuns}/{inn.totalWickets}
                </div>
                <div className="muted" style={{ fontSize: '0.82rem' }}>
                  {inn.oversDisplay} ov · RR {inn.runRate.toFixed(2)}
                </div>
              </div>
            </div>
            <div style={{ marginTop: '0.75rem', fontSize: '0.82rem' }} className="muted">
              Extras: {inn.extras.total} (wd {inn.extras.wides}, nb {inn.extras.noBalls}, b {inn.extras.byes}, lb {inn.extras.legByes})
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
