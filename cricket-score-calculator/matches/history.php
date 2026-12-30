<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
$user = require_auth();

$filter = (string)($_GET['filter'] ?? 'all');
$pdo = db();
$sql = 'SELECT * FROM match_history WHERE user_id = ?';
$params = [(int)$user['id']];
if ($filter === 'ongoing') {
    $sql .= " AND status <> 'completed'";
} elseif ($filter === 'completed') {
    $sql .= " AND status = 'completed'";
}
$sql .= ' ORDER BY updated_at DESC';
$stmt = $pdo->prepare($sql);
$stmt->execute($params);
$matches = $stmt->fetchAll();

$pageTitle = 'Match History — PitchCalc';
$activeNav = 'history';
require __DIR__ . '/../includes/header.php';
?>
<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
  <div>
    <h1 class="h4 fw-bold mb-0">Match History</h1>
    <p class="text-muted small mb-0">Reopen any ongoing or completed scorecard.</p>
  </div>
  <div class="btn-group btn-group-sm" role="group">
    <a href="<?= e(app_url('matches/history.php?filter=all')) ?>" class="btn <?= $filter === 'all' ? 'btn-pitch' : 'btn-outline-secondary' ?>">All</a>
    <a href="<?= e(app_url('matches/history.php?filter=ongoing')) ?>" class="btn <?= $filter === 'ongoing' ? 'btn-pitch' : 'btn-outline-secondary' ?>">Ongoing</a>
    <a href="<?= e(app_url('matches/history.php?filter=completed')) ?>" class="btn <?= $filter === 'completed' ? 'btn-pitch' : 'btn-outline-secondary' ?>">Completed</a>
  </div>
</div>

<?php if (empty($matches)): ?>
  <div class="card border-0 shadow-sm text-center py-5">
    <p class="text-muted mb-3">No matches found for this filter.</p>
    <a href="<?= e(app_url('matches/create.php')) ?>" class="btn btn-pitch fw-semibold mx-auto">Create Match</a>
  </div>
<?php else: ?>
  <div class="vstack gap-3">
    <?php foreach ($matches as $m): ?>
      <div class="card border-0 shadow-sm">
        <div class="card-body">
          <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
            <div class="d-flex align-items-center gap-2">
              <span class="badge <?= $m['status'] === 'completed' ? 'text-bg-secondary' : ($m['status'] === 'innings_break' ? 'text-bg-warning' : 'text-bg-success') ?> text-uppercase">
                <?= e(str_replace('_', ' ', $m['status'])) ?>
              </span>
              <span class="small fw-semibold text-muted"><?= e($m['format']) ?></span>
            </div>
            <span class="small text-muted"><?= e(date('d M Y', strtotime((string)$m['match_date']))) ?></span>
          </div>
          <div class="row g-2 align-items-center">
            <div class="col-md-7">
              <h2 class="h6 fw-bold mb-1"><?= e($m['match_name']) ?></h2>
              <div class="small text-muted mb-1"><?= e($m['team_a_name']) ?> vs <?= e($m['team_b_name']) ?></div>
              <div class="small fw-bold text-success"><?= e($m['result_summary']) ?></div>
            </div>
            <div class="col-md-5 small tabular">
              <div class="d-flex justify-content-between"><span><?= e($m['team_a_name']) ?></span><strong><?= e($m['team_a_score']) ?></strong></div>
              <div class="d-flex justify-content-between"><span><?= e($m['team_b_name']) ?></span><strong><?= e($m['team_b_score']) ?></strong></div>
            </div>
          </div>
          <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3 pt-2 border-top">
            <div class="d-flex gap-2 flex-wrap">
              <?php if ($m['status'] !== 'completed'): ?>
                <a href="<?= e(app_url($m['status'] === 'setup' ? 'matches/players.php?id=' . (int)$m['match_id'] : 'matches/scoring.php?id=' . (int)$m['match_id'])) ?>" class="btn btn-sm btn-pitch">Resume</a>
              <?php endif; ?>
              <a href="<?= e(app_url('matches/scorecard.php?id=' . (int)$m['match_id'])) ?>" class="btn btn-sm btn-outline-secondary">Scorecard</a>
              <a href="<?= e(app_url('matches/result.php?id=' . (int)$m['match_id'])) ?>" class="btn btn-sm btn-outline-success">Result</a>
            </div>
            <form method="post" action="<?= e(app_url('actions/match-action.php')) ?>" onsubmit="return confirm('Delete this match permanently?');">
              <input type="hidden" name="csrf_token" value="<?= e(csrf_token()) ?>">
              <input type="hidden" name="match_id" value="<?= (int)$m['match_id'] ?>">
              <input type="hidden" name="action" value="delete_match">
              <button type="submit" class="btn btn-sm btn-outline-danger">Delete</button>
            </form>
          </div>
        </div>
      </div>
    <?php endforeach; ?>
  </div>
<?php endif; ?>
<?php require __DIR__ . '/../includes/footer.php'; ?>
