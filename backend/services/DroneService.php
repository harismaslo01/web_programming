<?php

require_once __DIR__ . '/BaseService.php';
require_once __DIR__ . '/../dao/DroneDao.php';
require_once __DIR__ . '/../dao/OrderDao.php';

class DroneService extends BaseService
{
    public const STATUSES = ['available', 'reserved', 'maintenance', 'retired'];

    private OrderDao $orderDao;

    // Connects the service to DroneDao; OrderDao is needed for the delete rule.
    public function __construct()
    {
        parent::__construct(new DroneDao(), 'Drone');
        $this->orderDao = new OrderDao();
    }

    // Checks and cleans drone data; serial numbers must be unique (409).
    protected function validate(array $data, bool $isCreate, ?int $id = null): array
    {
        $this->assertAllowedFields($data, [
            'brand', 'model', 'category', 'serial_number', 'status',
            'last_service_date', 'battery_level', 'purchase_date', 'image_url'
        ]);

        if ($isCreate) {
            $this->assertRequired($data, ['brand', 'model', 'serial_number']);
        }

        $this->cleanString($data, 'brand', 100);
        $this->cleanString($data, 'model', 100);
        $this->cleanString($data, 'category', 100, true);
        $this->cleanString($data, 'serial_number', 100);
        $this->cleanString($data, 'image_url', 500, true);
        $this->cleanEnum($data, 'status', self::STATUSES);
        $this->cleanInt($data, 'battery_level', 0, 100, true);
        $this->cleanDate($data, 'last_service_date');
        $this->cleanDate($data, 'purchase_date');

        // Rule: serial numbers are unique.
        if (isset($data['serial_number'])) {
            $existing = $this->dao->getOneBy('serial_number', $data['serial_number']);
            if ($existing !== null && (int) $existing['id'] !== $id) {
                throw new HttpException(409, 'A drone with this serial number already exists.');
            }
        }

        return $data;
    }

    // Rule: a drone assigned to orders cannot be deleted (set status = retired instead).
    protected function beforeDelete(array $drone): void
    {
        if ($this->orderDao->countBy('drone_id', $drone['id']) > 0) {
            throw new HttpException(409, 'This drone is assigned to orders and cannot be deleted. Set its status to retired instead.');
        }
    }
}
