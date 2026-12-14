<?php

require_once __DIR__ . '/BaseService.php';
require_once __DIR__ . '/../dao/RoleDao.php';
require_once __DIR__ . '/../dao/UserDao.php';

class RoleService extends BaseService
{
    // Login and authorization depend on these two names.
    private const BUILT_IN_ROLES = ['Admin', 'User'];

    private UserDao $userDao;

    // Connects the service to RoleDao; UserDao is needed for the delete rule.
    public function __construct()
    {
        parent::__construct(new RoleDao(), 'Role');
        $this->userDao = new UserDao();
    }

    // Checks role data: unique name (409); Admin and User cannot be renamed (409).
    protected function validate(array $data, bool $isCreate, ?int $id = null): array
    {
        $this->assertAllowedFields($data, ['name', 'description']);

        if ($isCreate) {
            $this->assertRequired($data, ['name']);
        }

        $this->cleanString($data, 'name', 50);
        $this->cleanString($data, 'description', 255, true);

        if (isset($data['name'])) {
            $existing = $this->dao->getOneBy('name', $data['name']);
            if ($existing !== null && (int) $existing['id'] !== $id) {
                throw new HttpException(409, 'A role with this name already exists.');
            }

            if (!$isCreate) {
                $current = $this->findOrFail($id);
                if (in_array($current['name'], self::BUILT_IN_ROLES, true) && $current['name'] !== $data['name']) {
                    throw new HttpException(409, 'The built-in Admin and User roles cannot be renamed.');
                }
            }
        }

        return $data;
    }

    // Blocks deleting a built-in role or a role that users still have (409).
    protected function beforeDelete(array $role): void
    {
        if (in_array($role['name'], self::BUILT_IN_ROLES, true)) {
            throw new HttpException(409, 'The built-in Admin and User roles cannot be deleted.');
        }
        if ($this->userDao->countBy('role_id', $role['id']) > 0) {
            throw new HttpException(409, 'This role is assigned to users and cannot be deleted.');
        }
    }
}
