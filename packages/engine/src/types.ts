export type MatchFormat = 'T10' | 'T20' | 'ODI' | 'TEST' | 'CUSTOM';

export type TossDecision = 'bat' | 'bowl';

export type MatchStatus = 'setup' | 'live' | 'innings_break' | 'completed';

export type ExtraType =
  | 'none'
  | 'wide'
  | 'no_ball'
  | 'bye'
  | 'leg_bye'
  | 'penalty';

export type NoBallSubType = 'none' | 'bat' | 'bye' | 'leg_bye';

export type DismissalType =
  | 'bowled'
  | 'caught'
  | 'lbw'
  | 'run_out'
  | 'stumped'
  | 'hit_wicket'
  | 'retired_out'
  | 'retired_hurt'
  | 'timed_out'
  | 'obstructing_the_field'
  | 'hit_ball_twice'
  | 'handled_the_ball';

export interface Player {
  id: string;
  name: string;
  role?: 'batter' | 'bowler' | 'all_rounder' | 'wicket_keeper';
}

export interface Team {
  id: 'A' | 'B';
  name: string;
  shortName?: string;
  players: Player[];
  playingXIIds: string[];
}

export interface FormatRules {
  format: MatchFormat;
  label: string;
  oversPerInnings: number | null; // null = unlimited (Test)
  maxInnings: number;
  maxOversPerBowler: number | null;
  freeHitOnNoBall: boolean;
}

export interface WicketDetails {
  type: DismissalType;
  dismissedBatterId: string;
  fielderId?: string;
  newBatterId?: string;
  /** Whether the batters had crossed before the wicket fell (e.g., on run out). */
  battersCrossed?: boolean;
  notes?: string;
}

export interface DeliveryInput {
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  batRuns: number;
  extraType: ExtraType;
  /**
   * Additional extra runs beyond the base 1-run penalty for wide/no_ball.
   * - For wide: total wide runs = 1 + extraRuns.
   * - For no_ball: total runs = 1 + batRuns + extraRuns.
   * - For bye / leg_bye / penalty: total runs = extraRuns.
   * - For none: ignored (total runs = batRuns).
   */
  extraRuns?: number;
  noBallSubType?: NoBallSubType;
  /** Explicitly mark whether runs came from a boundary (4 or 6). */
  isBoundary?: boolean;
  wicket?: WicketDetails;
  commentary?: string;
}

export interface DeliveryEvent extends DeliveryInput {
  /** Globally unique idempotency key used for offline sync deduplication. */
  clientEventId: string;
  /** Monotonic sequence order within the innings (0-based or timestamp tie-broken). */
  sequence: number;
  inningsNumber: number;
  timestamp: string;
  /** Soft-delete flag so undo/sync conflicts stay deterministic across devices. */
  deleted?: boolean;
  /** Incrementing revision for edit conflict resolution. */
  revision?: number;
}

export interface InningsSetup {
  inningsNumber: number;
  battingTeamId: 'A' | 'B';
  bowlingTeamId: 'A' | 'B';
  openingStrikerId: string;
  openingNonStrikerId: string;
  openingBowlerId: string;
  target?: number | null;
  declared?: boolean;
  endedManually?: boolean;
}

export interface MatchConfig {
  id: string;
  userId?: string;
  name: string;
  format: MatchFormat;
  oversPerInnings: number | null;
  maxInnings: number;
  maxOversPerBowler: number | null;
  freeHitOnNoBall: boolean;
  tossWinnerTeamId: 'A' | 'B';
  tossDecision: TossDecision;
  battingFirstTeamId: 'A' | 'B';
  teamA: Team;
  teamB: Team;
  venue?: string;
  createdAt: string;
  updatedAt: string;
  status: MatchStatus;
  inningsSetups: InningsSetup[];
  deliveries: DeliveryEvent[];
  /** Manual override for current striker/non-striker/bowler per innings when user swaps without a ball. */
  activeOverrides?: Record<
    number,
    {
      strikerId?: string;
      nonStrikerId?: string;
      bowlerId?: string;
    }
  >;
  version?: number;
}

export interface ProcessedDelivery {
  event: DeliveryEvent;
  overNumber: number; // 1-indexed over this ball belongs to
  ballInOver: number; // 1..6 for legal balls, 0 for illegal prior to first legal ball or current count
  oversLabel: string; // e.g. "0.1", "1.6", "2.0" (for illegal before legal ball)
  isLegal: boolean;
  isFreeHit: boolean;
  awardedNextFreeHit: boolean;
  totalRuns: number;
  batRuns: number;
  extraRunsTotal: number;
  extras: ExtrasBreakdown;
  bowlerRunsConceded: number;
  batterFacedBall: boolean;
  isFour: boolean;
  isSix: boolean;
  isWicket: boolean; // true for counting wickets (excludes retired_hurt)
  isRetiredHurt: boolean;
  dismissalCreditedToBowler: boolean;
  dismissalText?: string;
  displayLabel: string;
  teamScoreAfter: number;
  teamWicketsAfter: number;
  strikerAfterId: string | null;
  nonStrikerAfterId: string | null;
  overCompleted: boolean;
  inningsEndedAfter: boolean;
}

export interface ExtrasBreakdown {
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  penalty: number;
  total: number;
}

export interface BatterStats {
  playerId: string;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  status: 'not_out' | 'out' | 'retired_hurt' | 'yet_to_bat';
  dismissalText: string;
  battingOrder: number;
  isOnStrike: boolean;
  isCurrentlyBatting: boolean;
}

export interface BowlerStats {
  playerId: string;
  name: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number;
  wides: number; // wide runs conceded
  wideDeliveries: number;
  noBalls: number; // no-ball penalty runs conceded
  noBallDeliveries: number;
  dotBalls: number;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  overs: string;
  dismissedBatterId: string;
  dismissedBatterName: string;
  dismissalText: string;
  partnershipRuns: number;
  partnershipBalls: number;
}

export interface Partnership {
  number: number;
  batter1Id: string;
  batter1Name: string;
  batter1Runs: number;
  batter1Balls: number;
  batter2Id: string;
  batter2Name: string;
  batter2Runs: number;
  batter2Balls: number;
  extras: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  isUnbroken: boolean;
  wicketLabel?: string;
}

export interface OverSummary {
  overNumber: number;
  bowlerId: string;
  bowlerName: string;
  deliveries: ProcessedDelivery[];
  legalBalls: number;
  runs: number;
  bowlerRuns: number;
  wickets: number;
  extras: number;
  scoreAfterOver: string;
  totalRunsAfterOver: number;
  totalWicketsAfterOver: number;
  isMaiden: boolean;
  isComplete: boolean;
}

export interface InningsState {
  inningsNumber: number;
  battingTeamId: 'A' | 'B';
  battingTeamName: string;
  bowlingTeamId: 'A' | 'B';
  bowlingTeamName: string;
  totalRuns: number;
  totalWickets: number;
  maxWickets: number;
  legalBalls: number;
  maxBalls: number | null;
  completedOvers: number;
  ballsInCurrentOver: number;
  currentOverNumber: number; // 1-indexed over currently being bowled
  currentBallNumber: number; // legal balls completed in current over (0..5)
  oversDisplay: string; // e.g. "12.4"
  extras: ExtrasBreakdown;
  runRate: number;
  target: number | null;
  remainingRuns: number | null;
  remainingBalls: number | null;
  requiredRunRate: number | null;
  strikerId: string | null;
  nonStrikerId: string | null;
  currentBowlerId: string | null;
  lastCompletedBowlerId: string | null;
  isFreeHit: boolean;
  needsNewBatter: boolean;
  needsNewBowler: boolean;
  isAllOut: boolean;
  isOversComplete: boolean;
  isTargetAchieved: boolean;
  isComplete: boolean;
  completionReason:
    | 'all_out'
    | 'overs_complete'
    | 'target_achieved'
    | 'declared'
    | 'manual_end'
    | null;
  lastSixDeliveries: ProcessedDelivery[];
  currentOverDeliveries: ProcessedDelivery[];
  processedDeliveries: ProcessedDelivery[];
  overs: OverSummary[];
  battingScorecard: BatterStats[];
  bowlingScorecard: BowlerStats[];
  fallOfWickets: FallOfWicket[];
  partnerships: Partnership[];
  availableBatters: Player[];
  availableBowlers: Player[];
}

export interface MatchResult {
  isComplete: boolean;
  winnerTeamId: 'A' | 'B' | null;
  winnerTeamName: string | null;
  resultType: 'runs' | 'wickets' | 'tie' | 'draw' | 'innings_and_runs' | null;
  margin: number | null;
  summary: string;
}

export interface MatchState {
  match: MatchConfig;
  status: MatchStatus;
  currentInningsNumber: number;
  innings: InningsState[];
  currentInnings: InningsState | null;
  result: MatchResult;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}
