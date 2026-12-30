<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/scoring-engine.php';

$user = require_auth();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_response(['ok' => false, 'error' => 'Method not allowed.'], 405);
}

$csrf = $_POST['csrf_token'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null);
if (!verify_csrf(is_string($csrf) ? $csrf : null)) {
    if (wants_json()) {
        json_response(['ok' => false, 'error' => 'Security token expired. Reload the page.'], 403);
    }
    flash_set('danger', 'Security token expired.');
    redirect_to('dashboard.php');
}

$matchId = (int)($_POST['match_id'] ?? 0);
$inningsId = (int)($_POST['innings_id'] ?? 0);
$match = require_owned_match($matchId, (int)$user['id']);

$pdo = db();
$iStmt = $pdo->prepare('SELECT * FROM innings WHERE id = ? AND match_id = ? LIMIT 1');
$iStmt->execute([$inningsId, $matchId]);
$innings = $iStmt->fetch();

if (!$innings) {
    if (wants_json()) {
        json_response(['ok' => false, 'error' => 'Innings not found.'], 404);
    }
    flash_set('danger', 'Innings not found.');
    redirect_to('matches/scoring.php?id=' . $matchId);
}

if ((int)$innings['is_complete'] === 1) {
    $msg = 'This innings is already complete.';
    if (wants_json()) {
        json_response(['ok' => false, 'error' => $msg], 400);
    }
    flash_set('warning', $msg);
    redirect_to('matches/scoring.php?id=' . $matchId);
}

$clientEventId = trim((string)($_POST['client_event_id'] ?? ''));
if ($clientEventId === '') {
    $clientEventId = 'evt-' . bin2hex(random_bytes(16));
}

$strikerId = (int)($_POST['striker_id'] ?? $innings['current_striker_id']);
$nonStrikerId = (int)($_POST['non_striker_id'] ?? $innings['current_non_striker_id']);
$bowlerId = (int)($_POST['bowler_id'] ?? $innings['current_bowler_id']);
$extraType = (string)($_POST['extra_type'] ?? 'none');
$batRuns = (int)($_POST['bat_runs'] ?? 0);
$extraRuns = (int)($_POST['extra_runs'] ?? 0);
$noBallSub = (string)($_POST['no_ball_sub_type'] ?? ($batRuns > 0 ? 'bat' : 'none'));
if (!in_array($noBallSub, ['none', 'bat', 'bye', 'leg_bye'], true)) {
    $noBallSub = 'none';
}
$isBoundary = !empty($_POST['is_boundary']) ? 1 : (($extraType === 'none' || $extraType === 'no_ball') && ($batRuns === 4 || $batRuns === 6) ? 1 : 0);

$wicketType = trim((string)($_POST['wicket_type'] ?? ''));
$dismissedBatterId = $wicketType !== '' ? (int)($_POST['dismissed_batter_id'] ?? $strikerId) : null;
$fielderId = ($wicketType !== '' && !empty($_POST['fielder_id'])) ? (int)$_POST['fielder_id'] : null;
$newBatterId = ($wicketType !== '' && !empty($_POST['new_batter_id'])) ? (int)$_POST['new_batter_id'] : null;
$battersCrossed = ($wicketType !== '' && !empty($_POST['batters_crossed'])) ? 1 : 0;

$validationErr = validate_delivery_input([
    'striker_id' => $strikerId,
    'non_striker_id' => $nonStrikerId,
    'bowler_id' => $bowlerId,
    'extra_type' => $extraType,
    'bat_runs' => $batRuns,
    'extra_runs' => $extraRuns,
    'wicket_type' => $wicketType,
    'dismissed_batter_id' => $dismissedBatterId,
], (bool)$innings['is_free_hit']);

if ($validationErr !== null) {
    if (wants_json()) {
        json_response(['ok' => false, 'error' => $validationErr], 422);
    }
    flash_set('danger', $validationErr);
    redirect_to('matches/scoring.php?id=' . $matchId);
}

try {
    $pdo->beginTransaction();

    // Prevent duplicate ball submission via client_event_id check
    $dupCheck = $pdo->prepare('SELECT id FROM deliveries WHERE client_event_id = ? LIMIT 1');
    $dupCheck->execute([$clientEventId]);
    if ($dupCheck->fetch()) {
        $pdo->commit();
        if (wants_json()) {
            json_response(['ok' => true, 'duplicate' => true, 'message' => 'Duplicate delivery ignored.']);
        }
        redirect_to('matches/scoring.php?id=' . $matchId);
    }

    $seqStmt = $pdo->prepare('SELECT COALESCE(MAX(sequence_num), -1) + 1 FROM deliveries WHERE innings_id = ?');
    $seqStmt->execute([$inningsId]);
    $nextSeq = (int)$seqStmt->fetchColumn();

    $ins = $pdo->prepare(
        'INSERT INTO deliveries (
            match_id, innings_id, client_event_id, sequence_num,
            striker_id, non_striker_id, bowler_id,
            bat_runs, extra_type, extra_runs, no_ball_sub_type, is_boundary,
            wicket_type, dismissed_batter_id, fielder_id, new_batter_id, batters_crossed
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    $ins->execute([
        $matchId, $inningsId, $clientEventId, $nextSeq,
        $strikerId, $nonStrikerId, $bowlerId,
        $batRuns, $extraType, $extraRuns, $noBallSub, $isBoundary,
        $wicketType !== '' ? $wicketType : null,
        $dismissedBatterId, $fielderId, $newBatterId, $battersCrossed,
    ]);

    // Clear manual player overrides now that a real ball has been bowled
    $pdo->prepare(
        'UPDATE innings SET override_striker_id=NULL, override_non_striker_id=NULL, override_bowler_id=NULL WHERE id=?'
    )->execute([$inningsId]);

    scoring_recalculate_match($pdo, $matchId);
    $pdo->commit();

    if (wants_json()) {
        json_response(['ok' => true, 'client_event_id' => $clientEventId]);
    }
    redirect_to('matches/scoring.php?id=' . $matchId);
} catch (Throwable $ex) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    $errMsg = APP_DEBUG ? $ex->getMessage() : 'Could not save delivery. Please try again.';
    if (wants_json()) {
        json_response(['ok' => false, 'error' => $errMsg], 500);
    }
    flash_set('danger', $errMsg);
    redirect_to('matches/scoring.php?id=' . $matchId);
}
