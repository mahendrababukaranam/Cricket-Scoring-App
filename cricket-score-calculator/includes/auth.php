<?php
declare(strict_types=1);

require_once __DIR__ . '/database.php';

function current_user(): ?array
{
    start_secure_session();
    if (empty($_SESSION['user_id'])) {
        return null;
    }
    static $cached = null;
    if ($cached !== null && (int)$cached['id'] === (int)$_SESSION['user_id']) {
        return $cached;
    }
    $stmt = db()->prepare('SELECT id, name, email, preferred_format, created_at FROM users WHERE id = ? LIMIT 1');
    $stmt->execute([(int)$_SESSION['user_id']]);
    $user = $stmt->fetch();
    if (!$user) {
        $_SESSION = [];
        return null;
    }
    $cached = $user;
    return $user;
}

function is_logged_in(): bool
{
    return current_user() !== null;
}

function require_auth(): array
{
    $user = current_user();
    if ($user === null) {
        if (wants_json()) {
            json_response(['ok' => false, 'error' => 'Please sign in to continue.'], 401);
        }
        flash_set('warning', 'Please sign in to access your matches.');
        redirect_to('login.php');
    }
    return $user;
}

function login_user_session(array $user): void
{
    start_secure_session();
    session_regenerate_id(true);
    $_SESSION['user_id'] = (int)$user['id'];
    $_SESSION['user_name'] = $user['name'];
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
}

function logout_user_session(): void
{
    start_secure_session();
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(
            session_name(),
            '',
            time() - 42000,
            $params['path'],
            $params['domain'],
            (bool)$params['secure'],
            (bool)$params['httponly']
        );
    }
    session_destroy();
}

/**
 * Ensures the logged-in user owns the specified match.
 */
function require_owned_match(int $matchId, int $userId): array
{
    $stmt = db()->prepare('SELECT * FROM matches WHERE id = ? AND user_id = ? LIMIT 1');
    $stmt->execute([$matchId, $userId]);
    $match = $stmt->fetch();
    if (!$match) {
        if (wants_json()) {
            json_response(['ok' => false, 'error' => 'Match not found or access denied.'], 404);
        }
        flash_set('danger', 'Match not found.');
        redirect_to('dashboard.php');
    }
    return $match;
}
