<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/scoring-engine.php';

$user = require_auth();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    redirect_to('dashboard.php');
}

if (!verify_csrf($_POST['csrf_token'] ?? null)) {
    flash_set('danger', 'Security token expired. Please try again.');
    redirect_to('dashboard.php');
}

$matchId = (int)($_POST['match_id'] ?? 0);
$inningsId = (int)($_POST['innings_id'] ?? 0);
$action = (string)($_POST['action'] ?? '');
$match = require_owned_match($matchId, (int)$user['id']);
$pdo = db();

try {
    $pdo->beginTransaction();

    if ($action === 'delete_match') {
        $pdo->prepare('DELETE FROM matches WHERE id = ? AND user_id = ?')->execute([$matchId, (int)$user['id']]);
        $pdo->commit();
        flash_set('success', 'Match deleted.');
        redirect_to('matches/history.php');
    }

    if ($action === 'complete_match') {
        $pdo->prepare("UPDATE matches SET status='completed' WHERE id=?")->execute([$matchId]);
        scoring_recalculate_match($pdo, $matchId);
        $pdo->commit();
        flash_set('success', 'Match marked as completed.');
        redirect_to('matches/result.php?id=' . $matchId);
    }

    if ($action === 'start_next_innings') {
        $battingTeamId = (int)($_POST['batting_team_id'] ?? 0);
        $bowlingTeamId = (int)($_POST['bowling_team_id'] ?? 0);
        $strikerId = (int)($_POST['opening_striker_id'] ?? 0);
        $nonStrikerId = (int)($_POST['opening_non_striker_id'] ?? 0);
        $bowlerId = (int)($_POST['opening_bowler_id'] ?? 0);

        if ($strikerId <= 0 || $nonStrikerId <= 0 || $strikerId === $nonStrikerId || $bowlerId <= 0) {
            throw new RuntimeException('Select two different opening batters and an opening bowler.');
        }

        $numStmt = $pdo->prepare('SELECT COALESCE(MAX(innings_number), 0) + 1 FROM innings WHERE match_id = ?');
        $numStmt->execute([$matchId]);
        $nextNum = (int)$numStmt->fetchColumn();

        $pdo->prepare(
            'INSERT INTO innings (match_id, innings_number, batting_team_id, bowling_team_id,
             opening_striker_id, opening_non_striker_id, opening_bowler_id,
             current_striker_id, current_non_striker_id, current_bowler_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $matchId, $nextNum, $battingTeamId, $bowlingTeamId,
            $strikerId, $nonStrikerId, $bowlerId,
            $strikerId, $nonStrikerId, $bowlerId,
        ]);

        scoring_recalculate_match($pdo, $matchId);
        $pdo->commit();
        flash_set('success', 'Innings ' . $nextNum . ' started!');
        redirect_to('matches/scoring.php?id=' . $matchId);
    }

    // Innings-level actions
    $iStmt = $pdo->prepare('SELECT * FROM innings WHERE id = ? AND match_id = ? LIMIT 1');
    $iStmt->execute([$inningsId, $matchId]);
    $inn = $iStmt->fetch();
    if (!$inn) {
        throw new RuntimeException('Innings not found.');
    }

    if ($action === 'swap_strike') {
        $pdo->prepare(
            'UPDATE innings SET override_striker_id=?, override_non_striker_id=? WHERE id=?'
        )->execute([$inn['current_non_striker_id'], $inn['current_striker_id'], $inningsId]);
    } elseif ($action === 'change_bowler') {
        $bowlerId = (int)($_POST['bowler_id'] ?? 0);
        if ($bowlerId > 0) {
            $pdo->prepare('UPDATE innings SET override_bowler_id=? WHERE id=?')->execute([$bowlerId, $inningsId]);
        }
    } elseif ($action === 'change_striker') {
        $strikerId = (int)($_POST['striker_id'] ?? 0);
        if ($strikerId > 0) {
            $pdo->prepare('UPDATE innings SET override_striker_id=? WHERE id=?')->execute([$strikerId, $inningsId]);
        }
    } elseif ($action === 'change_non_striker') {
        $nonStrikerId = (int)($_POST['non_striker_id'] ?? 0);
        if ($nonStrikerId > 0) {
            $pdo->prepare('UPDATE innings SET override_non_striker_id=? WHERE id=?')->execute([$nonStrikerId, $inningsId]);
        }
    } elseif ($action === 'end_innings') {
        $reason = ($match['format'] === 'TEST') ? 'declared' : 'manual_end';
        $pdo->prepare('UPDATE innings SET is_complete=1, completion_reason=? WHERE id=?')->execute([$reason, $inningsId]);
    }

    scoring_recalculate_match($pdo, $matchId);
    $pdo->commit();
    redirect_to('matches/scoring.php?id=' . $matchId);
} catch (Throwable $ex) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    flash_set('danger', $ex->getMessage());
    redirect_to('matches/scoring.php?id=' . $matchId);
}
