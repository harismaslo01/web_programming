<?php

require_once __DIR__ . '/../config/Database.php';

abstract class BaseDao
{
    protected PDO $connection;
    protected string $table;

    // Opens the shared PDO connection and remembers the table name.
    public function __construct(string $table)
    {
        $this->connection = Database::getConnection();
        $this->table = $table;
    }

    // SELECT of all rows.
    public function getAll(): array
    {
        $statement = $this->connection->query("SELECT * FROM {$this->table}");
        return $statement->fetchAll();
    }

    // One row by id, or null.
    public function getById(int $id): ?array
    {
        $statement = $this->connection->prepare(
            "SELECT * FROM {$this->table} WHERE id = :id LIMIT 1"
        );
        $statement->execute(['id' => $id]);
        $row = $statement->fetch();

        return $row === false ? null : $row;
    }

    // INSERT with named placeholders (:column); returns the new id.
    public function create(array $data): int
    {
        if (empty($data)) {
            throw new InvalidArgumentException('Create data cannot be empty.');
        }

        $columns = array_keys($data);
        $this->validateColumns($columns);
        $columnList = implode(', ', $columns);
        $placeholders = implode(', ', array_map(fn ($column) => ':' . $column, $columns));

        $statement = $this->connection->prepare(
            "INSERT INTO {$this->table} ({$columnList}) VALUES ({$placeholders})"
        );
        $statement->execute($this->namedParameters($data));

        return (int) $this->connection->lastInsertId();
    }

    // UPDATE of the given columns of one row.
    public function update(int $id, array $data): bool
    {
        if (empty($data)) {
            throw new InvalidArgumentException('Update data cannot be empty.');
        }

        $assignments = [];
        foreach (array_keys($data) as $column) {
            $assignments[] = "{$column} = :{$column}";
        }
        $this->validateColumns(array_keys($data));

        $parameters = $this->namedParameters($data);
        $parameters[':id'] = $id;

        $statement = $this->connection->prepare(
            "UPDATE {$this->table} SET " . implode(', ', $assignments) . " WHERE id = :id"
        );

        return $statement->execute($parameters);
    }

    // DELETE of one row by id.
    public function delete(int $id): bool
    {
        $statement = $this->connection->prepare(
            "DELETE FROM {$this->table} WHERE id = :id"
        );
        return $statement->execute(['id' => $id]);
    }

    /*
     * Counts rows where a column has a given value.
     * Services use it for business rules, e.g. "a drone used by orders cannot be deleted".
     */
    public function countBy(string $column, mixed $value): int
    {
        $this->validateColumns([$column]);
        $statement = $this->connection->prepare(
            "SELECT COUNT(*) FROM {$this->table} WHERE {$column} = :value"
        );
        $statement->execute(['value' => $value]);

        return (int) $statement->fetchColumn();
    }

    /*
     * Returns the first row where a column has a given value, or null.
     * Used for uniqueness checks (email, serial number, setting key...).
     */
    public function getOneBy(string $column, mixed $value): ?array
    {
        $this->validateColumns([$column]);
        $statement = $this->connection->prepare(
            "SELECT * FROM {$this->table} WHERE {$column} = :value LIMIT 1"
        );
        $statement->execute(['value' => $value]);
        $row = $statement->fetch();

        return $row === false ? null : $row;
    }

    // ['name' => 'x'] -> [':name' => 'x'] for execute().
    protected function namedParameters(array $data): array
    {
        $parameters = [];
        foreach ($data as $key => $value) {
            $parameters[':' . $key] = $value;
        }
        return $parameters;
    }

    // Column names go into the SQL text, so only letters, digits and _ are allowed.
    private function validateColumns(array $columns): void
    {
        foreach ($columns as $column) {
            if (!preg_match('/^[a-zA-Z_][a-zA-Z0-9_]*$/', $column)) {
                throw new InvalidArgumentException('Invalid database column name.');
            }
        }
    }
}
