import type { DismissalType, FormatRules, MatchFormat } from './types.js';

export const BALLS_PER_OVER = 6;

export const FORMAT_RULES: Record<MatchFormat, FormatRules> = {
  T10: {
    format: 'T10',
    label: 'T10',
    oversPerInnings: 10,
    maxInnings: 2,
    maxOversPerBowler: 2,
    freeHitOnNoBall: true,
  },
  T20: {
    format: 'T20',
    label: 'T20',
    oversPerInnings: 20,
    maxInnings: 2,
    maxOversPerBowler: 4,
    freeHitOnNoBall: true,
  },
  ODI: {
    format: 'ODI',
    label: 'ODI',
    oversPerInnings: 50,
    maxInnings: 2,
    maxOversPerBowler: 10,
    freeHitOnNoBall: true,
  },
  TEST: {
    format: 'TEST',
    label: 'Test',
    oversPerInnings: null,
    maxInnings: 4,
    maxOversPerBowler: null,
    freeHitOnNoBall: false,
  },
  CUSTOM: {
    format: 'CUSTOM',
    label: 'Custom',
    oversPerInnings: 10,
    maxInnings: 2,
    maxOversPerBowler: null,
    freeHitOnNoBall: true,
  },
};

export interface DismissalMeta {
  type: DismissalType;
  label: string;
  shortLabel: string;
  creditedToBowler: boolean;
  countsAsWicket: boolean;
  allowedOnFreeHit: boolean;
  allowedOnWide: boolean;
  allowedOnNoBall: boolean;
  requiresFielder: boolean;
  allowsDismissingNonStriker: boolean;
  /** MCC Law 18.11: new batter comes to the striker's end even if batters crossed (e.g. caught). */
  newBatterTakesStrikeOnCatch: boolean;
}

export const DISMISSAL_META: Record<DismissalType, DismissalMeta> = {
  bowled: {
    type: 'bowled',
    label: 'Bowled',
    shortLabel: 'b',
    creditedToBowler: true,
    countsAsWicket: true,
    allowedOnFreeHit: false,
    allowedOnWide: false,
    allowedOnNoBall: false,
    requiresFielder: false,
    allowsDismissingNonStriker: false,
    newBatterTakesStrikeOnCatch: false,
  },
  caught: {
    type: 'caught',
    label: 'Caught',
    shortLabel: 'c',
    creditedToBowler: true,
    countsAsWicket: true,
    allowedOnFreeHit: false,
    allowedOnWide: false,
    allowedOnNoBall: false,
    requiresFielder: true,
    allowsDismissingNonStriker: false,
    newBatterTakesStrikeOnCatch: true,
  },
  lbw: {
    type: 'lbw',
    label: 'LBW',
    shortLabel: 'lbw',
    creditedToBowler: true,
    countsAsWicket: true,
    allowedOnFreeHit: false,
    allowedOnWide: false,
    allowedOnNoBall: false,
    requiresFielder: false,
    allowsDismissingNonStriker: false,
    newBatterTakesStrikeOnCatch: false,
  },
  run_out: {
    type: 'run_out',
    label: 'Run Out',
    shortLabel: 'run out',
    creditedToBowler: false,
    countsAsWicket: true,
    allowedOnFreeHit: true,
    allowedOnWide: true,
    allowedOnNoBall: true,
    requiresFielder: false,
    allowsDismissingNonStriker: true,
    newBatterTakesStrikeOnCatch: false,
  },
  stumped: {
    type: 'stumped',
    label: 'Stumped',
    shortLabel: 'st',
    creditedToBowler: true,
    countsAsWicket: true,
    allowedOnFreeHit: false,
    allowedOnWide: true, // MCC Law 39: batter can be stumped off a wide
    allowedOnNoBall: false,
    requiresFielder: true,
    allowsDismissingNonStriker: false,
    newBatterTakesStrikeOnCatch: false,
  },
  hit_wicket: {
    type: 'hit_wicket',
    label: 'Hit Wicket',
    shortLabel: 'hit wkt',
    creditedToBowler: true,
    countsAsWicket: true,
    allowedOnFreeHit: false,
    allowedOnWide: true, // MCC Law 35: batter can be hit wicket off a wide
    allowedOnNoBall: false,
    requiresFielder: false,
    allowsDismissingNonStriker: false,
    newBatterTakesStrikeOnCatch: false,
  },
  retired_out: {
    type: 'retired_out',
    label: 'Retired Out',
    shortLabel: 'ret out',
    creditedToBowler: false,
    countsAsWicket: true,
    allowedOnFreeHit: false,
    allowedOnWide: true,
    allowedOnNoBall: true,
    requiresFielder: false,
    allowsDismissingNonStriker: true,
    newBatterTakesStrikeOnCatch: false,
  },
  retired_hurt: {
    type: 'retired_hurt',
    label: 'Retired Hurt',
    shortLabel: 'ret hurt',
    creditedToBowler: false,
    countsAsWicket: false,
    allowedOnFreeHit: false,
    allowedOnWide: true,
    allowedOnNoBall: true,
    requiresFielder: false,
    allowsDismissingNonStriker: true,
    newBatterTakesStrikeOnCatch: false,
  },
  timed_out: {
    type: 'timed_out',
    label: 'Timed Out',
    shortLabel: 'timed out',
    creditedToBowler: false,
    countsAsWicket: true,
    allowedOnFreeHit: false,
    allowedOnWide: true,
    allowedOnNoBall: true,
    requiresFielder: false,
    allowsDismissingNonStriker: true,
    newBatterTakesStrikeOnCatch: false,
  },
  obstructing_the_field: {
    type: 'obstructing_the_field',
    label: 'Obstructing the Field',
    shortLabel: 'obs field',
    creditedToBowler: false,
    countsAsWicket: true,
    allowedOnFreeHit: true,
    allowedOnWide: true,
    allowedOnNoBall: true,
    requiresFielder: false,
    allowsDismissingNonStriker: true,
    newBatterTakesStrikeOnCatch: false,
  },
  hit_ball_twice: {
    type: 'hit_ball_twice',
    label: 'Hit the Ball Twice',
    shortLabel: 'hit twice',
    creditedToBowler: false,
    countsAsWicket: true,
    allowedOnFreeHit: true,
    allowedOnWide: true,
    allowedOnNoBall: true,
    requiresFielder: false,
    allowsDismissingNonStriker: false,
    newBatterTakesStrikeOnCatch: false,
  },
  handled_the_ball: {
    type: 'handled_the_ball',
    label: 'Handled the Ball',
    shortLabel: 'handled ball',
    creditedToBowler: false,
    countsAsWicket: true,
    allowedOnFreeHit: true,
    allowedOnWide: true,
    allowedOnNoBall: true,
    requiresFielder: false,
    allowsDismissingNonStriker: true,
    newBatterTakesStrikeOnCatch: false,
  },
};

export const DISMISSAL_OPTIONS: DismissalMeta[] = Object.values(DISMISSAL_META);

export function getFormatRules(format: MatchFormat, customOvers?: number | null): FormatRules {
  const base = FORMAT_RULES[format];
  if (format === 'CUSTOM') {
    const overs = customOvers && customOvers > 0 ? Math.floor(customOvers) : 10;
    return { ...base, oversPerInnings: overs };
  }
  if (customOvers !== undefined && customOvers !== null && format !== 'TEST') {
    return { ...base, oversPerInnings: Math.floor(customOvers) };
  }
  return base;
}
