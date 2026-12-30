<?php
declare(strict_types=1);

require_once __DIR__ . '/includes/auth.php';
logout_user_session();
flash_set('info', 'You have been logged out.');
redirect_to('login.php');
