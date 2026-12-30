<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/scoring-engine.php';

$user = require_auth();
$matchId = (int)($_GET['id'] ?? 0);
$match = require_owned_match($matchId, (int)$user['id']);
$pdo = db();

$tStmt = $pdo->prepare('SELECT * FROM teams WHERE match_id = ?');
$tStmt->execute([$matchId]);
$teams = [];
foreach ($tStmt->fetchAll() as $t) {
    $teams[(int)$t['id']] = $t;
}

$iStmt = $pdo->prepare('SELECT * FROM innings WHERE match_id = ? ORDER BY innings_number ASC');
$iStmt->execute([$matchId]);
$inningsList = $iStmt->fetchAll();

$pageTitle = 'Match Result — ' . $match['name'];
require __DIR__ . '/../includes/header.php';
?>
<div class="pitch-hero rounded-4 p-4 p-md-5 text-white text-center shadow mb-4">
  <div class="text-uppercase small fw-bold text-warning mb-2">Match Result</div>
  <h1 class="display-6 fw-bold mb-2"><?= e($match['result_summary']) ?></h1>
  <p class="mb-0 text-white-75">
    <?= e($match['name']) ?> &middot; <?= e($match['format']) ?>
    <?= $match['overs_per_innings'] ? ' (' . (int)$match['overs_per_innings'] . ' Overs)' : '' ?>
  </p>
</div>

<div class="row g-3 mb-4">
  <?php foreach ($inningsList as $inn): ?>
    <div class="col-md-6">
      <div class="card border-0 shadow-sm h-100">
        <div class="card-body d-flex justify-content-between align-items-center">
          <div>
            <div class="small text-muted text-uppercase fw-bold">Innings <?= (int)$inn['innings_number'] ?></div>
            <h2 class="h5 fw-bold mb-0"><?= e($teams[(int)$inn['batting_team_id']]['name'] ?? 'Team') ?></h2>
          </div>
          <div class="text-end tabular">
            <div class="h3 fw-bold mb-0"><?= (int)$inn['total_runs'] ?>/<?= (int)$inn['total_wickets'] ?></div>
            <div class="small text-muted"><?= e(format_overs_php((int)$inn['legal_balls'])) ?> ov &middot; RR <?= number_format((float)$inn['run_rate'], 2) ?></div>
          </div>
        </div>
      </div>
    </div>
  <?php endforeach; ?>
</div>

<div class="d-flex flex-wrap gap-2 justify-content-center">
  <a href="<?= e(app_url('matches/scorecard.php?id=' . $matchId)) ?>" class="btn btn-pitch fw-semibold">Full Scorecard</a>
  <?php if ($match['status'] !== 'completed'): ?>
    <a href="<?= e(app_url('matches/scoring.php?id=' . $matchId)) ?>" class="btn btn-outline-success">Back to Live Scoring</a>
  <?php endif; ?>
  <a href="<?= e(app_url('matches/history.php')) ?>" class="btn btn-outline-secondary">Match History</a>
</div>
<?php require __DIR__ . '/../includes/footer.php'; ?>
