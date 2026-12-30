<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

/**
 * Returns a shared PDO MySQL connection configured for InfinityFree hosting.
 */
function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $dsn = sprintf(
        'mysql:host=%s;port=%s;dbname=%s;charset=%s',
        DB_HOST,
        DB_PORT,
        DB_NAME,
        DB_CHARSET
    );

    try {
        $pdo = new PDO($dsn, DB_USER, DB_PASS, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    } catch (PDOException $ex) {
        if (wants_json()) {
            json_response([
                'ok' => false,
                'error' => 'Database connection failed. Please verify DB settings in includes/config.php.',
            ], 500);
        }
        http_response_code(500);
        echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Database Error</title>'
            . '<link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet"></head>'
            . '<body class="bg-light p-4"><div class="container" style="max-width:640px">'
            . '<div class="card shadow-sm"><div class="card-body">'
            . '<h1 class="h4 text-danger fw-bold">Database Connection Error</h1>'
            . '<p class="mb-2">Could not connect to MySQL. Check these settings in <code>includes/config.php</code>:</p>'
            . '<ul class="small mb-3"><li><code>DB_HOST</code> (e.g. <code>sql123.infinityfree.com</code>)</li>'
            . '<li><code>DB_NAME</code>, <code>DB_USER</code>, and <code>DB_PASS</code> from InfinityFree Control Panel &rarr; MySQL Databases</li>'
            . '<li>Confirm you imported <code>database/cricket_database.sql</code> via phpMyAdmin</li></ul>';
        if (APP_DEBUG) {
            echo '<pre class="small bg-dark text-white p-2 rounded">' . e($ex->getMessage()) . '</pre>';
        }
        echo '</div></div></div></body></html>';
        exit;
    }

    return $pdo;
}
