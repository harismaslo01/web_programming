<?php

/*
 * Order routes (any logged-in user). A customer sees, books and cancels only their own orders;
 * an administrator manages all of them. Deleting is for administrators only.
 * Rules live in services/OrderService.php.
 */

Flight::route('GET /orders', function () {
    Flight::json(Flight::order_service()->getAllFor(currentUser()));
})->addMiddleware(authOnly());

Flight::route('GET /orders/@id:[0-9]+', function ($id) {
    Flight::json(Flight::order_service()->getByIdFor((int) $id, currentUser()));
})->addMiddleware(authOnly());

Flight::route('POST /orders', function () {
    $id = Flight::order_service()->addFor(getRequestBody(), currentUser());
    Flight::json(Flight::order_service()->getById($id), 201);
})->addMiddleware(authOnly());

Flight::route('PUT /orders/@id:[0-9]+', function ($id) {
    Flight::order_service()->updateFor(getRequestBody(), (int) $id, currentUser());
    Flight::json(Flight::order_service()->getById((int) $id));
})->addMiddleware(authOnly());

Flight::route('DELETE /orders/@id:[0-9]+', function ($id) {
    Flight::order_service()->delete((int) $id);
    Flight::json(['message' => 'Order deleted.']);
})->addMiddleware(adminOnly());

// Delivered files of one order (customers: own orders only).
Flight::route('GET /orders/@id:[0-9]+/media', function ($id) {
    Flight::json(Flight::media_service()->getByOrderIdFor((int) $id, currentUser()));
})->addMiddleware(authOnly());
