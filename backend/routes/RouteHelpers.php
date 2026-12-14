<?php

// The JSON request body as an array (400 if the body is not valid JSON).
function getRequestBody(): array
{
    $request = Flight::request();
    if ($request->getBody() !== '' && json_decode($request->getBody()) === null) {
        throw new HttpException(400, 'The request body must be valid JSON.');
    }
    return $request->data->getData();
}

// Middleware for routes that any logged-in user may call: ->addMiddleware(authOnly()).
function authOnly(): array
{
    return [new AuthMiddleware(), new RoleMiddleware(['admin', 'user'])];
}

// Middleware for administrator routes: ->addMiddleware(adminOnly()).
function adminOnly(): array
{
    return [new AuthMiddleware(), new RoleMiddleware('admin')];
}

// The logged-in user stored by AuthMiddleware: id, email, role, first_name, last_name.
function currentUser(): array
{
    return Flight::get('auth_user');
}
