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

$matchId = (int)($_POST['match_id'] ?? 0);
$inningsId = (int)($_POST['innings_id'] ?? 0);
require_owned_match($matchId, (int)$user['id']);

$pdo = db();

try {
    $pdo->beginTransaction();

    $lastStmt = $pdo->prepare(
        'SELECT id FROM deliveries WHERE match_id = ? AND innings_id = ? AND is_deleted = 0
         ORDER BY sequence_num DESC, id DESC LIMIT 1'
    );
    $lastStmt->execute([$matchId, $inningsId]);
    $lastId = $lastStmt->fetchColumn();

    if (!$lastId) {
        $pdo->commit();
        if (wants_json()) {
            json_response(['ok' => false, 'error' => 'No deliveries to undo.'], 400);
        }
        flash_set('info', 'No deliveries to undo.');
        redirect_to('matches/scoring.php?id=' . $matchId);
    }

    $pdo->prepare('UPDATE deliveries SET is_deleted = 1, revision = revision + 1 WHERE id = ?')
        ->execute([(int)$lastId]);

    // Clear manual end/overrides so user can continue scoring smoothly
    $pdo->prepare(
        "UPDATE innings SET
           completion_reason = CASE WHEN completion_reason IN ('manual_end','declared') THEN NULL ELSE completion_reason END,
           override_striker_id = NULL, override_non_striker_id = NULL, override_bowler_id = NULL
         WHERE id = ? AND match_id = ?"
    )->execute([$inningsId, $matchId]);

    scoring_recalculate_match($pdo, $matchId);
    $pdo->commit();

    if (wants_json()) {
        json_response(['ok' => true, 'undone_id' => (int)$lastId]);
    }
    flash_set('success', 'Previous delivery undone and scorecard recalculated.');
    redirect_to('matches/scoring.php?id=' . $matchId);
} catch (Throwable $ex) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    $errMsg = APP_DEBUG ? $ex->getMessage() : 'Could not undo delivery.';
    if (wants_json()) {
        json_response(['ok' => false, 'error' => $errMsg], 500);
    }
    flash_set('danger', $errMsg);
    redirect_to('matches/scoring.php?id=' . $matchId);
}
