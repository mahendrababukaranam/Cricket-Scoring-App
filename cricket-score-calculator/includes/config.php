<?php
declare(strict_types=1);

/**
 * PitchCalc - Application & Database Configuration
 *
 * On InfinityFree, copy these values from your InfinityFree Control Panel:
 *   Control Panel -> MySQL Databases
 *   - DB_HOST: e.g. sql123.infinityfree.com
 *   - DB_NAME: e.g. if0_12345678_cricket
 *   - DB_USER: e.g. if0_12345678
 *   - DB_PASS: Your vPanel / MySQL Account Password
 */

define('APP_NAME', 'PitchCalc');

// InfinityFree MySQL settings (edit these after uploading to htdocs)
define('DB_HOST', 'sqlXXX.infinityfree.com');
define('DB_PORT', '3306');
define('DB_NAME', 'if0_XXXXXXXX_cricket');
define('DB_USER', 'if0_XXXXXXXX');
define('DB_PASS', 'YOUR_MYSQL_PASSWORD_HERE');
define('DB_CHARSET', 'utf8mb4');

// Turn off display_errors in production on InfinityFree
define('APP_DEBUG', false);

if (APP_DEBUG) {
    ini_set('display_errors', '1');
    error_reporting(E_ALL);
} else {
    ini_set('display_errors', '0');
    error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);
}

/**
 * Computes base URL path so links work whether uploaded directly to htdocs/
 * or into a subfolder like htdocs/cricket-score-calculator/.
 */
function app_base_path(): string
{
    static $base = null;
    if ($base !== null) {
        return $base;
    }
    $scriptDir = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/'));
    // Strip known subdirectories so app_url() always points to project root
    $scriptDir = preg_replace('#/(matches|actions|includes)$#', '', $scriptDir) ?? $scriptDir;
    $base = rtrim($scriptDir, '/');
    return $base;
}

function app_url(string $path = ''): string
{
    $clean = ltrim($path, '/');
    $base = app_base_path();
    if ($clean === '') {
        return $base === '' ? '/' : $base . '/';
    }
    return ($base === '' ? '' : $base) . '/' . $clean;
}

function e(?string $value): string
{
    return htmlspecialchars((string)$value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function redirect_to(string $path): never
{
    header('Location: ' . app_url($path));
    exit;
}

function start_secure_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');

    session_set_cookie_params([
        'lifetime' => 60 * 60 * 24 * 7, // 7 days
        'path' => '/',
        'secure' => $isHttps,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

function csrf_token(): string
{
    start_secure_session();
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

function verify_csrf(?string $token): bool
{
    start_secure_session();
    $sessionToken = $_SESSION['csrf_token'] ?? '';
    return is_string($token) && $sessionToken !== '' && hash_equals($sessionToken, $token);
}

function flash_set(string $type, string $message): void
{
    start_secure_session();
    $_SESSION['flash'] = ['type' => $type, 'message' => $message];
}

function flash_get(): ?array
{
    start_secure_session();
    if (empty($_SESSION['flash'])) {
        return null;
    }
    $f = $_SESSION['flash'];
    unset($_SESSION['flash']);
    return $f;
}

function format_overs_php(int $legalBalls): string
{
    return intdiv($legalBalls, 6) . '.' . ($legalBalls % 6);
}

function json_response(array $payload, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($payload);
    exit;
}

function wants_json(): bool
{
    $accept = $_SERVER['HTTP_ACCEPT'] ?? '';
    $xhr = strtolower($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '');
    return str_contains($accept, 'application/json') || $xhr === 'xmlhttprequest';
}
