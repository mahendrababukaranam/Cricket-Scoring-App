'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeftRight,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Flag,
  ListOrdered,
  Play,
  Radio,
  RotateCcw,
  Save,
  Trash2,
  Trophy,
  UserCog,
  Users,
  Zap,
} from 'lucide-react';
import type { DeliveryInput, ProcessedDelivery } from '@cricket/engine';
import { useApp } from '@/lib/store';
import { BallBadge } from '@/components/BallBadge';
import {
  BattingScorecard,
  BowlingScorecard,
  MatchResultPanel,
  OverByOverSummary,
} from '@/components/ScorecardPanels';
import {
  EditDeliveryModal,
  NoBallModal,
  PlayerSelectModal,
  SimpleExtraModal,
  StartNextInningsModal,
  WicketModal,
  WideModal,
} from '@/components/ScoringModals';

type MatchTab = 'live' | 'overs' | 'batting' | 'bowling' | 'result';

export default function MatchHubPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const {
    ready,
    getMatchState,
    scoreBall,
    undoBall,
    editBall,
    doSwapStrike,
    doChangeBowler,
    doSetBatters,
    doEndInnings,
    doStartInnings,
    doCompleteMatch,
    deleteMatchById,
    showToast,
  } = useApp();

  const initialTab = (searchParams.get('tab') as MatchTab | null) ?? 'live';
  const [tab, setTab] = useState<MatchTab>(initialTab);
  const [selectedInnings, setSelectedInnings] = useState<number>(1);
  const [modal, setModal] = useState<
    | null
    | 'wide'
    | 'no_ball'
    | 'bye'
    | 'leg_bye'
    | 'penalty'
    | 'wicket'
    | 'bowler'
    | 'striker'
    | 'non_striker'
    | 'next_innings'
  >(null);
  const [editingDelivery, setEditingDelivery] = useState<ProcessedDelivery | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const matchState = getMatchState(params.id);

  useEffect(() => {
    if (matchState?.currentInningsNumber) {
      setSelectedInnings(matchState.currentInningsNumber);
    }
  }, [matchState?.currentInningsNumber]);

  if (!ready) return <div className="card">Loading match…</div>;
  if (!matchState) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>
        <h2>Match not found</h2>
        <p className="muted">This match may have been deleted or created on another account.</p>
        <Link href="/" className="btn btn-primary">Back to Dashboard</Link>
      </div>
    );
  }

  const { match } = matchState;
  const liveInn = matchState.currentInnings;
  const viewedInn =
    matchState.innings.find((i) => i.inningsNumber === selectedInnings) ?? liveInn;

  if (!liveInn) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>
        <h2>{match.name}</h2>
        <p className="muted">Please select Playing XI and opening players to begin.</p>
        <Link href={`/matches/${match.id}/players`} className="btn btn-primary">
          <Users size={16} /> Select Players
        </Link>
      </div>
    );
  }

  const striker = liveInn.battingScorecard.find((b) => b.playerId === liveInn.strikerId);
  const nonStriker = liveInn.battingScorecard.find((b) => b.playerId === liveInn.nonStrikerId);
  const bowler = liveInn.bowlingScorecard.find((bw) => bw.playerId === liveInn.currentBowlerId);

  const canScore =
    !liveInn.isComplete &&
    !matchState.result.isComplete &&
    Boolean(liveInn.strikerId) &&
    Boolean(liveInn.nonStrikerId) &&
    Boolean(liveInn.currentBowlerId);

  const recordSafe = (partial: Partial<DeliveryInput>) => {
    if (!liveInn.strikerId || !liveInn.nonStrikerId || !liveInn.currentBowlerId) {
      setActionError('Select striker, non-striker, and bowler before scoring.');
      return;
    }
    try {
      setActionError(null);
      scoreBall(match.id, liveInn.inningsNumber, {
        strikerId: liveInn.strikerId,
        nonStrikerId: liveInn.nonStrikerId,
        bowlerId: liveInn.currentBowlerId,
        batRuns: 0,
        extraType: 'none',
        ...partial,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to record delivery.');
    }
  };

  const nextInningsNumber = matchState.innings.length + 1;
  const canStartNextInnings =
    liveInn.isComplete && !matchState.result.isComplete && nextInningsNumber <= match.maxInnings;
  const nextBattingTeamId: 'A' | 'B' = liveInn.battingTeamId === 'A' ? 'B' : 'A';
  const nextBowlingTeamId: 'A' | 'B' = liveInn.battingTeamId;
  const nextTarget =
    match.maxInnings <= 2 && nextInningsNumber === 2 ? liveInn.totalRuns + 1 : null;

  return (
    <div className="stack-lg">
      {/* Match Top Header */}
      <div className="row-between">
        <div>
          <div className="row-wrap" style={{ marginBottom: 4 }}>
            <span className={`badge ${matchState.status === 'completed' ? 'badge-done' : matchState.status === 'innings_break' ? 'badge-break' : 'badge-live'}`}>
              {matchState.status === 'completed' ? 'Completed' : matchState.status === 'innings_break' ? 'Innings Break' : 'Live'}
            </span>
            <span className="soft" style={{ fontSize: '0.8rem', fontWeight: 700 }}>
              {match.format}
              {match.oversPerInnings ? ` · ${match.oversPerInnings} Overs` : ''}
              {match.venue ? ` · ${match.venue}` : ''}
            </span>
          </div>
          <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 900 }}>{match.name}</h1>
        </div>
        <div className="row-wrap">
          <Link href={`/matches/${match.id}/players`} className="btn btn-sm btn-secondary">
            <Users size={14} /> Squad
          </Link>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => showToast('Match saved locally & queued for sync.')}
          >
            <Save size={14} /> Save
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => {
              if (window.confirm(`Delete "${match.name}"?`)) {
                deleteMatchById(match.id);
                router.push('/');
              }
            }}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {/* Live Scoreboard Hero */}
      <section className="scoreboard-hero">
        <div className="scoreboard-main">
          <div>
            <div className="row-wrap" style={{ marginBottom: '0.35rem' }}>
              <span style={{ fontSize: '0.92rem', fontWeight: 700, color: '#d1fae5' }}>
                {liveInn.battingTeamName} · Innings {liveInn.inningsNumber}
              </span>
              {liveInn.isFreeHit && !liveInn.isComplete && (
                <span className="free-hit-banner">
                  <Zap size={14} /> Free Hit
                </span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap' }}>
              <span className="score-big tabular">
                {liveInn.totalRuns}/{liveInn.totalWickets}
              </span>
              <span className="score-overs tabular">
                ({liveInn.oversDisplay}{match.oversPerInnings ? ` / ${match.oversPerInnings}` : ''} ov)
              </span>
            </div>
            {matchState.result.isComplete ? (
              <div style={{ marginTop: '0.45rem', color: '#fde68a', fontWeight: 800, fontSize: '0.98rem' }}>
                🏆 {matchState.result.summary}
              </div>
            ) : liveInn.target !== null ? (
              <div style={{ marginTop: '0.45rem', color: '#fde68a', fontWeight: 700, fontSize: '0.92rem' }} className="tabular">
                Need {liveInn.remainingRuns} runs in {liveInn.remainingBalls ?? '—'} balls (Target {liveInn.target})
              </div>
            ) : null}
          </div>

          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.06em', color: '#a7f3d0', fontWeight: 700 }}>
              Last 6 Deliveries
            </div>
            <div className="ball-row" style={{ marginTop: '0.4rem', justifyContent: 'flex-end' }}>
              {liveInn.lastSixDeliveries.length === 0 ? (
                <span style={{ fontSize: '0.82rem', color: '#a7f3d0' }}>No balls yet</span>
              ) : (
                liveInn.lastSixDeliveries.map((d) => (
                  <BallBadge
                    key={d.event.clientEventId}
                    delivery={d}
                    onClick={() => setEditingDelivery(d)}
                  />
                ))
              )}
            </div>
          </div>
        </div>

        <div className="stat-strip">
          <div className="stat-box">
            <div className="stat-label">CRR</div>
            <div className="stat-value tabular">{liveInn.runRate.toFixed(2)}</div>
          </div>
          <div className="stat-box">
            <div className="stat-label">RRR</div>
            <div className="stat-value tabular">
              {liveInn.requiredRunRate !== null ? liveInn.requiredRunRate.toFixed(2) : '—'}
            </div>
          </div>
          <div className="stat-box">
            <div className="stat-label">Target</div>
            <div className="stat-value tabular">{liveInn.target ?? '—'}</div>
          </div>
          <div className="stat-box">
            <div className="stat-label">Extras</div>
            <div className="stat-value tabular">{liveInn.extras.total}</div>
          </div>
          <div className="stat-box">
            <div className="stat-label">Current Ball</div>
            <div className="stat-value tabular">
              Ov {liveInn.currentOverNumber} · {liveInn.currentBallNumber}/6
            </div>
          </div>
        </div>
      </section>

      {/* Navigation Tabs across Live, Over Summary, Batting, Bowling, Result */}
      <div className="tabs" role="tablist">
        {[
          { id: 'live', label: 'Live Scoring', icon: Radio },
          { id: 'overs', label: 'Over-by-Over', icon: ListOrdered },
          { id: 'batting', label: 'Batting Scorecard', icon: ClipboardList },
          { id: 'bowling', label: 'Bowling Scorecard', icon: BarChart3 },
          { id: 'result', label: 'Match Result', icon: Trophy },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={`tab-btn${tab === item.id ? ' active' : ''}`}
              onClick={() => setTab(item.id as MatchTab)}
            >
              <Icon size={16} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Innings switcher on scorecard/over tabs */}
      {tab !== 'live' && tab !== 'result' && matchState.innings.length > 1 && (
        <div className="row-wrap">
          {matchState.innings.map((inn) => (
            <button
              key={inn.inningsNumber}
              type="button"
              className={`btn btn-sm ${selectedInnings === inn.inningsNumber ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setSelectedInnings(inn.inningsNumber)}
            >
              Innings {inn.inningsNumber}: {inn.battingTeamName} ({inn.totalRuns}/{inn.totalWickets})
            </button>
          ))}
        </div>
      )}

      {/* TAB 1: LIVE SCORING */}
      {tab === 'live' && (
        <div className="stack-lg">
          {actionError && <div className="alert alert-error" style={{ marginBottom: 0 }}>{actionError}</div>}

          {canStartNextInnings && (
            <div className="alert alert-warn row-between" style={{ marginBottom: 0 }}>
              <span>
                Innings {liveInn.inningsNumber} complete ({liveInn.totalRuns}/{liveInn.totalWickets} in {liveInn.oversDisplay} ov).
                {nextTarget ? ` Target set: ${nextTarget}.` : ''}
              </span>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setModal('next_innings')}>
                <Play size={14} /> Start Innings {nextInningsNumber}
              </button>
            </div>
          )}

          {liveInn.needsNewBatter && !liveInn.isComplete && (
            <div className="alert alert-warn row-between" style={{ marginBottom: 0 }}>
              <span>A wicket fell — select the incoming batter to continue scoring.</span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setModal(!liveInn.strikerId ? 'striker' : 'non_striker')}
              >
                Select Incoming Batter
              </button>
            </div>
          )}

          {liveInn.needsNewBowler && !liveInn.isComplete && (
            <div className="alert alert-info row-between" style={{ marginBottom: 0 }}>
              <span>Over {liveInn.completedOvers} complete! Select the next bowler.</span>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setModal('bowler')}>
                Select Bowler
              </button>
            </div>
          )}

          {/* Active Crease: Batters + Bowler */}
          <div className="crease-grid">
            <div className="card card-compact stack-sm">
              <div className="row-between">
                <strong style={{ fontSize: '0.82rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
                  Batters at Crease
                </strong>
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  disabled={!liveInn.strikerId || !liveInn.nonStrikerId || liveInn.isComplete}
                  onClick={() => doSwapStrike(match.id, liveInn.inningsNumber)}
                >
                  <ArrowLeftRight size={13} /> Swap Strike
                </button>
              </div>

              <div className="player-row striker">
                <div>
                  <div style={{ fontWeight: 800 }}>
                    {striker?.name ?? 'Select Striker'} <span style={{ color: 'var(--pitch-700)' }}>*</span>
                  </div>
                  <div className="soft" style={{ fontSize: '0.75rem' }}>Striker</div>
                </div>
                <div className="row-wrap">
                  <div className="tabular" style={{ textAlign: 'right' }}>
                    <strong>{striker?.runs ?? 0}</strong>{' '}
                    <span className="muted">({striker?.balls ?? 0})</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setModal('striker')}
                    title="Change striker"
                  >
                    <UserCog size={14} />
                  </button>
                </div>
              </div>

              <div className="player-row">
                <div>
                  <div style={{ fontWeight: 700 }}>{nonStriker?.name ?? 'Select Non-Striker'}</div>
                  <div className="soft" style={{ fontSize: '0.75rem' }}>Non-striker</div>
                </div>
                <div className="row-wrap">
                  <div className="tabular" style={{ textAlign: 'right' }}>
                    <strong>{nonStriker?.runs ?? 0}</strong>{' '}
                    <span className="muted">({nonStriker?.balls ?? 0})</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setModal('non_striker')}
                    title="Change non-striker"
                  >
                    <UserCog size={14} />
                  </button>
                </div>
              </div>
            </div>

            <div className="card card-compact stack-sm">
              <div className="row-between">
                <strong style={{ fontSize: '0.82rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
                  Current Bowler
                </strong>
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  disabled={liveInn.isComplete}
                  onClick={() => setModal('bowler')}
                >
                  Change Bowler
                </button>
              </div>
              <div className="player-row" style={{ flex: 1 }}>
                <div>
                  <div style={{ fontWeight: 800 }}>{bowler?.name ?? 'Select Bowler'}</div>
                  <div className="muted tabular" style={{ fontSize: '0.8rem' }}>
                    Econ: {bowler && bowler.legalBalls > 0 ? bowler.economy.toFixed(2) : '—'} · WD {bowler?.wides ?? 0} · NB {bowler?.noBalls ?? 0}
                  </div>
                </div>
                <div className="tabular" style={{ fontWeight: 900, fontSize: '1.1rem' }}>
                  {bowler?.wickets ?? 0}/{bowler?.runs ?? 0}{' '}
                  <span className="muted" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                    ({bowler?.overs ?? '0.0'})
                  </span>
                </div>
              </div>
              <div className="soft" style={{ fontSize: '0.78rem' }}>
                This over:{' '}
                {liveInn.currentOverDeliveries.length === 0
                  ? '—'
                  : liveInn.currentOverDeliveries.map((d) => d.displayLabel).join(', ')}
              </div>
            </div>
          </div>

          {/* Scoring Keypad */}
          <div className="card stack-md">
            <div className="row-between">
              <h2 className="card-title" style={{ margin: 0 }}>Ball-by-Ball Scoring</h2>
              <span className="soft" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                Over {liveInn.currentOverNumber} · Legal balls: {liveInn.currentBallNumber}/6
              </span>
            </div>

            <div className="run-grid">
              {[0, 1, 2, 3, 4, 5, 6].map((runs) => (
                <button
                  key={runs}
                  type="button"
                  disabled={!canScore}
                  className={`score-btn${runs === 0 ? ' dot' : runs === 4 ? ' four' : runs === 6 ? ' six' : ''}`}
                  onClick={() => recordSafe({ extraType: 'none', batRuns: runs })}
                >
                  <span>{runs}</span>
                </button>
              ))}
            </div>

            <div className="extras-grid">
              <button type="button" disabled={!canScore} className="extra-btn wide" onClick={() => setModal('wide')}>
                Wide
              </button>
              <button type="button" disabled={!canScore} className="extra-btn noball" onClick={() => setModal('no_ball')}>
                No Ball
              </button>
              <button type="button" disabled={!canScore} className="extra-btn bye" onClick={() => setModal('bye')}>
                Bye
              </button>
              <button type="button" disabled={!canScore} className="extra-btn bye" onClick={() => setModal('leg_bye')}>
                Leg Bye
              </button>
              <button type="button" disabled={!canScore} className="extra-btn penalty" onClick={() => setModal('penalty')}>
                Penalty
              </button>
              <button type="button" disabled={!canScore} className="extra-btn wicket" onClick={() => setModal('wicket')}>
                Wicket
              </button>
            </div>

            {/* Match Control Actions */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.55rem',
                paddingTop: '0.75rem',
                borderTop: '1px solid var(--border)',
              }}
            >
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={liveInn.processedDeliveries.length === 0}
                onClick={() => undoBall(match.id, liveInn.inningsNumber)}
              >
                <RotateCcw size={14} /> Undo Last Ball
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={liveInn.processedDeliveries.length === 0}
                onClick={() =>
                  setEditingDelivery(liveInn.processedDeliveries[liveInn.processedDeliveries.length - 1])
                }
              >
                Edit Previous Ball
              </button>
              {!liveInn.isComplete && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    if (window.confirm(`End Innings ${liveInn.inningsNumber} now?`)) {
                      doEndInnings(match.id, liveInn.inningsNumber, match.format === 'TEST' ? 'declared' : 'manual_end');
                    }
                  }}
                >
                  <Flag size={14} /> {match.format === 'TEST' ? 'Declare Innings' : 'End Innings'}
                </button>
              )}
              {canStartNextInnings && (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setModal('next_innings')}>
                  <Play size={14} /> Start Innings {nextInningsNumber}
                </button>
              )}
              {!matchState.result.isComplete && (
                <button
                  type="button"
                  className="btn btn-amber btn-sm"
                  onClick={() => {
                    if (window.confirm('Mark this match as completed?')) {
                      doCompleteMatch(match.id);
                      setTab('result');
                    }
                  }}
                >
                  <CheckCircle2 size={14} /> Complete Match
                </button>
              )}
            </div>
          </div>

          {/* Current Over Preview */}
          {liveInn.overs.length > 0 && (
            <OverByOverSummary
              innings={{ ...liveInn, overs: liveInn.overs.slice(-2) }}
              onEditDelivery={(d) => setEditingDelivery(d)}
            />
          )}
        </div>
      )}

      {/* TAB 2: OVER-BY-OVER SUMMARY */}
      {tab === 'overs' && viewedInn && (
        <OverByOverSummary innings={viewedInn} onEditDelivery={(d) => setEditingDelivery(d)} />
      )}

      {/* TAB 3: BATTING SCORECARD */}
      {tab === 'batting' && viewedInn && <BattingScorecard innings={viewedInn} />}

      {/* TAB 4: BOWLING SCORECARD */}
      {tab === 'bowling' && viewedInn && <BowlingScorecard innings={viewedInn} />}

      {/* TAB 5: MATCH RESULT */}
      {tab === 'result' && <MatchResultPanel matchState={matchState} />}

      {/* Modals */}
      {modal === 'wide' && (
        <WideModal
          onClose={() => setModal(null)}
          onSubmit={(extraRuns, isBoundary) => {
            recordSafe({ extraType: 'wide', extraRuns, isBoundary });
            setModal(null);
          }}
        />
      )}

      {modal === 'no_ball' && (
        <NoBallModal
          freeHitEnabled={match.freeHitOnNoBall}
          onClose={() => setModal(null)}
          onSubmit={({ batRuns, extraRuns, noBallSubType, isBoundary }) => {
            recordSafe({ extraType: 'no_ball', batRuns, extraRuns, noBallSubType, isBoundary });
            setModal(null);
          }}
        />
      )}

      {(modal === 'bye' || modal === 'leg_bye' || modal === 'penalty') && (
        <SimpleExtraModal
          type={modal}
          onClose={() => setModal(null)}
          onSubmit={(runs) => {
            recordSafe({ extraType: modal, extraRuns: runs });
            setModal(null);
          }}
        />
      )}

      {modal === 'wicket' && (
        <WicketModal
          innings={liveInn}
          onClose={() => setModal(null)}
          onSubmit={(partial) => {
            recordSafe(partial);
            setModal(null);
          }}
        />
      )}

      {modal === 'bowler' && (
        <PlayerSelectModal
          title="Select Bowler"
          subtitle="Choose who bowls next (cannot bowl consecutive overs)."
          players={liveInn.availableBowlers}
          selectedId={liveInn.currentBowlerId}
          warnId={liveInn.lastCompletedBowlerId}
          onClose={() => setModal(null)}
          onSelect={(bowlerId) => {
            doChangeBowler(match.id, liveInn.inningsNumber, bowlerId);
            setModal(null);
          }}
        />
      )}

      {modal === 'striker' && (
        <PlayerSelectModal
          title="Select Striker"
          players={liveInn.availableBatters.concat(
            liveInn.strikerId
              ? liveInn.battingScorecard
                  .filter((b) => b.playerId === liveInn.strikerId)
                  .map((b) => ({ id: b.playerId, name: b.name }))
              : [],
          )}
          selectedId={liveInn.strikerId}
          onClose={() => setModal(null)}
          onSelect={(id) => {
            doSetBatters(match.id, liveInn.inningsNumber, id, undefined);
            setModal(null);
          }}
        />
      )}

      {modal === 'non_striker' && (
        <PlayerSelectModal
          title="Select Non-Striker"
          players={liveInn.availableBatters.concat(
            liveInn.nonStrikerId
              ? liveInn.battingScorecard
                  .filter((b) => b.playerId === liveInn.nonStrikerId)
                  .map((b) => ({ id: b.playerId, name: b.name }))
              : [],
          )}
          selectedId={liveInn.nonStrikerId}
          onClose={() => setModal(null)}
          onSelect={(id) => {
            doSetBatters(match.id, liveInn.inningsNumber, undefined, id);
            setModal(null);
          }}
        />
      )}

      {modal === 'next_innings' && (
        <StartNextInningsModal
          match={match}
          nextInningsNumber={nextInningsNumber}
          battingTeamId={nextBattingTeamId}
          bowlingTeamId={nextBowlingTeamId}
          target={nextTarget}
          onClose={() => setModal(null)}
          onStart={(setup) => {
            doStartInnings(match.id, setup);
            setModal(null);
          }}
        />
      )}

      {editingDelivery && (
        <EditDeliveryModal
          delivery={editingDelivery}
          onClose={() => setEditingDelivery(null)}
          onSave={(patch) => {
            editBall(match.id, editingDelivery.event.clientEventId, patch);
            setEditingDelivery(null);
          }}
        />
      )}
    </div>
  );
}
