<?php

require_once __DIR__ . '/BaseDao.php';

class OrderDao extends BaseDao
{
    // Works with the "orders" table.
    public function __construct()
    {
        parent::__construct('orders');
    }

    // Orders of one user, newest first.
    public function getByUserId(int $userId): array
    {
        $statement = $this->connection->prepare(
            'SELECT * FROM orders WHERE user_id = :user_id ORDER BY created_at DESC'
        );
        $statement->execute(['user_id' => $userId]);
        return $statement->fetchAll();
    }
}
