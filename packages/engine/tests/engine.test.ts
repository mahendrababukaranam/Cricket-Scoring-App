import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeMatchState,
  editDelivery,
  endInnings,
  mergeDeliveryEvents,
  recordDelivery,
  startInnings,
  swapStrike,
  undoLastDelivery,
} from '../dist/index.js';
import type { MatchConfig, Player } from '../dist/index.js';

function makePlayers(prefix: string, count = 11): Player[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `${prefix}${i + 1}`,
    name: `${prefix.toUpperCase()} Player ${i + 1}`,
  }));
}

function createBaseMatch(overrides: Partial<MatchConfig> = {}): MatchConfig {
  const teamAPlayers = makePlayers('a', 11);
  const teamBPlayers = makePlayers('b', 11);
  const now = '2026-01-01T10:00:00.000Z';

  return {
    id: 'match-1',
    name: 'Test Match',
    format: 'T20',
    oversPerInnings: 20,
    maxInnings: 2,
    maxOversPerBowler: 4,
    freeHitOnNoBall: true,
    tossWinnerTeamId: 'A',
    tossDecision: 'bat',
    battingFirstTeamId: 'A',
    teamA: {
      id: 'A',
      name: 'Alpha XI',
      shortName: 'ALP',
      players: teamAPlayers,
      playingXIIds: teamAPlayers.map((p) => p.id),
    },
    teamB: {
      id: 'B',
      name: 'Beta XI',
      shortName: 'BET',
      players: teamBPlayers,
      playingXIIds: teamBPlayers.map((p) => p.id),
    },
    createdAt: now,
    updatedAt: now,
    status: 'live',
    inningsSetups: [
      {
        inningsNumber: 1,
        battingTeamId: 'A',
        bowlingTeamId: 'B',
        openingStrikerId: 'a1',
        openingNonStrikerId: 'a2',
        openingBowlerId: 'b1',
      },
    ],
    deliveries: [],
    ...overrides,
  };
}

function ball(
  match: MatchConfig,
  input: {
    batRuns?: number;
    extraType?: 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye' | 'penalty';
    extraRuns?: number;
    noBallSubType?: 'none' | 'bat' | 'bye' | 'leg_bye';
    isBoundary?: boolean;
    bowlerId?: string;
    strikerId?: string;
    nonStrikerId?: string;
    wicket?: Parameters<typeof recordDelivery>[2]['wicket'];
    inningsNumber?: number;
    clientEventId?: string;
  },
): MatchConfig {
  const innNum = input.inningsNumber ?? match.inningsSetups[match.inningsSetups.length - 1].inningsNumber;
  const inn = computeMatchState(match).innings.find((i) => i.inningsNumber === innNum)!;
  return recordDelivery(
    match,
    innNum,
    {
      strikerId: input.strikerId ?? inn.strikerId!,
      nonStrikerId: input.nonStrikerId ?? inn.nonStrikerId!,
      bowlerId: input.bowlerId ?? inn.currentBowlerId!,
      batRuns: input.batRuns ?? 0,
      extraType: input.extraType ?? 'none',
      extraRuns: input.extraRuns,
      noBallSubType: input.noBallSubType,
      isBoundary: input.isBoundary,
      wicket: input.wicket,
    },
    input.clientEventId ? { clientEventId: input.clientEventId } : undefined,
  );
}

test('six legal balls complete an over, rotate strike, and compute run rate', () => {
  let match = createBaseMatch();
  // Over 1: 1, 0, 4, W, 2, 1 = 8 runs, 1 wicket
  match = ball(match, { batRuns: 1 }); // a1 hits 1 -> a2 on strike
  match = ball(match, { batRuns: 0 }); // a2 dot
  match = ball(match, { batRuns: 4 }); // a2 hits 4
  match = ball(match, {
    batRuns: 0,
    wicket: { type: 'bowled', dismissedBatterId: 'a2', newBatterId: 'a3' },
  }); // a2 out, a3 comes to strike
  match = ball(match, { batRuns: 2 }); // a3 hits 2
  match = ball(match, { batRuns: 1 }); // a3 hits 1 -> swaps to a1, then end of over swaps back to a3!

  const state = computeMatchState(match);
  const inn = state.currentInnings!;
  assert.equal(inn.totalRuns, 8);
  assert.equal(inn.totalWickets, 1);
  assert.equal(inn.legalBalls, 6);
  assert.equal(inn.oversDisplay, '1.0');
  assert.equal(inn.runRate, 8);
  assert.equal(inn.needsNewBowler, true);
  assert.equal(inn.lastCompletedBowlerId, 'b1');
  // Odd run on last ball + end-of-over swap puts a3 back on strike!
  assert.equal(inn.strikerId, 'a3');
  assert.equal(inn.nonStrikerId, 'a1');
  assert.equal(inn.overs.length, 1);
  assert.equal(inn.overs[0].isComplete, true);
  assert.equal(inn.overs[0].isMaiden, false);
  assert.deepEqual(
    inn.overs[0].deliveries.map((d) => d.displayLabel),
    ['1', '0', '4', 'W', '2', '1'],
  );
  assert.equal(inn.fallOfWickets.length, 1);
  assert.equal(inn.fallOfWickets[0].score, 5);
  assert.equal(inn.fallOfWickets[0].overs, '0.4');
});

test('maiden over is credited even with byes and leg byes', () => {
  let match = createBaseMatch();
  match = ball(match, { batRuns: 0 });
  match = ball(match, { extraType: 'bye', extraRuns: 1 });
  match = ball(match, { extraType: 'leg_bye', extraRuns: 2 });
  match = ball(match, { batRuns: 0 });
  match = ball(match, { batRuns: 0 });
  match = ball(match, { batRuns: 0 });

  const inn = computeMatchState(match).currentInnings!;
  assert.equal(inn.totalRuns, 3);
  assert.equal(inn.extras.byes, 1);
  assert.equal(inn.extras.legByes, 2);
  assert.equal(inn.overs[0].isMaiden, true);
  const bowler = inn.bowlingScorecard.find((b) => b.playerId === 'b1')!;
  assert.equal(bowler.maidens, 1);
  assert.equal(bowler.runs, 0);
  assert.equal(bowler.overs, '1.0');
  assert.equal(bowler.economy, 0);
});

test('multiple wides do not count as legal deliveries and handle strike rotation properly', () => {
  let match = createBaseMatch();
  match = ball(match, { extraType: 'wide', extraRuns: 0 }); // 1 run, a1 stays on strike
  let inn = computeMatchState(match).currentInnings!;
  assert.equal(inn.legalBalls, 0);
  assert.equal(inn.strikerId, 'a1');

  match = ball(match, { extraType: 'wide', extraRuns: 1 }); // 2 runs, batters cross -> a2 on strike
  inn = computeMatchState(match).currentInnings!;
  assert.equal(inn.legalBalls, 0);
  assert.equal(inn.totalRuns, 3);
  assert.equal(inn.strikerId, 'a2');

  match = ball(match, { extraType: 'wide', extraRuns: 4, isBoundary: true }); // 5 runs, boundary -> no cross
  inn = computeMatchState(match).currentInnings!;
  assert.equal(inn.legalBalls, 0);
  assert.equal(inn.totalRuns, 8);
  assert.equal(inn.extras.wides, 8);
  assert.equal(inn.strikerId, 'a2');
  assert.equal(inn.battingScorecard.find((b) => b.playerId === 'a1')!.balls, 0);
  assert.equal(inn.bowlingScorecard.find((b) => b.playerId === 'b1')!.wideDeliveries, 3);
});

test('multiple no-balls, bat runs, boundaries, and bye off no-ball follow MCC Law 21.15', () => {
  let match = createBaseMatch();
  // Plain no-ball: 1 penalty run, 0 bat runs, ball faced = 1, legalBalls = 0, free hit ON
  match = ball(match, { extraType: 'no_ball', batRuns: 0 });
  // No-ball + 4 boundary: 5 total runs, batter gets 4 + 1 four, bowler gets 5
  match = ball(match, { extraType: 'no_ball', batRuns: 4, noBallSubType: 'bat', isBoundary: true });
  // No-ball + 2 byes: 3 total runs, bowler only debited 1 NB run (NOT the 2 byes!)
  match = ball(match, { extraType: 'no_ball', batRuns: 0, extraRuns: 2, noBallSubType: 'bye' });

  const inn = computeMatchState(match).currentInnings!;
  assert.equal(inn.totalRuns, 9);
  assert.equal(inn.legalBalls, 0);
  assert.equal(inn.isFreeHit, true);
  assert.equal(inn.extras.noBalls, 3);
  assert.equal(inn.extras.byes, 2);
  const a1 = inn.battingScorecard.find((b) => b.playerId === 'a1')!;
  assert.equal(a1.runs, 4);
  assert.equal(a1.balls, 3);
  assert.equal(a1.fours, 1);
  const b1 = inn.bowlingScorecard.find((b) => b.playerId === 'b1')!;
  assert.equal(b1.runs, 7); // 1 + 5 + 1 (byes excluded per MCC Law 21.15)
  assert.equal(b1.noBallDeliveries, 3);
});

test('free hit carries forward on wides and no-balls, restricts wickets, and clears on legal ball', () => {
  let match = createBaseMatch();
  match = ball(match, { extraType: 'no_ball', batRuns: 1 }); // triggers free hit
  assert.equal(computeMatchState(match).currentInnings!.isFreeHit, true);

  // Carry forward on wide
  match = ball(match, { extraType: 'wide', extraRuns: 0 });
  assert.equal(computeMatchState(match).currentInnings!.isFreeHit, true);

  // Carry forward on another no-ball
  match = ball(match, { extraType: 'no_ball', batRuns: 0 });
  assert.equal(computeMatchState(match).currentInnings!.isFreeHit, true);

  // Disallowed dismissals on free hit must throw
  for (const type of ['bowled', 'caught', 'lbw', 'stumped', 'hit_wicket'] as const) {
    assert.throws(() =>
      ball(match, {
        wicket: {
          type,
          dismissedBatterId: computeMatchState(match).currentInnings!.strikerId!,
          fielderId: 'b2',
        },
      }),
    );
  }

  // Run out IS allowed on a free hit, and legal delivery consumes the free hit
  const striker = computeMatchState(match).currentInnings!.strikerId!;
  match = ball(match, {
    batRuns: 0,
    wicket: { type: 'run_out', dismissedBatterId: striker, newBatterId: 'a3', battersCrossed: false },
  });
  const inn = computeMatchState(match).currentInnings!;
  assert.equal(inn.isFreeHit, false);
  assert.equal(inn.totalWickets, 1);
  assert.equal(inn.bowlingScorecard.find((b) => b.playerId === 'b1')!.wickets, 0);
});

test('stumped and hit wicket are allowed on wide deliveries (MCC Laws 35 & 39)', () => {
  let match = createBaseMatch();
  match = ball(match, {
    extraType: 'wide',
    wicket: { type: 'stumped', dismissedBatterId: 'a1', fielderId: 'b2', newBatterId: 'a3' },
  });
  match = ball(match, {
    extraType: 'wide',
    wicket: { type: 'hit_wicket', dismissedBatterId: 'a3', newBatterId: 'a4' },
  });
  const inn = computeMatchState(match).currentInnings!;
  assert.equal(inn.totalWickets, 2);
  assert.equal(inn.totalRuns, 2);
  assert.equal(inn.legalBalls, 0);
  assert.equal(inn.bowlingScorecard.find((b) => b.playerId === 'b1')!.wickets, 2);
});

test('caught dismissal applies MCC Law 18.11 (new batter takes strike even if batters crossed)', () => {
  let match = createBaseMatch();
  match = ball(match, {
    batRuns: 0,
    wicket: {
      type: 'caught',
      dismissedBatterId: 'a1',
      fielderId: 'b3',
      newBatterId: 'a3',
      battersCrossed: true,
    },
  });
  const inn = computeMatchState(match).currentInnings!;
  assert.equal(inn.strikerId, 'a3');
  assert.equal(inn.nonStrikerId, 'a2');
});

test('run-out on non-striker handles crossing and does not credit bowler', () => {
  let match = createBaseMatch();
  match = ball(match, {
    batRuns: 1,
    wicket: {
      type: 'run_out',
      dismissedBatterId: 'a2',
      fielderId: 'b5',
      newBatterId: 'a3',
      battersCrossed: false,
    },
  });
  const inn = computeMatchState(match).currentInnings!;
  assert.equal(inn.totalRuns, 1);
  assert.equal(inn.totalWickets, 1);
  assert.equal(inn.strikerId, 'a1');
  assert.equal(inn.nonStrikerId, 'a3');
  assert.equal(inn.bowlingScorecard.find((b) => b.playerId === 'b1')!.wickets, 0);
});

test('retired hurt does not count as a wicket', () => {
  let match = createBaseMatch();
  match = ball(match, {
    batRuns: 0,
    wicket: { type: 'retired_hurt', dismissedBatterId: 'a1', newBatterId: 'a3' },
  });
  const inn = computeMatchState(match).currentInnings!;
  assert.equal(inn.totalWickets, 0);
  assert.equal(inn.fallOfWickets.length, 0);
  assert.equal(inn.battingScorecard.find((b) => b.playerId === 'a1')!.status, 'retired_hurt');
});

test('over-by-over summary tracks legal and illegal deliveries accurately', () => {
  let match = createBaseMatch();
  // Over 1: 1, 0, 4, W, 2, 1 = 8 runs, 1 wicket
  match = ball(match, { batRuns: 1 });
  match = ball(match, { batRuns: 0 });
  match = ball(match, { batRuns: 4 });
  match = ball(match, { wicket: { type: 'lbw', dismissedBatterId: 'a2', newBatterId: 'a3' } });
  match = ball(match, { batRuns: 2 });
  match = ball(match, { batRuns: 1 });
  // Over 2: 1, WD, 6, 0, NB+2, 4, 1 = 16 runs (1+1+6+0+3+4+1)
  match = ball(match, { bowlerId: 'b2', batRuns: 1 });
  match = ball(match, { bowlerId: 'b2', extraType: 'wide' });
  match = ball(match, { bowlerId: 'b2', batRuns: 6 });
  match = ball(match, { bowlerId: 'b2', batRuns: 0 });
  match = ball(match, { bowlerId: 'b2', extraType: 'no_ball', batRuns: 2, noBallSubType: 'bat' });
  match = ball(match, { bowlerId: 'b2', batRuns: 4 });
  match = ball(match, { bowlerId: 'b2', batRuns: 1 });

  const inn = computeMatchState(match).currentInnings!;
  assert.equal(inn.overs.length, 2);
  assert.equal(inn.overs[0].runs, 8);
  assert.equal(inn.overs[0].wickets, 1);
  assert.equal(inn.overs[0].scoreAfterOver, '8/1');
  assert.equal(inn.overs[1].runs, 16);
  assert.equal(inn.overs[1].extras, 2); // 1 WD + 1 NB
  assert.equal(inn.overs[1].scoreAfterOver, '24/1');
  assert.deepEqual(
    inn.overs[1].deliveries.map((d) => d.displayLabel),
    ['1', 'WD', '6', '0', 'NB+2', '4', '1'],
  );
  assert.equal(inn.lastSixDeliveries.length, 6);
});

test('undo and edit delivery deterministically recalculate entire state', () => {
  let match = createBaseMatch();
  match = ball(match, { batRuns: 1, clientEventId: 'e1' });
  match = ball(match, { extraType: 'no_ball', batRuns: 2, clientEventId: 'e2' });
  match = ball(match, { batRuns: 6, clientEventId: 'e3' });

  // Undo last delivery
  match = undoLastDelivery(match);
  let inn = computeMatchState(match).currentInnings!;
  assert.equal(inn.totalRuns, 4); // 1 + 3
  assert.equal(inn.isFreeHit, true);

  // Edit e2 from NB+2 to normal 4
  match = editDelivery(match, 'e2', { extraType: 'none', batRuns: 4, extraRuns: 0 });
  inn = computeMatchState(match).currentInnings!;
  assert.equal(inn.totalRuns, 5);
  assert.equal(inn.legalBalls, 2);
  assert.equal(inn.isFreeHit, false);
});

test('second innings calculates target, remaining runs/balls, RRR, and match completion', () => {
  let match = createBaseMatch({ oversPerInnings: 2, format: 'CUSTOM' });
  // Innings 1: 18 runs in 2 overs
  for (const r of [4, 2, 0, 1, 2, 1]) match = ball(match, { batRuns: r, bowlerId: 'b1' });
  for (const r of [0, 4, 2, 0, 1, 1]) match = ball(match, { batRuns: r, bowlerId: 'b2' });

  let state = computeMatchState(match);
  assert.equal(state.status, 'innings_break');
  assert.equal(state.currentInnings!.totalRuns, 18);

  // Start second innings
  match = startInnings(match, {
    inningsNumber: 2,
    battingTeamId: 'B',
    bowlingTeamId: 'A',
    openingStrikerId: 'b1',
    openingNonStrikerId: 'b2',
    openingBowlerId: 'a1',
  });

  match = ball(match, { batRuns: 6, inningsNumber: 2 });
  state = computeMatchState(match);
  const inn2 = state.currentInnings!;
  assert.equal(inn2.target, 19);
  assert.equal(inn2.remainingRuns, 13);
  assert.equal(inn2.remainingBalls, 11);
  assert.equal(inn2.requiredRunRate, Number(((13 * 6) / 11).toFixed(2)));

  // Chase down target
  match = ball(match, { batRuns: 6, inningsNumber: 2 });
  match = ball(match, { batRuns: 4, inningsNumber: 2 });
  match = ball(match, { batRuns: 4, inningsNumber: 2 });
  state = computeMatchState(match);
  assert.equal(state.status, 'completed');
  assert.equal(state.result.isComplete, true);
  assert.equal(state.result.winnerTeamId, 'B');
  assert.equal(state.result.resultType, 'wickets');
  assert.equal(state.result.summary, 'Beta XI won by 10 wickets');
});

test('match won by runs and match tie detection', () => {
  let match = createBaseMatch({ oversPerInnings: 1, format: 'CUSTOM' });
  for (let i = 0; i < 6; i++) match = ball(match, { batRuns: 2, bowlerId: 'b1' }); // 12 runs
  match = startInnings(match, {
    inningsNumber: 2,
    battingTeamId: 'B',
    bowlingTeamId: 'A',
    openingStrikerId: 'b1',
    openingNonStrikerId: 'b2',
    openingBowlerId: 'a1',
  });
  for (let i = 0; i < 6; i++) match = ball(match, { batRuns: 2, inningsNumber: 2 }); // 12 runs
  assert.equal(computeMatchState(match).result.resultType, 'tie');
  assert.equal(computeMatchState(match).result.summary, 'Match Tied');

  // Edit last ball to 1 -> Alpha XI wins by 1 run
  const lastId = match.deliveries[match.deliveries.length - 1].clientEventId;
  match = editDelivery(match, lastId, { batRuns: 1 });
  const res = computeMatchState(match).result;
  assert.equal(res.winnerTeamId, 'A');
  assert.equal(res.resultType, 'runs');
  assert.equal(res.summary, 'Alpha XI won by 1 run');
});

test('offline sync deduplication prevents duplicate deliveries and honors revisions', () => {
  let match = createBaseMatch();
  match = ball(match, { batRuns: 4, clientEventId: 'dup-1' });
  const afterDup = ball(match, { batRuns: 4, clientEventId: 'dup-1' });
  assert.equal(afterDup.deliveries.length, 1);

  const local = [
    { ...match.deliveries[0], batRuns: 4, revision: 1, timestamp: '2026-01-01T10:00:01.000Z' },
  ];
  const remote = [
    { ...match.deliveries[0], batRuns: 6, revision: 2, timestamp: '2026-01-01T10:00:02.000Z' },
    { ...match.deliveries[0], clientEventId: 'dup-2', sequence: 1, batRuns: 1, revision: 1 },
  ];
  const merged = mergeDeliveryEvents(local, remote);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].batRuns, 6);
});

test('penalty runs are non-legal and not credited to bowler or batter', () => {
  let match = createBaseMatch();
  match = ball(match, { extraType: 'penalty', extraRuns: 5 });
  const inn = computeMatchState(match).currentInnings!;
  assert.equal(inn.totalRuns, 5);
  assert.equal(inn.legalBalls, 0);
  assert.equal(inn.extras.penalty, 5);
  assert.equal(inn.bowlingScorecard.find((b) => b.playerId === 'b1')!.runs, 0);
  assert.equal(inn.battingScorecard.find((b) => b.playerId === 'a1')!.runs, 0);
  assert.equal(inn.battingScorecard.find((b) => b.playerId === 'a1')!.balls, 0);
  assert.equal(inn.overs[0].deliveries[0].displayLabel, 'P5');
});

test('manual swap strike and end innings work properly', () => {
  let match = createBaseMatch();
  match = swapStrike(match, 1);
  assert.equal(computeMatchState(match).currentInnings!.strikerId, 'a2');
  match = endInnings(match, 1, 'manual_end');
  assert.equal(computeMatchState(match).status, 'innings_break');
});
