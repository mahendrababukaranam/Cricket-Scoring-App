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
$teamsById = [];
$teamBySide = [];
foreach ($tStmt->fetchAll() as $t) {
    $teamsById[(int)$t['id']] = $t;
    $teamBySide[$t['side']] = $t;
}

$pStmt = $pdo->prepare('SELECT * FROM players WHERE match_id = ? ORDER BY batting_order ASC, id ASC');
$pStmt->execute([$matchId]);
$allPlayers = $pStmt->fetchAll();
$playerNames = [];
foreach ($allPlayers as $p) {
    $playerNames[(int)$p['id']] = $p['name'];
}

$iStmt = $pdo->prepare('SELECT * FROM innings WHERE match_id = ? ORDER BY innings_number DESC');
$iStmt->execute([$matchId]);
$allInnings = $iStmt->fetchAll();

if (empty($allInnings)) {
    flash_set('info', 'Please select Playing XI and opening players to begin.');
    redirect_to('matches/players.php?id=' . $matchId);
}

$inn = $allInnings[0]; // active/latest innings
$inningsId = (int)$inn['id'];
$battingTeam = $teamsById[(int)$inn['batting_team_id']];
$bowlingTeam = $teamsById[(int)$inn['bowling_team_id']];

// Scorecards for crease lookup
$batStmt = $pdo->prepare(
    'SELECT b.*, p.name FROM batting_scorecards b JOIN players p ON p.id=b.player_id
     WHERE b.innings_id=? ORDER BY b.batting_order ASC'
);
$batStmt->execute([$inningsId]);
$battingRows = $batStmt->fetchAll();
$batById = [];
foreach ($battingRows as $br) {
    $batById[(int)$br['player_id']] = $br;
}

$bowlStmt = $pdo->prepare(
    'SELECT bw.*, p.name FROM bowling_scorecards bw JOIN players p ON p.id=bw.player_id WHERE bw.innings_id=?'
);
$bowlStmt->execute([$inningsId]);
$bowlById = [];
foreach ($bowlStmt->fetchAll() as $bwr) {
    $bowlById[(int)$bwr['player_id']] = $bwr;
}

$exStmt = $pdo->prepare('SELECT * FROM extras WHERE innings_id=? LIMIT 1');
$exStmt->execute([$inningsId]);
$extras = $exStmt->fetch() ?: ['wides' => 0, 'no_balls' => 0, 'byes' => 0, 'leg_byes' => 0, 'penalty' => 0, 'total_extras' => 0];

$dStmt = $pdo->prepare(
    'SELECT * FROM deliveries WHERE innings_id=? AND is_deleted=0 ORDER BY sequence_num ASC, id ASC'
);
$dStmt->execute([$inningsId]);
$deliveries = $dStmt->fetchAll();
$lastSix = array_slice($deliveries, -6);
$overs = scoring_build_over_summaries($deliveries, $playerNames);
$recentOvers = array_reverse(array_slice($overs, -2));

$strikerId = $inn['current_striker_id'] ? (int)$inn['current_striker_id'] : null;
$nonStrikerId = $inn['current_non_striker_id'] ? (int)$inn['current_non_striker_id'] : null;
$bowlerId = $inn['current_bowler_id'] ? (int)$inn['current_bowler_id'] : null;
$striker = $strikerId ? ($batById[$strikerId] ?? null) : null;
$nonStriker = $nonStrikerId ? ($batById[$nonStrikerId] ?? null) : null;
$bowler = $bowlerId ? ($bowlById[$bowlerId] ?? null) : null;

$availableBatters = array_values(array_filter($battingRows, static function (array $b) use ($strikerId, $nonStrikerId): bool {
    $pid = (int)$b['player_id'];
    if ($pid === $strikerId || $pid === $nonStrikerId) {
        return false;
    }
    return in_array($b['status'], ['yet_to_bat', 'retired_hurt'], true);
}));

$bowlingPlayers = array_values(array_filter($allPlayers, static fn (array $p): bool =>
    (int)$p['team_id'] === (int)$bowlingTeam['id'] && (int)$p['is_playing_xi'] === 1
));

$battingPlayersAll = array_values(array_filter($allPlayers, static fn (array $p): bool =>
    (int)$p['team_id'] === (int)$battingTeam['id'] && (int)$p['is_playing_xi'] === 1
));

$isFreeHit = (bool)$inn['is_free_hit'];
$isComplete = (bool)$inn['is_complete'];
$canScore = !$isComplete && $match['status'] !== 'completed' && $strikerId && $nonStrikerId && $bowlerId;
$needsNewBowler = !$isComplete && (int)$inn['legal_balls'] > 0 && ((int)$inn['balls_in_over'] === 0)
    && $bowlerId === (int)$inn['last_completed_bowler_id'];
$needsNewBatter = !$isComplete && (!$strikerId || !$nonStrikerId);
$canStartNextInnings = $isComplete && $match['status'] !== 'completed' && count($allInnings) < (int)$match['max_innings'];

$nextBatSide = $battingTeam['side'] === 'A' ? 'B' : 'A';
$nextBatTeam = $teamBySide[$nextBatSide];
$nextBowlTeam = $battingTeam;
$nextBatPlayers = array_values(array_filter($allPlayers, static fn (array $p): bool =>
    (int)$p['team_id'] === (int)$nextBatTeam['id'] && (int)$p['is_playing_xi'] === 1
));
$nextBowlPlayers = array_values(array_filter($allPlayers, static fn (array $p): bool =>
    (int)$p['team_id'] === (int)$nextBowlTeam['id'] && (int)$p['is_playing_xi'] === 1
));

$dismissalOptions = dismissal_meta_map();
$csrf = csrf_token();

$pageTitle = 'Live Scoring — ' . $match['name'];
require __DIR__ . '/../includes/header.php';
?>
<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
  <div>
    <div class="d-flex align-items-center gap-2 mb-1">
      <span class="badge <?= $match['status'] === 'completed' ? 'text-bg-secondary' : ($isComplete ? 'text-bg-warning' : 'text-bg-success') ?> text-uppercase">
        <?= e(str_replace('_', ' ', $match['status'])) ?>
      </span>
      <span class="small fw-semibold text-muted"><?= e($match['format']) ?><?= $match['overs_per_innings'] ? ' &middot; ' . (int)$match['overs_per_innings'] . ' ov' : '' ?></span>
    </div>
    <h1 class="h4 fw-bold mb-0"><?= e($match['name']) ?></h1>
  </div>
  <div class="d-flex gap-2 flex-wrap">
    <a href="<?= e(app_url('matches/scorecard.php?id=' . $matchId)) ?>" class="btn btn-sm btn-outline-secondary">Scorecard &amp; Overs</a>
    <a href="<?= e(app_url('matches/players.php?id=' . $matchId)) ?>" class="btn btn-sm btn-outline-secondary">Squad</a>
    <a href="<?= e(app_url('matches/result.php?id=' . $matchId)) ?>" class="btn btn-sm btn-outline-success">Result</a>
  </div>
</div>

<!-- Live Status Alert Box (updated by JS on AJAX errors) -->
<div id="scoringError" class="alert alert-danger py-2 small d-none" role="alert"></div>

<!-- Scoreboard Hero -->
<section class="pitch-hero rounded-4 p-3 p-md-4 text-white shadow mb-3">
  <div class="d-flex flex-wrap justify-content-between align-items-end gap-3">
    <div>
      <div class="d-flex align-items-center gap-2 mb-1 flex-wrap">
        <span class="fw-semibold text-success-subtle"><?= e($battingTeam['name']) ?> &middot; Innings <?= (int)$inn['innings_number'] ?></span>
        <?php if ($isFreeHit && !$isComplete): ?>
          <span class="free-hit-pill">FREE HIT</span>
        <?php endif; ?>
      </div>
      <div class="d-flex align-items-baseline flex-wrap gap-2">
        <span class="display-4 fw-bold tabular lh-1"><?= (int)$inn['total_runs'] ?>/<?= (int)$inn['total_wickets'] ?></span>
        <span class="fs-5 text-success-subtle tabular">
          (<?= e(format_overs_php((int)$inn['legal_balls'])) ?><?= $match['overs_per_innings'] ? ' / ' . (int)$match['overs_per_innings'] : '' ?> ov)
        </span>
      </div>
      <?php if ($match['status'] === 'completed'): ?>
        <div class="fw-bold text-warning mt-2"><?= e($match['result_summary']) ?></div>
      <?php elseif ($inn['target'] !== null): ?>
        <div class="fw-semibold text-warning mt-2 tabular">
          Need <?= (int)$inn['remaining_runs'] ?> runs in <?= $inn['remaining_balls'] !== null ? (int)$inn['remaining_balls'] : '—' ?> balls (Target <?= (int)$inn['target'] ?>)
        </div>
      <?php endif; ?>
    </div>
    <div class="text-md-end">
      <div class="small text-uppercase text-success-subtle fw-bold mb-1">Last 6 Deliveries</div>
      <div class="d-flex gap-1 flex-wrap justify-content-md-end">
        <?php if (empty($lastSix)): ?>
          <span class="small text-white-50">No balls yet</span>
        <?php else: ?>
          <?php foreach ($lastSix as $d): ?>
            <?php
              $cls = 'ball-dot';
              if ((int)$d['is_wicket'] === 1) { $cls = 'ball-wicket'; }
              elseif (in_array($d['extra_type'], ['wide', 'no_ball'], true)) { $cls = 'ball-extra'; }
              elseif (in_array($d['extra_type'], ['bye', 'leg_bye', 'penalty'], true)) { $cls = 'ball-bye'; }
              elseif ($d['extra_type'] === 'none' && (int)$d['bat_runs'] === 6) { $cls = 'ball-six'; }
              elseif ($d['extra_type'] === 'none' && (int)$d['bat_runs'] === 4) { $cls = 'ball-four'; }
              elseif ((int)$d['total_runs'] > 0) { $cls = 'ball-run'; }
            ?>
            <button type="button" class="ball-chip <?= $cls ?> border-0"
                    data-edit-id="<?= (int)$d['id'] ?>"
                    data-edit-type="<?= e($d['extra_type']) ?>"
                    data-edit-bat="<?= (int)$d['bat_runs'] ?>"
                    data-edit-extra="<?= (int)$d['extra_runs'] ?>"
                    data-edit-label="<?= e($d['display_label']) ?>"
                    title="Click to edit delivery">
              <?= e($d['display_label']) ?>
            </button>
          <?php endforeach; ?>
        <?php endif; ?>
      </div>
    </div>
  </div>
  <div class="row g-2 mt-3 pt-3 border-top border-white border-opacity-15">
    <div class="col-6 col-md-3">
      <div class="bg-white bg-opacity-10 rounded-3 p-2">
        <div class="small text-success-subtle text-uppercase fw-bold">CRR</div>
        <div class="h5 fw-bold mb-0 tabular"><?= number_format((float)$inn['run_rate'], 2) ?></div>
      </div>
    </div>
    <div class="col-6 col-md-3">
      <div class="bg-white bg-opacity-10 rounded-3 p-2">
        <div class="small text-success-subtle text-uppercase fw-bold">RRR</div>
        <div class="h5 fw-bold mb-0 tabular"><?= $inn['required_run_rate'] !== null ? number_format((float)$inn['required_run_rate'], 2) : '—' ?></div>
      </div>
    </div>
    <div class="col-6 col-md-3">
      <div class="bg-white bg-opacity-10 rounded-3 p-2">
        <div class="small text-success-subtle text-uppercase fw-bold">Target</div>
        <div class="h5 fw-bold mb-0 tabular"><?= $inn['target'] !== null ? (int)$inn['target'] : '—' ?></div>
      </div>
    </div>
    <div class="col-6 col-md-3">
      <div class="bg-white bg-opacity-10 rounded-3 p-2">
        <div class="small text-success-subtle text-uppercase fw-bold">Extras</div>
        <div class="h5 fw-bold mb-0 tabular"><?= (int)$extras['total_extras'] ?></div>
      </div>
    </div>
  </div>
</section>

<!-- Banners for Innings Break / New Batter / New Bowler -->
<?php if ($canStartNextInnings): ?>
  <div class="alert alert-warning d-flex flex-wrap justify-content-between align-items-center gap-2">
    <span>Innings <?= (int)$inn['innings_number'] ?> complete. Target: <strong><?= (int)$inn['total_runs'] + 1 ?></strong></span>
    <button type="button" class="btn btn-sm btn-pitch fw-bold" data-bs-toggle="modal" data-bs-target="#nextInningsModal">Start Innings <?= count($allInnings) + 1 ?></button>
  </div>
<?php elseif ($needsNewBatter): ?>
  <div class="alert alert-warning d-flex flex-wrap justify-content-between align-items-center gap-2">
    <span>Select the incoming batter to continue scoring.</span>
    <button type="button" class="btn btn-sm btn-pitch fw-bold" data-bs-toggle="modal" data-bs-target="<?= !$strikerId ? '#strikerModal' : '#nonStrikerModal' ?>">Select Incoming Batter</button>
  </div>
<?php elseif ($needsNewBowler): ?>
  <div class="alert alert-info d-flex flex-wrap justify-content-between align-items-center gap-2">
    <span>Over <?= (int)$inn['completed_overs'] ?> complete. Choose the next bowler.</span>
    <button type="button" class="btn btn-sm btn-pitch fw-bold" data-bs-toggle="modal" data-bs-target="#bowlerModal">Change Bowler</button>
  </div>
<?php endif; ?>

<!-- Crease Info -->
<div class="row g-3 mb-3">
  <div class="col-lg-7">
    <div class="card border-0 shadow-sm h-100">
      <div class="card-body">
        <div class="d-flex justify-content-between align-items-center mb-2">
          <span class="small fw-bold text-uppercase text-muted">Batters at Crease</span>
          <form method="post" action="<?= e(app_url('actions/match-action.php')) ?>">
            <input type="hidden" name="csrf_token" value="<?= e($csrf) ?>">
            <input type="hidden" name="match_id" value="<?= $matchId ?>">
            <input type="hidden" name="innings_id" value="<?= $inningsId ?>">
            <input type="hidden" name="action" value="swap_strike">
            <button type="submit" class="btn btn-sm btn-outline-secondary" <?= ($isComplete || !$strikerId || !$nonStrikerId) ? 'disabled' : '' ?>>Swap Strike</button>
          </form>
        </div>
        <div class="d-flex justify-content-between align-items-center p-2 rounded border border-success bg-success-subtle mb-2">
          <div>
            <strong><?= e($striker['name'] ?? 'Select Striker') ?> *</strong>
            <div class="small text-muted">Striker</div>
          </div>
          <div class="d-flex align-items-center gap-2">
            <span class="tabular fw-bold"><?= (int)($striker['runs'] ?? 0) ?> <span class="text-muted fw-normal">(<?= (int)($striker['balls'] ?? 0) ?>)</span></span>
            <button type="button" class="btn btn-sm btn-outline-success" data-bs-toggle="modal" data-bs-target="#strikerModal">Change</button>
          </div>
        </div>
        <div class="d-flex justify-content-between align-items-center p-2 rounded border bg-light">
          <div>
            <strong><?= e($nonStriker['name'] ?? 'Select Non-Striker') ?></strong>
            <div class="small text-muted">Non-Striker</div>
          </div>
          <div class="d-flex align-items-center gap-2">
            <span class="tabular fw-bold"><?= (int)($nonStriker['runs'] ?? 0) ?> <span class="text-muted fw-normal">(<?= (int)($nonStriker['balls'] ?? 0) ?>)</span></span>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-bs-toggle="modal" data-bs-target="#nonStrikerModal">Change</button>
          </div>
        </div>
      </div>
    </div>
  </div>
  <div class="col-lg-5">
    <div class="card border-0 shadow-sm h-100">
      <div class="card-body">
        <div class="d-flex justify-content-between align-items-center mb-2">
          <span class="small fw-bold text-uppercase text-muted">Current Bowler</span>
          <button type="button" class="btn btn-sm btn-outline-secondary" data-bs-toggle="modal" data-bs-target="#bowlerModal" <?= $isComplete ? 'disabled' : '' ?>>Change Bowler</button>
        </div>
        <div class="d-flex justify-content-between align-items-center p-2 rounded border bg-light">
          <div>
            <strong><?= e($bowler['name'] ?? 'Select Bowler') ?></strong>
            <div class="small text-muted tabular">
              Econ <?= $bowler && (int)$bowler['legal_balls'] > 0 ? number_format((float)$bowler['economy'], 2) : '—' ?>
              &middot; WD <?= (int)($bowler['wides'] ?? 0) ?> &middot; NB <?= (int)($bowler['no_balls'] ?? 0) ?>
            </div>
          </div>
          <div class="h5 fw-bold mb-0 tabular">
            <?= (int)($bowler['wickets'] ?? 0) ?>/<?= (int)($bowler['runs'] ?? 0) ?>
            <div class="small text-muted fw-normal text-end">(<?= e($bowler['overs_display'] ?? '0.0') ?>)</div>
          </div>
        </div>
        <div class="small text-muted mt-2 tabular">
          Current over: Over <?= (int)$inn['completed_overs'] + 1 ?> &middot; Legal balls: <?= (int)$inn['balls_in_over'] ?>/6
        </div>
      </div>
    </div>
  </div>
</div>

<!-- Scoring Keypad -->
<div class="card border-0 shadow-sm mb-4" id="scoringApp"
     data-save-url="<?= e(app_url('actions/save-ball.php')) ?>"
     data-undo-url="<?= e(app_url('actions/undo-ball.php')) ?>"
     data-update-url="<?= e(app_url('actions/update-ball.php')) ?>"
     data-csrf="<?= e($csrf) ?>"
     data-match-id="<?= $matchId ?>"
     data-innings-id="<?= $inningsId ?>"
     data-striker-id="<?= (int)$strikerId ?>"
     data-non-striker-id="<?= (int)$nonStrikerId ?>"
     data-bowler-id="<?= (int)$bowlerId ?>"
     data-is-free-hit="<?= $isFreeHit ? '1' : '0' ?>">
  <div class="card-body">
    <h2 class="h6 fw-bold mb-3">Ball-by-Ball Scoring Pad</h2>

    <div class="row g-2 mb-2">
      <?php foreach ([0, 1, 2, 3, 4, 5, 6] as $runs): ?>
        <div class="col-3 col-sm">
          <button type="button"
                  class="btn score-btn w-100 <?= $runs === 4 ? 'score-four' : ($runs === 6 ? 'score-six' : ($runs === 0 ? 'score-dot' : 'score-run')) ?>"
                  data-normal-runs="<?= $runs ?>"
                  <?= !$canScore ? 'disabled' : '' ?>>
            <?= $runs ?>
          </button>
        </div>
      <?php endforeach; ?>
    </div>

    <div class="row g-2 mb-3">
      <div class="col-4 col-md-2"><button type="button" class="btn extra-btn extra-wide w-100" data-bs-toggle="modal" data-bs-target="#wideModal" <?= !$canScore ? 'disabled' : '' ?>>Wide</button></div>
      <div class="col-4 col-md-2"><button type="button" class="btn extra-btn extra-nb w-100" data-bs-toggle="modal" data-bs-target="#noBallModal" <?= !$canScore ? 'disabled' : '' ?>>No Ball</button></div>
      <div class="col-4 col-md-2"><button type="button" class="btn extra-btn extra-bye w-100" data-bs-toggle="modal" data-bs-target="#byeModal" <?= !$canScore ? 'disabled' : '' ?>>Bye</button></div>
      <div class="col-4 col-md-2"><button type="button" class="btn extra-btn extra-bye w-100" data-bs-toggle="modal" data-bs-target="#legByeModal" <?= !$canScore ? 'disabled' : '' ?>>Leg Bye</button></div>
      <div class="col-4 col-md-2"><button type="button" class="btn extra-btn extra-pen w-100" data-bs-toggle="modal" data-bs-target="#penaltyModal" <?= !$canScore ? 'disabled' : '' ?>>Penalty</button></div>
      <div class="col-4 col-md-2"><button type="button" class="btn btn-danger extra-btn w-100 fw-bold" data-bs-toggle="modal" data-bs-target="#wicketModal" <?= !$canScore ? 'disabled' : '' ?>>Wicket</button></div>
    </div>

    <div class="d-flex flex-wrap gap-2 pt-3 border-top">
      <button type="button" id="undoBallBtn" class="btn btn-sm btn-outline-secondary" <?= empty($deliveries) ? 'disabled' : '' ?>>Undo Last Ball</button>
      <?php if (!$isComplete): ?>
        <form method="post" action="<?= e(app_url('actions/match-action.php')) ?>" onsubmit="return confirm('End this innings now?');">
          <input type="hidden" name="csrf_token" value="<?= e($csrf) ?>">
          <input type="hidden" name="match_id" value="<?= $matchId ?>">
          <input type="hidden" name="innings_id" value="<?= $inningsId ?>">
          <input type="hidden" name="action" value="end_innings">
          <button type="submit" class="btn btn-sm btn-outline-warning text-dark">End Innings</button>
        </form>
      <?php endif; ?>
      <?php if ($canStartNextInnings): ?>
        <button type="button" class="btn btn-sm btn-pitch" data-bs-toggle="modal" data-bs-target="#nextInningsModal">Start Innings <?= count($allInnings) + 1 ?></button>
      <?php endif; ?>
      <?php if ($match['status'] !== 'completed'): ?>
        <form method="post" action="<?= e(app_url('actions/match-action.php')) ?>" onsubmit="return confirm('Mark match as completed?');">
          <input type="hidden" name="csrf_token" value="<?= e($csrf) ?>">
          <input type="hidden" name="match_id" value="<?= $matchId ?>">
          <input type="hidden" name="action" value="complete_match">
          <button type="submit" class="btn btn-sm btn-warning fw-semibold">Complete Match</button>
        </form>
      <?php endif; ?>
    </div>
  </div>
</div>

<!-- Recent Overs -->
<?php if (!empty($recentOvers)): ?>
  <h2 class="h6 fw-bold mb-2">Recent Overs (click any ball to edit)</h2>
  <div class="vstack gap-2 mb-3">
    <?php foreach ($recentOvers as $ov): ?>
      <div class="card border-0 shadow-sm">
        <div class="card-body py-2 px-3">
          <div class="d-flex flex-wrap justify-content-between align-items-center mb-2">
            <strong>Over <?= (int)$ov['over_number'] ?> <span class="text-muted fw-normal small">&middot; <?= e($ov['bowler_name']) ?></span></strong>
            <span class="small fw-bold tabular">
              <?= (int)$ov['runs'] ?> runs<?= $ov['wickets'] > 0 ? ', ' . (int)$ov['wickets'] . ' wkt' : '' ?> &middot; Total <?= e($ov['score_after']) ?>
            </span>
          </div>
          <div class="d-flex gap-1 flex-wrap">
            <?php foreach ($ov['deliveries'] as $d): ?>
              <?php
                $cls = 'ball-dot';
                if ((int)$d['is_wicket'] === 1) { $cls = 'ball-wicket'; }
                elseif (in_array($d['extra_type'], ['wide', 'no_ball'], true)) { $cls = 'ball-extra'; }
                elseif (in_array($d['extra_type'], ['bye', 'leg_bye', 'penalty'], true)) { $cls = 'ball-bye'; }
                elseif ($d['extra_type'] === 'none' && (int)$d['bat_runs'] === 6) { $cls = 'ball-six'; }
                elseif ($d['extra_type'] === 'none' && (int)$d['bat_runs'] === 4) { $cls = 'ball-four'; }
                elseif ((int)$d['total_runs'] > 0) { $cls = 'ball-run'; }
              ?>
              <button type="button" class="ball-chip <?= $cls ?> border-0"
                      data-edit-id="<?= (int)$d['id'] ?>"
                      data-edit-type="<?= e($d['extra_type']) ?>"
                      data-edit-bat="<?= (int)$d['bat_runs'] ?>"
                      data-edit-extra="<?= (int)$d['extra_runs'] ?>"
                      data-edit-label="<?= e($d['display_label']) ?>">
                <?= e($d['display_label']) ?>
              </button>
            <?php endforeach; ?>
          </div>
        </div>
      </div>
    <?php endforeach; ?>
  </div>
<?php endif; ?>

<!-- WIDE MODAL -->
<div class="modal fade" id="wideModal" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><div class="modal-content">
  <div class="modal-header"><h5 class="modal-title fw-bold">Wide Delivery</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
  <div class="modal-body">
    <p class="small text-muted">Does not count as a legal ball. Free hit carries forward.</p>
    <div class="row g-2 mb-3">
      <div class="col-6"><button type="button" class="btn btn-outline-primary w-100 py-2" data-extra-send="wide" data-extra-runs="0">Wide (1)</button></div>
      <div class="col-6"><button type="button" class="btn btn-outline-primary w-100 py-2" data-extra-send="wide" data-extra-runs="1">Wide + 1 (2)</button></div>
      <div class="col-6"><button type="button" class="btn btn-outline-primary w-100 py-2" data-extra-send="wide" data-extra-runs="2">Wide + 2 (3)</button></div>
      <div class="col-6"><button type="button" class="btn btn-warning w-100 py-2 fw-bold" data-extra-send="wide" data-extra-runs="4" data-boundary="1">Wide + 4 (5)</button></div>
    </div>
    <div class="input-group">
      <input type="number" id="wideCustomRuns" class="form-control" min="0" max="10" value="3">
      <button type="button" class="btn btn-pitch" id="wideCustomBtn">Wide + Custom</button>
    </div>
  </div>
</div></div></div>

<!-- NO BALL MODAL -->
<div class="modal fade" id="noBallModal" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><div class="modal-content">
  <div class="modal-header"><h5 class="modal-title fw-bold">No Ball</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
  <div class="modal-body">
    <p class="small text-muted">Adds 1 penalty run. Does not count as a legal ball. Awards Free Hit next ball.</p>
    <div class="row g-2 mb-3">
      <div class="col-4"><button type="button" class="btn btn-outline-secondary w-100" data-nb-bat="0" data-nb-extra="0" data-nb-sub="none">NB (1)</button></div>
      <div class="col-4"><button type="button" class="btn btn-outline-secondary w-100" data-nb-bat="1" data-nb-extra="0" data-nb-sub="bat">NB + 1</button></div>
      <div class="col-4"><button type="button" class="btn btn-outline-secondary w-100" data-nb-bat="2" data-nb-extra="0" data-nb-sub="bat">NB + 2</button></div>
      <div class="col-4"><button type="button" class="btn btn-outline-secondary w-100" data-nb-bat="3" data-nb-extra="0" data-nb-sub="bat">NB + 3</button></div>
      <div class="col-4"><button type="button" class="btn btn-primary w-100 fw-bold" data-nb-bat="4" data-nb-extra="0" data-nb-sub="bat">NB + 4</button></div>
      <div class="col-4"><button type="button" class="btn btn-warning w-100 fw-bold" data-nb-bat="6" data-nb-extra="0" data-nb-sub="bat">NB + 6</button></div>
    </div>
    <label class="form-label small fw-bold">No Ball + Additional Runs (Byes / Leg Byes / Other)</label>
    <div class="row g-2">
      <div class="col-6">
        <select id="nbSubType" class="form-select form-select-sm">
          <option value="bat">Bat Runs</option>
          <option value="bye">Byes off NB</option>
          <option value="leg_bye">Leg Byes off NB</option>
          <option value="none">Additional NB Extra</option>
        </select>
      </div>
      <div class="col-3"><input type="number" id="nbCustomRuns" class="form-control form-control-sm" min="0" max="10" value="1"></div>
      <div class="col-3"><button type="button" class="btn btn-pitch btn-sm w-100" id="nbCustomBtn">Save</button></div>
    </div>
  </div>
</div></div></div>

<!-- BYE / LEG BYE / PENALTY MODALS -->
<?php foreach (['bye' => ['byeModal', 'Bye', [1, 2, 3, 4]], 'leg_bye' => ['legByeModal', 'Leg Bye', [1, 2, 3, 4]], 'penalty' => ['penaltyModal', 'Penalty Runs', [5]]] as $typeKey => [$mId, $title, $presets]): ?>
<div class="modal fade" id="<?= $mId ?>" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><div class="modal-content">
  <div class="modal-header"><h5 class="modal-title fw-bold"><?= $title ?></h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
  <div class="modal-body">
    <div class="row g-2 mb-3">
      <?php foreach ($presets as $r): ?>
        <div class="col-6"><button type="button" class="btn btn-outline-success w-100 py-2" data-extra-send="<?= $typeKey ?>" data-extra-runs="<?= $r ?>"><?= $title ?> <?= $r ?></button></div>
      <?php endforeach; ?>
    </div>
    <div class="input-group">
      <input type="number" class="form-control custom-extra-input" data-type="<?= $typeKey ?>" min="1" max="20" value="<?= $presets[0] ?>">
      <button type="button" class="btn btn-pitch custom-extra-btn" data-type="<?= $typeKey ?>">Record</button>
    </div>
  </div>
</div></div></div>
<?php endforeach; ?>

<!-- WICKET MODAL -->
<div class="modal fade" id="wicketModal" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><div class="modal-content">
  <form id="wicketForm">
    <div class="modal-header bg-danger text-white">
      <h5 class="modal-title fw-bold">Record Wicket</h5>
      <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
    </div>
    <div class="modal-body">
      <?php if ($isFreeHit): ?>
        <div class="alert alert-warning py-2 small fw-semibold">FREE HIT active: Only Run Out, Obstructing the Field, or Hit the Ball Twice are permitted.</div>
      <?php endif; ?>
      <div class="mb-2">
        <label class="form-label small fw-bold">Delivery Type</label>
        <select name="extra_type" id="wicketExtraType" class="form-select form-select-sm">
          <option value="none">Normal Legal Ball</option>
          <option value="wide">Wide (Stumped / Run Out / Hit Wkt)</option>
          <option value="no_ball">No Ball (Run Out only)</option>
          <option value="bye">Bye</option>
          <option value="leg_bye">Leg Bye</option>
        </select>
      </div>
      <div class="mb-2">
        <label class="form-label small fw-bold">Dismissal Type</label>
        <select name="wicket_type" id="wicketTypeSelect" class="form-select form-select-sm">
          <?php foreach ($dismissalOptions as $key => $meta): ?>
            <?php $allowed = !$isFreeHit || $meta['free_hit']; ?>
            <option value="<?= e($key) ?>" <?= !$allowed ? 'disabled' : '' ?> <?= ($isFreeHit && $key === 'run_out') || (!$isFreeHit && $key === 'bowled') ? 'selected' : '' ?>>
              <?= e($meta['label']) ?><?= !$allowed ? ' (Not allowed on Free Hit)' : '' ?>
            </option>
          <?php endforeach; ?>
        </select>
      </div>
      <div class="row g-2 mb-2">
        <div class="col-6">
          <label class="form-label small fw-bold">Batter Out</label>
          <select name="dismissed_batter_id" class="form-select form-select-sm">
            <?php if ($striker): ?><option value="<?= (int)$striker['player_id'] ?>"><?= e($striker['name']) ?> (Striker)</option><?php endif; ?>
            <?php if ($nonStriker): ?><option value="<?= (int)$nonStriker['player_id'] ?>"><?= e($nonStriker['name']) ?> (Non-striker)</option><?php endif; ?>
          </select>
        </div>
        <div class="col-6">
          <label class="form-label small fw-bold">Fielder / Keeper</label>
          <select name="fielder_id" class="form-select form-select-sm">
            <option value="">None / Self</option>
            <?php foreach ($bowlingPlayers as $pl): ?>
              <option value="<?= (int)$pl['id'] ?>"><?= e($pl['name']) ?></option>
            <?php endforeach; ?>
          </select>
        </div>
      </div>
      <div class="row g-2 mb-2">
        <div class="col-6">
          <label class="form-label small fw-bold">Runs Completed</label>
          <input type="number" name="runs_on_ball" class="form-control form-control-sm" min="0" max="6" value="0">
        </div>
        <div class="col-6 d-flex align-items-end">
          <div class="form-check">
            <input type="checkbox" class="form-check-input" name="batters_crossed" id="battersCrossed" value="1">
            <label class="form-check-label small" for="battersCrossed">Batters crossed</label>
          </div>
        </div>
      </div>
      <div class="mb-0">
        <label class="form-label small fw-bold">Incoming Batter</label>
        <select name="new_batter_id" class="form-select form-select-sm">
          <option value="">Select later / All out</option>
          <?php foreach ($availableBatters as $ab): ?>
            <option value="<?= (int)$ab['player_id'] ?>"><?= e($ab['name']) ?></option>
          <?php endforeach; ?>
        </select>
      </div>
    </div>
    <div class="modal-footer">
      <button type="button" class="btn btn-outline-secondary btn-sm" data-bs-dismiss="modal">Cancel</button>
      <button type="submit" class="btn btn-danger btn-sm fw-bold">Confirm Wicket</button>
    </div>
  </form>
</div></div></div>

<!-- EDIT DELIVERY MODAL -->
<div class="modal fade" id="editDeliveryModal" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><div class="modal-content">
  <form id="editDeliveryForm">
    <div class="modal-header"><h5 class="modal-title fw-bold">Edit Delivery <span id="editDeliveryBadge" class="text-muted"></span></h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
    <div class="modal-body">
      <input type="hidden" name="delivery_id" id="editDeliveryId">
      <div class="mb-3">
        <label class="form-label small fw-bold">Delivery Type</label>
        <select name="extra_type" id="editExtraType" class="form-select">
          <option value="none">Normal Runs</option>
          <option value="wide">Wide</option>
          <option value="no_ball">No Ball</option>
          <option value="bye">Bye</option>
          <option value="leg_bye">Leg Bye</option>
          <option value="penalty">Penalty Runs</option>
        </select>
      </div>
      <div class="row g-2">
        <div class="col-6">
          <label class="form-label small fw-bold">Bat Runs</label>
          <input type="number" name="bat_runs" id="editBatRuns" class="form-control" min="0" max="10" value="0">
        </div>
        <div class="col-6">
          <label class="form-label small fw-bold">Extra Runs</label>
          <input type="number" name="extra_runs" id="editExtraRuns" class="form-control" min="0" max="15" value="0">
        </div>
      </div>
    </div>
    <div class="modal-footer">
      <button type="button" class="btn btn-outline-secondary btn-sm" data-bs-dismiss="modal">Cancel</button>
      <button type="submit" class="btn btn-pitch btn-sm fw-bold">Save &amp; Recalculate</button>
    </div>
  </form>
</div></div></div>

<!-- PLAYER SELECT MODALS -->
<?php foreach ([
    ['bowlerModal', 'Change Bowler', 'change_bowler', 'bowler_id', $bowlingPlayers, $bowlerId],
    ['strikerModal', 'Select Striker', 'change_striker', 'striker_id', $battingPlayersAll, $strikerId],
    ['nonStrikerModal', 'Select Non-Striker', 'change_non_striker', 'non_striker_id', $battingPlayersAll, $nonStrikerId],
] as [$mId, $title, $act, $field, $list, $current]): ?>
<div class="modal fade" id="<?= $mId ?>" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><div class="modal-content">
  <form method="post" action="<?= e(app_url('actions/match-action.php')) ?>">
    <input type="hidden" name="csrf_token" value="<?= e($csrf) ?>">
    <input type="hidden" name="match_id" value="<?= $matchId ?>">
    <input type="hidden" name="innings_id" value="<?= $inningsId ?>">
    <input type="hidden" name="action" value="<?= $act ?>">
    <div class="modal-header"><h5 class="modal-title fw-bold"><?= $title ?></h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
    <div class="modal-body">
      <select name="<?= $field ?>" class="form-select">
        <?php foreach ($list as $pl): ?>
          <option value="<?= (int)$pl['id'] ?>" <?= (int)$pl['id'] === (int)$current ? 'selected' : '' ?>>
            <?= e($pl['name']) ?><?= ($mId === 'bowlerModal' && (int)$pl['id'] === (int)$inn['last_completed_bowler_id']) ? ' (Bowled last over)' : '' ?>
          </option>
        <?php endforeach; ?>
      </select>
    </div>
    <div class="modal-footer">
      <button type="submit" class="btn btn-pitch fw-bold">Confirm</button>
    </div>
  </form>
</div></div></div>
<?php endforeach; ?>

<!-- START NEXT INNINGS MODAL -->
<?php if ($canStartNextInnings): ?>
<div class="modal fade" id="nextInningsModal" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><div class="modal-content">
  <form method="post" action="<?= e(app_url('actions/match-action.php')) ?>">
    <input type="hidden" name="csrf_token" value="<?= e($csrf) ?>">
    <input type="hidden" name="match_id" value="<?= $matchId ?>">
    <input type="hidden" name="action" value="start_next_innings">
    <input type="hidden" name="batting_team_id" value="<?= (int)$nextBatTeam['id'] ?>">
    <input type="hidden" name="bowling_team_id" value="<?= (int)$nextBowlTeam['id'] ?>">
    <div class="modal-header"><h5 class="modal-title fw-bold">Start Innings <?= count($allInnings) + 1 ?> (<?= e($nextBatTeam['name']) ?>)</h5><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
    <div class="modal-body vstack gap-2">
      <div>
        <label class="form-label small fw-bold">Opening Striker</label>
        <select name="opening_striker_id" class="form-select">
          <?php foreach ($nextBatPlayers as $i => $pl): ?><option value="<?= (int)$pl['id'] ?>" <?= $i === 0 ? 'selected' : '' ?>><?= e($pl['name']) ?></option><?php endforeach; ?>
        </select>
      </div>
      <div>
        <label class="form-label small fw-bold">Opening Non-Striker</label>
        <select name="opening_non_striker_id" class="form-select">
          <?php foreach ($nextBatPlayers as $i => $pl): ?><option value="<?= (int)$pl['id'] ?>" <?= $i === 1 ? 'selected' : '' ?>><?= e($pl['name']) ?></option><?php endforeach; ?>
        </select>
      </div>
      <div>
        <label class="form-label small fw-bold">Opening Bowler</label>
        <select name="opening_bowler_id" class="form-select">
          <?php foreach ($nextBowlPlayers as $i => $pl): ?><option value="<?= (int)$pl['id'] ?>" <?= $i === 0 ? 'selected' : '' ?>><?= e($pl['name']) ?></option><?php endforeach; ?>
        </select>
      </div>
    </div>
    <div class="modal-footer">
      <button type="submit" class="btn btn-pitch fw-bold">Start Innings <?= count($allInnings) + 1 ?></button>
    </div>
  </form>
</div></div></div>
<?php endif; ?>

<script src="<?= e(app_url('assets/js/scoring.js')) ?>"></script>
<?php require __DIR__ . '/../includes/footer.php'; ?>
