<?php

require_once __DIR__ . '/HttpException.php';
require_once __DIR__ . '/RequestLogMiddleware.php';
require_once __DIR__ . '/../config/Logger.php';

/*
 * Error handling middleware, registered in index.php with Flight::map().
 * - HttpException: an expected error, its message goes to the client; 401/403 also go to error.log.
 * - Any other exception (PDOException ...): logged with class, message, file and line;
 *   the client gets only a generic 500 message (no stack trace, SQL or file path).
 */
class ErrorHandler
{
    // Turns any exception into a JSON error response and a log entry.
    public static function handle(Throwable $exception): void
    {
        $request = Flight::request();

        if ($exception instanceof HttpException) {
            $status = $exception->getStatusCode();
            $message = $exception->getMessage();
            if ($status === 401 || $status === 403) {
                Logger::error(sprintf('%s %s %d %s rejected: %s',
                    $request->method, $request->url, $status, RequestLogMiddleware::describeUser(), $message));
            }
        } else {
            $status = 500;
            $message = 'Something went wrong on the server. Please try again later.';
            Logger::error(sprintf('%s %s 500 %s %s: %s (%s:%d)',
                $request->method, $request->url, RequestLogMiddleware::describeUser(),
                get_class($exception), $exception->getMessage(), basename($exception->getFile()), $exception->getLine()));
        }

        self::sendJson($status, ['error' => $message]);
    }

    // 404 for an unknown URL.
    public static function notFound(): void
    {
        self::sendJson(404, ['error' => 'Endpoint not found.']);
    }

    // 405 when the URL exists but not with this method.
    public static function methodNotFound($route): void
    {
        self::sendJson(405, ['error' => 'Method not allowed.']);
    }

    // Logs the request and sends the JSON error.
    private static function sendJson(int $status, array $body): void
    {
        RequestLogMiddleware::log($status);
        Flight::response()
            ->clearBody()
            ->status($status)
            ->header('Content-Type', 'application/json; charset=utf-8')
            ->write(json_encode($body))
            ->send();
    }
}
