<?php
declare(strict_types=1);

require_once __DIR__ . '/includes/auth.php';
if (is_logged_in()) {
    redirect_to('dashboard.php');
}

$pageTitle = 'PitchCalc — Cricket Score Calculator';
require __DIR__ . '/includes/header.php';
?>
<div class="pitch-hero rounded-4 p-4 p-md-5 text-white shadow mb-4">
  <div class="row align-items-center g-4">
    <div class="col-lg-8">
      <div class="text-uppercase fw-bold small text-success-subtle mb-2">MCC Laws of Cricket</div>
      <h1 class="display-5 fw-bold mb-3">Cricket Score Calculator</h1>
      <p class="lead text-white-75 mb-4">
        Lightweight, accurate ball-by-ball and over-by-over cricket scoring.
        Tracks wides, no-balls, free hits, wickets, strike rotation, automatic scorecards,
        and match history — powered by PHP &amp; MySQL.
      </p>
      <div class="d-flex flex-wrap gap-2">
        <a href="<?= e(app_url('register.php')) ?>" class="btn btn-warning btn-lg fw-bold px-4">Create Free Account</a>
        <a href="<?= e(app_url('login.php')) ?>" class="btn btn-outline-light btn-lg px-4">Sign In</a>
      </div>
    </div>
    <div class="col-lg-4">
      <div class="bg-white bg-opacity-10 border border-white border-opacity-25 rounded-4 p-3">
        <div class="small text-uppercase fw-bold text-warning mb-2">Live Example</div>
        <div class="display-6 fw-bold tabular mb-1">142/4 <span class="fs-5 text-success-subtle">(15.3)</span></div>
        <div class="small text-white-50 mb-3">CRR 9.16 &middot; Target 180 &middot; RRR 8.44</div>
        <div class="d-flex gap-1 flex-wrap">
          <span class="ball-chip ball-run">1</span>
          <span class="ball-chip ball-four">4</span>
          <span class="ball-chip ball-extra">WD</span>
          <span class="ball-chip ball-six">6</span>
          <span class="ball-chip ball-wicket">W</span>
          <span class="ball-chip ball-dot">0</span>
        </div>
      </div>
    </div>
  </div>
</div>

<div class="row g-3">
  <div class="col-md-4">
    <div class="card h-100 border-0 shadow-sm">
      <div class="card-body">
        <h2 class="h5 fw-bold">MCC Rules Engine</h2>
        <p class="text-muted small mb-0">
          Wides and no-balls never count as legal balls. Free hits carry forward automatically and enforce wicket restrictions.
        </p>
      </div>
    </div>
  </div>
  <div class="col-md-4">
    <div class="card h-100 border-0 shadow-sm">
      <div class="card-body">
        <h2 class="h5 fw-bold">Auto Scorecards</h2>
        <p class="text-muted small mb-0">
          Batting, bowling, extras, fall of wickets, and over-by-over summaries recalculate inside MySQL transactions after every ball, undo, or edit.
        </p>
      </div>
    </div>
  </div>
  <div class="col-md-4">
    <div class="card h-100 border-0 shadow-sm">
      <div class="card-body">
        <h2 class="h5 fw-bold">Private Match History</h2>
        <p class="text-muted small mb-0">
          Individual accounts keep your ongoing and completed matches private and accessible from any browser over HTTPS.
        </p>
      </div>
    </div>
  </div>
</div>
<?php require __DIR__ . '/includes/footer.php'; ?>
