<?php

/*
 * Drone routes. Anyone can read (home page catalog); only administrators create, update and delete.
 * Validation and business rules live in services/DroneService.php.
 */

Flight::route('GET /drones', function () {
    Flight::json(Flight::drone_service()->getAll());
});

Flight::route('GET /drones/@id:[0-9]+', function ($id) {
    $drone = Flight::drone_service()->getById((int) $id);
    Flight::json($drone);
});

Flight::route('POST /drones', function () {
    $id = Flight::drone_service()->add(getRequestBody());
    Flight::json(Flight::drone_service()->getById($id), 201);
})->addMiddleware(adminOnly());

Flight::route('PUT /drones/@id:[0-9]+', function ($id) {
    Flight::drone_service()->update(getRequestBody(), (int) $id);
    Flight::json(Flight::drone_service()->getById((int) $id));
})->addMiddleware(adminOnly());

Flight::route('DELETE /drones/@id:[0-9]+', function ($id) {
    Flight::drone_service()->delete((int) $id);
    Flight::json(['message' => 'Drone deleted.']);
})->addMiddleware(adminOnly());
