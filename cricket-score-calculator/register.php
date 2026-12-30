<?php
declare(strict_types=1);

require_once __DIR__ . '/includes/auth.php';
if (is_logged_in()) {
    redirect_to('dashboard.php');
}

$error = '';
$name = '';
$email = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!verify_csrf($_POST['csrf_token'] ?? null)) {
        $error = 'Security token expired. Please try again.';
    } else {
        $name = trim((string)($_POST['name'] ?? ''));
        $email = strtolower(trim((string)($_POST['email'] ?? '')));
        $password = (string)($_POST['password'] ?? '');
        $confirm = (string)($_POST['password_confirm'] ?? '');

        if ($name === '' || mb_strlen($name) < 2) {
            $error = 'Please enter your full name.';
        } elseif (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $error = 'Please enter a valid email address.';
        } elseif (strlen($password) < 6) {
            $error = 'Password must be at least 6 characters long.';
        } elseif ($password !== $confirm) {
            $error = 'Passwords do not match.';
        } else {
            $pdo = db();
            $check = $pdo->prepare('SELECT id FROM users WHERE email = ? LIMIT 1');
            $check->execute([$email]);
            if ($check->fetch()) {
                $error = 'An account with this email already exists.';
            } else {
                $hash = password_hash($password, PASSWORD_DEFAULT);
                $stmt = $pdo->prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)');
                $stmt->execute([$name, $email, $hash]);
                $newId = (int)$pdo->lastInsertId();
                login_user_session(['id' => $newId, 'name' => $name, 'email' => $email]);
                flash_set('success', 'Account created! Welcome to PitchCalc, ' . $name . '.');
                redirect_to('dashboard.php');
            }
        }
    }
}

$pageTitle = 'Register — PitchCalc';
require __DIR__ . '/includes/header.php';
?>
<div class="row justify-content-center">
  <div class="col-md-6 col-lg-5">
    <div class="card border-0 shadow-sm">
      <div class="card-body p-4">
        <h1 class="h4 fw-bold text-center mb-1">Create Account</h1>
        <p class="text-muted text-center small mb-4">Register to score, save, and review your cricket matches.</p>

        <?php if ($error !== ''): ?>
          <div class="alert alert-danger py-2 small"><?= e($error) ?></div>
        <?php endif; ?>

        <form method="post" novalidate>
          <input type="hidden" name="csrf_token" value="<?= e(csrf_token()) ?>">
          <div class="mb-3">
            <label for="name" class="form-label fw-semibold">Full Name</label>
            <input type="text" class="form-control" id="name" name="name" value="<?= e($name) ?>" required>
          </div>
          <div class="mb-3">
            <label for="email" class="form-label fw-semibold">Email Address</label>
            <input type="email" class="form-control" id="email" name="email" value="<?= e($email) ?>" required>
          </div>
          <div class="mb-3">
            <label for="password" class="form-label fw-semibold">Password</label>
            <input type="password" class="form-control" id="password" name="password" minlength="6" required>
            <div class="form-text">Minimum 6 characters. Stored securely with <code>password_hash()</code>.</div>
          </div>
          <div class="mb-3">
            <label for="password_confirm" class="form-label fw-semibold">Confirm Password</label>
            <input type="password" class="form-control" id="password_confirm" name="password_confirm" minlength="6" required>
          </div>
          <button type="submit" class="btn btn-pitch w-100 fw-bold py-2">Create Account</button>
        </form>

        <p class="text-center text-muted small mt-3 mb-0">
          Already registered? <a href="<?= e(app_url('login.php')) ?>" class="fw-semibold text-success">Sign in</a>
        </p>
      </div>
    </div>
  </div>
</div>
<?php require __DIR__ . '/includes/footer.php'; ?>
