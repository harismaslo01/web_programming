<?php

/*
 * Authentication routes. Logic lives in services/AuthService.php.
 *
 *   POST /auth/register  public      create a customer account, returns a token (201)
 *   POST /auth/login     public      returns a token (200), 401 for a wrong email or password
 *   GET  /auth/me        logged in   own profile
 *   PUT  /auth/me        logged in   change own name, phone or password
 */

Flight::route('POST /auth/register', function () {
    Flight::json(Flight::auth_service()->register(getRequestBody()), 201);
});

Flight::route('POST /auth/login', function () {
    Flight::json(Flight::auth_service()->login(getRequestBody()));
});

Flight::route('GET /auth/me', function () {
    Flight::json(Flight::auth_service()->getProfile(currentUser()));
})->addMiddleware(authOnly());

Flight::route('PUT /auth/me', function () {
    Flight::json(Flight::auth_service()->updateProfile(currentUser(), getRequestBody()));
})->addMiddleware(authOnly());
