'use client';

import React, { useState } from 'react';
import { X } from 'lucide-react';
import { DISMISSAL_OPTIONS, isDismissalAllowed } from '@cricket/engine';
import type {
  DeliveryInput,
  DismissalType,
  ExtraType,
  InningsSetup,
  InningsState,
  MatchConfig,
  NoBallSubType,
  Player,
  ProcessedDelivery,
} from '@cricket/engine';

function ModalFrame({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="row-between" style={{ marginBottom: '0.9rem' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>{title}</h3>
            {subtitle && <p className="muted" style={{ margin: '0.15rem 0 0', fontSize: '0.82rem' }}>{subtitle}</p>}
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function WideModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (extraRuns: number, isBoundary: boolean) => void;
}) {
  const [customRuns, setCustomRuns] = useState(2);
  return (
    <ModalFrame
      title="Wide Delivery"
      subtitle="Does not count as a legal ball. Free hit carries forward."
      onClose={onClose}
    >
      <div className="stack-md">
        <div className="modal-option-grid">
          <button type="button" className="btn btn-secondary" style={{ height: 52 }} onClick={() => onSubmit(0, false)}>
            Wide (1 run)
          </button>
          <button type="button" className="btn btn-secondary" style={{ height: 52 }} onClick={() => onSubmit(1, false)}>
            Wide + 1 (2 runs)
          </button>
          <button type="button" className="btn btn-secondary" style={{ height: 52 }} onClick={() => onSubmit(2, false)}>
            Wide + 2 (3 runs)
          </button>
          <button type="button" className="btn btn-amber" style={{ height: 52 }} onClick={() => onSubmit(4, true)}>
            Wide + Boundary (5)
          </button>
        </div>
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.85rem' }}>
          <label className="form-label">Wide + Additional Runs</label>
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.35rem' }}>
            <input
              type="number"
              min={0}
              max={10}
              className="input"
              value={customRuns}
              onChange={(e) => setCustomRuns(Math.max(0, Number(e.target.value)))}
            />
            <button type="button" className="btn btn-primary" onClick={() => onSubmit(customRuns, false)}>
              Add ({1 + customRuns})
            </button>
          </div>
        </div>
      </div>
    </ModalFrame>
  );
}

export function NoBallModal({
  freeHitEnabled,
  onClose,
  onSubmit,
}: {
  freeHitEnabled: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    batRuns: number;
    extraRuns: number;
    noBallSubType: NoBallSubType;
    isBoundary: boolean;
  }) => void;
}) {
  const [subType, setSubType] = useState<NoBallSubType>('bat');
  const [runs, setRuns] = useState(1);

  return (
    <ModalFrame
      title="No Ball"
      subtitle={
        freeHitEnabled
          ? 'Adds 1 penalty run, does not count as legal ball, awards Free Hit next ball.'
          : 'Adds 1 penalty run and does not count as a legal ball.'
      }
      onClose={onClose}
    >
      <div className="stack-md">
        <div>
          <div className="form-label" style={{ marginBottom: '0.4rem' }}>Quick No-Ball + Bat / Boundary</div>
          <div className="modal-option-grid modal-option-grid-3">
            <button type="button" className="btn btn-secondary" onClick={() => onSubmit({ batRuns: 0, extraRuns: 0, noBallSubType: 'none', isBoundary: false })}>
              NB (1)
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => onSubmit({ batRuns: 1, extraRuns: 0, noBallSubType: 'bat', isBoundary: false })}>
              NB + 1
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => onSubmit({ batRuns: 2, extraRuns: 0, noBallSubType: 'bat', isBoundary: false })}>
              NB + 2
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => onSubmit({ batRuns: 3, extraRuns: 0, noBallSubType: 'bat', isBoundary: false })}>
              NB + 3
            </button>
            <button type="button" className="btn btn-primary" onClick={() => onSubmit({ batRuns: 4, extraRuns: 0, noBallSubType: 'bat', isBoundary: true })}>
              NB + 4 (5)
            </button>
            <button type="button" className="btn btn-amber" onClick={() => onSubmit({ batRuns: 6, extraRuns: 0, noBallSubType: 'bat', isBoundary: true })}>
              NB + 6 (7)
            </button>
          </div>
        </div>

        <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.85rem' }}>
          <div className="form-label" style={{ marginBottom: '0.4rem' }}>No Ball + Additional Runs (Byes / Leg Byes / Other)</div>
          <div className="form-row form-row-2">
            <select className="select" value={subType} onChange={(e) => setSubType(e.target.value as NoBallSubType)}>
              <option value="bat">Bat Runs</option>
              <option value="bye">Byes off No-Ball</option>
              <option value="leg_bye">Leg Byes off No-Ball</option>
              <option value="none">Additional NB Extra</option>
            </select>
            <input
              type="number"
              min={0}
              max={10}
              className="input"
              value={runs}
              onChange={(e) => setRuns(Math.max(0, Number(e.target.value)))}
            />
          </div>
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%', marginTop: '0.6rem' }}
            onClick={() =>
              onSubmit({
                batRuns: subType === 'bat' ? runs : 0,
                extraRuns: subType === 'bat' ? 0 : runs,
                noBallSubType: subType,
                isBoundary: runs === 4 || runs === 6,
              })
            }
          >
            Record NB + {runs} ({1 + runs} total)
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

export function SimpleExtraModal({
  type,
  onClose,
  onSubmit,
}: {
  type: 'bye' | 'leg_bye' | 'penalty';
  onClose: () => void;
  onSubmit: (runs: number) => void;
}) {
  const [custom, setCustom] = useState(type === 'penalty' ? 5 : 1);
  const label = type === 'bye' ? 'Bye' : type === 'leg_bye' ? 'Leg Bye' : 'Penalty Runs';
  const presets = type === 'penalty' ? [5] : [1, 2, 3, 4];

  return (
    <ModalFrame
      title={label}
      subtitle={
        type === 'penalty'
          ? 'MCC Law 41/42 penalty runs (non-legal, not charged to bowler).'
          : 'Counts as a legal delivery. Not charged to the bowler.'
      }
      onClose={onClose}
    >
      <div className="stack-md">
        <div className="modal-option-grid">
          {presets.map((r) => (
            <button key={r} type="button" className="btn btn-secondary" style={{ height: 50 }} onClick={() => onSubmit(r)}>
              {label} {r}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <input
            type="number"
            min={1}
            max={20}
            className="input"
            value={custom}
            onChange={(e) => setCustom(Math.max(1, Number(e.target.value)))}
          />
          <button type="button" className="btn btn-primary" onClick={() => onSubmit(custom)}>
            Record {custom}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

export function WicketModal({
  innings,
  onClose,
  onSubmit,
}: {
  innings: InningsState;
  onClose: () => void;
  onSubmit: (input: Partial<DeliveryInput>) => void;
}) {
  const [extraType, setExtraType] = useState<ExtraType>('none');
  const [dismissalType, setDismissalType] = useState<DismissalType>(
    innings.isFreeHit ? 'run_out' : 'bowled',
  );
  const [dismissedId, setDismissedId] = useState<string>(innings.strikerId ?? '');
  const [fielderId, setFielderId] = useState<string>('');
  const [newBatterId, setNewBatterId] = useState<string>(innings.availableBatters[0]?.id ?? '');
  const [runsOnBall, setRunsOnBall] = useState<number>(0);
  const [battersCrossed, setBattersCrossed] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const strikerName =
    innings.battingScorecard.find((b) => b.playerId === innings.strikerId)?.name ?? 'Striker';
  const nonStrikerName =
    innings.battingScorecard.find((b) => b.playerId === innings.nonStrikerId)?.name ?? 'Non-Striker';

  const handleConfirm = () => {
    const check = isDismissalAllowed(dismissalType, extraType, innings.isFreeHit);
    if (!check.allowed) {
      setError(check.reason ?? 'Dismissal not allowed on this delivery.');
      return;
    }
    setError(null);
    onSubmit({
      extraType,
      batRuns: extraType === 'none' || extraType === 'no_ball' ? runsOnBall : 0,
      extraRuns: extraType === 'wide' || extraType === 'bye' || extraType === 'leg_bye' ? runsOnBall : 0,
      wicket: {
        type: dismissalType,
        dismissedBatterId: dismissedId || innings.strikerId!,
        fielderId: fielderId || undefined,
        newBatterId: newBatterId || undefined,
        battersCrossed,
      },
    });
  };

  const selectedMeta = DISMISSAL_OPTIONS.find((d) => d.type === dismissalType)!;

  return (
    <ModalFrame
      title="Record Wicket"
      subtitle={
        innings.isFreeHit
          ? 'FREE HIT active: Only Run Out, Obstructing the Field, or Hit the Ball Twice apply.'
          : 'Select dismissal type, fielder (if applicable), and incoming batter.'
      }
      onClose={onClose}
    >
      <div className="stack-md">
        {innings.isFreeHit && (
          <div className="alert alert-warn" style={{ marginBottom: 0 }}>
            Free Hit restriction enforced automatically per MCC/ICC rules.
          </div>
        )}
        {error && <div className="alert alert-error" style={{ marginBottom: 0 }}>{error}</div>}

        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label">Delivery Type</label>
          <select
            className="select"
            value={extraType}
            onChange={(e) => {
              const next = e.target.value as ExtraType;
              setExtraType(next);
              const check = isDismissalAllowed(dismissalType, next, innings.isFreeHit);
              if (!check.allowed) {
                setDismissalType('run_out');
              }
            }}
          >
            <option value="none">Normal Legal Ball</option>
            <option value="wide">Wide (Stumped / Run Out / Hit Wkt)</option>
            <option value="no_ball">No Ball (Run Out only)</option>
            <option value="bye">Bye</option>
            <option value="leg_bye">Leg Bye</option>
          </select>
        </div>

        <div>
          <label className="form-label" style={{ display: 'block', marginBottom: '0.4rem' }}>
            Dismissal Type
          </label>
          <div className="modal-option-grid modal-option-grid-3">
            {DISMISSAL_OPTIONS.map((opt) => {
              const check = isDismissalAllowed(opt.type, extraType, innings.isFreeHit);
              const active = dismissalType === opt.type;
              return (
                <button
                  key={opt.type}
                  type="button"
                  disabled={!check.allowed}
                  onClick={() => {
                    setDismissalType(opt.type);
                    if (!opt.allowsDismissingNonStriker && innings.strikerId) {
                      setDismissedId(innings.strikerId);
                    }
                  }}
                  className={`btn btn-sm ${active ? 'btn-danger' : 'btn-secondary'}`}
                  title={check.reason}
                  style={{ height: 42, fontSize: '0.78rem' }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="form-row form-row-2">
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Batter Out</label>
            <select
              className="select"
              value={dismissedId}
              disabled={!selectedMeta.allowsDismissingNonStriker}
              onChange={(e) => setDismissedId(e.target.value)}
            >
              <option value={innings.strikerId ?? ''}>{strikerName} (Striker)</option>
              {selectedMeta.allowsDismissingNonStriker && (
                <option value={innings.nonStrikerId ?? ''}>{nonStrikerName} (Non-striker)</option>
              )}
            </select>
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Fielder / Keeper (optional)</label>
            <select className="select" value={fielderId} onChange={(e) => setFielderId(e.target.value)}>
              <option value="">None / Self</option>
              {innings.availableBowlers.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-row form-row-2">
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Runs Completed on Ball</label>
            <input
              type="number"
              min={0}
              max={6}
              className="input"
              value={runsOnBall}
              onChange={(e) => setRunsOnBall(Math.max(0, Number(e.target.value)))}
            />
          </div>
          {dismissalType === 'run_out' && (
            <div className="form-group" style={{ marginBottom: 0, justifyContent: 'flex-end' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, fontSize: '0.86rem', cursor: 'pointer', paddingBottom: '0.6rem' }}>
                <input
                  type="checkbox"
                  checked={battersCrossed}
                  onChange={(e) => setBattersCrossed(e.target.checked)}
                />
                Batters crossed before out
              </label>
            </div>
          )}
        </div>

        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label">Incoming Batter</label>
          <select className="select" value={newBatterId} onChange={(e) => setNewBatterId(e.target.value)}>
            <option value="">Select later / All out</option>
            {innings.availableBatters.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.4rem' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-danger" onClick={handleConfirm}>
            Confirm Wicket
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

export function EditDeliveryModal({
  delivery,
  onClose,
  onSave,
}: {
  delivery: ProcessedDelivery;
  onClose: () => void;
  onSave: (patch: Partial<DeliveryInput>) => void;
}) {
  const [extraType, setExtraType] = useState<ExtraType>(delivery.event.extraType);
  const [batRuns, setBatRuns] = useState<number>(delivery.event.batRuns);
  const [extraRuns, setExtraRuns] = useState<number>(delivery.event.extraRuns ?? 0);
  const [error, setError] = useState<string | null>(null);

  const handleSave = () => {
    try {
      setError(null);
      onSave({
        extraType,
        batRuns: extraType === 'none' || extraType === 'no_ball' ? batRuns : 0,
        extraRuns: extraType === 'none' ? 0 : extraRuns,
        isBoundary: (extraType === 'none' || extraType === 'no_ball') ? batRuns === 4 || batRuns === 6 : extraRuns === 4,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update delivery.');
    }
  };

  return (
    <ModalFrame
      title={`Edit Delivery (${delivery.displayLabel})`}
      subtitle={`Over ${delivery.overNumber} · Replays innings and recalculates all stats automatically.`}
      onClose={onClose}
    >
      <div className="stack-md">
        {error && <div className="alert alert-error" style={{ marginBottom: 0 }}>{error}</div>}
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label">Delivery Type</label>
          <select className="select" value={extraType} onChange={(e) => setExtraType(e.target.value as ExtraType)}>
            <option value="none">Normal Runs</option>
            <option value="wide">Wide</option>
            <option value="no_ball">No Ball</option>
            <option value="bye">Bye</option>
            <option value="leg_bye">Leg Bye</option>
            <option value="penalty">Penalty Runs</option>
          </select>
        </div>

        {(extraType === 'none' || extraType === 'no_ball') && (
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Bat Runs</label>
            <input
              type="number"
              min={0}
              max={10}
              className="input"
              value={batRuns}
              onChange={(e) => setBatRuns(Math.max(0, Number(e.target.value)))}
            />
          </div>
        )}

        {extraType !== 'none' && (
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">
              {extraType === 'wide' || extraType === 'no_ball' ? 'Additional Extra Runs (beyond 1 penalty)' : 'Extra Runs'}
            </label>
            <input
              type="number"
              min={0}
              max={15}
              className="input"
              value={extraRuns}
              onChange={(e) => setExtraRuns(Math.max(0, Number(e.target.value)))}
            />
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={handleSave}>Save Changes</button>
        </div>
      </div>
    </ModalFrame>
  );
}

export function PlayerSelectModal({
  title,
  subtitle,
  players,
  selectedId,
  warnId,
  onClose,
  onSelect,
}: {
  title: string;
  subtitle?: string;
  players: Player[];
  selectedId?: string | null;
  warnId?: string | null;
  onClose: () => void;
  onSelect: (playerId: string) => void;
}) {
  return (
    <ModalFrame title={title} subtitle={subtitle} onClose={onClose}>
      <div className="stack-sm">
        {players.map((p) => {
          const isWarn = warnId && p.id === warnId;
          return (
            <button
              key={p.id}
              type="button"
              className={`btn ${selectedId === p.id ? 'btn-primary' : 'btn-secondary'}`}
              style={{ justifyContent: 'space-between' }}
              onClick={() => onSelect(p.id)}
            >
              <span>{p.name}</span>
              {isWarn && <span style={{ fontSize: '0.72rem', color: 'var(--accent-six)' }}>Bowled last over</span>}
            </button>
          );
        })}
      </div>
    </ModalFrame>
  );
}

export function StartNextInningsModal({
  match,
  nextInningsNumber,
  battingTeamId,
  bowlingTeamId,
  target,
  onClose,
  onStart,
}: {
  match: MatchConfig;
  nextInningsNumber: number;
  battingTeamId: 'A' | 'B';
  bowlingTeamId: 'A' | 'B';
  target: number | null;
  onClose: () => void;
  onStart: (setup: InningsSetup) => void;
}) {
  const battingTeam = battingTeamId === 'A' ? match.teamA : match.teamB;
  const bowlingTeam = bowlingTeamId === 'A' ? match.teamA : match.teamB;
  const batPlayers = battingTeam.players.filter((p) =>
    battingTeam.playingXIIds.length ? battingTeam.playingXIIds.includes(p.id) : true,
  );
  const bowlPlayers = bowlingTeam.players.filter((p) =>
    bowlingTeam.playingXIIds.length ? bowlingTeam.playingXIIds.includes(p.id) : true,
  );

  const [strikerId, setStrikerId] = useState(batPlayers[0]?.id ?? '');
  const [nonStrikerId, setNonStrikerId] = useState(batPlayers[1]?.id ?? '');
  const [bowlerId, setBowlerId] = useState(bowlPlayers[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);

  const handleStart = () => {
    if (!strikerId || !nonStrikerId || !bowlerId || strikerId === nonStrikerId) {
      setError('Choose two different opening batters and an opening bowler.');
      return;
    }
    onStart({
      inningsNumber: nextInningsNumber,
      battingTeamId,
      bowlingTeamId,
      openingStrikerId: strikerId,
      openingNonStrikerId: nonStrikerId,
      openingBowlerId: bowlerId,
      target,
    });
  };

  return (
    <ModalFrame
      title={`Start Innings ${nextInningsNumber}`}
      subtitle={`${battingTeam.name} batting${target ? ` · Target ${target}` : ''}`}
      onClose={onClose}
    >
      <div className="stack-md">
        {error && <div className="alert alert-error" style={{ marginBottom: 0 }}>{error}</div>}
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label">Opening Striker ({battingTeam.name})</label>
          <select className="select" value={strikerId} onChange={(e) => setStrikerId(e.target.value)}>
            {batPlayers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label">Opening Non-Striker ({battingTeam.name})</label>
          <select className="select" value={nonStrikerId} onChange={(e) => setNonStrikerId(e.target.value)}>
            {batPlayers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label">Opening Bowler ({bowlingTeam.name})</label>
          <select className="select" value={bowlerId} onChange={(e) => setBowlerId(e.target.value)}>
            {bowlPlayers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={handleStart}>
            Start Innings {nextInningsNumber}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}
