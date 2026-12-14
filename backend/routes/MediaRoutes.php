<?php

/*
 * Media routes (administrators only). Customers read the files of their own orders
 * with GET /orders/{id}/media. Rules live in services/MediaService.php.
 */

Flight::route('GET /media', function () {
    Flight::json(Flight::media_service()->getAll());
})->addMiddleware(adminOnly());

Flight::route('GET /media/@id:[0-9]+', function ($id) {
    Flight::json(Flight::media_service()->getById((int) $id));
})->addMiddleware(adminOnly());

Flight::route('POST /media', function () {
    $id = Flight::media_service()->add(getRequestBody());
    Flight::json(Flight::media_service()->getById($id), 201);
})->addMiddleware(adminOnly());

Flight::route('PUT /media/@id:[0-9]+', function ($id) {
    Flight::media_service()->update(getRequestBody(), (int) $id);
    Flight::json(Flight::media_service()->getById((int) $id));
})->addMiddleware(adminOnly());

Flight::route('DELETE /media/@id:[0-9]+', function ($id) {
    Flight::media_service()->delete((int) $id);
    Flight::json(['message' => 'Media deleted.']);
})->addMiddleware(adminOnly());
