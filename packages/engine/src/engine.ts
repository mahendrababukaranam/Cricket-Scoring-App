import { BALLS_PER_OVER, DISMISSAL_META } from './constants.js';
import {
  addExtras,
  buildDeliveryLabel,
  buildDismissalText,
  calculateEconomy,
  calculateRunRate,
  calculateStrikeRate,
  emptyExtras,
  formatOvers,
  generateClientEventId,
  getPlayingXI,
  getTeamById,
  isLegalDelivery,
  validateDelivery,
} from './rules.js';
import type {
  BatterStats,
  BowlerStats,
  DeliveryEvent,
  DeliveryInput,
  ExtrasBreakdown,
  FallOfWicket,
  InningsSetup,
  InningsState,
  MatchConfig,
  MatchResult,
  MatchState,
  OverSummary,
  Partnership,
  Player,
  ProcessedDelivery,
} from './types.js';

function getActiveInningsDeliveries(match: MatchConfig, inningsNumber: number): DeliveryEvent[] {
  return match.deliveries
    .filter((d) => d.inningsNumber === inningsNumber && !d.deleted)
    .sort((a, b) => {
      if (a.sequence !== b.sequence) return a.sequence - b.sequence;
      return a.timestamp.localeCompare(b.timestamp);
    });
}

function calculateDeliveryExtras(event: DeliveryEvent): {
  extras: ExtrasBreakdown;
  totalRuns: number;
  batRuns: number;
  bowlerRunsConceded: number;
  batterFacedBall: boolean;
  isFour: boolean;
  isSix: boolean;
  physicalRunsRun: number;
} {
  const extraRuns = event.extraRuns ?? 0;
  const batRuns = event.batRuns ?? 0;
  const extras = emptyExtras();
  let totalRuns = 0;
  let bowlerRunsConceded = 0;
  let batterFacedBall = false;
  let isFour = false;
  let isSix = false;
  let physicalRunsRun = 0;

  switch (event.extraType) {
    case 'none': {
      totalRuns = batRuns;
      bowlerRunsConceded = batRuns;
      batterFacedBall = true;
      const boundary = event.isBoundary ?? (batRuns === 4 || batRuns === 6);
      isFour = boundary && batRuns === 4;
      isSix = boundary && batRuns === 6;
      physicalRunsRun = boundary ? 0 : batRuns;
      break;
    }
    case 'wide': {
      const wideTotal = 1 + extraRuns;
      extras.wides = wideTotal;
      extras.total = wideTotal;
      totalRuns = wideTotal;
      bowlerRunsConceded = wideTotal;
      batterFacedBall = false;
      // On a wide, batters only swap strike for additional runs run (not for boundary wides).
      const boundary = event.isBoundary ?? extraRuns === 4;
      physicalRunsRun = boundary ? 0 : extraRuns;
      break;
    }
    case 'no_ball': {
      const sub = event.noBallSubType ?? (batRuns > 0 ? 'bat' : 'none');
      extras.noBalls = 1;
      if (extraRuns > 0) {
        if (sub === 'bye') {
          extras.byes = extraRuns;
        } else if (sub === 'leg_bye') {
          extras.legByes = extraRuns;
        } else {
          extras.noBalls += extraRuns;
        }
      }
      extras.total = extras.wides + extras.noBalls + extras.byes + extras.legByes + extras.penalty;
      totalRuns = 1 + batRuns + extraRuns;
      // Per MCC Law 21.15: byes/leg-byes off a no-ball are NOT debited to the bowler.
      bowlerRunsConceded =
        1 + batRuns + (sub === 'bye' || sub === 'leg_bye' ? 0 : extraRuns);
      batterFacedBall = true;
      const batBoundary = event.isBoundary ?? (batRuns === 4 || batRuns === 6);
      isFour = batBoundary && batRuns === 4;
      isSix = batBoundary && batRuns === 6;
      const batPhysical = batBoundary ? 0 : batRuns;
      const extraPhysical = sub !== 'none' && event.isBoundary && batRuns === 0 ? 0 : extraRuns;
      physicalRunsRun = batPhysical + extraPhysical;
      break;
    }
    case 'bye': {
      extras.byes = extraRuns;
      extras.total = extraRuns;
      totalRuns = extraRuns;
      bowlerRunsConceded = 0; // Byes never debit the bowler.
      batterFacedBall = true;
      const boundary = event.isBoundary ?? false;
      physicalRunsRun = boundary ? 0 : extraRuns;
      break;
    }
    case 'leg_bye': {
      extras.legByes = extraRuns;
      extras.total = extraRuns;
      totalRuns = extraRuns;
      bowlerRunsConceded = 0; // Leg byes never debit the bowler.
      batterFacedBall = true;
      const boundary = event.isBoundary ?? false;
      physicalRunsRun = boundary ? 0 : extraRuns;
      break;
    }
    case 'penalty': {
      extras.penalty = extraRuns;
      extras.total = extraRuns;
      totalRuns = extraRuns;
      bowlerRunsConceded = 0;
      batterFacedBall = false;
      physicalRunsRun = 0;
      break;
    }
  }

  return {
    extras,
    totalRuns,
    batRuns: event.extraType === 'none' || event.extraType === 'no_ball' ? batRuns : 0,
    bowlerRunsConceded,
    batterFacedBall,
    isFour,
    isSix,
    physicalRunsRun,
  };
}

export function computeInningsState(
  match: MatchConfig,
  setup: InningsSetup,
  targetOverride?: number | null,
): InningsState {
  const battingTeam = getTeamById(match, setup.battingTeamId);
  const bowlingTeam = getTeamById(match, setup.bowlingTeamId);
  const battingXI = getPlayingXI(battingTeam);
  const bowlingXI = getPlayingXI(bowlingTeam);
  const playerMap = new Map<string, Player>();
  for (const p of [...battingTeam.players, ...bowlingTeam.players]) {
    playerMap.set(p.id, p);
  }
  const getName = (id: string) => playerMap.get(id)?.name ?? 'Unknown Player';

  const maxWickets = Math.max(1, battingXI.length - 1);
  const maxBalls = match.oversPerInnings !== null ? match.oversPerInnings * BALLS_PER_OVER : null;
  const target = targetOverride !== undefined ? targetOverride : setup.target ?? null;

  // Initialize batting stats in Playing XI order
  const battingMap = new Map<string, BatterStats>();
  battingXI.forEach((p) => {
    battingMap.set(p.id, {
      playerId: p.id,
      name: p.name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      strikeRate: 0,
      status: 'yet_to_bat',
      dismissalText: '',
      battingOrder: 999,
      isOnStrike: false,
      isCurrentlyBatting: false,
    });
  });

  let nextBattingOrder = 1;
  const ensureBatter = (id: string): BatterStats => {
    let b = battingMap.get(id);
    if (!b) {
      b = {
        playerId: id,
        name: getName(id),
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        status: 'yet_to_bat',
        dismissalText: '',
        battingOrder: 999,
        isOnStrike: false,
        isCurrentlyBatting: false,
      };
      battingMap.set(id, b);
    }
    if (b.battingOrder === 999) {
      b.battingOrder = nextBattingOrder++;
    }
    if (b.status === 'yet_to_bat' || b.status === 'retired_hurt') {
      b.status = 'not_out';
    }
    return b;
  };

  const bowlingMap = new Map<string, BowlerStats>();
  const ensureBowler = (id: string): BowlerStats => {
    let bw = bowlingMap.get(id);
    if (!bw) {
      bw = {
        playerId: id,
        name: getName(id),
        legalBalls: 0,
        overs: '0.0',
        maidens: 0,
        runs: 0,
        wickets: 0,
        economy: 0,
        wides: 0,
        wideDeliveries: 0,
        noBalls: 0,
        noBallDeliveries: 0,
        dotBalls: 0,
      };
      bowlingMap.set(id, bw);
    }
    return bw;
  };

  let strikerId: string | null = setup.openingStrikerId || null;
  let nonStrikerId: string | null = setup.openingNonStrikerId || null;
  let currentBowlerId: string | null = setup.openingBowlerId || null;
  let lastCompletedBowlerId: string | null = null;

  if (strikerId) ensureBatter(strikerId);
  if (nonStrikerId) ensureBatter(nonStrikerId);
  if (currentBowlerId) ensureBowler(currentBowlerId);

  let totalRuns = 0;
  let totalWickets = 0;
  let legalBalls = 0;
  let extras = emptyExtras();
  let isFreeHit = false;
  let needsNewBatter = false;
  let needsNewBowler = false;
  let completionReason: InningsState['completionReason'] = null;

  const processedDeliveries: ProcessedDelivery[] = [];
  const overs: OverSummary[] = [];
  const fallOfWickets: FallOfWicket[] = [];
  const partnerships: Partnership[] = [];

  let activeOver: OverSummary | null = null;

  const startPartnership = (b1Id: string, b2Id: string): Partnership => ({
    number: partnerships.length + 1,
    batter1Id: b1Id,
    batter1Name: getName(b1Id),
    batter1Runs: 0,
    batter1Balls: 0,
    batter2Id: b2Id,
    batter2Name: getName(b2Id),
    batter2Runs: 0,
    batter2Balls: 0,
    extras: 0,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    isUnbroken: true,
  });

  let activePartnership: Partnership | null =
    strikerId && nonStrikerId ? startPartnership(strikerId, nonStrikerId) : null;

  const events = getActiveInningsDeliveries(match, setup.inningsNumber);

  for (const event of events) {
    // Stop processing if innings was already completed.
    if (completionReason) break;

    const ballStrikerId = event.strikerId || strikerId || '';
    const ballNonStrikerId = event.nonStrikerId || nonStrikerId || '';
    const ballBowlerId = event.bowlerId || currentBowlerId || '';

    strikerId = ballStrikerId;
    nonStrikerId = ballNonStrikerId;
    currentBowlerId = ballBowlerId;

    const batterStats = ensureBatter(ballStrikerId);
    ensureBatter(ballNonStrikerId);
    const bowlerStats = ensureBowler(ballBowlerId);

    // Ensure partnership matches current pair (handles manual batter swaps or retired hurt returns)
    if (
      !activePartnership ||
      !((activePartnership.batter1Id === ballStrikerId && activePartnership.batter2Id === ballNonStrikerId) ||
        (activePartnership.batter1Id === ballNonStrikerId && activePartnership.batter2Id === ballStrikerId))
    ) {
      if (activePartnership && activePartnership.runs === 0 && activePartnership.balls === 0) {
        activePartnership = startPartnership(ballStrikerId, ballNonStrikerId);
      } else {
        if (activePartnership) partnerships.push(activePartnership);
        activePartnership = startPartnership(ballStrikerId, ballNonStrikerId);
      }
    }

    const overNumber = Math.floor(legalBalls / BALLS_PER_OVER) + 1;
    if (!activeOver || activeOver.overNumber !== overNumber) {
      activeOver = {
        overNumber,
        bowlerId: ballBowlerId,
        bowlerName: getName(ballBowlerId),
        deliveries: [],
        legalBalls: 0,
        runs: 0,
        bowlerRuns: 0,
        wickets: 0,
        extras: 0,
        scoreAfterOver: `${totalRuns}/${totalWickets}`,
        totalRunsAfterOver: totalRuns,
        totalWicketsAfterOver: totalWickets,
        isMaiden: false,
        isComplete: false,
      };
      overs.push(activeOver);
    } else if (activeOver.bowlerId !== ballBowlerId) {
      // Mid-over bowler replacement (e.g., injury)
      activeOver.bowlerId = ballBowlerId;
      activeOver.bowlerName = getName(ballBowlerId);
    }

    const ballIsLegal = isLegalDelivery(event.extraType);
    const wasFreeHit = isFreeHit;
    const calc = calculateDeliveryExtras(event);

    // Update team totals
    totalRuns += calc.totalRuns;
    extras = addExtras(extras, calc.extras);

    // Update legal balls
    if (ballIsLegal) {
      legalBalls += 1;
      activeOver.legalBalls += 1;
      bowlerStats.legalBalls += 1;
    }
    const ballInOver = activeOver.legalBalls;
    const oversLabel = formatOvers(legalBalls);

    // Update batter stats
    if (calc.batterFacedBall) {
      batterStats.balls += 1;
    }
    batterStats.runs += calc.batRuns;
    if (calc.isFour) batterStats.fours += 1;
    if (calc.isSix) batterStats.sixes += 1;

    // Update bowler stats
    bowlerStats.runs += calc.bowlerRunsConceded;
    if (event.extraType === 'wide') {
      bowlerStats.wides += calc.extras.wides;
      bowlerStats.wideDeliveries += 1;
    }
    if (event.extraType === 'no_ball') {
      bowlerStats.noBalls += 1;
      bowlerStats.noBallDeliveries += 1;
    }
    if (ballIsLegal && calc.bowlerRunsConceded === 0) {
      bowlerStats.dotBalls += 1;
    }

    // Update partnership
    if (activePartnership) {
      activePartnership.runs += calc.totalRuns;
      activePartnership.extras += calc.extras.total;
      if (calc.isFour) activePartnership.fours += 1;
      if (calc.isSix) activePartnership.sixes += 1;
      if (ballIsLegal || event.extraType === 'no_ball') {
        activePartnership.balls += 1;
      }
      if (activePartnership.batter1Id === ballStrikerId) {
        activePartnership.batter1Runs += calc.batRuns;
        if (calc.batterFacedBall) activePartnership.batter1Balls += 1;
      } else {
        activePartnership.batter2Runs += calc.batRuns;
        if (calc.batterFacedBall) activePartnership.batter2Balls += 1;
      }
    }

    // Process wicket
    let isWicket = false;
    let isRetiredHurt = false;
    let dismissalCreditedToBowler = false;
    let dismissalText: string | undefined;

    if (event.wicket) {
      const meta = DISMISSAL_META[event.wicket.type];
      isWicket = meta.countsAsWicket;
      isRetiredHurt = event.wicket.type === 'retired_hurt';
      dismissalCreditedToBowler = meta.creditedToBowler;

      const fielderName = event.wicket.fielderId ? getName(event.wicket.fielderId) : undefined;
      dismissalText = buildDismissalText(event.wicket.type, getName(ballBowlerId), fielderName);

      const dismissedStats = ensureBatter(event.wicket.dismissedBatterId);
      dismissedStats.dismissalText = dismissalText;
      dismissedStats.status = isRetiredHurt ? 'retired_hurt' : 'out';

      if (isWicket) {
        totalWickets += 1;
        activeOver.wickets += 1;
        if (dismissalCreditedToBowler) {
          bowlerStats.wickets += 1;
        }
        fallOfWickets.push({
          wicketNumber: totalWickets,
          score: totalRuns,
          overs: oversLabel,
          dismissedBatterId: event.wicket.dismissedBatterId,
          dismissedBatterName: getName(event.wicket.dismissedBatterId),
          dismissalText,
          partnershipRuns: activePartnership?.runs ?? 0,
          partnershipBalls: activePartnership?.balls ?? 0,
        });

        if (activePartnership) {
          activePartnership.isUnbroken = false;
          activePartnership.wicketLabel = `${totalWickets}-${totalRuns}`;
          partnerships.push(activePartnership);
          activePartnership = null;
        }
      } else if (isRetiredHurt && activePartnership) {
        // Retired hurt pauses/ends current pair partnership without marking a wicket.
        partnerships.push(activePartnership);
        activePartnership = null;
      }
    }

    // Free hit carry-forward logic (ICC / MCC playing conditions)
    let awardedNextFreeHit = false;
    if (event.extraType === 'no_ball' && match.freeHitOnNoBall) {
      isFreeHit = true;
      awardedNextFreeHit = true;
    } else if (wasFreeHit && !ballIsLegal) {
      // Wide, no-ball, or penalty dead ball carries the free hit forward.
      isFreeHit = true;
      awardedNextFreeHit = true;
    } else {
      isFreeHit = false;
    }

    // Strike rotation after runs
    let nextStrikerId: string | null = ballStrikerId;
    let nextNonStrikerId: string | null = ballNonStrikerId;

    if (!event.wicket) {
      if (calc.physicalRunsRun % 2 === 1) {
        [nextStrikerId, nextNonStrikerId] = [nextNonStrikerId, nextStrikerId];
      }
    } else {
      const meta = DISMISSAL_META[event.wicket.type];
      const dismissedId = event.wicket.dismissedBatterId;
      const survivingId = dismissedId === ballStrikerId ? ballNonStrikerId : ballStrikerId;
      const newBatterId = event.wicket.newBatterId || null;

      if (meta.newBatterTakesStrikeOnCatch) {
        // MCC Law 18.11 (2022): On a catch, incoming batter takes strike regardless of crossing.
        nextStrikerId = newBatterId;
        nextNonStrikerId = survivingId;
      } else if (event.wicket.type === 'run_out') {
        const crossed = event.wicket.battersCrossed ?? calc.physicalRunsRun % 2 === 1;
        if (dismissedId === ballStrikerId) {
          if (crossed) {
            nextStrikerId = survivingId;
            nextNonStrikerId = newBatterId;
          } else {
            nextStrikerId = newBatterId;
            nextNonStrikerId = survivingId;
          }
        } else {
          // Non-striker was run out
          if (crossed) {
            nextStrikerId = newBatterId;
            nextNonStrikerId = survivingId;
          } else {
            nextStrikerId = survivingId;
            nextNonStrikerId = newBatterId;
          }
        }
      } else {
        // Bowled, LBW, Stumped, Hit Wicket, etc.: new batter takes dismissed batter's end.
        if (dismissedId === ballStrikerId) {
          nextStrikerId = newBatterId;
          nextNonStrikerId = survivingId;
        } else {
          nextStrikerId = survivingId;
          nextNonStrikerId = newBatterId;
        }
      }

      if (newBatterId) {
        ensureBatter(newBatterId);
        activePartnership = startPartnership(nextStrikerId ?? survivingId, nextNonStrikerId ?? survivingId);
        needsNewBatter = false;
      } else if (totalWickets < maxWickets) {
        needsNewBatter = true;
      }
    }

    // Over completion check
    const overCompleted = ballIsLegal && activeOver.legalBalls === BALLS_PER_OVER;
    activeOver.runs += calc.totalRuns;
    activeOver.bowlerRuns += calc.bowlerRunsConceded;
    activeOver.extras += calc.extras.total;
    activeOver.scoreAfterOver = `${totalRuns}/${totalWickets}`;
    activeOver.totalRunsAfterOver = totalRuns;
    activeOver.totalWicketsAfterOver = totalWickets;

    if (overCompleted) {
      activeOver.isComplete = true;
      activeOver.isMaiden = activeOver.bowlerRuns === 0;
      if (activeOver.isMaiden) {
        bowlerStats.maidens += 1;
      }
      // Rotate strike at the end of every completed over.
      [nextStrikerId, nextNonStrikerId] = [nextNonStrikerId, nextStrikerId];
      lastCompletedBowlerId = ballBowlerId;
      needsNewBowler = true;
    } else if (activeOver.legalBalls > 0 || !ballIsLegal) {
      needsNewBowler = false;
    }

    strikerId = nextStrikerId;
    nonStrikerId = nextNonStrikerId;

    // Check innings completion conditions
    if (target !== null && totalRuns >= target) {
      completionReason = 'target_achieved';
    } else if (totalWickets >= maxWickets) {
      completionReason = 'all_out';
    } else if (maxBalls !== null && legalBalls >= maxBalls) {
      completionReason = 'overs_complete';
    }

    const displayLabel = buildDeliveryLabel(event, isWicket, isRetiredHurt);

    const processed: ProcessedDelivery = {
      event,
      overNumber,
      ballInOver,
      oversLabel,
      isLegal: ballIsLegal,
      isFreeHit: wasFreeHit,
      awardedNextFreeHit,
      totalRuns: calc.totalRuns,
      batRuns: calc.batRuns,
      extraRunsTotal: calc.extras.total,
      extras: calc.extras,
      bowlerRunsConceded: calc.bowlerRunsConceded,
      batterFacedBall: calc.batterFacedBall,
      isFour: calc.isFour,
      isSix: calc.isSix,
      isWicket,
      isRetiredHurt,
      dismissalCreditedToBowler,
      dismissalText,
      displayLabel,
      teamScoreAfter: totalRuns,
      teamWicketsAfter: totalWickets,
      strikerAfterId: strikerId,
      nonStrikerAfterId: nonStrikerId,
      overCompleted,
      inningsEndedAfter: completionReason !== null,
    };

    processedDeliveries.push(processed);
    activeOver.deliveries.push(processed);

    if (completionReason) {
      needsNewBatter = false;
      needsNewBowler = false;
    }
  }

  // Push active unbroken partnership
  if (activePartnership && (activePartnership.runs > 0 || activePartnership.balls > 0 || !completionReason)) {
    partnerships.push(activePartnership);
  }

  // Apply manual end/declare flags
  if (!completionReason) {
    if (setup.declared) completionReason = 'declared';
    else if (setup.endedManually) completionReason = 'manual_end';
  }

  // Apply manual active player overrides (swap strike, change bowler, select incoming batter)
  const override = match.activeOverrides?.[setup.inningsNumber];
  if (!completionReason && override) {
    if (override.strikerId !== undefined) {
      strikerId = override.strikerId;
      ensureBatter(override.strikerId);
    }
    if (override.nonStrikerId !== undefined) {
      nonStrikerId = override.nonStrikerId;
      ensureBatter(override.nonStrikerId);
    }
    if (strikerId && nonStrikerId && strikerId !== nonStrikerId) {
      needsNewBatter = false;
    }
    if (override.bowlerId !== undefined) {
      currentBowlerId = override.bowlerId;
      ensureBowler(override.bowlerId);
      if (override.bowlerId !== lastCompletedBowlerId) {
        needsNewBowler = false;
      }
    }
  }

  // Finalize batter display fields
  const battingScorecard = Array.from(battingMap.values())
    .map((b) => {
      const isCurrentlyBatting =
        !completionReason && (b.playerId === strikerId || b.playerId === nonStrikerId);
      return {
        ...b,
        strikeRate: calculateStrikeRate(b.runs, b.balls),
        isOnStrike: !completionReason && b.playerId === strikerId,
        isCurrentlyBatting,
        dismissalText:
          b.status === 'out' || b.status === 'retired_hurt'
            ? b.dismissalText
            : b.status === 'not_out'
              ? 'not out'
              : '',
      };
    })
    .sort((a, b) => a.battingOrder - b.battingOrder);

  // Finalize bowler display fields
  const bowlingScorecard = Array.from(bowlingMap.values()).map((bw) => ({
    ...bw,
    overs: formatOvers(bw.legalBalls),
    economy: calculateEconomy(bw.runs, bw.legalBalls),
  }));

  const availableBatters = battingXI.filter((p) => {
    const stat = battingMap.get(p.id);
    if (!stat) return true;
    if (p.id === strikerId || p.id === nonStrikerId) return false;
    return stat.status === 'yet_to_bat' || stat.status === 'retired_hurt';
  });

  const completedOvers = Math.floor(legalBalls / BALLS_PER_OVER);
  const ballsInCurrentOver = legalBalls % BALLS_PER_OVER;
  const runRate = calculateRunRate(totalRuns, legalBalls);
  const remainingRuns = target !== null ? Math.max(0, target - totalRuns) : null;
  const remainingBalls = maxBalls !== null ? Math.max(0, maxBalls - legalBalls) : null;
  const requiredRunRate =
    target === null
      ? null
      : remainingRuns === 0
        ? 0
        : remainingBalls !== null && remainingBalls > 0
          ? Number(((remainingRuns! * BALLS_PER_OVER) / remainingBalls).toFixed(2))
          : null;

  const currentOverDeliveries =
    overs.length > 0 && !overs[overs.length - 1].isComplete
      ? overs[overs.length - 1].deliveries
      : [];

  return {
    inningsNumber: setup.inningsNumber,
    battingTeamId: setup.battingTeamId,
    battingTeamName: battingTeam.name,
    bowlingTeamId: setup.bowlingTeamId,
    bowlingTeamName: bowlingTeam.name,
    totalRuns,
    totalWickets,
    maxWickets,
    legalBalls,
    maxBalls,
    completedOvers,
    ballsInCurrentOver,
    currentOverNumber: completedOvers + 1,
    currentBallNumber: ballsInCurrentOver,
    oversDisplay: formatOvers(legalBalls),
    extras,
    runRate,
    target,
    remainingRuns,
    remainingBalls,
    requiredRunRate,
    strikerId,
    nonStrikerId,
    currentBowlerId,
    lastCompletedBowlerId,
    isFreeHit,
    needsNewBatter,
    needsNewBowler,
    isAllOut: totalWickets >= maxWickets,
    isOversComplete: maxBalls !== null && legalBalls >= maxBalls,
    isTargetAchieved: target !== null && totalRuns >= target,
    isComplete: completionReason !== null,
    completionReason,
    lastSixDeliveries: processedDeliveries.slice(-6),
    currentOverDeliveries,
    processedDeliveries,
    overs,
    battingScorecard,
    bowlingScorecard,
    fallOfWickets,
    partnerships,
    availableBatters,
    availableBowlers: bowlingXI,
  };
}

export function computeMatchResult(match: MatchConfig, innings: InningsState[]): MatchResult {
  const empty: MatchResult = {
    isComplete: false,
    winnerTeamId: null,
    winnerTeamName: null,
    resultType: null,
    margin: null,
    summary: 'In progress',
  };

  if (innings.length === 0) {
    return { ...empty, summary: 'Match not started' };
  }

  // Limited overs (2-innings matches: T10, T20, ODI, Custom)
  if (match.maxInnings <= 2) {
    if (innings.length < 2) {
      const inn1 = innings[0];
      if (inn1.isComplete) {
        return { ...empty, summary: `Innings break — Target ${inn1.totalRuns + 1}` };
      }
      return empty;
    }

    const inn1 = innings[0];
    const inn2 = innings[1];
    if (!inn2.isComplete) {
      return {
        ...empty,
        summary: `${inn2.battingTeamName} need ${Math.max(0, (inn2.target ?? inn1.totalRuns + 1) - inn2.totalRuns)} runs`,
      };
    }

    if (inn2.totalRuns >= inn1.totalRuns + 1) {
      const wicketsRemaining = Math.max(0, inn2.maxWickets - inn2.totalWickets);
      return {
        isComplete: true,
        winnerTeamId: inn2.battingTeamId,
        winnerTeamName: inn2.battingTeamName,
        resultType: 'wickets',
        margin: wicketsRemaining,
        summary: `${inn2.battingTeamName} won by ${wicketsRemaining} ${wicketsRemaining === 1 ? 'wicket' : 'wickets'}`,
      };
    }

    if (inn2.totalRuns === inn1.totalRuns) {
      return {
        isComplete: true,
        winnerTeamId: null,
        winnerTeamName: null,
        resultType: 'tie',
        margin: 0,
        summary: 'Match Tied',
      };
    }

    const runsMargin = inn1.totalRuns - inn2.totalRuns;
    return {
      isComplete: true,
      winnerTeamId: inn1.battingTeamId,
      winnerTeamName: inn1.battingTeamName,
      resultType: 'runs',
      margin: runsMargin,
      summary: `${inn1.battingTeamName} won by ${runsMargin} ${runsMargin === 1 ? 'run' : 'runs'}`,
    };
  }

  // Test match (up to 4 innings)
  const totals: Record<'A' | 'B', number> = { A: 0, B: 0 };
  for (const inn of innings) {
    totals[inn.battingTeamId] += inn.totalRuns;
  }

  if (innings.length >= 4 && innings[3].isComplete) {
    const inn4 = innings[3];
    const otherTeamId: 'A' | 'B' = inn4.battingTeamId === 'A' ? 'B' : 'A';
    const otherName = getTeamById(match, otherTeamId).name;
    if (totals[inn4.battingTeamId] > totals[otherTeamId]) {
      const wkts = Math.max(0, inn4.maxWickets - inn4.totalWickets);
      return {
        isComplete: true,
        winnerTeamId: inn4.battingTeamId,
        winnerTeamName: inn4.battingTeamName,
        resultType: 'wickets',
        margin: wkts,
        summary: `${inn4.battingTeamName} won by ${wkts} ${wkts === 1 ? 'wicket' : 'wickets'}`,
      };
    }
    if (totals[inn4.battingTeamId] === totals[otherTeamId]) {
      return {
        isComplete: true,
        winnerTeamId: null,
        winnerTeamName: null,
        resultType: 'tie',
        margin: 0,
        summary: 'Match Tied',
      };
    }
    const margin = totals[otherTeamId] - totals[inn4.battingTeamId];
    return {
      isComplete: true,
      winnerTeamId: otherTeamId,
      winnerTeamName: otherName,
      resultType: 'runs',
      margin,
      summary: `${otherName} won by ${margin} ${margin === 1 ? 'run' : 'runs'}`,
    };
  }

  if (match.status === 'completed') {
    return {
      isComplete: true,
      winnerTeamId: null,
      winnerTeamName: null,
      resultType: 'draw',
      margin: null,
      summary: 'Match Drawn',
    };
  }

  return empty;
}

export function computeMatchState(match: MatchConfig): MatchState {
  const sortedSetups = [...match.inningsSetups].sort((a, b) => a.inningsNumber - b.inningsNumber);
  const innings: InningsState[] = [];

  for (let i = 0; i < sortedSetups.length; i++) {
    const setup = sortedSetups[i];
    let target: number | null = setup.target ?? null;

    if (target === null) {
      if (match.maxInnings <= 2 && i === 1 && innings[0]) {
        target = innings[0].totalRuns + 1;
      } else if (match.maxInnings > 2 && i === 3) {
        const totals: Record<'A' | 'B', number> = { A: 0, B: 0 };
        for (const prev of innings) totals[prev.battingTeamId] += prev.totalRuns;
        const bowlingTeamId = setup.bowlingTeamId;
        const battingTeamId = setup.battingTeamId;
        if (totals[bowlingTeamId] >= totals[battingTeamId]) {
          target = totals[bowlingTeamId] - totals[battingTeamId] + 1;
        }
      }
    }

    innings.push(computeInningsState(match, setup, target));
  }

  const currentInnings = innings.length > 0 ? innings[innings.length - 1] : null;
  const result = computeMatchResult(match, innings);

  let status = match.status;
  if (result.isComplete) {
    status = 'completed';
  } else if (currentInnings?.isComplete && innings.length < match.maxInnings) {
    status = 'innings_break';
  } else if (innings.length > 0) {
    status = 'live';
  }

  return {
    match,
    status,
    currentInningsNumber: currentInnings?.inningsNumber ?? 0,
    innings,
    currentInnings,
    result,
  };
}

export function recordDelivery(
  match: MatchConfig,
  inningsNumber: number,
  input: DeliveryInput,
  options?: { clientEventId?: string; strictBowlerRules?: boolean; timestamp?: string },
): MatchConfig {
  const currentState = computeMatchState(match);
  const inn = currentState.innings.find((i) => i.inningsNumber === inningsNumber);
  if (!inn) {
    throw new Error(`Innings ${inningsNumber} has not been started.`);
  }
  if (inn.isComplete) {
    throw new Error(`Innings ${inningsNumber} is already complete.`);
  }

  const bowler = inn.bowlingScorecard.find((b) => b.playerId === input.bowlerId);
  const validation = validateDelivery(input, {
    isFreeHit: inn.isFreeHit,
    lastCompletedBowlerId: inn.lastCompletedBowlerId,
    bowlerLegalBalls: bowler?.legalBalls,
    maxOversPerBowler: match.maxOversPerBowler,
    strictBowlerRules: options?.strictBowlerRules,
  });

  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const clientEventId = options?.clientEventId ?? generateClientEventId();
  // Deduplicate idempotently: if event already exists, return unchanged match.
  if (match.deliveries.some((d) => d.clientEventId === clientEventId)) {
    return match;
  }

  const maxSeq = match.deliveries
    .filter((d) => d.inningsNumber === inningsNumber)
    .reduce((max, d) => Math.max(max, d.sequence), -1);

  const event: DeliveryEvent = {
    ...input,
    clientEventId,
    sequence: maxSeq + 1,
    inningsNumber,
    timestamp: options?.timestamp ?? new Date().toISOString(),
    revision: 1,
    deleted: false,
  };

  // Clear manual active player overrides now that a real ball is recorded with them.
  const nextOverrides = { ...(match.activeOverrides ?? {}) };
  delete nextOverrides[inningsNumber];

  const updated: MatchConfig = {
    ...match,
    deliveries: [...match.deliveries, event],
    activeOverrides: nextOverrides,
    updatedAt: new Date().toISOString(),
    version: (match.version ?? 1) + 1,
  };

  const nextState = computeMatchState(updated);
  return { ...updated, status: nextState.status };
}

export function undoLastDelivery(match: MatchConfig, inningsNumber?: number): MatchConfig {
  const targetInnings =
    inningsNumber ??
    (match.inningsSetups.length > 0
      ? Math.max(...match.inningsSetups.map((s) => s.inningsNumber))
      : 1);

  const active = getActiveInningsDeliveries(match, targetInnings);
  if (active.length === 0) return match;

  const last = active[active.length - 1];
  const deliveries = match.deliveries.map((d) =>
    d.clientEventId === last.clientEventId
      ? { ...d, deleted: true, revision: (d.revision ?? 1) + 1 }
      : d,
  );

  // Also clear endedManually/declared if user undoes on a completed innings so they can continue scoring.
  const inningsSetups = match.inningsSetups.map((s) =>
    s.inningsNumber === targetInnings ? { ...s, endedManually: false, declared: false } : s,
  );

  const nextOverrides = { ...(match.activeOverrides ?? {}) };
  delete nextOverrides[targetInnings];

  const updated: MatchConfig = {
    ...match,
    deliveries,
    inningsSetups,
    activeOverrides: nextOverrides,
    updatedAt: new Date().toISOString(),
    version: (match.version ?? 1) + 1,
  };

  const nextState = computeMatchState(updated);
  return { ...updated, status: nextState.status };
}

export function editDelivery(
  match: MatchConfig,
  clientEventId: string,
  patch: Partial<DeliveryInput>,
): MatchConfig {
  const existing = match.deliveries.find((d) => d.clientEventId === clientEventId && !d.deleted);
  if (!existing) {
    throw new Error(`Delivery ${clientEventId} not found.`);
  }

  // Re-validate the edited ball against the exact state *before* that ball was bowled.
  const priorMatch: MatchConfig = {
    ...match,
    deliveries: match.deliveries.filter(
      (d) =>
        !(
          d.inningsNumber === existing.inningsNumber &&
          !d.deleted &&
          d.sequence >= existing.sequence
        ),
    ),
  };
  const priorInn = computeMatchState(priorMatch).innings.find(
    (i) => i.inningsNumber === existing.inningsNumber,
  );

  const mergedInput: DeliveryInput = {
    strikerId: patch.strikerId ?? existing.strikerId,
    nonStrikerId: patch.nonStrikerId ?? existing.nonStrikerId,
    bowlerId: patch.bowlerId ?? existing.bowlerId,
    batRuns: patch.batRuns ?? existing.batRuns,
    extraType: patch.extraType ?? existing.extraType,
    extraRuns: patch.extraRuns !== undefined ? patch.extraRuns : existing.extraRuns,
    noBallSubType: patch.noBallSubType ?? existing.noBallSubType,
    isBoundary: patch.isBoundary !== undefined ? patch.isBoundary : existing.isBoundary,
    wicket: 'wicket' in patch ? patch.wicket : existing.wicket,
    commentary: patch.commentary !== undefined ? patch.commentary : existing.commentary,
  };

  const validation = validateDelivery(mergedInput, {
    isFreeHit: priorInn?.isFreeHit ?? false,
  });
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const deliveries = match.deliveries.map((d) =>
    d.clientEventId === clientEventId
      ? {
          ...d,
          ...mergedInput,
          revision: (d.revision ?? 1) + 1,
        }
      : d,
  );

  const updated: MatchConfig = {
    ...match,
    deliveries,
    updatedAt: new Date().toISOString(),
    version: (match.version ?? 1) + 1,
  };
  const nextState = computeMatchState(updated);
  return { ...updated, status: nextState.status };
}

export function swapStrike(match: MatchConfig, inningsNumber: number): MatchConfig {
  const inn = computeMatchState(match).innings.find((i) => i.inningsNumber === inningsNumber);
  if (!inn || !inn.strikerId || !inn.nonStrikerId) return match;
  return {
    ...match,
    activeOverrides: {
      ...(match.activeOverrides ?? {}),
      [inningsNumber]: {
        ...(match.activeOverrides?.[inningsNumber] ?? {}),
        strikerId: inn.nonStrikerId,
        nonStrikerId: inn.strikerId,
      },
    },
    updatedAt: new Date().toISOString(),
    version: (match.version ?? 1) + 1,
  };
}

export function changeBowler(
  match: MatchConfig,
  inningsNumber: number,
  bowlerId: string,
): MatchConfig {
  return {
    ...match,
    activeOverrides: {
      ...(match.activeOverrides ?? {}),
      [inningsNumber]: {
        ...(match.activeOverrides?.[inningsNumber] ?? {}),
        bowlerId,
      },
    },
    updatedAt: new Date().toISOString(),
    version: (match.version ?? 1) + 1,
  };
}

export function setActiveBatters(
  match: MatchConfig,
  inningsNumber: number,
  strikerId?: string,
  nonStrikerId?: string,
): MatchConfig {
  const prev = match.activeOverrides?.[inningsNumber] ?? {};
  return {
    ...match,
    activeOverrides: {
      ...(match.activeOverrides ?? {}),
      [inningsNumber]: {
        ...prev,
        ...(strikerId !== undefined ? { strikerId } : {}),
        ...(nonStrikerId !== undefined ? { nonStrikerId } : {}),
      },
    },
    updatedAt: new Date().toISOString(),
    version: (match.version ?? 1) + 1,
  };
}

export function endInnings(
  match: MatchConfig,
  inningsNumber: number,
  reason: 'manual_end' | 'declared' = 'manual_end',
): MatchConfig {
  const inningsSetups = match.inningsSetups.map((s) =>
    s.inningsNumber === inningsNumber
      ? {
          ...s,
          endedManually: reason === 'manual_end',
          declared: reason === 'declared',
        }
      : s,
  );
  const updated: MatchConfig = {
    ...match,
    inningsSetups,
    updatedAt: new Date().toISOString(),
    version: (match.version ?? 1) + 1,
  };
  return { ...updated, status: computeMatchState(updated).status };
}

export function startInnings(match: MatchConfig, setup: InningsSetup): MatchConfig {
  const filtered = match.inningsSetups.filter((s) => s.inningsNumber !== setup.inningsNumber);
  const updated: MatchConfig = {
    ...match,
    inningsSetups: [...filtered, setup].sort((a, b) => a.inningsNumber - b.inningsNumber),
    status: 'live',
    updatedAt: new Date().toISOString(),
    version: (match.version ?? 1) + 1,
  };
  return { ...updated, status: computeMatchState(updated).status };
}

export function completeMatch(match: MatchConfig): MatchConfig {
  return {
    ...match,
    status: 'completed',
    updatedAt: new Date().toISOString(),
    version: (match.version ?? 1) + 1,
  };
}
