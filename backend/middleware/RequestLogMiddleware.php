<?php

require_once __DIR__ . '/../config/Logger.php';

/*
 * Request logging middleware, registered once for all routes in index.php.
 * Writes one line per request to info.log, e.g.
 *   [2026-12-11 14:05:12] INFO GET /orders 200 user=1 role=admin 35ms
 * Requests that end with an error skip after(), so ErrorHandler calls log() for them.
 */
class RequestLogMiddleware
{
    // Remembers when the request started (for the duration in ms).
    public function before(array $params): void
    {
        Flight::set('request_started_at', microtime(true));
    }

    // Logs a successful request.
    public function after(array $params): void
    {
        self::log(Flight::response()->status());
    }

    // Writes: method, URL, status, user, role and duration.
    public static function log(int $status): void
    {
        // Unknown routes never ran before(), so PHP's own request start time is used.
        $startedAt = Flight::get('request_started_at') ?? $_SERVER['REQUEST_TIME_FLOAT'];
        $durationMs = (int) round((microtime(true) - $startedAt) * 1000);

        Logger::info(sprintf(
            '%s %s %d %s %dms',
            Flight::request()->method,
            Flight::request()->url,
            $status,
            self::describeUser(),
            $durationMs
        ));
    }

    // "user=12 role=admin", or "user=guest role=guest" without a login.
    public static function describeUser(): string
    {
        $user = Flight::get('auth_user');
        return $user === null
            ? 'user=guest role=guest'
            : sprintf('user=%d role=%s', $user['id'], $user['role']);
    }
}
