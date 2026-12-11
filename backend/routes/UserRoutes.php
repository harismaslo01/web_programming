<?php

/*
 * User routes (administrators only). Users edit their own profile through /auth/me.
 * Rules live in services/UserService.php.
 */

Flight::route('GET /users', function () {
    Flight::json(Flight::user_service()->getAll());
})->addMiddleware(adminOnly());

Flight::route('GET /users/@id:[0-9]+', function ($id) {
    Flight::json(Flight::user_service()->getById((int) $id));
})->addMiddleware(adminOnly());

Flight::route('POST /users', function () {
    $id = Flight::user_service()->add(getRequestBody());
    Flight::json(Flight::user_service()->getById($id), 201);
})->addMiddleware(adminOnly());

Flight::route('PUT /users/@id:[0-9]+', function ($id) {
    Flight::user_service()->updateFor(getRequestBody(), (int) $id, currentUser());
    Flight::json(Flight::user_service()->getById((int) $id));
})->addMiddleware(adminOnly());

Flight::route('DELETE /users/@id:[0-9]+', function ($id) {
    Flight::user_service()->deleteFor((int) $id, currentUser());
    Flight::json(['message' => 'User deleted.']);
})->addMiddleware(adminOnly());
