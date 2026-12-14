<?php

require_once __DIR__ . '/BaseDao.php';

class RoleDao extends BaseDao
{
    // Works with the "roles" table.
    public function __construct()
    {
        parent::__construct('roles');
    }
}
