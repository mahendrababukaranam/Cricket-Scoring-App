<?php
declare(strict_types=1);

require_once __DIR__ . '/auth.php';
$user = current_user();
$flash = flash_get();
$pageTitle = $pageTitle ?? 'PitchCalc — Cricket Score Calculator';
$activeNav = $activeNav ?? '';
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title><?= e($pageTitle) ?></title>
  <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
  <link href="<?= e(app_url('assets/css/style.css')) ?>" rel="stylesheet">
</head>
<body>
<nav class="navbar navbar-expand-md navbar-dark pitch-navbar sticky-top shadow-sm">
  <div class="container">
    <a class="navbar-brand fw-bold d-flex align-items-center gap-2" href="<?= e(app_url($user ? 'dashboard.php' : 'index.php')) ?>">
      <span class="brand-badge">PC</span>
      <span>PitchCalc</span>
    </a>
    <button class="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#mainNav" aria-label="Toggle navigation">
      <span class="navbar-toggler-icon"></span>
    </button>
    <div class="collapse navbar-collapse" id="mainNav">
      <?php if ($user): ?>
        <ul class="navbar-nav me-auto mb-2 mb-md-0">
          <li class="nav-item">
            <a class="nav-link <?= $activeNav === 'dashboard' ? 'active fw-semibold' : '' ?>" href="<?= e(app_url('dashboard.php')) ?>">Dashboard</a>
          </li>
          <li class="nav-item">
            <a class="nav-link <?= $activeNav === 'create' ? 'active fw-semibold' : '' ?>" href="<?= e(app_url('matches/create.php')) ?>">New Match</a>
          </li>
          <li class="nav-item">
            <a class="nav-link <?= $activeNav === 'history' ? 'active fw-semibold' : '' ?>" href="<?= e(app_url('matches/history.php')) ?>">History</a>
          </li>
          <li class="nav-item">
            <a class="nav-link <?= $activeNav === 'profile' ? 'active fw-semibold' : '' ?>" href="<?= e(app_url('profile.php')) ?>">Profile</a>
          </li>
        </ul>
        <div class="d-flex align-items-center gap-2">
          <span class="text-white-50 small d-none d-lg-inline"><?= e($user['name']) ?></span>
          <a href="<?= e(app_url('logout.php')) ?>" class="btn btn-sm btn-outline-light">Logout</a>
        </div>
      <?php else: ?>
        <div class="ms-auto d-flex gap-2">
          <a href="<?= e(app_url('login.php')) ?>" class="btn btn-sm btn-outline-light">Login</a>
          <a href="<?= e(app_url('register.php')) ?>" class="btn btn-sm btn-warning fw-semibold">Register</a>
        </div>
      <?php endif; ?>
    </div>
  </div>
</nav>

<main class="container py-4">
  <?php if ($flash): ?>
    <div class="alert alert-<?= e($flash['type']) ?> alert-dismissible fade show" role="alert">
      <?= e($flash['message']) ?>
      <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
    </div>
  <?php endif; ?>
