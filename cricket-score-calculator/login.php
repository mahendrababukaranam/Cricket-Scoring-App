<?php
declare(strict_types=1);

require_once __DIR__ . '/includes/auth.php';
if (is_logged_in()) {
    redirect_to('dashboard.php');
}

$error = '';
$email = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!verify_csrf($_POST['csrf_token'] ?? null)) {
        $error = 'Security token expired. Please try again.';
    } else {
        $email = strtolower(trim((string)($_POST['email'] ?? '')));
        $password = (string)($_POST['password'] ?? '');

        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $password === '') {
            $error = 'Please enter your email and password.';
        } else {
            $stmt = db()->prepare('SELECT id, name, email, password_hash FROM users WHERE email = ? LIMIT 1');
            $stmt->execute([$email]);
            $user = $stmt->fetch();

            if (!$user || !password_verify($password, (string)$user['password_hash'])) {
                $error = 'Invalid email or password.';
            } else {
                login_user_session($user);
                flash_set('success', 'Welcome back, ' . $user['name'] . '!');
                redirect_to('dashboard.php');
            }
        }
    }
}

$pageTitle = 'Login — PitchCalc';
require __DIR__ . '/includes/header.php';
?>
<div class="row justify-content-center">
  <div class="col-md-6 col-lg-5">
    <div class="card border-0 shadow-sm">
      <div class="card-body p-4">
        <h1 class="h4 fw-bold text-center mb-1">Sign In</h1>
        <p class="text-muted text-center small mb-4">Access your saved matches and scorecards.</p>

        <?php if ($error !== ''): ?>
          <div class="alert alert-danger py-2 small"><?= e($error) ?></div>
        <?php endif; ?>

        <form method="post" novalidate>
          <input type="hidden" name="csrf_token" value="<?= e(csrf_token()) ?>">
          <div class="mb-3">
            <label for="email" class="form-label fw-semibold">Email Address</label>
            <input type="email" class="form-control" id="email" name="email" value="<?= e($email) ?>" required>
          </div>
          <div class="mb-3">
            <label for="password" class="form-label fw-semibold">Password</label>
            <input type="password" class="form-control" id="password" name="password" required>
          </div>
          <button type="submit" class="btn btn-pitch w-100 fw-bold py-2">Sign In</button>
        </form>

        <div class="alert alert-light border small text-muted mt-3 mb-2">
          <strong>Note:</strong> Change your password anytime from your Profile once logged in.
          Automated reset emails are not enabled on InfinityFree free hosting because PHP <code>mail()</code> is unsupported.
        </div>

        <p class="text-center text-muted small mb-0">
          Need an account? <a href="<?= e(app_url('register.php')) ?>" class="fw-semibold text-success">Register</a>
        </p>
      </div>
    </div>
  </div>
</div>
<?php require __DIR__ . '/includes/footer.php'; ?>
