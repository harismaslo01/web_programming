<?php

require_once __DIR__ . '/BaseService.php';
require_once __DIR__ . '/../dao/OrderDao.php';
require_once __DIR__ . '/../dao/UserDao.php';
require_once __DIR__ . '/../dao/ServiceDao.php';
require_once __DIR__ . '/../dao/DroneDao.php';
require_once __DIR__ . '/WeatherService.php';
require_once __DIR__ . '/../config/Logger.php';

class OrderService extends BaseService
{
    public const STATUSES = ['draft', 'pending', 'confirmed', 'in_progress', 'completed', 'cancelled'];
    // Completed and cancelled orders cannot be changed anymore.
    private const FINAL_STATUSES = ['completed', 'cancelled'];
    // A customer can cancel only while nobody has confirmed the order.
    private const CANCELLABLE_STATUSES = ['draft', 'pending'];
    // A customer books with these fields only; status, price and drone are set by the company.
    private const CUSTOMER_BOOKING_FIELDS = ['service_id', 'title', 'description', 'location', 'scheduled_date', 'notes'];

    private UserDao $userDao;
    private ServiceDao $serviceDao;
    private DroneDao $droneDao;
    private WeatherService $weatherService;

    // Connects the service to OrderDao and the DAOs/services used by the rules.
    public function __construct()
    {
        parent::__construct(new OrderDao(), 'Order');
        $this->userDao = new UserDao();
        $this->serviceDao = new ServiceDao();
        $this->droneDao = new DroneDao();
        $this->weatherService = new WeatherService();
    }

    // GET /orders: an admin gets every order, a customer only their own.
    public function getAllFor(array $authUser): array
    {
        return $authUser['role'] === 'admin'
            ? $this->getAll()
            : $this->dao->getByUserId($authUser['id']);
    }

    // GET /orders/{id}: one order, checked with assertCanAccess().
    public function getByIdFor(int $id, array $authUser): array
    {
        $order = $this->getById($id);
        $this->assertCanAccess($order, $authUser);
        return $order;
    }

    // POST /orders: a customer may send only booking fields and always books for themselves.
    public function addFor(array $data, array $authUser): int
    {
        if ($authUser['role'] !== 'admin') {
            $forbidden = array_diff(array_keys($data), self::CUSTOMER_BOOKING_FIELDS);
            if ($forbidden !== []) {
                throw new HttpException(403, 'Customers cannot set these fields: ' . implode(', ', $forbidden) . '.');
            }
            $data['user_id'] = $authUser['id'];
        }

        return $this->add($data);
    }

    // PUT /orders/{id}: an admin changes anything; a customer can only cancel their own waiting order.
    public function updateFor(array $data, int $id, array $authUser): bool
    {
        if ($authUser['role'] === 'admin') {
            return $this->update($data, $id);
        }

        $order = $this->findOrFail($id);
        $this->assertCanAccess($order, $authUser);

        if ($data !== ['status' => 'cancelled']) {
            throw new HttpException(403, 'Customers can only cancel their orders. Send {"status": "cancelled"}.');
        }
        if (!in_array($order['status'], self::CANCELLABLE_STATUSES, true)) {
            throw new HttpException(409, sprintf('A %s order cannot be cancelled online. Please contact us.', $order['status']));
        }

        return $this->dao->update($id, ['status' => 'cancelled']);
    }

    // 403 when a customer tries to open somebody else's order.
    private function assertCanAccess(array $order, array $authUser): void
    {
        if ($authUser['role'] !== 'admin' && (int) $order['user_id'] !== $authUser['id']) {
            throw new HttpException(403, 'You can only access your own orders.');
        }
    }

    // Validates, checks the weather for the booked place and time, then saves.
    public function add(array $data): int
    {
        $data = $this->validate($data, true);
        $this->assertFlyableWeather($data['location'], $data['scheduled_date']);
        return $this->dao->create($data);
    }

    // Final orders cannot change (409); a new date or place is checked against the weather again.
    public function update(array $data, int $id): bool
    {
        $order = $this->findOrFail($id);
        if (in_array($order['status'], self::FINAL_STATUSES, true)) {
            throw new HttpException(409, sprintf('A %s order cannot be changed.', $order['status']));
        }

        $data = $this->validate($data, false, $id);

        if (array_key_exists('scheduled_date', $data) || array_key_exists('location', $data)) {
            $this->assertFlyableWeather(
                $data['location'] ?? $order['location'],
                $data['scheduled_date'] ?? $order['scheduled_date']
            );
        }

        return $this->dao->update($id, $data);
    }

    /*
     * Rule: refuses the booking (400) when the forecast shows bad flying weather.
     * If Open-Meteo is down (503) the booking is accepted, so the application keeps working.
     */
    private function assertFlyableWeather(?string $location, ?string $scheduledDate): void
    {
        if ($location === null || $scheduledDate === null) {
            return;
        }

        try {
            $check = $this->weatherService->checkBookingWeather($location, $scheduledDate);
        } catch (HttpException $exception) {
            if ($exception->getStatusCode() === 503) {
                Logger::error(sprintf('Order weather check skipped for %s at %s: weather service unavailable.', $location, $scheduledDate));
                return;
            }
            throw $exception;
        }

        if (!$check['can_fly']) {
            throw new HttpException(400, sprintf(
                'Drones do not fly in this weather. Forecast for %s on %s: %s',
                $check['location']['name'],
                date('d.m.Y. \\a\\t H:i', strtotime($scheduledDate)),
                implode(' ', $check['reasons'])
            ));
        }
    }

    // Checks order data and the related user, service and drone; fills order number, price and status.
    protected function validate(array $data, bool $isCreate, ?int $id = null): array
    {
        $this->assertAllowedFields($data, [
            'user_id', 'service_id', 'drone_id', 'order_number', 'title', 'location',
            'description', 'scheduled_date', 'status', 'total_price', 'notes'
        ]);

        if ($isCreate) {
            // Place and time are required because the weather is checked for both.
            $this->assertRequired($data, ['user_id', 'service_id', 'title', 'location', 'scheduled_date']);
        }

        $this->cleanInt($data, 'user_id', 1);
        $this->cleanInt($data, 'service_id', 1);
        $this->cleanInt($data, 'drone_id', 1, null, true);
        $this->cleanString($data, 'order_number', 50);
        $this->cleanString($data, 'title', 150);
        $this->cleanString($data, 'location', 150);
        $this->cleanString($data, 'description', 5000, true);
        $this->cleanString($data, 'notes', 5000, true);
        $this->cleanDate($data, 'scheduled_date', true);
        $this->cleanEnum($data, 'status', self::STATUSES);
        $this->cleanDecimal($data, 'total_price', 0, 99999999.99);

        // Rule: the customer must exist and be active.
        if (isset($data['user_id'])) {
            $user = $this->userDao->getById($data['user_id']);
            if ($user === null || !(bool) $user['is_active']) {
                throw new HttpException(400, 'The selected user does not exist or is not active.');
            }
        }

        // Rule: the service must exist; new orders can only use active services.
        $service = null;
        if (isset($data['service_id'])) {
            $service = $this->serviceDao->getById($data['service_id']);
            if ($service === null) {
                throw new HttpException(400, 'The selected service does not exist.');
            }
            if ($isCreate && !(bool) $service['active']) {
                throw new HttpException(400, 'The selected service is not active.');
            }
        }

        // Rule: a drone in maintenance or retired cannot be assigned.
        if (isset($data['drone_id'])) {
            $drone = $this->droneDao->getById($data['drone_id']);
            if ($drone === null || in_array($drone['status'], ['maintenance', 'retired'], true)) {
                throw new HttpException(400, 'The selected drone does not exist or cannot be assigned.');
            }
        }

        // Rule: a new order cannot be in the past.
        if ($isCreate && $data['scheduled_date'] < date('Y-m-d H:i:s')) {
            throw new HttpException(400, 'The scheduled date cannot be in the past.');
        }

        // Rule: order numbers are unique.
        if (isset($data['order_number'])) {
            $existing = $this->dao->getOneBy('order_number', $data['order_number']);
            if ($existing !== null && (int) $existing['id'] !== $id) {
                throw new HttpException(409, 'An order with this order number already exists.');
            }
        }

        // Defaults for a new order: generated number, the service price and status "pending".
        if ($isCreate) {
            $data['order_number'] ??= $this->generateOrderNumber();
            $data['total_price'] ??= (float) $service['price'];
            $data['status'] ??= 'pending';
        }

        return $data;
    }

    // Next free order number, e.g. DP-2026-0011.
    private function generateOrderNumber(): string
    {
        $sequence = count($this->dao->getAll());
        do {
            $sequence++;
            $orderNumber = sprintf('DP-%s-%04d', date('Y'), $sequence);
        } while ($this->dao->getOneBy('order_number', $orderNumber) !== null);

        return $orderNumber;
    }
}
