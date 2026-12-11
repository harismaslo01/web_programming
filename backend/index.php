<?php

require __DIR__ . '/vendor/autoload.php';

require_once __DIR__ . '/config/AppConfig.php';
require_once __DIR__ . '/config/Logger.php';
require_once __DIR__ . '/middleware/HttpException.php';
require_once __DIR__ . '/middleware/ErrorHandler.php';
require_once __DIR__ . '/middleware/RequestLogMiddleware.php';
require_once __DIR__ . '/middleware/AuthMiddleware.php';
require_once __DIR__ . '/middleware/RoleMiddleware.php';

// Dates in the database and the logs are local time (PHP would use UTC).
date_default_timezone_set('Europe/Sarajevo');

// Error handling middleware: exceptions, unknown URLs and wrong methods become JSON errors.
Flight::map('error', [ErrorHandler::class, 'handle']);
Flight::map('notFound', [ErrorHandler::class, 'notFound']);
Flight::map('methodNotFound', [ErrorHandler::class, 'methodNotFound']);

// Services (business logic); routes reach them through Flight::<name>().
require_once __DIR__ . '/services/AuthService.php';
require_once __DIR__ . '/services/RoleService.php';
require_once __DIR__ . '/services/UserService.php';
require_once __DIR__ . '/services/ServiceService.php';
require_once __DIR__ . '/services/DroneService.php';
require_once __DIR__ . '/services/OrderService.php';
require_once __DIR__ . '/services/MediaService.php';
require_once __DIR__ . '/services/SettingService.php';
require_once __DIR__ . '/services/WeatherService.php';

Flight::register('auth_service', 'AuthService');
Flight::register('role_service', 'RoleService');
Flight::register('user_service', 'UserService');
Flight::register('service_service', 'ServiceService');
Flight::register('drone_service', 'DroneService');
Flight::register('order_service', 'OrderService');
Flight::register('media_service', 'MediaService');
Flight::register('setting_service', 'SettingService');
Flight::register('weather_service', 'WeatherService');

require_once __DIR__ . '/routes/RouteHelpers.php';

/*
 * Routes. The empty group '' adds RequestLogMiddleware to every route (info.log).
 * Protected routes add Auth + Role middleware with ->addMiddleware(authOnly()/adminOnly()).
 * Order: RequestLog before -> Auth -> Role -> route -> RequestLog after.
 */
Flight::group('', function () {
    require __DIR__ . '/routes/HealthRoutes.php';
    require __DIR__ . '/routes/AuthRoutes.php';
    require __DIR__ . '/routes/RoleRoutes.php';
    require __DIR__ . '/routes/UserRoutes.php';
    require __DIR__ . '/routes/ServiceRoutes.php';
    require __DIR__ . '/routes/DroneRoutes.php';
    require __DIR__ . '/routes/OrderRoutes.php';
    require __DIR__ . '/routes/MediaRoutes.php';
    require __DIR__ . '/routes/SettingRoutes.php';
    require __DIR__ . '/routes/WeatherRoutes.php';
}, [new RequestLogMiddleware()]);

Flight::start();
