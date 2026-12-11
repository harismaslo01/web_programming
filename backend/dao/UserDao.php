<?php

require_once __DIR__ . '/BaseDao.php';

class UserDao extends BaseDao
{
    // Works with the "users" table.
    public function __construct()
    {
        parent::__construct('users');
    }

    // One user by email (used by login), or null.
    public function getByEmail(string $email): ?array
    {
        $statement = $this->connection->prepare(
            'SELECT * FROM users WHERE email = :email LIMIT 1'
        );
        $statement->execute(['email' => $email]);
        $row = $statement->fetch();

        return $row === false ? null : $row;
    }
}
