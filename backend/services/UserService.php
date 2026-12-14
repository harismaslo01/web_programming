<?php

require_once __DIR__ . '/BaseService.php';
require_once __DIR__ . '/../dao/UserDao.php';
require_once __DIR__ . '/../dao/RoleDao.php';
require_once __DIR__ . '/../dao/OrderDao.php';

class UserService extends BaseService
{
    private RoleDao $roleDao;
    private OrderDao $orderDao;

    // Connects the service to UserDao; RoleDao and OrderDao are needed for the rules.
    public function __construct()
    {
        parent::__construct(new UserDao(), 'User');
        $this->roleDao = new RoleDao();
        $this->orderDao = new OrderDao();
    }

    // Admin edit; an admin cannot deactivate or change the role of their own account (409).
    public function updateFor(array $data, int $id, array $authUser): bool
    {
        if ($id === $authUser['id']) {
            $current = $this->findOrFail($id);
            $deactivates = array_key_exists('is_active', $data)
                && filter_var($data['is_active'], FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE) === false;
            $changesRole = array_key_exists('role_id', $data) && (int) $data['role_id'] !== (int) $current['role_id'];
            if ($deactivates || $changesRole) {
                throw new HttpException(409, 'You cannot deactivate your own account or change your own role.');
            }
        }

        return $this->update($data, $id);
    }

    // Admin delete; an admin cannot delete their own account (409).
    public function deleteFor(int $id, array $authUser): bool
    {
        if ($id === $authUser['id']) {
            throw new HttpException(409, 'You cannot delete your own account.');
        }

        return $this->delete($id);
    }

    // Removes password_hash before a user is sent to the client.
    protected function present(array $user): array
    {
        unset($user['password_hash']);
        $user['is_active'] = (bool) $user['is_active'];
        return $user;
    }

    // Checks user data: valid unique email, phone format, existing role, password >= 8 (stored as a hash).
    protected function validate(array $data, bool $isCreate, ?int $id = null): array
    {
        $this->assertAllowedFields($data, ['first_name', 'last_name', 'email', 'password', 'phone', 'role_id', 'is_active']);

        if ($isCreate) {
            $this->assertRequired($data, ['first_name', 'last_name', 'email', 'password']);
        }

        $this->cleanString($data, 'first_name', 100);
        $this->cleanString($data, 'last_name', 100);
        $this->cleanString($data, 'phone', 50, true);
        $this->cleanBool($data, 'is_active');
        $this->cleanInt($data, 'role_id', 1);

        if (array_key_exists('email', $data)) {
            $this->cleanString($data, 'email', 255);
            $data['email'] = strtolower($data['email']);
            if (filter_var($data['email'], FILTER_VALIDATE_EMAIL) === false) {
                throw new HttpException(400, 'The email address is not valid.');
            }

            // Rule: one account per email address.
            $existing = $this->dao->getOneBy('email', $data['email']);
            if ($existing !== null && (int) $existing['id'] !== $id) {
                throw new HttpException(409, 'A user with this email already exists.');
            }
        }

        if (isset($data['phone']) && !preg_match('/^\+?[0-9 \-\/]{6,20}$/', $data['phone'])) {
            throw new HttpException(400, 'The phone number is not valid.');
        }

        if (isset($data['role_id']) && $this->roleDao->getById($data['role_id']) === null) {
            throw new HttpException(400, 'The selected role does not exist.');
        }

        // Rule: the plain password is never stored, only its hash.
        if (array_key_exists('password', $data)) {
            if (!is_string($data['password']) || strlen($data['password']) < 8) {
                throw new HttpException(400, 'The password must have at least 8 characters.');
            }
            $data['password_hash'] = password_hash($data['password'], PASSWORD_DEFAULT);
            unset($data['password']);
        }

        return $data;
    }

    // Rule: users with orders cannot be deleted (deactivate them instead).
    protected function beforeDelete(array $user): void
    {
        if ($this->orderDao->countBy('user_id', $user['id']) > 0) {
            throw new HttpException(409, 'This user has orders and cannot be deleted. Deactivate the account instead.');
        }
    }
}
