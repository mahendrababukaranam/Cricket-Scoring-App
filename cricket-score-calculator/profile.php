<?php
declare(strict_types=1);

require_once __DIR__ . '/includes/auth.php';
$user = require_auth();

$error = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!verify_csrf($_POST['csrf_token'] ?? null)) {
        $error = 'Security token expired. Please try again.';
    } else {
        $action = (string)($_POST['action'] ?? 'profile');
        $pdo = db();

        if ($action === 'profile') {
            $name = trim((string)($_POST['name'] ?? ''));
            $format = (string)($_POST['preferred_format'] ?? 'T20');
            if ($name === '' || mb_strlen($name) < 2) {
                $error = 'Name must be at least 2 characters.';
            } elseif (!in_array($format, ['T10', 'T20', 'ODI', 'TEST', 'CUSTOM'], true)) {
                $error = 'Invalid preferred format.';
            } else {
                $pdo->prepare('UPDATE users SET name=?, preferred_format=? WHERE id=?')
                    ->execute([$name, $format, (int)$user['id']]);
                $_SESSION['user_name'] = $name;
                flash_set('success', 'Profile updated.');
                redirect_to('profile.php');
            }
        } elseif ($action === 'password') {
            $currentPw = (string)($_POST['current_password'] ?? '');
            $newPw = (string)($_POST['new_password'] ?? '');
            $confirmPw = (string)($_POST['confirm_password'] ?? '');

            $stmt = $pdo->prepare('SELECT password_hash FROM users WHERE id = ? LIMIT 1');
            $stmt->execute([(int)$user['id']]);
            $row = $stmt->fetch();

            if (!$row || !password_verify($currentPw, (string)$row['password_hash'])) {
                $error = 'Current password is incorrect.';
            } elseif (strlen($newPw) < 6) {
                $error = 'New password must be at least 6 characters.';
            } elseif ($newPw !== $confirmPw) {
                $error = 'New passwords do not match.';
            } else {
                $pdo->prepare('UPDATE users SET password_hash=? WHERE id=?')
                    ->execute([password_hash($newPw, PASSWORD_DEFAULT), (int)$user['id']]);
                flash_set('success', 'Password changed successfully.');
                redirect_to('profile.php');
            }
        }
    }
}

$pageTitle = 'Profile — PitchCalc';
$activeNav = 'profile';
require __DIR__ . '/includes/header.php';
?>
<div class="row justify-content-center g-4">
  <div class="col-lg-7">
    <h1 class="h4 fw-bold mb-3">Account &amp; Profile</h1>
    <?php if ($error !== ''): ?>
      <div class="alert alert-danger py-2 small"><?= e($error) ?></div>
    <?php endif; ?>

    <div class="card border-0 shadow-sm mb-4">
      <div class="card-body p-4">
        <h2 class="h6 fw-bold mb-3">Profile Details</h2>
        <form method="post">
          <input type="hidden" name="csrf_token" value="<?= e(csrf_token()) ?>">
          <input type="hidden" name="action" value="profile">
          <div class="mb-3">
            <label class="form-label fw-semibold">Email</label>
            <input type="email" class="form-control" value="<?= e($user['email']) ?>" disabled>
          </div>
          <div class="mb-3">
            <label class="form-label fw-semibold">Display Name</label>
            <input type="text" name="name" class="form-control" value="<?= e($user['name']) ?>" required>
          </div>
          <div class="mb-3">
            <label class="form-label fw-semibold">Preferred Format</label>
            <select name="preferred_format" class="form-select">
              <?php foreach (['T10', 'T20', 'ODI', 'TEST', 'CUSTOM'] as $fmt): ?>
                <option value="<?= $fmt ?>" <?= $user['preferred_format'] === $fmt ? 'selected' : '' ?>><?= $fmt ?></option>
              <?php endforeach; ?>
            </select>
          </div>
          <button type="submit" class="btn btn-pitch fw-semibold">Save Changes</button>
        </form>
      </div>
    </div>

    <div class="card border-0 shadow-sm">
      <div class="card-body p-4">
        <h2 class="h6 fw-bold mb-3">Change Password</h2>
        <form method="post">
          <input type="hidden" name="csrf_token" value="<?= e(csrf_token()) ?>">
          <input type="hidden" name="action" value="password">
          <div class="mb-3">
            <label class="form-label fw-semibold">Current Password</label>
            <input type="password" name="current_password" class="form-control" required>
          </div>
          <div class="mb-3">
            <label class="form-label fw-semibold">New Password (6+ characters)</label>
            <input type="password" name="new_password" class="form-control" minlength="6" required>
          </div>
          <div class="mb-3">
            <label class="form-label fw-semibold">Confirm New Password</label>
            <input type="password" name="confirm_password" class="form-control" minlength="6" required>
          </div>
          <button type="submit" class="btn btn-outline-success fw-semibold">Update Password</button>
        </form>
      </div>
    </div>
  </div>
</div>
<?php require __DIR__ . '/includes/footer.php'; ?>
