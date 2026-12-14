<?php

require_once __DIR__ . '/BaseService.php';
require_once __DIR__ . '/../dao/ServiceDao.php';
require_once __DIR__ . '/../dao/OrderDao.php';

/*
 * Business logic for the "services" table (aerial services such as Drone Photography).
 * The name follows the <Entity>Service convention.
 */
class ServiceService extends BaseService
{
    private OrderDao $orderDao;

    // Connects the service to ServiceDao; OrderDao is needed for the delete rule.
    public function __construct()
    {
        parent::__construct(new ServiceDao(), 'Service');
        $this->orderDao = new OrderDao();
    }

    // Only active services (the ones customers can book).
    public function getActive(): array
    {
        return array_map([$this, 'present'], $this->dao->getActiveServices());
    }

    // Returns "active" as true/false instead of MySQL 1/0.
    protected function present(array $service): array
    {
        $service['active'] = (bool) $service['active'];
        return $service;
    }

    // Checks and cleans service data: price >= 0, duration 1-365 days.
    protected function validate(array $data, bool $isCreate, ?int $id = null): array
    {
        $this->assertAllowedFields($data, ['name', 'description', 'price', 'duration_days', 'image_url', 'active']);

        if ($isCreate) {
            $this->assertRequired($data, ['name', 'price']);
        }

        $this->cleanString($data, 'name', 150);
        $this->cleanString($data, 'description', 5000, true);
        $this->cleanString($data, 'image_url', 500, true);
        $this->cleanDecimal($data, 'price', 0, 99999999.99);
        $this->cleanInt($data, 'duration_days', 1, 365);
        $this->cleanBool($data, 'active');

        return $data;
    }

    // Rule: a service used by orders cannot be deleted (deactivate it instead).
    protected function beforeDelete(array $service): void
    {
        if ($this->orderDao->countBy('service_id', $service['id']) > 0) {
            throw new HttpException(409, 'This service is used by orders and cannot be deleted. Deactivate it instead.');
        }
    }
}
