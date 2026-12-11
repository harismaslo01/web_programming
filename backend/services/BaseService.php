<?php

require_once __DIR__ . '/../dao/BaseDao.php';
require_once __DIR__ . '/../middleware/HttpException.php';

/*
 * Shared business logic for every entity service.
 * Flow: route -> service -> DAO -> database. Only services call DAOs.
 * Each child service implements validate(): it rejects unknown fields, checks required
 * fields and formats, applies the entity rules and returns clean data for the DAO.
 * Errors: 400 invalid input, 404 not found, 409 conflict with existing data.
 */
abstract class BaseService
{
    protected BaseDao $dao;
    protected string $entityName;

    // Stores the DAO of the entity and its name for error messages ("Drone not found.").
    public function __construct(BaseDao $dao, string $entityName)
    {
        $this->dao = $dao;
        $this->entityName = $entityName;
    }

    // Implemented by every child service.
    abstract protected function validate(array $data, bool $isCreate, ?int $id = null): array;

    // All rows, prepared by present().
    public function getAll(): array
    {
        return array_map([$this, 'present'], $this->dao->getAll());
    }

    // One row or 404.
    public function getById(int $id): array
    {
        return $this->present($this->findOrFail($id));
    }

    // Validates the data and inserts a row; returns the new id.
    public function add(array $data): int
    {
        return $this->dao->create($this->validate($data, true));
    }

    // 404 if the row does not exist, otherwise validates and updates it.
    public function update(array $data, int $id): bool
    {
        $this->findOrFail($id);
        return $this->dao->update($id, $this->validate($data, false, $id));
    }

    // 404 if the row does not exist; beforeDelete() can block the delete with 409.
    public function delete(int $id): bool
    {
        $entity = $this->findOrFail($id);
        $this->beforeDelete($entity);
        return $this->dao->delete($id);
    }

    // Hook: a child service blocks deletion here when the row is still in use.
    protected function beforeDelete(array $entity): void
    {
    }

    // Hook: a child service hides or changes fields before they are returned.
    protected function present(array $entity): array
    {
        return $entity;
    }

    // Reads a row or throws 404.
    protected function findOrFail(int $id): array
    {
        $entity = $this->dao->getById($id);
        if ($entity === null) {
            throw new HttpException(404, sprintf('%s not found.', $this->entityName));
        }
        return $entity;
    }

    /* ---------- Validation helpers ---------- */

    // 400 for an empty body or a field the entity does not have.
    protected function assertAllowedFields(array $data, array $allowedFields): void
    {
        if ($data === []) {
            throw new HttpException(400, sprintf('%s data cannot be empty.', $this->entityName));
        }

        $unknownFields = array_diff(array_keys($data), $allowedFields);
        if ($unknownFields !== []) {
            throw new HttpException(400, 'Unknown field(s): ' . implode(', ', $unknownFields) . '.');
        }
    }

    // 400 when a required field is missing or empty.
    protected function assertRequired(array $data, array $requiredFields): void
    {
        foreach ($requiredFields as $field) {
            if (!isset($data[$field]) || (is_string($data[$field]) && trim($data[$field]) === '')) {
                throw new HttpException(400, sprintf('The %s field is required.', $field));
            }
        }
    }

    // Trims text and checks the length; an empty optional text becomes null.
    protected function cleanString(array &$data, string $field, int $maxLength, bool $nullable = false): void
    {
        if (!array_key_exists($field, $data) || ($data[$field] === null && $nullable)) {
            return;
        }
        if (!is_string($data[$field])) {
            throw new HttpException(400, sprintf('The %s field must be text.', $field));
        }

        $value = trim($data[$field]);
        if ($value === '' && $nullable) {
            $data[$field] = null;
            return;
        }
        if ($value === '') {
            throw new HttpException(400, sprintf('The %s field cannot be empty.', $field));
        }
        if (mb_strlen($value) > $maxLength) {
            throw new HttpException(400, sprintf('The %s field can have at most %d characters.', $field, $maxLength));
        }

        $data[$field] = $value;
    }

    // Checks a whole number and its range (min/max may be null = no limit).
    protected function cleanInt(array &$data, string $field, ?int $min = null, ?int $max = null, bool $nullable = false): void
    {
        if (!array_key_exists($field, $data) || ($data[$field] === null && $nullable)) {
            return;
        }

        $value = filter_var($data[$field], FILTER_VALIDATE_INT);
        if ($value === false || ($min !== null && $value < $min) || ($max !== null && $value > $max)) {
            throw new HttpException(400, sprintf('The %s field must be a whole number in the allowed range.', $field));
        }
        $data[$field] = $value;
    }

    // Checks a decimal number and its range; keeps two decimals like DECIMAL(10,2).
    protected function cleanDecimal(array &$data, string $field, float $min, float $max): void
    {
        if (!array_key_exists($field, $data)) {
            return;
        }

        $value = filter_var($data[$field], FILTER_VALIDATE_FLOAT);
        if ($value === false || $value < $min || $value > $max) {
            throw new HttpException(400, sprintf('The %s field must be a number between %s and %s.', $field, $min, $max));
        }
        $data[$field] = round($value, 2);
    }

    // Accepts true/false, 1/0 or "true"/"false" and stores 1/0 (MySQL BOOLEAN is TINYINT).
    protected function cleanBool(array &$data, string $field): void
    {
        if (!array_key_exists($field, $data)) {
            return;
        }

        $value = filter_var($data[$field], FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
        if ($value === null) {
            throw new HttpException(400, sprintf('The %s field must be true or false.', $field));
        }
        $data[$field] = $value ? 1 : 0;
    }

    // 400 when the value is not in the list of allowed values.
    protected function cleanEnum(array &$data, string $field, array $allowedValues): void
    {
        if (array_key_exists($field, $data) && !in_array($data[$field], $allowedValues, true)) {
            throw new HttpException(400, sprintf('The %s field must be one of: %s.', $field, implode(', ', $allowedValues)));
        }
    }

    // Checks a date (Y-m-d) or date-time and stores it in the MySQL format.
    protected function cleanDate(array &$data, string $field, bool $withTime = false): void
    {
        if (!array_key_exists($field, $data) || $data[$field] === null) {
            return;
        }

        // A date-time may come as "2026-12-20 10:00:00" or from an HTML input as "2026-12-20T10:00".
        $formats = $withTime ? ['Y-m-d H:i:s', 'Y-m-d H:i', 'Y-m-d\TH:i:s', 'Y-m-d\TH:i'] : ['Y-m-d'];
        foreach ($formats as $format) {
            $date = is_string($data[$field]) ? DateTime::createFromFormat('!' . $format, $data[$field]) : false;
            if ($date !== false && $date->format($format) === $data[$field]) {
                $data[$field] = $date->format($withTime ? 'Y-m-d H:i:s' : 'Y-m-d');
                return;
            }
        }

        throw new HttpException(400, sprintf('The %s field must be a valid %s.', $field, $withTime ? 'date and time' : 'date (YYYY-MM-DD)'));
    }
}
