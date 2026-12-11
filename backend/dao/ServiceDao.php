<?php

require_once __DIR__ . '/BaseDao.php';

class ServiceDao extends BaseDao
{
    // Works with the "services" table.
    public function __construct()
    {
        parent::__construct('services');
    }

    // Services with active = 1.
    public function getActiveServices(): array
    {
        $statement = $this->connection->prepare(
            'SELECT * FROM services WHERE active = 1 ORDER BY name'
        );
        $statement->execute();
        return $statement->fetchAll();
    }
}
