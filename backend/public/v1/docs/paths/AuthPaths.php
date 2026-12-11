<?php

use OpenApi\Attributes as OA;

class AuthPaths
{
    #[OA\Post(
        path: '/auth/register',
        tags: ['Auth'],
        summary: 'Register a customer account',
        description: 'Creates an account with the User role and returns a JWT, so the new customer is logged in. The role and account status cannot be chosen by the visitor.',
        requestBody: new OA\RequestBody(required: true, content: new OA\JsonContent(ref: '#/components/schemas/RegisterInput')),
        responses: [
            new OA\Response(response: 201, description: 'Registered and logged in', content: new OA\JsonContent(ref: '#/components/schemas/AuthResponse')),
            new OA\Response(response: 400, description: 'Invalid data (missing field, invalid email, password shorter than 8 characters, forbidden field)', content: new OA\JsonContent(ref: '#/components/schemas/Error')),
            new OA\Response(response: 409, description: 'Email already registered', content: new OA\JsonContent(ref: '#/components/schemas/Error')),
            new OA\Response(response: 500, description: 'Server error', content: new OA\JsonContent(ref: '#/components/schemas/Error'))
        ]
    )]
    public function register(): void
    {
    }

    #[OA\Post(
        path: '/auth/login',
        tags: ['Auth'],
        summary: 'Log in and get a JWT',
        description: 'Copy the token from the response, click Authorize and paste it. Failed logins are written to error.log.',
        requestBody: new OA\RequestBody(required: true, content: new OA\JsonContent(ref: '#/components/schemas/LoginInput')),
        responses: [
            new OA\Response(response: 200, description: 'Logged in', content: new OA\JsonContent(ref: '#/components/schemas/AuthResponse')),
            new OA\Response(response: 400, description: 'Email or password missing', content: new OA\JsonContent(ref: '#/components/schemas/Error')),
            new OA\Response(response: 401, description: 'Invalid email or password', content: new OA\JsonContent(ref: '#/components/schemas/Error')),
            new OA\Response(response: 403, description: 'Account deactivated', content: new OA\JsonContent(ref: '#/components/schemas/Error'))
        ]
    )]
    public function login(): void
    {
    }

    #[OA\Get(
        path: '/auth/me',
        tags: ['Auth'],
        security: [['bearerAuth' => []]],
        summary: 'Own profile',
        responses: [
            new OA\Response(response: 200, description: 'Profile of the logged-in user', content: new OA\JsonContent(ref: '#/components/schemas/User')),
            new OA\Response(response: 401, description: 'Missing, invalid or expired token', content: new OA\JsonContent(ref: '#/components/schemas/Error'))
        ]
    )]
    public function me(): void
    {
    }

    #[OA\Put(
        path: '/auth/me',
        tags: ['Auth'],
        security: [['bearerAuth' => []]],
        summary: 'Update own profile',
        requestBody: new OA\RequestBody(required: true, content: new OA\JsonContent(ref: '#/components/schemas/ProfileInput')),
        responses: [
            new OA\Response(response: 200, description: 'Updated profile', content: new OA\JsonContent(ref: '#/components/schemas/User')),
            new OA\Response(response: 400, description: 'Invalid data or a field that only an admin can change', content: new OA\JsonContent(ref: '#/components/schemas/Error')),
            new OA\Response(response: 401, description: 'Missing, invalid or expired token', content: new OA\JsonContent(ref: '#/components/schemas/Error'))
        ]
    )]
    public function updateMe(): void
    {
    }
}
