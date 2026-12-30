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
        json_response(['ok' => false, 'error' => 'Security token expired.'], 403);
    }
    flash_set('danger', 'Security token expired.');
    redirect_to('dashboard.php');
}

$deliveryId = (int)($_POST['delivery_id'] ?? 0);
$matchId = (int)($_POST['match_id'] ?? 0);
$match = require_owned_match($matchId, (int)$user['id']);

$pdo = db();
$dStmt = $pdo->prepare('SELECT * FROM deliveries WHERE id = ? AND match_id = ? AND is_deleted = 0 LIMIT 1');
$dStmt->execute([$deliveryId, $matchId]);
$existing = $dStmt->fetch();

if (!$existing) {
    if (wants_json()) {
        json_response(['ok' => false, 'error' => 'Delivery not found.'], 404);
    }
    flash_set('danger', 'Delivery not found.');
    redirect_to('matches/scoring.php?id=' . $matchId);
}

$extraType = (string)($_POST['extra_type'] ?? $existing['extra_type']);
$batRuns = in_array($extraType, ['none', 'no_ball'], true) ? (int)($_POST['bat_runs'] ?? 0) : 0;
$extraRuns = $extraType === 'none' ? 0 : (int)($_POST['extra_runs'] ?? 0);
$nbSub = (string)($_POST['no_ball_sub_type'] ?? ($batRuns > 0 ? 'bat' : 'none'));
if (!in_array($nbSub, ['none', 'bat', 'bye', 'leg_bye'], true)) {
    $nbSub = 'none';
}
$isBoundary = in_array($extraType, ['none', 'no_ball'], true)
    ? (($batRuns === 4 || $batRuns === 6) ? 1 : 0)
    : (($extraType === 'wide' && $extraRuns === 4) ? 1 : 0);

// Re-validate using the free-hit flag that was active when this ball was bowled
$validationErr = validate_delivery_input([
    'striker_id' => (int)$existing['striker_id'],
    'non_striker_id' => (int)$existing['non_striker_id'],
    'bowler_id' => (int)$existing['bowler_id'],
    'extra_type' => $extraType,
    'bat_runs' => $batRuns,
    'extra_runs' => $extraRuns,
    'wicket_type' => (string)($existing['wicket_type'] ?? ''),
    'dismissed_batter_id' => $existing['dismissed_batter_id'] ? (int)$existing['dismissed_batter_id'] : null,
], (bool)$existing['is_free_hit_ball']);

if ($validationErr !== null) {
    if (wants_json()) {
        json_response(['ok' => false, 'error' => $validationErr], 422);
    }
    flash_set('danger', $validationErr);
    redirect_to('matches/scoring.php?id=' . $matchId);
}

try {
    $pdo->beginTransaction();

    $pdo->prepare(
        'UPDATE deliveries SET
           extra_type=?, bat_runs=?, extra_runs=?, no_ball_sub_type=?, is_boundary=?,
           revision=revision+1
         WHERE id=? AND match_id=?'
    )->execute([$extraType, $batRuns, $extraRuns, $nbSub, $isBoundary, $deliveryId, $matchId]);

    scoring_recalculate_match($pdo, $matchId);
    $pdo->commit();

    if (wants_json()) {
        json_response(['ok' => true, 'delivery_id' => $deliveryId]);
    }
    flash_set('success', 'Delivery updated and scorecards recalculated.');
    redirect_to('matches/scoring.php?id=' . $matchId);
} catch (Throwable $ex) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    $errMsg = APP_DEBUG ? $ex->getMessage() : 'Could not update delivery.';
    if (wants_json()) {
        json_response(['ok' => false, 'error' => $errMsg], 500);
    }
    flash_set('danger', $errMsg);
    redirect_to('matches/scoring.php?id=' . $matchId);
}
