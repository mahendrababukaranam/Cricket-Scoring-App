<?php
declare(strict_types=1);

require_once __DIR__ . '/includes/auth.php';
$user = require_auth();

$pdo = db();
$stmt = $pdo->prepare(
    'SELECT h.*, m.updated_at AS match_updated
     FROM match_history h
     JOIN matches m ON m.id = h.match_id
     WHERE h.user_id = ?
     ORDER BY h.updated_at DESC'
);
$stmt->execute([(int)$user['id']]);
$allMatches = $stmt->fetchAll();

$ongoing = array_values(array_filter($allMatches, static fn (array $r): bool => $r['status'] !== 'completed'));
$completed = array_values(array_filter($allMatches, static fn (array $r): bool => $r['status'] === 'completed'));

$pageTitle = 'Dashboard — PitchCalc';
$activeNav = 'dashboard';
require __DIR__ . '/includes/header.php';
?>
<div class="pitch-hero rounded-4 p-4 text-white shadow-sm mb-4">
  <div class="d-flex flex-wrap justify-content-between align-items-center gap-3">
    <div>
      <div class="small text-uppercase fw-bold text-success-subtle">Welcome back, <?= e($user['name']) ?></div>
      <h1 class="h3 fw-bold mb-1">Match Dashboard</h1>
      <div class="small text-white-50">Default format: <?= e($user['preferred_format']) ?></div>
    </div>
    <a href="<?= e(app_url('matches/create.php')) ?>" class="btn btn-warning fw-bold px-3">+ Create Match</a>
  </div>
  <div class="row g-2 mt-3">
    <div class="col-4">
      <div class="bg-white bg-opacity-10 rounded-3 p-2 text-center">
        <div class="small text-success-subtle text-uppercase fw-bold">Total</div>
        <div class="h4 fw-bold mb-0 tabular"><?= count($allMatches) ?></div>
      </div>
    </div>
    <div class="col-4">
      <div class="bg-white bg-opacity-10 rounded-3 p-2 text-center">
        <div class="small text-success-subtle text-uppercase fw-bold">Ongoing</div>
        <div class="h4 fw-bold mb-0 tabular"><?= count($ongoing) ?></div>
      </div>
    </div>
    <div class="col-4">
      <div class="bg-white bg-opacity-10 rounded-3 p-2 text-center">
        <div class="small text-success-subtle text-uppercase fw-bold">Completed</div>
        <div class="h4 fw-bold mb-0 tabular"><?= count($completed) ?></div>
      </div>
    </div>
  </div>
</div>

<div class="d-flex justify-content-between align-items-center mb-3">
  <h2 class="h5 fw-bold mb-0">Ongoing Matches</h2>
  <a href="<?= e(app_url('matches/create.php')) ?>" class="btn btn-sm btn-pitch">New Match</a>
</div>

<?php if (empty($ongoing)): ?>
  <div class="card border-0 shadow-sm mb-4">
    <div class="card-body text-center py-4">
      <p class="text-muted mb-3">No ongoing matches right now.</p>
      <a href="<?= e(app_url('matches/create.php')) ?>" class="btn btn-pitch fw-semibold">Start a New Match</a>
    </div>
  </div>
<?php else: ?>
  <div class="row g-3 mb-4">
    <?php foreach ($ongoing as $m): ?>
      <div class="col-md-6">
        <div class="card h-100 border-0 shadow-sm">
          <div class="card-body">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <span class="badge <?= $m['status'] === 'innings_break' ? 'text-bg-warning' : 'text-bg-success' ?> text-uppercase">
                <?= e(str_replace('_', ' ', $m['status'])) ?>
              </span>
              <span class="small text-muted fw-semibold"><?= e($m['format']) ?></span>
            </div>
            <h3 class="h6 fw-bold mb-1"><?= e($m['match_name']) ?></h3>
            <div class="small text-muted mb-2"><?= e($m['team_a_name']) ?> vs <?= e($m['team_b_name']) ?></div>
            <div class="bg-light rounded p-2 small mb-3 tabular">
              <div class="d-flex justify-content-between"><span><?= e($m['team_a_name']) ?></span><strong><?= e($m['team_a_score']) ?></strong></div>
              <div class="d-flex justify-content-between"><span><?= e($m['team_b_name']) ?></span><strong><?= e($m['team_b_score']) ?></strong></div>
            </div>
            <div class="d-flex gap-2">
              <a href="<?= e(app_url($m['status'] === 'setup' ? 'matches/players.php?id=' . (int)$m['match_id'] : 'matches/scoring.php?id=' . (int)$m['match_id'])) ?>" class="btn btn-sm btn-pitch fw-semibold">
                <?= $m['status'] === 'setup' ? 'Select Players' : 'Resume Scoring' ?>
              </a>
              <a href="<?= e(app_url('matches/scorecard.php?id=' . (int)$m['match_id'])) ?>" class="btn btn-sm btn-outline-secondary">Scorecard</a>
            </div>
          </div>
        </div>
      </div>
    <?php endforeach; ?>
  </div>
<?php endif; ?>

<div class="d-flex justify-content-between align-items-center mb-3">
  <h2 class="h5 fw-bold mb-0">Recent Completed Matches</h2>
  <a href="<?= e(app_url('matches/history.php')) ?>" class="btn btn-sm btn-outline-secondary">View All History</a>
</div>

<?php if (empty($completed)): ?>
  <div class="card border-0 shadow-sm">
    <div class="card-body text-muted small">Completed matches will appear here with results and full scorecards.</div>
  </div>
<?php else: ?>
  <div class="row g-3">
    <?php foreach (array_slice($completed, 0, 4) as $m): ?>
      <div class="col-md-6">
        <div class="card h-100 border-0 shadow-sm">
          <div class="card-body">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <span class="badge text-bg-secondary text-uppercase">Completed</span>
              <span class="small text-muted"><?= e(date('d M Y', strtotime((string)$m['match_date']))) ?></span>
            </div>
            <h3 class="h6 fw-bold mb-1"><?= e($m['match_name']) ?></h3>
            <div class="small tabular mb-2">
              <?= e($m['team_a_name']) ?>: <strong><?= e($m['team_a_score']) ?></strong><br>
              <?= e($m['team_b_name']) ?>: <strong><?= e($m['team_b_score']) ?></strong>
            </div>
            <div class="small fw-bold text-success mb-3"><?= e($m['result_summary']) ?></div>
            <div class="d-flex gap-2">
              <a href="<?= e(app_url('matches/result.php?id=' . (int)$m['match_id'])) ?>" class="btn btn-sm btn-outline-success">Result</a>
              <a href="<?= e(app_url('matches/scorecard.php?id=' . (int)$m['match_id'])) ?>" class="btn btn-sm btn-outline-secondary">Scorecard</a>
            </div>
          </div>
        </div>
      </div>
    <?php endforeach; ?>
  </div>
<?php endif; ?>
<?php require __DIR__ . '/includes/footer.php'; ?>
