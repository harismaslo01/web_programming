<?php

require_once __DIR__ . '/HttpException.php';

/*
 * Authorization middleware: a reusable role check that runs after AuthMiddleware.
 *   new RoleMiddleware('admin')            administrators only
 *   new RoleMiddleware(['admin', 'user'])  any logged-in user
 */
class RoleMiddleware
{
    private array $allowedRoles;

    // Remembers which roles may call the route.
    public function __construct(string|array $allowedRoles)
    {
        $this->allowedRoles = (array) $allowedRoles;
    }

    // 401 without a logged-in user, 403 when the user's role is not allowed.
    public function before(array $params): void
    {
        $user = Flight::get('auth_user');
        if ($user === null) {
            throw new HttpException(401, 'Missing authentication token. Please log in.');
        }
        if (!in_array($user['role'], $this->allowedRoles, true)) {
            throw new HttpException(403, 'You do not have permission to perform this action.');
        }
    }
}
