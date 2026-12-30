<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/scoring-engine.php';

$user = require_auth();
$error = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!verify_csrf($_POST['csrf_token'] ?? null)) {
        $error = 'Security token expired. Please try again.';
    } else {
        $matchName = trim((string)($_POST['match_name'] ?? ''));
        $teamAName = trim((string)($_POST['team_a'] ?? ''));
        $teamBName = trim((string)($_POST['team_b'] ?? ''));
        $format = (string)($_POST['format'] ?? 'T20');
        $oversInput = isset($_POST['overs']) && $_POST['overs'] !== '' ? (int)$_POST['overs'] : null;
        $tossWinner = ((string)($_POST['toss_winner'] ?? 'A') === 'B') ? 'B' : 'A';
        $tossDecision = ((string)($_POST['toss_decision'] ?? 'bat') === 'bowl') ? 'bowl' : 'bat';
        $freeHit = isset($_POST['free_hit_enabled']) ? 1 : 0;
        $venue = trim((string)($_POST['venue'] ?? ''));

        if ($matchName === '' || $teamAName === '' || $teamBName === '') {
            $error = 'Match name, Team A, and Team B are required.';
        } elseif (!in_array($format, ['T10', 'T20', 'ODI', 'TEST', 'CUSTOM'], true)) {
            $error = 'Invalid match format.';
        } elseif ($format !== 'TEST' && ($oversInput === null || $oversInput < 1 || $oversInput > 200)) {
            $error = 'Overs per innings must be between 1 and 200.';
        } else {
            $rules = format_rules($format, $oversInput);
            $oversFinal = $format === 'TEST' ? null : ($oversInput ?? $rules['overs']);
            $battingFirst = ($tossDecision === 'bat') ? $tossWinner : ($tossWinner === 'A' ? 'B' : 'A');
            $shortA = strtoupper(substr(preg_replace('/[^a-zA-Z0-9]/', '', $teamAName) ?: 'TMA', 0, 3));
            $shortB = strtoupper(substr(preg_replace('/[^a-zA-Z0-9]/', '', $teamBName) ?: 'TMB', 0, 3));

            $pdo = db();
            try {
                $pdo->beginTransaction();

                $pdo->prepare(
                    "INSERT INTO matches (user_id, name, format, overs_per_innings, max_innings,
                     max_overs_per_bowler, free_hit_enabled, venue, toss_winner_side, toss_decision,
                     batting_first_side, status, result_summary)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'setup', 'Setup pending')"
                )->execute([
                    (int)$user['id'], $matchName, $format, $oversFinal, $rules['max_innings'],
                    $rules['max_bowler'], $freeHit, $venue !== '' ? $venue : null,
                    $tossWinner, $tossDecision, $battingFirst,
                ]);
                $matchId = (int)$pdo->lastInsertId();

                $insTeam = $pdo->prepare('INSERT INTO teams (match_id, side, name, short_name) VALUES (?, ?, ?, ?)');
                $insTeam->execute([$matchId, 'A', $teamAName, $shortA]);
                $teamAId = (int)$pdo->lastInsertId();

                $insTeam->execute([$matchId, 'B', $teamBName, $shortB]);
                $teamBId = (int)$pdo->lastInsertId();

                $insPlayer = $pdo->prepare(
                    "INSERT INTO players (match_id, team_id, name, role, is_playing_xi, batting_order) VALUES (?, ?, ?, 'all_rounder', 1, ?)"
                );
                for ($i = 1; $i <= 11; $i++) {
                    $insPlayer->execute([$matchId, $teamAId, $shortA . ' Player ' . $i, $i]);
                    $insPlayer->execute([$matchId, $teamBId, $shortB . ' Player ' . $i, $i]);
                }

                scoring_recalculate_match($pdo, $matchId);
                $pdo->commit();

                redirect_to('matches/players.php?id=' . $matchId);
            } catch (Throwable $ex) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                $error = APP_DEBUG ? $ex->getMessage() : 'Could not create match. Please try again.';
            }
        }
    }
}

$pageTitle = 'Create Match — PitchCalc';
$activeNav = 'create';
require __DIR__ . '/includes/header.php';
?>
<div class="row justify-content-center">
  <div class="col-lg-8">
    <h1 class="h4 fw-bold mb-1">Create Match</h1>
    <p class="text-muted small mb-3">Set match format, overs, teams, and toss. Next you will customize player names and pick Playing XI.</p>

    <?php if ($error !== ''): ?>
      <div class="alert alert-danger py-2 small"><?= e($error) ?></div>
    <?php endif; ?>

    <form method="post" class="card border-0 shadow-sm">
      <div class="card-body p-4">
        <input type="hidden" name="csrf_token" value="<?= e(csrf_token()) ?>">

        <div class="mb-3">
          <label class="form-label fw-semibold">Match Name</label>
          <input type="text" name="match_name" class="form-control" value="<?= e($_POST['match_name'] ?? 'Weekend Match') ?>" required>
        </div>

        <div class="row g-3 mb-3">
          <div class="col-md-6">
            <label class="form-label fw-semibold">Team A Name</label>
            <input type="text" name="team_a" class="form-control" value="<?= e($_POST['team_a'] ?? 'Team Alpha') ?>" required>
          </div>
          <div class="col-md-6">
            <label class="form-label fw-semibold">Team B Name</label>
            <input type="text" name="team_b" class="form-control" value="<?= e($_POST['team_b'] ?? 'Team Beta') ?>" required>
          </div>
        </div>

        <div class="row g-3 mb-3">
          <div class="col-md-4">
            <label class="form-label fw-semibold">Format</label>
            <select name="format" id="formatSelect" class="form-select">
              <?php foreach (['T10' => 'T10 (10 Overs)', 'T20' => 'T20 (20 Overs)', 'ODI' => 'ODI (50 Overs)', 'TEST' => 'Test (Unlimited)', 'CUSTOM' => 'Custom Overs'] as $k => $label): ?>
                <option value="<?= $k ?>" <?= ($user['preferred_format'] ?? 'T20') === $k ? 'selected' : '' ?>><?= $label ?></option>
              <?php endforeach; ?>
            </select>
          </div>
          <div class="col-md-4" id="oversWrap">
            <label class="form-label fw-semibold">Overs per Innings</label>
            <input type="number" name="overs" id="oversInput" class="form-control" min="1" max="200" value="20">
          </div>
          <div class="col-md-4">
            <label class="form-label fw-semibold">Venue (optional)</label>
            <input type="text" name="venue" class="form-control" placeholder="Central Ground">
          </div>
        </div>

        <div class="row g-3 mb-3">
          <div class="col-md-6">
            <label class="form-label fw-semibold">Toss Winner</label>
            <select name="toss_winner" class="form-select">
              <option value="A">Team A</option>
              <option value="B">Team B</option>
            </select>
          </div>
          <div class="col-md-6">
            <label class="form-label fw-semibold">Toss Decision</label>
            <select name="toss_decision" class="form-select">
              <option value="bat">Choose to Bat First</option>
              <option value="bowl">Choose to Bowl First</option>
            </select>
          </div>
        </div>

        <div class="form-check mb-4">
          <input class="form-check-input" type="checkbox" name="free_hit_enabled" id="freeHitCheck" checked>
          <label class="form-check-label fw-semibold small" for="freeHitCheck">
            Award Free Hit following No-Balls (ICC Playing Conditions)
          </label>
        </div>

        <div class="d-flex justify-content-end gap-2">
          <a href="<?= e(app_url('dashboard.php')) ?>" class="btn btn-outline-secondary">Cancel</a>
          <button type="submit" class="btn btn-pitch fw-bold px-4">Next: Select Players &rarr;</button>
        </div>
      </div>
    </form>
  </div>
</div>

<script>
(function () {
  const sel = document.getElementById('formatSelect');
  const wrap = document.getElementById('oversWrap');
  const inp = document.getElementById('oversInput');
  const fh = document.getElementById('freeHitCheck');
  const defaults = { T10: 10, T20: 20, ODI: 50, CUSTOM: 10, TEST: null };
  function sync() {
    const v = sel.value;
    if (v === 'TEST') {
      wrap.style.display = 'none';
      fh.checked = false;
    } else {
      wrap.style.display = '';
      inp.value = defaults[v] || 20;
      fh.checked = true;
    }
  }
  sel.addEventListener('change', sync);
  sync();
})();
</script>
<?php require __DIR__ . '/../includes/footer.php'; ?>
