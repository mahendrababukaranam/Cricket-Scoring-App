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

$pStmt = $pdo->prepare('SELECT id, name FROM players WHERE match_id = ?');
$pStmt->execute([$matchId]);
$playerNames = [];
foreach ($pStmt->fetchAll() as $p) {
    $playerNames[(int)$p['id']] = $p['name'];
}

$iStmt = $pdo->prepare('SELECT * FROM innings WHERE match_id = ? ORDER BY innings_number ASC');
$iStmt->execute([$matchId]);
$inningsList = $iStmt->fetchAll();

$pageTitle = 'Scorecard — ' . $match['name'];
require __DIR__ . '/../includes/header.php';
?>
<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
  <div>
    <h1 class="h4 fw-bold mb-0"><?= e($match['name']) ?> — Scorecard</h1>
    <div class="small fw-semibold text-success"><?= e($match['result_summary']) ?></div>
  </div>
  <div class="d-flex gap-2">
    <?php if ($match['status'] !== 'completed'): ?>
      <a href="<?= e(app_url('matches/scoring.php?id=' . $matchId)) ?>" class="btn btn-sm btn-pitch">Back to Live Scoring</a>
    <?php endif; ?>
    <a href="<?= e(app_url('matches/result.php?id=' . $matchId)) ?>" class="btn btn-sm btn-outline-success">Result</a>
    <a href="<?= e(app_url('matches/history.php')) ?>" class="btn btn-sm btn-outline-secondary">History</a>
  </div>
</div>

<?php if (empty($inningsList)): ?>
  <div class="card border-0 shadow-sm"><div class="card-body text-muted">No innings played yet.</div></div>
<?php else: ?>
  <?php foreach ($inningsList as $inn): ?>
    <?php
      $innId = (int)$inn['id'];
      $batTeam = $teams[(int)$inn['batting_team_id']]['name'] ?? 'Batting Team';
      $bowlTeam = $teams[(int)$inn['bowling_team_id']]['name'] ?? 'Bowling Team';

      $batRows = $pdo->prepare(
          'SELECT b.*, p.name FROM batting_scorecards b JOIN players p ON p.id=b.player_id
           WHERE b.innings_id=? ORDER BY b.batting_order ASC'
      );
      $batRows->execute([$innId]);
      $batting = $batRows->fetchAll();

      $bowlRows = $pdo->prepare(
          'SELECT bw.*, p.name FROM bowling_scorecards bw JOIN players p ON p.id=bw.player_id WHERE bw.innings_id=?'
      );
      $bowlRows->execute([$innId]);
      $bowling = $bowlRows->fetchAll();

      $exStmt = $pdo->prepare('SELECT * FROM extras WHERE innings_id=? LIMIT 1');
      $exStmt->execute([$innId]);
      $ex = $exStmt->fetch() ?: ['wides' => 0, 'no_balls' => 0, 'byes' => 0, 'leg_byes' => 0, 'penalty' => 0, 'total_extras' => 0];

      $wStmt = $pdo->prepare(
          'SELECT w.*, p.name AS dismissed_name FROM wickets w JOIN players p ON p.id=w.dismissed_batter_id
           WHERE w.innings_id=? ORDER BY w.wicket_number ASC'
      );
      $wStmt->execute([$innId]);
      $wickets = $wStmt->fetchAll();

      $dStmt = $pdo->prepare('SELECT * FROM deliveries WHERE innings_id=? AND is_deleted=0 ORDER BY sequence_num ASC, id ASC');
      $dStmt->execute([$innId]);
      $overs = scoring_build_over_summaries($dStmt->fetchAll(), $playerNames);
    ?>
    <section class="card border-0 shadow-sm mb-4">
      <div class="card-header pitch-navbar text-white d-flex justify-content-between align-items-center">
        <strong>Innings <?= (int)$inn['innings_number'] ?>: <?= e($batTeam) ?></strong>
        <span class="tabular fw-bold">
          <?= (int)$inn['total_runs'] ?>/<?= (int)$inn['total_wickets'] ?>
          (<?= e(format_overs_php((int)$inn['legal_balls'])) ?> ov &middot; RR <?= number_format((float)$inn['run_rate'], 2) ?>)
        </span>
      </div>
      <div class="card-body">
        <!-- Batting -->
        <h2 class="h6 fw-bold mb-2">Batting</h2>
        <div class="table-responsive mb-3">
          <table class="table table-sm table-hover align-middle mb-0">
            <thead class="table-light">
              <tr><th>Batter</th><th>Dismissal</th><th class="text-end">R</th><th class="text-end">B</th><th class="text-end">4s</th><th class="text-end">6s</th><th class="text-end">SR</th></tr>
            </thead>
            <tbody>
              <?php foreach ($batting as $b): ?>
                <tr>
                  <td class="<?= (int)$b['is_currently_batting'] === 1 ? 'fw-bold' : '' ?>"><?= e($b['name']) ?><?= (int)$b['is_on_strike'] === 1 ? ' *' : '' ?></td>
                  <td class="small text-muted"><?= $b['status'] === 'yet_to_bat' ? 'Yet to bat' : e($b['dismissal_text']) ?></td>
                  <td class="text-end fw-bold tabular"><?= (int)$b['runs'] ?></td>
                  <td class="text-end tabular text-muted"><?= (int)$b['balls'] ?></td>
                  <td class="text-end tabular text-muted"><?= (int)$b['fours'] ?></td>
                  <td class="text-end tabular text-muted"><?= (int)$b['sixes'] ?></td>
                  <td class="text-end tabular text-muted"><?= (int)$b['balls'] > 0 ? number_format((float)$b['strike_rate'], 1) : '—' ?></td>
                </tr>
              <?php endforeach; ?>
            </tbody>
          </table>
        </div>
        <div class="small mb-4 pb-3 border-bottom d-flex flex-wrap justify-content-between gap-2">
          <span>
            <strong>Extras: <?= (int)$ex['total_extras'] ?></strong>
            <span class="text-muted tabular">
              (wd <?= (int)$ex['wides'] ?>, nb <?= (int)$ex['no_balls'] ?>, b <?= (int)$ex['byes'] ?>, lb <?= (int)$ex['leg_byes'] ?><?= (int)$ex['penalty'] > 0 ? ', pen ' . (int)$ex['penalty'] : '' ?>)
            </span>
          </span>
          <strong class="tabular">Total: <?= (int)$inn['total_runs'] ?>/<?= (int)$inn['total_wickets'] ?> (<?= e(format_overs_php((int)$inn['legal_balls'])) ?> ov)</strong>
        </div>

        <!-- Fall of Wickets -->
        <h2 class="h6 fw-bold mb-2">Fall of Wickets</h2>
        <?php if (empty($wickets)): ?>
          <p class="small text-muted mb-4">No wickets fallen.</p>
        <?php else: ?>
          <div class="d-flex flex-wrap gap-2 mb-4">
            <?php foreach ($wickets as $w): ?>
              <span class="badge text-bg-light border text-dark fw-normal py-2 px-2 tabular">
                <strong><?= (int)$w['score_at_fall'] ?>/<?= (int)$w['wicket_number'] ?></strong>
                <?= e($w['dismissed_name']) ?> (<?= e($w['overs_at_fall']) ?>)
              </span>
            <?php endforeach; ?>
          </div>
        <?php endif; ?>

        <!-- Bowling -->
        <h2 class="h6 fw-bold mb-2"><?= e($bowlTeam) ?> Bowling</h2>
        <div class="table-responsive mb-4">
          <table class="table table-sm table-hover align-middle mb-0">
            <thead class="table-light">
              <tr><th>Bowler</th><th class="text-end">O</th><th class="text-end">M</th><th class="text-end">R</th><th class="text-end">W</th><th class="text-end">Econ</th><th class="text-end">WD</th><th class="text-end">NB</th></tr>
            </thead>
            <tbody>
              <?php foreach ($bowling as $bw): ?>
                <tr>
                  <td class="fw-semibold"><?= e($bw['name']) ?></td>
                  <td class="text-end tabular"><?= e($bw['overs_display']) ?></td>
                  <td class="text-end tabular text-muted"><?= (int)$bw['maidens'] ?></td>
                  <td class="text-end tabular"><?= (int)$bw['runs'] ?></td>
                  <td class="text-end tabular fw-bold text-danger"><?= (int)$bw['wickets'] ?></td>
                  <td class="text-end tabular text-muted"><?= (int)$bw['legal_balls'] > 0 ? number_format((float)$bw['economy'], 2) : '—' ?></td>
                  <td class="text-end tabular text-muted"><?= (int)$bw['wides'] ?></td>
                  <td class="text-end tabular text-muted"><?= (int)$bw['no_balls'] ?></td>
                </tr>
              <?php endforeach; ?>
            </tbody>
          </table>
        </div>

        <!-- Over-by-Over -->
        <h2 class="h6 fw-bold mb-2">Over-by-Over Summary</h2>
        <?php if (empty($overs)): ?>
          <p class="small text-muted mb-0">No overs bowled yet.</p>
        <?php else: ?>
          <div class="vstack gap-2">
            <?php foreach ($overs as $ov): ?>
              <div class="border rounded p-2 bg-light">
                <div class="d-flex flex-wrap justify-content-between align-items-center mb-1">
                  <span class="small">
                    <strong>Over <?= (int)$ov['over_number'] ?></strong>
                    &middot; <?= e($ov['bowler_name']) ?>
                    <?php if ($ov['is_maiden']): ?><span class="badge text-bg-success ms-1">Maiden</span><?php endif; ?>
                  </span>
                  <span class="small fw-bold tabular">
                    <?= (int)$ov['runs'] ?> runs, <?= (int)$ov['wickets'] ?> wkt<?= $ov['extras'] > 0 ? ', ' . (int)$ov['extras'] . ' ext' : '' ?>
                    &middot; Score: <?= e($ov['score_after']) ?>
                  </span>
                </div>
                <div class="d-flex flex-wrap gap-1">
                  <?php foreach ($ov['deliveries'] as $d): ?>
                    <span class="ball-chip <?= (int)$d['is_wicket'] === 1 ? 'ball-wicket' : (in_array($d['extra_type'], ['wide', 'no_ball'], true) ? 'ball-extra' : (in_array($d['extra_type'], ['bye', 'leg_bye', 'penalty'], true) ? 'ball-bye' : ((int)$d['bat_runs'] === 6 ? 'ball-six' : ((int)$d['bat_runs'] === 4 ? 'ball-four' : ((int)$d['total_runs'] > 0 ? 'ball-run' : 'ball-dot'))))) ?>">
                      <?= e($d['display_label']) ?>
                    </span>
                  <?php endforeach; ?>
                </div>
              </div>
            <?php endforeach; ?>
          </div>
        <?php endif; ?>
      </div>
    </section>
  <?php endforeach; ?>
<?php endif; ?>
<?php require __DIR__ . '/../includes/footer.php'; ?>
