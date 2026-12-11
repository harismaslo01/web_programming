<?php

/*
 * Aerial service routes. Anyone can read (home page catalog); only administrators
 * create, update and delete. Rules live in services/ServiceService.php.
 */

// GET /services?active=true returns only the services customers can book.
Flight::route('GET /services', function () {
    if ((Flight::request()->query['active'] ?? null) === 'true') {
        Flight::json(Flight::service_service()->getActive());
        return;
    }
    Flight::json(Flight::service_service()->getAll());
});

Flight::route('GET /services/@id:[0-9]+', function ($id) {
    Flight::json(Flight::service_service()->getById((int) $id));
});

Flight::route('POST /services', function () {
    $id = Flight::service_service()->add(getRequestBody());
    Flight::json(Flight::service_service()->getById($id), 201);
})->addMiddleware(adminOnly());

Flight::route('PUT /services/@id:[0-9]+', function ($id) {
    Flight::service_service()->update(getRequestBody(), (int) $id);
    Flight::json(Flight::service_service()->getById((int) $id));
})->addMiddleware(adminOnly());

Flight::route('DELETE /services/@id:[0-9]+', function ($id) {
    Flight::service_service()->delete((int) $id);
    Flight::json(['message' => 'Service deleted.']);
})->addMiddleware(adminOnly());
