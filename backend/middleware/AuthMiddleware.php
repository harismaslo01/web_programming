<?php

require_once __DIR__ . '/HttpException.php';

/*
 * Authentication middleware: FlightPHP runs before() ahead of every protected route.
 * Reads "Authorization: Bearer <token>", lets AuthService verify the JWT and stores the user
 * in Flight::set('auth_user'). A missing, invalid or expired token stops the request with 401.
 */
class AuthMiddleware
{
    // Verifies the token and remembers who is calling.
    public function before(array $params): void
    {
        // Apache passes the header as REDIRECT_HTTP_AUTHORIZATION after the rewrite in .htaccess.
        $header = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
        if (!preg_match('/^Bearer\s+(\S+)$/i', trim($header), $matches)) {
            throw new HttpException(401, 'Missing authentication token. Please log in.');
        }

        Flight::set('auth_user', Flight::auth_service()->authenticate($matches[1]));
    }
}
