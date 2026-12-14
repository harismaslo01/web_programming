<?php

/*
 * Setting routes (administrators only). Rules live in services/SettingService.php.
 */

Flight::route('GET /settings', function () {
    Flight::json(Flight::setting_service()->getAll());
})->addMiddleware(adminOnly());

Flight::route('GET /settings/@id:[0-9]+', function ($id) {
    Flight::json(Flight::setting_service()->getById((int) $id));
})->addMiddleware(adminOnly());

Flight::route('POST /settings', function () {
    $id = Flight::setting_service()->add(getRequestBody());
    Flight::json(Flight::setting_service()->getById($id), 201);
})->addMiddleware(adminOnly());

Flight::route('PUT /settings/@id:[0-9]+', function ($id) {
    Flight::setting_service()->update(getRequestBody(), (int) $id);
    Flight::json(Flight::setting_service()->getById((int) $id));
})->addMiddleware(adminOnly());

Flight::route('DELETE /settings/@id:[0-9]+', function ($id) {
    Flight::setting_service()->delete((int) $id);
    Flight::json(['message' => 'Setting deleted.']);
})->addMiddleware(adminOnly());
