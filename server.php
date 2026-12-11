<?php

/*
 * Router for the PHP built-in server: php -S localhost:8000 server.php
 * /backend/... goes to FlightPHP (backend/index.php) without the "/backend" prefix;
 * everything else (frontend files, Swagger UI in backend/public/) is served as a normal file.
 */
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);

if (($path === '/backend' || str_starts_with($path, '/backend/')) && !str_starts_with($path, '/backend/public/')) {
    $_SERVER['REQUEST_URI'] = '/' . ltrim(substr($_SERVER['REQUEST_URI'], strlen('/backend')), '/');
    require __DIR__ . '/backend/index.php';
    return true;
}

return false;
