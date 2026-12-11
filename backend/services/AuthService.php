<?php

require_once __DIR__ . '/UserService.php';
require_once __DIR__ . '/../dao/UserDao.php';
require_once __DIR__ . '/../dao/RoleDao.php';
require_once __DIR__ . '/../config/AppConfig.php';
require_once __DIR__ . '/../config/Logger.php';
require_once __DIR__ . '/../middleware/HttpException.php';

use Firebase\JWT\ExpiredException;
use Firebase\JWT\JWT;
use Firebase\JWT\Key;

/*
 * Authentication business logic: registration, login, JWT tokens and the own profile.
 *
 * Token payload (claims):
 *   sub  - user id          role - "admin" or "user" (lowercase role name)
 *   iat  - issued at         exp  - expires at (jwt_ttl_hours from config.php)
 * The token is signed with HS256 and jwt_secret from config.php; whoever changes the payload
 * breaks the signature, so the role inside the token can be trusted after JWT::decode().
 */
class AuthService
{
    private UserDao $userDao;
    private RoleDao $roleDao;
    private UserService $userService;

    // Creates the DAOs and UserService used for accounts.
    public function __construct()
    {
        $this->userDao = new UserDao();
        $this->roleDao = new RoleDao();
        $this->userService = new UserService();
    }

    /* POST /auth/register: creates a customer account (role User) and logs it in. */
    public function register(array $data): array
    {
        // Rule: a visitor can only choose these fields; role and status are set by the server.
        $this->assertOnlyFields($data, ['first_name', 'last_name', 'email', 'password', 'phone']);

        $userRole = $this->roleDao->getOneBy('name', 'User');
        if ($userRole === null) {
            throw new RuntimeException('The "User" role is missing in the roles table.');
        }

        // UserService validates names, email format, unique email (409) and password length, and hashes the password.
        $id = $this->userService->add($data + ['role_id' => (int) $userRole['id'], 'is_active' => true]);
        $user = $this->userDao->getById($id);

        Logger::info(sprintf('Registration user=%d email=%s', $id, $user['email']));
        return $this->createSession($user);
    }

    /* POST /auth/login: checks email and password and returns a new token. */
    public function login(array $data): array
    {
        $email = is_string($data['email'] ?? null) ? strtolower(trim($data['email'])) : '';
        $password = is_string($data['password'] ?? null) ? $data['password'] : '';

        if ($email === '' || $password === '') {
            throw new HttpException(400, 'Email and password are required.');
        }

        $user = $this->userDao->getByEmail($email);

        // The same message for an unknown email and a wrong password, so attackers cannot find valid emails.
        if ($user === null || !password_verify($password, $user['password_hash'])) {
            Logger::error(sprintf('Failed login email=%s ip=%s', $email, $_SERVER['REMOTE_ADDR'] ?? '-'));
            throw new HttpException(401, 'Invalid email or password.');
        }

        if (!(bool) $user['is_active']) {
            Logger::error(sprintf('Failed login email=%s: account is deactivated', $email));
            throw new HttpException(403, 'This account is deactivated. Please contact the administrator.');
        }

        $session = $this->createSession($user);
        Logger::info(sprintf('Login user=%d role=%s', $user['id'], $session['user']['role']));
        return $session;
    }

    /*
     * Used by AuthMiddleware on every protected request.
     * Verifies the token and returns the logged-in user: id, email, role, first_name, last_name.
     * The account is read from the database again, so a deactivated or deleted user loses access
     * immediately, even if the token has not expired yet.
     */
    public function authenticate(string $token): array
    {
        try {
            $payload = JWT::decode($token, new Key($this->getSecret(), 'HS256'));
        } catch (ExpiredException $exception) {
            throw new HttpException(401, 'Your session has expired. Please log in again.');
        } catch (UnexpectedValueException | DomainException | InvalidArgumentException $exception) {
            // Wrong signature, malformed token or wrong algorithm (all php-jwt validation errors).
            throw new HttpException(401, 'Invalid authentication token. Please log in again.');
        }

        $user = isset($payload->sub) ? $this->userDao->getById((int) $payload->sub) : null;
        if ($user === null || !(bool) $user['is_active']) {
            throw new HttpException(401, 'This account no longer has access. Please log in again.');
        }

        return [
            'id' => (int) $user['id'],
            'email' => $user['email'],
            'role' => $this->getRoleName((int) $user['role_id']),
            'first_name' => $user['first_name'],
            'last_name' => $user['last_name']
        ];
    }

    /* GET /auth/me: the profile of the logged-in user (never the password hash). */
    public function getProfile(array $authUser): array
    {
        return $this->userService->getById($authUser['id']) + ['role' => $authUser['role']];
    }

    /* PUT /auth/me: a user may change only their name, phone and password. */
    public function updateProfile(array $authUser, array $data): array
    {
        // Rule: email, role and account status are changed only by an administrator.
        $this->assertOnlyFields($data, ['first_name', 'last_name', 'phone', 'password']);

        $this->userService->update($data, $authUser['id']);
        Logger::info(sprintf('Profile updated user=%d', $authUser['id']));
        return $this->getProfile($authUser);
    }

    // Signs a JWT (HS256) with the user id and role and returns it with the short user data.
    private function createSession(array $user): array
    {
        $role = $this->getRoleName((int) $user['role_id']);
        $issuedAt = time();
        $expiresAt = $issuedAt + (int) AppConfig::get('jwt_ttl_hours', 8) * 3600;

        $token = JWT::encode([
            'iss' => 'dronepilot-services',
            'sub' => (int) $user['id'],
            'role' => $role,
            'iat' => $issuedAt,
            'exp' => $expiresAt
        ], $this->getSecret(), 'HS256');

        return [
            'token' => $token,
            'expires_at' => date('c', $expiresAt),
            'user' => [
                'id' => (int) $user['id'],
                'first_name' => $user['first_name'],
                'last_name' => $user['last_name'],
                'email' => $user['email'],
                'role' => $role
            ]
        ];
    }

    // Role name in lowercase ("Admin" -> "admin"), as used in tokens and the frontend.
    private function getRoleName(int $roleId): string
    {
        $role = $this->roleDao->getById($roleId);
        return $role === null ? 'user' : strtolower($role['name']);
    }

    // jwt_secret from config.php; at least 32 characters for HS256.
    private function getSecret(): string
    {
        $secret = (string) AppConfig::get('jwt_secret', '');
        if (strlen($secret) < 32) {
            throw new RuntimeException('jwt_secret in config.php is missing or shorter than 32 characters.');
        }
        return $secret;
    }

    // 400 when the client sends a field it may not set here.
    private function assertOnlyFields(array $data, array $allowedFields): void
    {
        $forbidden = array_diff(array_keys($data), $allowedFields);
        if ($forbidden !== []) {
            throw new HttpException(400, 'These fields cannot be set here: ' . implode(', ', $forbidden) . '.');
        }
    }
}
