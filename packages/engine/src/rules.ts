import { BALLS_PER_OVER, DISMISSAL_META } from './constants.js';
import type {
  DeliveryInput,
  DismissalType,
  ExtrasBreakdown,
  MatchConfig,
  Player,
  Team,
  ValidationResult,
} from './types.js';

export function formatOvers(legalBalls: number): string {
  const completed = Math.floor(legalBalls / BALLS_PER_OVER);
  const balls = legalBalls % BALLS_PER_OVER;
  return `${completed}.${balls}`;
}

export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * BALLS_PER_OVER) / legalBalls).toFixed(2));
}

export function calculateStrikeRate(runs: number, balls: number): number {
  if (balls <= 0) return 0;
  return Number(((runs * 100) / balls).toFixed(2));
}

export function calculateEconomy(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * BALLS_PER_OVER) / legalBalls).toFixed(2));
}

export function getTeamById(match: MatchConfig, teamId: 'A' | 'B'): Team {
  return teamId === 'A' ? match.teamA : match.teamB;
}

export function getPlayingXI(team: Team): Player[] {
  if (!team.playingXIIds || team.playingXIIds.length === 0) {
    return team.players.slice(0, 11);
  }
  const map = new Map(team.players.map((p) => [p.id, p]));
  const ordered: Player[] = [];
  for (const id of team.playingXIIds) {
    const p = map.get(id);
    if (p) ordered.push(p);
  }
  return ordered.length > 0 ? ordered : team.players.slice(0, 11);
}

export function emptyExtras(): ExtrasBreakdown {
  return { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0, total: 0 };
}

export function addExtras(a: ExtrasBreakdown, b: ExtrasBreakdown): ExtrasBreakdown {
  const wides = a.wides + b.wides;
  const noBalls = a.noBalls + b.noBalls;
  const byes = a.byes + b.byes;
  const legByes = a.legByes + b.legByes;
  const penalty = a.penalty + b.penalty;
  return {
    wides,
    noBalls,
    byes,
    legByes,
    penalty,
    total: wides + noBalls + byes + legByes + penalty,
  };
}

export function isLegalDelivery(extraType: DeliveryInput['extraType']): boolean {
  return extraType === 'none' || extraType === 'bye' || extraType === 'leg_bye';
}

export function isDismissalAllowed(
  dismissalType: DismissalType,
  extraType: DeliveryInput['extraType'],
  isFreeHit: boolean,
): { allowed: boolean; reason?: string } {
  const meta = DISMISSAL_META[dismissalType];
  if (isFreeHit && !meta.allowedOnFreeHit) {
    return {
      allowed: false,
      reason: `${meta.label} is not allowed on a free hit. Only Run Out, Obstructing the Field, or Hit the Ball Twice apply.`,
    };
  }
  if (extraType === 'wide' && !meta.allowedOnWide) {
    return {
      allowed: false,
      reason: `${meta.label} is not allowed on a wide delivery.`,
    };
  }
  if (extraType === 'no_ball' && !meta.allowedOnNoBall) {
    return {
      allowed: false,
      reason: `${meta.label} is not allowed on a no-ball delivery.`,
    };
  }
  if (extraType === 'penalty' && dismissalType !== 'retired_hurt' && dismissalType !== 'retired_out' && dismissalType !== 'timed_out') {
    return {
      allowed: false,
      reason: `${meta.label} is not allowed on a penalty-runs event.`,
    };
  }
  return { allowed: true };
}

export function validateDelivery(
  input: DeliveryInput,
  options: {
    isFreeHit: boolean;
    lastCompletedBowlerId?: string | null;
    bowlerLegalBalls?: number;
    maxOversPerBowler?: number | null;
    strictBowlerRules?: boolean;
  },
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!input.strikerId || !input.nonStrikerId) {
    errors.push('Both striker and non-striker must be selected.');
  }
  if (input.strikerId && input.nonStrikerId && input.strikerId === input.nonStrikerId) {
    errors.push('Striker and non-striker cannot be the same player.');
  }
  if (!input.bowlerId) {
    errors.push('A bowler must be selected.');
  }
  if (input.batRuns < 0 || !Number.isFinite(input.batRuns)) {
    errors.push('Bat runs must be a non-negative number.');
  }
  if ((input.extraRuns ?? 0) < 0 || !Number.isFinite(input.extraRuns ?? 0)) {
    errors.push('Extra runs must be a non-negative number.');
  }
  if (input.extraType === 'wide' && input.batRuns > 0) {
    errors.push('Bat runs cannot be scored off a wide; use additional extra runs instead.');
  }
  if ((input.extraType === 'bye' || input.extraType === 'leg_bye') && input.batRuns > 0) {
    errors.push('Bat runs cannot be combined with byes or leg byes.');
  }
  if (input.extraType === 'penalty' && input.batRuns > 0) {
    errors.push('Bat runs cannot be combined with penalty runs.');
  }
  if (
    (input.extraType === 'bye' || input.extraType === 'leg_bye' || input.extraType === 'penalty') &&
    (input.extraRuns ?? 0) <= 0
  ) {
    errors.push(`Please specify at least 1 run for ${input.extraType.replace('_', ' ')}.`);
  }

  if (input.wicket) {
    const check = isDismissalAllowed(input.wicket.type, input.extraType, options.isFreeHit);
    if (!check.allowed && check.reason) {
      errors.push(check.reason);
    }
    const meta = DISMISSAL_META[input.wicket.type];
    if (!meta.allowsDismissingNonStriker && input.wicket.dismissedBatterId !== input.strikerId) {
      errors.push(`Only the striker can be dismissed ${meta.label}.`);
    }
    if (
      input.wicket.dismissedBatterId !== input.strikerId &&
      input.wicket.dismissedBatterId !== input.nonStrikerId
    ) {
      errors.push('Dismissed batter must be either the striker or non-striker.');
    }
  }

  if (options.lastCompletedBowlerId && input.bowlerId === options.lastCompletedBowlerId) {
    const msg = 'The same bowler cannot bowl consecutive overs (MCC Law 17.8).';
    if (options.strictBowlerRules) errors.push(msg);
    else warnings.push(msg);
  }

  if (
    options.maxOversPerBowler !== null &&
    options.maxOversPerBowler !== undefined &&
    options.bowlerLegalBalls !== undefined &&
    options.bowlerLegalBalls >= options.maxOversPerBowler * BALLS_PER_OVER &&
    isLegalDelivery(input.extraType)
  ) {
    warnings.push(`Bowler has already reached the format limit of ${options.maxOversPerBowler} overs.`);
  }

  return { valid: errors.length === 0, errors, warnings };
}

export function buildDismissalText(
  type: DismissalType,
  bowlerName: string,
  fielderName?: string,
): string {
  switch (type) {
    case 'bowled':
      return `b ${bowlerName}`;
    case 'caught':
      return fielderName ? `c ${fielderName} b ${bowlerName}` : `c & b ${bowlerName}`;
    case 'lbw':
      return `lbw b ${bowlerName}`;
    case 'stumped':
      return fielderName ? `st ${fielderName} b ${bowlerName}` : `st b ${bowlerName}`;
    case 'hit_wicket':
      return `hit wkt b ${bowlerName}`;
    case 'run_out':
      return fielderName ? `run out (${fielderName})` : 'run out';
    case 'retired_out':
      return 'retired out';
    case 'retired_hurt':
      return 'retired hurt';
    case 'timed_out':
      return 'timed out';
    case 'obstructing_the_field':
      return 'obstructing the field';
    case 'hit_ball_twice':
      return 'hit the ball twice';
    case 'handled_the_ball':
      return 'handled the ball';
  }
}

export function buildDeliveryLabel(
  input: DeliveryInput,
  countsAsWicket: boolean,
  isRetiredHurt: boolean,
): string {
  const extraRuns = input.extraRuns ?? 0;
  let base = '';

  switch (input.extraType) {
    case 'none':
      base = `${input.batRuns}`;
      break;
    case 'wide':
      base = extraRuns > 0 ? `WD+${extraRuns}` : 'WD';
      break;
    case 'no_ball': {
      const sub = input.noBallSubType ?? (input.batRuns > 0 ? 'bat' : 'none');
      if (input.batRuns > 0 && extraRuns > 0) {
        const subPrefix = sub === 'bye' ? 'B' : sub === 'leg_bye' ? 'LB' : '';
        base = `NB+${input.batRuns}+${subPrefix}${extraRuns}`;
      } else if (input.batRuns > 0) {
        base = `NB+${input.batRuns}`;
      } else if (extraRuns > 0) {
        const subPrefix = sub === 'bye' ? 'B' : sub === 'leg_bye' ? 'LB' : '';
        base = `NB+${subPrefix}${extraRuns}`;
      } else {
        base = 'NB';
      }
      break;
    }
    case 'bye':
      base = `B${extraRuns}`;
      break;
    case 'leg_bye':
      base = `LB${extraRuns}`;
      break;
    case 'penalty':
      base = `P${extraRuns}`;
      break;
  }

  if (countsAsWicket) {
    if (input.extraType === 'none' && input.batRuns === 0) return 'W';
    return `${base}+W`;
  }
  if (isRetiredHurt) {
    return `${base === '0' ? '' : base + '+'}RH`;
  }
  return base;
}

export function resolveBattingFirstTeamId(
  tossWinnerTeamId: 'A' | 'B',
  tossDecision: 'bat' | 'bowl',
): 'A' | 'B' {
  if (tossDecision === 'bat') return tossWinnerTeamId;
  return tossWinnerTeamId === 'A' ? 'B' : 'A';
}

export function generateClientEventId(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'evt-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}
