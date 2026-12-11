<?php

/*
 * An expected error with an HTTP status code: 400, 401, 403, 404, 409, 503 ...
 * ErrorHandler returns its message to the client as {"error": "..."}.
 */
class HttpException extends RuntimeException
{
    private int $statusCode;

    // Stores the status code next to the normal exception message.
    public function __construct(int $statusCode, string $message)
    {
        parent::__construct($message);
        $this->statusCode = $statusCode;
    }

    // The HTTP status code for the response.
    public function getStatusCode(): int
    {
        return $this->statusCode;
    }
}
