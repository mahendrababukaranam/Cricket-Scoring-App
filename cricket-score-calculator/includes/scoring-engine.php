<?php
declare(strict_types=1);

require_once __DIR__ . '/database.php';

/**
 * MCC Laws of Cricket dismissal metadata & rule constraints.
 */
function dismissal_meta_map(): array
{
    return [
        'bowled' => [
            'label' => 'Bowled', 'bowler' => true, 'counts' => true,
            'free_hit' => false, 'wide' => false, 'no_ball' => false,
            'non_striker' => false, 'catch_law' => false,
        ],
        'caught' => [
            'label' => 'Caught', 'bowler' => true, 'counts' => true,
            'free_hit' => false, 'wide' => false, 'no_ball' => false,
            'non_striker' => false, 'catch_law' => true, // MCC Law 18.11 (2022)
        ],
        'lbw' => [
            'label' => 'LBW', 'bowler' => true, 'counts' => true,
            'free_hit' => false, 'wide' => false, 'no_ball' => false,
            'non_striker' => false, 'catch_law' => false,
        ],
        'run_out' => [
            'label' => 'Run Out', 'bowler' => false, 'counts' => true,
            'free_hit' => true, 'wide' => true, 'no_ball' => true,
            'non_striker' => true, 'catch_law' => false,
        ],
        'stumped' => [
            'label' => 'Stumped', 'bowler' => true, 'counts' => true,
            'free_hit' => false, 'wide' => true, 'no_ball' => false, // MCC Law 39
            'non_striker' => false, 'catch_law' => false,
        ],
        'hit_wicket' => [
            'label' => 'Hit Wicket', 'bowler' => true, 'counts' => true,
            'free_hit' => false, 'wide' => true, 'no_ball' => false, // MCC Law 35
            'non_striker' => false, 'catch_law' => false,
        ],
        'retired_out' => [
            'label' => 'Retired Out', 'bowler' => false, 'counts' => true,
            'free_hit' => false, 'wide' => true, 'no_ball' => true,
            'non_striker' => true, 'catch_law' => false,
        ],
        'retired_hurt' => [
            'label' => 'Retired Hurt', 'bowler' => false, 'counts' => false,
            'free_hit' => false, 'wide' => true, 'no_ball' => true,
            'non_striker' => true, 'catch_law' => false,
        ],
        'timed_out' => [
            'label' => 'Timed Out', 'bowler' => false, 'counts' => true,
            'free_hit' => false, 'wide' => true, 'no_ball' => true,
            'non_striker' => true, 'catch_law' => false,
        ],
        'obstructing_the_field' => [
            'label' => 'Obstructing the Field', 'bowler' => false, 'counts' => true,
            'free_hit' => true, 'wide' => true, 'no_ball' => true,
            'non_striker' => true, 'catch_law' => false,
        ],
        'hit_ball_twice' => [
            'label' => 'Hit the Ball Twice', 'bowler' => false, 'counts' => true,
            'free_hit' => true, 'wide' => true, 'no_ball' => true,
            'non_striker' => false, 'catch_law' => false,
        ],
        'handled_the_ball' => [
            'label' => 'Handled the Ball', 'bowler' => false, 'counts' => true,
            'free_hit' => true, 'wide' => true, 'no_ball' => true,
            'non_striker' => true, 'catch_law' => false,
        ],
    ];
}

function format_rules(string $format, ?int $customOvers = null): array
{
    $map = [
        'T10' => ['overs' => 10, 'max_innings' => 2, 'max_bowler' => 2, 'free_hit' => 1],
        'T20' => ['overs' => 20, 'max_innings' => 2, 'max_bowler' => 4, 'free_hit' => 1],
        'ODI' => ['overs' => 50, 'max_innings' => 2, 'max_bowler' => 10, 'free_hit' => 1],
        'TEST' => ['overs' => null, 'max_innings' => 4, 'max_bowler' => null, 'free_hit' => 0],
        'CUSTOM' => ['overs' => max(1, (int)($customOvers ?? 10)), 'max_innings' => 2, 'max_bowler' => null, 'free_hit' => 1],
    ];
    return $map[$format] ?? $map['T20'];
}

function is_legal_extra_type(string $extraType): bool
{
    return in_array($extraType, ['none', 'bye', 'leg_bye'], true);
}

function validate_delivery_input(array $input, bool $isFreeHit): ?string
{
    $extraType = (string)($input['extra_type'] ?? 'none');
    if (!in_array($extraType, ['none', 'wide', 'no_ball', 'bye', 'leg_bye', 'penalty'], true)) {
        return 'Invalid delivery extra type.';
    }
    $batRuns = (int)($input['bat_runs'] ?? 0);
    $extraRuns = (int)($input['extra_runs'] ?? 0);
    $strikerId = (int)($input['striker_id'] ?? 0);
    $nonStrikerId = (int)($input['non_striker_id'] ?? 0);
    $bowlerId = (int)($input['bowler_id'] ?? 0);

    if ($strikerId <= 0 || $nonStrikerId <= 0 || $strikerId === $nonStrikerId) {
        return 'Two distinct batters must be selected.';
    }
    if ($bowlerId <= 0) {
        return 'A valid bowler must be selected.';
    }
    if ($batRuns < 0 || $batRuns > 12 || $extraRuns < 0 || $extraRuns > 20) {
        return 'Runs must be within valid non-negative bounds.';
    }
    if ($extraType === 'wide' && $batRuns > 0) {
        return 'Bat runs cannot be scored on a wide; use additional extra runs instead.';
    }
    if (in_array($extraType, ['bye', 'leg_bye', 'penalty'], true) && $batRuns > 0) {
        return 'Bat runs cannot be combined with byes, leg byes, or penalty runs.';
    }
    if (in_array($extraType, ['bye', 'leg_bye', 'penalty'], true) && $extraRuns <= 0) {
        return 'Specify at least 1 run for ' . str_replace('_', ' ', $extraType) . '.';
    }

    $wicketType = trim((string)($input['wicket_type'] ?? ''));
    if ($wicketType !== '') {
        $map = dismissal_meta_map();
        if (!isset($map[$wicketType])) {
            return 'Invalid dismissal type.';
        }
        $meta = $map[$wicketType];
        if ($isFreeHit && !$meta['free_hit']) {
            return $meta['label'] . ' is not allowed on a Free Hit (only Run Out, Obstructing the Field, or Hit the Ball Twice).';
        }
        if ($extraType === 'wide' && !$meta['wide']) {
            return $meta['label'] . ' is not allowed on a wide delivery.';
        }
        if ($extraType === 'no_ball' && !$meta['no_ball']) {
            return $meta['label'] . ' is not allowed on a no-ball delivery.';
        }
        if ($extraType === 'penalty' && !in_array($wicketType, ['retired_hurt', 'retired_out', 'timed_out'], true)) {
            return $meta['label'] . ' is not allowed on a penalty-runs event.';
        }
        $dismissedId = (int)($input['dismissed_batter_id'] ?? $strikerId);
        if (!$meta['non_striker'] && $dismissedId !== $strikerId) {
            return 'Only the striker can be dismissed ' . $meta['label'] . '.';
        }
        if ($dismissedId !== $strikerId && $dismissedId !== $nonStrikerId) {
            return 'Dismissed batter must be either the striker or non-striker.';
        }
    }

    return null;
}

function build_dismissal_text_php(string $type, string $bowlerName, ?string $fielderName): string
{
    return match ($type) {
        'bowled' => 'b ' . $bowlerName,
        'caught' => $fielderName ? 'c ' . $fielderName . ' b ' . $bowlerName : 'c & b ' . $bowlerName,
        'lbw' => 'lbw b ' . $bowlerName,
        'stumped' => $fielderName ? 'st ' . $fielderName . ' b ' . $bowlerName : 'st b ' . $bowlerName,
        'hit_wicket' => 'hit wkt b ' . $bowlerName,
        'run_out' => $fielderName ? 'run out (' . $fielderName . ')' : 'run out',
        'retired_out' => 'retired out',
        'retired_hurt' => 'retired hurt',
        'timed_out' => 'timed out',
        'obstructing_the_field' => 'obstructing the field',
        'hit_ball_twice' => 'hit the ball twice',
        'handled_the_ball' => 'handled the ball',
        default => $type,
    };
}

function build_delivery_label_php(
    string $extraType,
    int $batRuns,
    int $extraRuns,
    string $noBallSub,
    bool $isWicket,
    bool $isRetiredHurt
): string {
    switch ($extraType) {
        case 'wide':
            $base = $extraRuns > 0 ? 'WD+' . $extraRuns : 'WD';
            break;
        case 'no_ball':
            $prefix = $noBallSub === 'bye' ? 'B' : ($noBallSub === 'leg_bye' ? 'LB' : '');
            if ($batRuns > 0 && $extraRuns > 0) {
                $base = 'NB+' . $batRuns . '+' . $prefix . $extraRuns;
            } elseif ($batRuns > 0) {
                $base = 'NB+' . $batRuns;
            } elseif ($extraRuns > 0) {
                $base = 'NB+' . $prefix . $extraRuns;
            } else {
                $base = 'NB';
            }
            break;
        case 'bye':
            $base = 'B' . $extraRuns;
            break;
        case 'leg_bye':
            $base = 'LB' . $extraRuns;
            break;
        case 'penalty':
            $base = 'P' . $extraRuns;
            break;
        default:
            $base = (string)$batRuns;
            break;
    }

    if ($isWicket) {
        return ($extraType === 'none' && $batRuns === 0) ? 'W' : $base . '+W';
    }
    if ($isRetiredHurt) {
        return ($base === '0' ? '' : $base . '+') . 'RH';
    }
    return $base;
}

/**
 * Replays an innings deterministically from its non-deleted delivery log,
 * persisting accurate totals, extras, wickets, batting & bowling scorecards.
 * MUST be called inside an active PDO transaction.
 */
function scoring_recalculate_innings(PDO $pdo, array $match, array $inningsRow, ?int $targetOverride = null): array
{
    $matchId = (int)$match['id'];
    $inningsId = (int)$inningsRow['id'];
    $battingTeamId = (int)$inningsRow['batting_team_id'];
    $bowlingTeamId = (int)$inningsRow['bowling_team_id'];
    $freeHitEnabled = (bool)$match['free_hit_enabled'];
    $oversLimit = $match['overs_per_innings'] !== null ? (int)$match['overs_per_innings'] : null;
    $maxBalls = $oversLimit !== null ? $oversLimit * 6 : null;
    $target = $targetOverride !== null ? $targetOverride : ($inningsRow['target'] !== null ? (int)$inningsRow['target'] : null);

    // Load all players in this match for name lookups
    $pStmt = $pdo->prepare('SELECT * FROM players WHERE match_id = ? ORDER BY batting_order ASC, id ASC');
    $pStmt->execute([$matchId]);
    $allPlayers = $pStmt->fetchAll();
    $playerNames = [];
    $battingXI = [];
    foreach ($allPlayers as $pl) {
        $pid = (int)$pl['id'];
        $playerNames[$pid] = $pl['name'];
        if ((int)$pl['team_id'] === $battingTeamId && (int)$pl['is_playing_xi'] === 1) {
            $battingXI[] = $pl;
        }
    }
    $maxWickets = max(1, count($battingXI) - 1);
    $getName = static fn (int $id): string => $playerNames[$id] ?? 'Player #' . $id;

    // Initialize batting stats in Playing XI order
    $batters = [];
    foreach ($battingXI as $pl) {
        $pid = (int)$pl['id'];
        $batters[$pid] = [
            'player_id' => $pid,
            'batting_order' => 999,
            'runs' => 0, 'balls' => 0, 'fours' => 0, 'sixes' => 0,
            'status' => 'yet_to_bat', 'dismissal_text' => '',
        ];
    }
    $nextOrder = 1;
    $ensureBatter = static function (int $pid) use (&$batters, &$nextOrder): void {
        if (!isset($batters[$pid])) {
            $batters[$pid] = [
                'player_id' => $pid,
                'batting_order' => 999,
                'runs' => 0, 'balls' => 0, 'fours' => 0, 'sixes' => 0,
                'status' => 'yet_to_bat', 'dismissal_text' => '',
            ];
        }
        if ($batters[$pid]['batting_order'] === 999) {
            $batters[$pid]['batting_order'] = $nextOrder++;
        }
        if ($batters[$pid]['status'] === 'yet_to_bat' || $batters[$pid]['status'] === 'retired_hurt') {
            $batters[$pid]['status'] = 'not_out';
        }
    };

    $bowlers = [];
    $ensureBowler = static function (int $pid) use (&$bowlers): void {
        if (!isset($bowlers[$pid])) {
            $bowlers[$pid] = [
                'player_id' => $pid,
                'legal_balls' => 0, 'maidens' => 0, 'runs' => 0, 'wickets' => 0,
                'wides' => 0, 'wide_deliveries' => 0,
                'no_balls' => 0, 'no_ball_deliveries' => 0,
                'dot_balls' => 0,
            ];
        }
    };

    $strikerId = $inningsRow['opening_striker_id'] ? (int)$inningsRow['opening_striker_id'] : null;
    $nonStrikerId = $inningsRow['opening_non_striker_id'] ? (int)$inningsRow['opening_non_striker_id'] : null;
    $currentBowlerId = $inningsRow['opening_bowler_id'] ? (int)$inningsRow['opening_bowler_id'] : null;
    $lastCompletedBowlerId = null;

    if ($strikerId) { $ensureBatter($strikerId); }
    if ($nonStrikerId) { $ensureBatter($nonStrikerId); }
    if ($currentBowlerId) { $ensureBowler($currentBowlerId); }

    $totalRuns = 0;
    $totalWickets = 0;
    $legalBalls = 0;
    $extrasWides = 0;
    $extrasNoBalls = 0;
    $extrasByes = 0;
    $extrasLegByes = 0;
    $extrasPenalty = 0;
    $isFreeHit = false;
    $completionReason = null;

    $overBowlerRuns = 0;
    $overLegalBalls = 0;
    $activeOverNumber = 0;
    $partnerRuns = 0;
    $partnerBalls = 0;
    $wicketsToInsert = [];
    $deliveryUpdates = [];
    $dismissalMeta = dismissal_meta_map();

    $dStmt = $pdo->prepare(
        'SELECT * FROM deliveries WHERE innings_id = ? AND is_deleted = 0 ORDER BY sequence_num ASC, id ASC'
    );
    $dStmt->execute([$inningsId]);
    $deliveries = $dStmt->fetchAll();

    foreach ($deliveries as $ev) {
        if ($completionReason !== null) {
            break;
        }
        $ballStrikerId = (int)$ev['striker_id'];
        $ballNonStrikerId = (int)$ev['non_striker_id'];
        $ballBowlerId = (int)$ev['bowler_id'];
        $extraType = (string)$ev['extra_type'];
        $batRuns = (int)$ev['bat_runs'];
        $extraRuns = (int)$ev['extra_runs'];
        $nbSub = (string)$ev['no_ball_sub_type'];
        $isBoundary = (bool)$ev['is_boundary'];
        $wicketType = $ev['wicket_type'] !== null ? trim((string)$ev['wicket_type']) : '';
        $dismissedId = $ev['dismissed_batter_id'] ? (int)$ev['dismissed_batter_id'] : null;
        $fielderId = $ev['fielder_id'] ? (int)$ev['fielder_id'] : null;
        $newBatterId = $ev['new_batter_id'] ? (int)$ev['new_batter_id'] : null;
        $battersCrossed = (bool)$ev['batters_crossed'];

        $ensureBatter($ballStrikerId);
        $ensureBatter($ballNonStrikerId);
        $ensureBowler($ballBowlerId);
        $strikerId = $ballStrikerId;
        $nonStrikerId = $ballNonStrikerId;
        $currentBowlerId = $ballBowlerId;

        $overNumber = intdiv($legalBalls, 6) + 1;
        if ($overNumber !== $activeOverNumber) {
            $activeOverNumber = $overNumber;
            $overBowlerRuns = 0;
            $overLegalBalls = 0;
        }

        $ballIsLegal = is_legal_extra_type($extraType);
        $wasFreeHit = $isFreeHit;
        $calcTotal = 0;
        $calcBowlerRuns = 0;
        $batterFaced = false;
        $isFour = false;
        $isSix = false;
        $physicalRuns = 0;

        switch ($extraType) {
            case 'wide':
                $wTotal = 1 + $extraRuns;
                $extrasWides += $wTotal;
                $calcTotal = $wTotal;
                $calcBowlerRuns = $wTotal;
                $bowlers[$ballBowlerId]['wides'] += $wTotal;
                $bowlers[$ballBowlerId]['wide_deliveries'] += 1;
                $physicalRuns = ($isBoundary || $extraRuns === 4) ? 0 : $extraRuns;
                break;

            case 'no_ball':
                $extrasNoBalls += 1;
                if ($extraRuns > 0) {
                    if ($nbSub === 'bye') {
                        $extrasByes += $extraRuns;
                    } elseif ($nbSub === 'leg_bye') {
                        $extrasLegByes += $extraRuns;
                    } else {
                        $extrasNoBalls += $extraRuns;
                    }
                }
                $calcTotal = 1 + $batRuns + $extraRuns;
                // MCC Law 21.15: byes/leg-byes off a no-ball are not debited to the bowler
                $calcBowlerRuns = 1 + $batRuns + (($nbSub === 'bye' || $nbSub === 'leg_bye') ? 0 : $extraRuns);
                $bowlers[$ballBowlerId]['no_balls'] += 1;
                $bowlers[$ballBowlerId]['no_ball_deliveries'] += 1;
                $batterFaced = true;
                $batBoundary = $isBoundary || $batRuns === 4 || $batRuns === 6;
                $isFour = $batBoundary && $batRuns === 4;
                $isSix = $batBoundary && $batRuns === 6;
                $physicalRuns = ($batBoundary ? 0 : $batRuns) + $extraRuns;
                break;

            case 'bye':
                $extrasByes += $extraRuns;
                $calcTotal = $extraRuns;
                $calcBowlerRuns = 0;
                $batterFaced = true;
                $physicalRuns = $isBoundary ? 0 : $extraRuns;
                break;

            case 'leg_bye':
                $extrasLegByes += $extraRuns;
                $calcTotal = $extraRuns;
                $calcBowlerRuns = 0;
                $batterFaced = true;
                $physicalRuns = $isBoundary ? 0 : $extraRuns;
                break;

            case 'penalty':
                $extrasPenalty += $extraRuns;
                $calcTotal = $extraRuns;
                $calcBowlerRuns = 0;
                $batterFaced = false;
                $physicalRuns = 0;
                break;

            default:
                $calcTotal = $batRuns;
                $calcBowlerRuns = $batRuns;
                $batterFaced = true;
                $batBoundary = $isBoundary || $batRuns === 4 || $batRuns === 6;
                $isFour = $batBoundary && $batRuns === 4;
                $isSix = $batBoundary && $batRuns === 6;
                $physicalRuns = $batBoundary ? 0 : $batRuns;
                break;
        }

        $totalRuns += $calcTotal;
        $partnerRuns += $calcTotal;
        $overBowlerRuns += $calcBowlerRuns;
        $bowlers[$ballBowlerId]['runs'] += $calcBowlerRuns;

        if ($ballIsLegal) {
            $legalBalls += 1;
            $overLegalBalls += 1;
            $partnerBalls += 1;
            $bowlers[$ballBowlerId]['legal_balls'] += 1;
            if ($calcBowlerRuns === 0) {
                $bowlers[$ballBowlerId]['dot_balls'] += 1;
            }
        } elseif ($extraType === 'no_ball') {
            $partnerBalls += 1;
        }

        if ($batterFaced) {
            $batters[$ballStrikerId]['balls'] += 1;
        }
        if ($extraType === 'none' || $extraType === 'no_ball') {
            $batters[$ballStrikerId]['runs'] += $batRuns;
            if ($isFour) { $batters[$ballStrikerId]['fours'] += 1; }
            if ($isSix) { $batters[$ballStrikerId]['sixes'] += 1; }
        }

        $oversLabel = format_overs_php($legalBalls);
        $isWicket = false;
        $isRetiredHurt = false;
        $nextStrikerId = $ballStrikerId;
        $nextNonStrikerId = $ballNonStrikerId;

        if ($wicketType !== '' && isset($dismissalMeta[$wicketType])) {
            $meta = $dismissalMeta[$wicketType];
            $isWicket = (bool)$meta['counts'];
            $isRetiredHurt = $wicketType === 'retired_hurt';
            $dId = $dismissedId ?: $ballStrikerId;
            $ensureBatter($dId);
            $dText = build_dismissal_text_php(
                $wicketType,
                $getName($ballBowlerId),
                $fielderId ? $getName($fielderId) : null
            );
            $batters[$dId]['status'] = $isRetiredHurt ? 'retired_hurt' : 'out';
            $batters[$dId]['dismissal_text'] = $dText;

            if ($isWicket) {
                $totalWickets += 1;
                if ($meta['bowler']) {
                    $bowlers[$ballBowlerId]['wickets'] += 1;
                }
                $wicketsToInsert[] = [
                    'delivery_id' => (int)$ev['id'],
                    'wicket_number' => $totalWickets,
                    'dismissal_type' => $wicketType,
                    'dismissed_batter_id' => $dId,
                    'bowler_id' => $ballBowlerId,
                    'fielder_id' => $fielderId,
                    'score_at_fall' => $totalRuns,
                    'overs_at_fall' => $oversLabel,
                    'dismissal_text' => $dText,
                    'credited_to_bowler' => $meta['bowler'] ? 1 : 0,
                    'partnership_runs' => $partnerRuns,
                    'partnership_balls' => $partnerBalls,
                ];
                $partnerRuns = 0;
                $partnerBalls = 0;
            } elseif ($isRetiredHurt) {
                $partnerRuns = 0;
                $partnerBalls = 0;
            }

            $survivingId = ($dId === $ballStrikerId) ? $ballNonStrikerId : $ballStrikerId;
            if ($meta['catch_law']) {
                // MCC Law 18.11 (2022): incoming batter takes strike regardless of crossing
                $nextStrikerId = $newBatterId;
                $nextNonStrikerId = $survivingId;
            } elseif ($wicketType === 'run_out') {
                if ($dId === $ballStrikerId) {
                    $nextStrikerId = $battersCrossed ? $survivingId : $newBatterId;
                    $nextNonStrikerId = $battersCrossed ? $newBatterId : $survivingId;
                } else {
                    $nextStrikerId = $battersCrossed ? $newBatterId : $survivingId;
                    $nextNonStrikerId = $battersCrossed ? $survivingId : $newBatterId;
                }
            } else {
                if ($dId === $ballStrikerId) {
                    $nextStrikerId = $newBatterId;
                    $nextNonStrikerId = $survivingId;
                } else {
                    $nextStrikerId = $survivingId;
                    $nextNonStrikerId = $newBatterId;
                }
            }
            if ($newBatterId) {
                $ensureBatter($newBatterId);
            }
        } else {
            if ($physicalRuns % 2 === 1) {
                $tmp = $nextStrikerId;
                $nextStrikerId = $nextNonStrikerId;
                $nextNonStrikerId = $tmp;
            }
        }

        // Free hit award & carry-forward
        if ($extraType === 'no_ball' && $freeHitEnabled) {
            $isFreeHit = true;
        } elseif ($wasFreeHit && !$ballIsLegal) {
            $isFreeHit = true;
        } else {
            $isFreeHit = false;
        }

        // Over completion
        if ($ballIsLegal && $overLegalBalls === 6) {
            if ($overBowlerRuns === 0) {
                $bowlers[$ballBowlerId]['maidens'] += 1;
            }
            $tmp = $nextStrikerId;
            $nextStrikerId = $nextNonStrikerId;
            $nextNonStrikerId = $tmp;
            $lastCompletedBowlerId = $ballBowlerId;
        }

        $strikerId = $nextStrikerId;
        $nonStrikerId = $nextNonStrikerId;

        if ($target !== null && $totalRuns >= $target) {
            $completionReason = 'target_achieved';
        } elseif ($totalWickets >= $maxWickets) {
            $completionReason = 'all_out';
        } elseif ($maxBalls !== null && $legalBalls >= $maxBalls) {
            $completionReason = 'overs_complete';
        }

        $label = build_delivery_label_php($extraType, $batRuns, $extraRuns, $nbSub, $isWicket, $isRetiredHurt);
        $deliveryUpdates[] = [
            'id' => (int)$ev['id'],
            'over_number' => $overNumber,
            'ball_in_over' => $overLegalBalls,
            'is_legal' => $ballIsLegal ? 1 : 0,
            'is_free_hit_ball' => $wasFreeHit ? 1 : 0,
            'total_runs' => $calcTotal,
            'bowler_runs' => $calcBowlerRuns,
            'batter_faced' => $batterFaced ? 1 : 0,
            'is_wicket' => $isWicket ? 1 : 0,
            'is_retired_hurt' => $isRetiredHurt ? 1 : 0,
            'display_label' => $label,
        ];
    }

    // Preserve manual end/declaration flags when not ended by rules
    if ($completionReason === null && in_array($inningsRow['completion_reason'] ?? '', ['manual_end', 'declared'], true)) {
        $completionReason = $inningsRow['completion_reason'];
    }

    // Apply active player overrides when innings is still live
    if ($completionReason === null) {
        if (!empty($inningsRow['override_striker_id'])) {
            $strikerId = (int)$inningsRow['override_striker_id'];
            $ensureBatter($strikerId);
        }
        if (!empty($inningsRow['override_non_striker_id'])) {
            $nonStrikerId = (int)$inningsRow['override_non_striker_id'];
            $ensureBatter($nonStrikerId);
        }
        if (!empty($inningsRow['override_bowler_id'])) {
            $currentBowlerId = (int)$inningsRow['override_bowler_id'];
            $ensureBowler($currentBowlerId);
        }
    }

    // Persist computed delivery metadata
    $upDel = $pdo->prepare(
        'UPDATE deliveries SET over_number=?, ball_in_over=?, is_legal=?, is_free_hit_ball=?,
         total_runs=?, bowler_runs=?, batter_faced=?, is_wicket=?, is_retired_hurt=?, display_label=?
         WHERE id=?'
    );
    foreach ($deliveryUpdates as $du) {
        $upDel->execute([
            $du['over_number'], $du['ball_in_over'], $du['is_legal'], $du['is_free_hit_ball'],
            $du['total_runs'], $du['bowler_runs'], $du['batter_faced'], $du['is_wicket'],
            $du['is_retired_hurt'], $du['display_label'], $du['id'],
        ]);
    }

    // Rebuild extras table
    $totalExtras = $extrasWides + $extrasNoBalls + $extrasByes + $extrasLegByes + $extrasPenalty;
    $pdo->prepare(
        'INSERT INTO extras (match_id, innings_id, wides, no_balls, byes, leg_byes, penalty, total_extras)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE wides=VALUES(wides), no_balls=VALUES(no_balls), byes=VALUES(byes),
           leg_byes=VALUES(leg_byes), penalty=VALUES(penalty), total_extras=VALUES(total_extras)'
    )->execute([$matchId, $inningsId, $extrasWides, $extrasNoBalls, $extrasByes, $extrasLegByes, $extrasPenalty, $totalExtras]);

    // Rebuild wickets table
    $pdo->prepare('DELETE FROM wickets WHERE innings_id = ?')->execute([$inningsId]);
    $insW = $pdo->prepare(
        'INSERT INTO wickets (match_id, innings_id, delivery_id, wicket_number, dismissal_type,
         dismissed_batter_id, bowler_id, fielder_id, score_at_fall, overs_at_fall, dismissal_text,
         credited_to_bowler, partnership_runs, partnership_balls)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    foreach ($wicketsToInsert as $w) {
        $insW->execute([
            $matchId, $inningsId, $w['delivery_id'], $w['wicket_number'], $w['dismissal_type'],
            $w['dismissed_batter_id'], $w['bowler_id'], $w['fielder_id'], $w['score_at_fall'],
            $w['overs_at_fall'], $w['dismissal_text'], $w['credited_to_bowler'],
            $w['partnership_runs'], $w['partnership_balls'],
        ]);
    }

    // Rebuild batting_scorecards
    $pdo->prepare('DELETE FROM batting_scorecards WHERE innings_id = ?')->execute([$inningsId]);
    $insBat = $pdo->prepare(
        'INSERT INTO batting_scorecards (match_id, innings_id, player_id, batting_order, runs, balls,
         fours, sixes, strike_rate, status, dismissal_text, is_on_strike, is_currently_batting)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    foreach ($batters as $b) {
        $sr = $b['balls'] > 0 ? round(($b['runs'] * 100) / $b['balls'], 2) : 0.0;
        $isCurr = ($completionReason === null) && ($b['player_id'] === $strikerId || $b['player_id'] === $nonStrikerId);
        $isOnStrike = ($completionReason === null) && ($b['player_id'] === $strikerId);
        $dText = in_array($b['status'], ['out', 'retired_hurt'], true)
            ? $b['dismissal_text']
            : ($b['status'] === 'not_out' ? 'not out' : '');
        $insBat->execute([
            $matchId, $inningsId, $b['player_id'], $b['batting_order'], $b['runs'], $b['balls'],
            $b['fours'], $b['sixes'], $sr, $b['status'], $dText,
            $isOnStrike ? 1 : 0, $isCurr ? 1 : 0,
        ]);
    }

    // Rebuild bowling_scorecards
    $pdo->prepare('DELETE FROM bowling_scorecards WHERE innings_id = ?')->execute([$inningsId]);
    $insBowl = $pdo->prepare(
        'INSERT INTO bowling_scorecards (match_id, innings_id, player_id, legal_balls, overs_display,
         maidens, runs, wickets, economy, wides, wide_deliveries, no_balls, no_ball_deliveries, dot_balls)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    foreach ($bowlers as $bw) {
        $econ = $bw['legal_balls'] > 0 ? round(($bw['runs'] * 6) / $bw['legal_balls'], 2) : 0.0;
        $insBowl->execute([
            $matchId, $inningsId, $bw['player_id'], $bw['legal_balls'], format_overs_php($bw['legal_balls']),
            $bw['maidens'], $bw['runs'], $bw['wickets'], $econ, $bw['wides'], $bw['wide_deliveries'],
            $bw['no_balls'], $bw['no_ball_deliveries'], $bw['dot_balls'],
        ]);
    }

    // Update innings summary row
    $completedOvers = intdiv($legalBalls, 6);
    $ballsInOver = $legalBalls % 6;
    $runRate = $legalBalls > 0 ? round(($totalRuns * 6) / $legalBalls, 2) : 0.0;
    $remainingRuns = $target !== null ? max(0, $target - $totalRuns) : null;
    $remainingBalls = $maxBalls !== null ? max(0, $maxBalls - $legalBalls) : null;
    $rrr = null;
    if ($target !== null) {
        if ($remainingRuns === 0) {
            $rrr = 0.0;
        } elseif ($remainingBalls !== null && $remainingBalls > 0) {
            $rrr = round(($remainingRuns * 6) / $remainingBalls, 2);
        }
    }

    $pdo->prepare(
        'UPDATE innings SET
           current_striker_id=?, current_non_striker_id=?, current_bowler_id=?, last_completed_bowler_id=?,
           total_runs=?, total_wickets=?, legal_balls=?, completed_overs=?, balls_in_over=?,
           run_rate=?, target=?, remaining_runs=?, remaining_balls=?, required_run_rate=?,
           is_free_hit=?, is_complete=?, completion_reason=?
         WHERE id=?'
    )->execute([
        $strikerId, $nonStrikerId, $currentBowlerId, $lastCompletedBowlerId,
        $totalRuns, $totalWickets, $legalBalls, $completedOvers, $ballsInOver,
        $runRate, $target, $remainingRuns, $remainingBalls, $rrr,
        $isFreeHit ? 1 : 0, $completionReason !== null ? 1 : 0, $completionReason,
        $inningsId,
    ]);

    return [
        'total_runs' => $totalRuns,
        'total_wickets' => $totalWickets,
        'legal_balls' => $legalBalls,
        'is_complete' => $completionReason !== null,
        'max_wickets' => $maxWickets,
    ];
}

/**
 * Recalculates match status, winner, result summary, and syncs match_history.
 */
function scoring_recalculate_match(PDO $pdo, int $matchId): void
{
    $mStmt = $pdo->prepare('SELECT * FROM matches WHERE id = ? LIMIT 1');
    $mStmt->execute([$matchId]);
    $match = $mStmt->fetch();
    if (!$match) {
        return;
    }

    $tStmt = $pdo->prepare('SELECT * FROM teams WHERE match_id = ?');
    $tStmt->execute([$matchId]);
    $teamsById = [];
    $teamA = null;
    $teamB = null;
    foreach ($tStmt->fetchAll() as $t) {
        $teamsById[(int)$t['id']] = $t;
        if ($t['side'] === 'A') { $teamA = $t; }
        if ($t['side'] === 'B') { $teamB = $t; }
    }

    $iStmt = $pdo->prepare('SELECT * FROM innings WHERE match_id = ? ORDER BY innings_number ASC');
    $iStmt->execute([$matchId]);
    $inningsList = $iStmt->fetchAll();

    $status = $match['status'];
    $winnerSide = null;
    $resultSummary = 'Match not started';

    if (count($inningsList) === 0) {
        $status = 'setup';
        $resultSummary = 'Setup pending';
    } elseif ((int)$match['max_innings'] <= 2) {
        $inn1 = $inningsList[0];
        $res1 = scoring_recalculate_innings($pdo, $match, $inn1, null);
        $inn1Runs = (int)$res1['total_runs'];

        if (count($inningsList) < 2) {
            if ($res1['is_complete']) {
                $status = 'innings_break';
                $resultSummary = 'Innings break — Target ' . ($inn1Runs + 1);
            } else {
                $status = 'live';
                $resultSummary = 'In progress';
            }
        } else {
            $inn2 = $inningsList[1];
            $target = $inn1Runs + 1;
            $res2 = scoring_recalculate_innings($pdo, $match, $inn2, $target);
            $inn2Runs = (int)$res2['total_runs'];
            $bat2Team = $teamsById[(int)$inn2['batting_team_id']];
            $bat1Team = $teamsById[(int)$inn1['batting_team_id']];

            if (!$res2['is_complete']) {
                $status = 'live';
                $resultSummary = $bat2Team['name'] . ' need ' . max(0, $target - $inn2Runs) . ' runs';
            } elseif ($inn2Runs >= $target) {
                $wktsLeft = max(0, (int)$res2['max_wickets'] - (int)$res2['total_wickets']);
                $status = 'completed';
                $winnerSide = $bat2Team['side'];
                $resultSummary = $bat2Team['name'] . ' won by ' . $wktsLeft . ' ' . ($wktsLeft === 1 ? 'wicket' : 'wickets');
            } elseif ($inn2Runs === $inn1Runs) {
                $status = 'completed';
                $winnerSide = null;
                $resultSummary = 'Match Tied';
            } else {
                $margin = $inn1Runs - $inn2Runs;
                $status = 'completed';
                $winnerSide = $bat1Team['side'];
                $resultSummary = $bat1Team['name'] . ' won by ' . $margin . ' ' . ($margin === 1 ? 'run' : 'runs');
            }
        }
    } else {
        // Test match (up to 4 innings)
        foreach ($inningsList as $innRow) {
            scoring_recalculate_innings($pdo, $match, $innRow, null);
        }
        if ($match['status'] === 'completed') {
            $status = 'completed';
            $resultSummary = $match['result_summary'] ?: 'Match Drawn';
        } else {
            $status = 'live';
            $resultSummary = 'Test match in progress';
        }
    }

    // Re-read final innings scores for match_history
    $iStmt->execute([$matchId]);
    $finalInnings = $iStmt->fetchAll();
    $teamAScore = '—';
    $teamBScore = '—';
    foreach ($finalInnings as $fi) {
        $side = $teamsById[(int)$fi['batting_team_id']]['side'] ?? 'A';
        $scoreStr = $fi['total_runs'] . '/' . $fi['total_wickets'] . ' (' . format_overs_php((int)$fi['legal_balls']) . ')';
        if ($side === 'A') {
            $teamAScore = $teamAScore === '—' ? $scoreStr : $teamAScore . ' & ' . $scoreStr;
        } else {
            $teamBScore = $teamBScore === '—' ? $scoreStr : $teamBScore . ' & ' . $scoreStr;
        }
    }

    $pdo->prepare('UPDATE matches SET status=?, winner_side=?, result_summary=? WHERE id=?')
        ->execute([$status, $winnerSide, $resultSummary, $matchId]);

    $pdo->prepare(
        'INSERT INTO match_history (user_id, match_id, match_name, team_a_name, team_b_name,
         team_a_score, team_b_score, format, status, result_summary, match_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           match_name=VALUES(match_name), team_a_name=VALUES(team_a_name), team_b_name=VALUES(team_b_name),
           team_a_score=VALUES(team_a_score), team_b_score=VALUES(team_b_score), format=VALUES(format),
           status=VALUES(status), result_summary=VALUES(result_summary)'
    )->execute([
        (int)$match['user_id'], $matchId, $match['name'],
        $teamA['name'] ?? 'Team A', $teamB['name'] ?? 'Team B',
        $teamAScore, $teamBScore, $match['format'], $status, $resultSummary, $match['created_at'],
    ]);
}

/**
 * Builds over-by-over summaries from persisted deliveries.
 */
function scoring_build_over_summaries(array $deliveries, array $playerNames): array
{
    $overs = [];
    $runningRuns = 0;
    $runningWkts = 0;

    foreach ($deliveries as $d) {
        $num = (int)$d['over_number'];
        if (!isset($overs[$num])) {
            $overs[$num] = [
                'over_number' => $num,
                'bowler_name' => $playerNames[(int)$d['bowler_id']] ?? 'Bowler',
                'deliveries' => [],
                'runs' => 0,
                'bowler_runs' => 0,
                'wickets' => 0,
                'extras' => 0,
                'legal_balls' => 0,
                'is_complete' => false,
                'is_maiden' => false,
                'score_after' => '0/0',
            ];
        }
        $overs[$num]['deliveries'][] = $d;
        $overs[$num]['runs'] += (int)$d['total_runs'];
        $overs[$num]['bowler_runs'] += (int)$d['bowler_runs'];
        if ((int)$d['is_wicket'] === 1) {
            $overs[$num]['wickets'] += 1;
            $runningWkts += 1;
        }
        if ($d['extra_type'] !== 'none') {
            $overs[$num]['extras'] += ($d['extra_type'] === 'wide' || $d['extra_type'] === 'no_ball')
                ? 1 + (int)$d['extra_runs']
                : (int)$d['extra_runs'];
        }
        if ((int)$d['is_legal'] === 1) {
            $overs[$num]['legal_balls'] += 1;
        }
        $runningRuns += (int)$d['total_runs'];
        $overs[$num]['score_after'] = $runningRuns . '/' . $runningWkts;
        $overs[$num]['is_complete'] = ($overs[$num]['legal_balls'] === 6);
        $overs[$num]['is_maiden'] = $overs[$num]['is_complete'] && $overs[$num]['bowler_runs'] === 0;
    }

    return array_values($overs);
}
