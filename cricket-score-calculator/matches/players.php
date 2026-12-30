<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/scoring-engine.php';

$user = require_auth();
$matchId = (int)($_GET['id'] ?? 0);
$match = require_owned_match($matchId, (int)$user['id']);
$pdo = db();

$tStmt = $pdo->prepare('SELECT * FROM teams WHERE match_id = ? ORDER BY side ASC');
$tStmt->execute([$matchId]);
$teams = [];
foreach ($tStmt->fetchAll() as $t) {
    $teams[$t['side']] = $t;
}

$pStmt = $pdo->prepare('SELECT * FROM players WHERE match_id = ? ORDER BY batting_order ASC, id ASC');
$pStmt->execute([$matchId]);
$playersA = [];
$playersB = [];
foreach ($pStmt->fetchAll() as $p) {
    if ((int)$p['team_id'] === (int)$teams['A']['id']) {
        $playersA[] = $p;
    } else {
        $playersB[] = $p;
    }
}

$iStmt = $pdo->prepare('SELECT COUNT(*) FROM innings WHERE match_id = ?');
$iStmt->execute([$matchId]);
$hasInnings = ((int)$iStmt->fetchColumn()) > 0;

$error = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!verify_csrf($_POST['csrf_token'] ?? null)) {
        $error = 'Security token expired.';
    } else {
        $names = $_POST['player_name'] ?? [];
        $xi = $_POST['playing_xi'] ?? [];
        $xiMap = array_flip(array_map('intval', is_array($xi) ? $xi : []));

        try {
            $pdo->beginTransaction();
            $upPlayer = $pdo->prepare('UPDATE players SET name=?, is_playing_xi=? WHERE id=? AND match_id=?');
            foreach ($names as $pid => $rawName) {
                $pidInt = (int)$pid;
                $cleanName = trim((string)$rawName);
                if ($cleanName === '') {
                    continue;
                }
                $upPlayer->execute([$cleanName, isset($xiMap[$pidInt]) ? 1 : 0, $pidInt, $matchId]);
            }

            if (!$hasInnings) {
                $strikerId = (int)($_POST['opening_striker_id'] ?? 0);
                $nonStrikerId = (int)($_POST['opening_non_striker_id'] ?? 0);
                $bowlerId = (int)($_POST['opening_bowler_id'] ?? 0);
                if ($strikerId <= 0 || $nonStrikerId <= 0 || $strikerId === $nonStrikerId || $bowlerId <= 0) {
                    throw new RuntimeException('Select two distinct opening batters and an opening bowler.');
                }
                $batSide = $match['batting_first_side'];
                $bowlSide = $batSide === 'A' ? 'B' : 'A';
                $pdo->prepare(
                    'INSERT INTO innings (match_id, innings_number, batting_team_id, bowling_team_id,
                     opening_striker_id, opening_non_striker_id, opening_bowler_id,
                     current_striker_id, current_non_striker_id, current_bowler_id)
                     VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?)'
                )->execute([
                    $matchId, (int)$teams[$batSide]['id'], (int)$teams[$bowlSide]['id'],
                    $strikerId, $nonStrikerId, $bowlerId,
                    $strikerId, $nonStrikerId, $bowlerId,
                ]);
            }

            scoring_recalculate_match($pdo, $matchId);
            $pdo->commit();
            redirect_to('matches/scoring.php?id=' . $matchId);
        } catch (Throwable $ex) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            $error = $ex->getMessage();
        }
    }
}

$batSide = $match['batting_first_side'];
$batList = $batSide === 'A' ? $playersA : $playersB;
$bowlList = $batSide === 'A' ? $playersB : $playersA;

$pageTitle = 'Select Players — ' . $match['name'];
require __DIR__ . '/../includes/header.php';
?>
<h1 class="h4 fw-bold mb-1">Select Players &amp; Playing XI</h1>
<p class="text-muted small mb-3">
  <?= e($match['name']) ?> &middot; <?= e($teams['A']['name']) ?> vs <?= e($teams['B']['name']) ?>
</p>

<?php if ($error !== ''): ?>
  <div class="alert alert-danger py-2 small"><?= e($error) ?></div>
<?php endif; ?>

<form method="post">
  <input type="hidden" name="csrf_token" value="<?= e(csrf_token()) ?>">
  <div class="row g-3 mb-4">
    <?php foreach (['A' => $playersA, 'B' => $playersB] as $side => $list): ?>
      <div class="col-md-6">
        <div class="card border-0 shadow-sm h-100">
          <div class="card-body">
            <h2 class="h6 fw-bold mb-3"><?= e($teams[$side]['name']) ?> <span class="text-muted fw-normal">(check Playing XI)</span></h2>
            <div class="vstack gap-2">
              <?php foreach ($list as $idx => $pl): ?>
                <div class="input-group input-group-sm">
                  <div class="input-group-text">
                    <input class="form-check-input mt-0" type="checkbox" name="playing_xi[]" value="<?= (int)$pl['id'] ?>" <?= (int)$pl['is_playing_xi'] === 1 ? 'checked' : '' ?>>
                  </div>
                  <span class="input-group-text text-muted"><?= $idx + 1 ?></span>
                  <input type="text" class="form-control" name="player_name[<?= (int)$pl['id'] ?>]" value="<?= e($pl['name']) ?>" required>
                </div>
              <?php endforeach; ?>
            </div>
          </div>
        </div>
      </div>
    <?php endforeach; ?>
  </div>

  <?php if (!$hasInnings): ?>
    <div class="card border-0 shadow-sm mb-4">
      <div class="card-body">
        <h2 class="h6 fw-bold mb-3">Opening Lineup (<?= e($teams[$batSide]['name']) ?> Batting First)</h2>
        <div class="row g-3">
          <div class="col-md-4">
            <label class="form-label fw-semibold small">Opening Striker</label>
            <select name="opening_striker_id" class="form-select">
              <?php foreach ($batList as $i => $pl): ?>
                <option value="<?= (int)$pl['id'] ?>" <?= $i === 0 ? 'selected' : '' ?>><?= e($pl['name']) ?></option>
              <?php endforeach; ?>
            </select>
          </div>
          <div class="col-md-4">
            <label class="form-label fw-semibold small">Opening Non-Striker</label>
            <select name="opening_non_striker_id" class="form-select">
              <?php foreach ($batList as $i => $pl): ?>
                <option value="<?= (int)$pl['id'] ?>" <?= $i === 1 ? 'selected' : '' ?>><?= e($pl['name']) ?></option>
              <?php endforeach; ?>
            </select>
          </div>
          <div class="col-md-4">
            <label class="form-label fw-semibold small">Opening Bowler</label>
            <select name="opening_bowler_id" class="form-select">
              <?php foreach ($bowlList as $i => $pl): ?>
                <option value="<?= (int)$pl['id'] ?>" <?= $i === 0 ? 'selected' : '' ?>><?= e($pl['name']) ?></option>
              <?php endforeach; ?>
            </select>
          </div>
        </div>
      </div>
    </div>
  <?php endif; ?>

  <div class="d-flex justify-content-end">
    <button type="submit" class="btn btn-pitch fw-bold px-4 py-2">
      <?= $hasInnings ? 'Save Roster &amp; Return to Scoring' : 'Start Live Scoring &rarr;' ?>
    </button>
  </div>
</form>
<?php require __DIR__ . '/../includes/footer.php'; ?>
