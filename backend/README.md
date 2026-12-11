# PHP Backend

REST API built with FlightPHP, PDO/MySQL, swagger-php, and firebase/php-jwt.
Protected endpoints require a JWT from `POST /auth/login`
(`Authorization: Bearer <token>`); roles decide what a user may do.

## Requirements

- PHP 8.4 or newer with the `pdo_mysql`, `curl`, `openssl`, and `mbstring`
  extensions (swagger-php 6 and the Symfony 8 packages require PHP 8.4)
- MySQL or MariaDB (for example from XAMPP)
- Composer

## Setup

1. Install the dependencies:

   ```bash
   cd backend
   composer install
   cd ..
   ```

2. Create the local configuration (ignored by Git):

   ```bash
   cp backend/config/config.example.php backend/config/config.php
   ```

   Then edit `backend/config/config.php`:

   | Key | Meaning |
   | --- | --- |
   | `host`, `port`, `database`, `username`, `password`, `charset` | MySQL connection |
   | `weather_api_url`, `geocoding_api_url` | Open-Meteo endpoints |
   | `weather_api_key` | Empty; Open-Meteo needs no key for non-commercial use |
   | `weather_api_timeout` | Timeout of each external call in seconds (5) |
   | `weather_check_days` | Bookings within this many days are checked against the forecast (7) |
   | `ca_bundle_path` | Optional CA certificate file for HTTPS. On XAMPP/Windows use `C:/xampp/apache/bin/curl-ca-bundle.crt` if weather calls fail with "unable to get local issuer certificate". Leave empty on Linux. |
   | `jwt_secret` | Secret for signing tokens (HS256), at least 32 random characters: `php -r "echo bin2hex(random_bytes(32));"`. Never commit it. |
   | `jwt_ttl_hours` | How long a login token stays valid (8) |

3. Import the database:

   ```bash
   mysql -u root -p < database/dronepilot_services.sql
   ```

   A database imported before Milestone 3 only needs the new `orders.location`
   column:

   ```bash
   mysql -u root -p < database/migrations/m3_add_order_location.sql
   ```

4. Start the server, either XAMPP Apache or PHP's built-in server:

   - **Apache (XAMPP):** `backend/.htaccess` sends every request that is not a
     real file to `index.php` and blocks HTTP access to `config/`, `logs/`,
     `vendor/`, and the source folders.
     - API: `http://localhost/web_programming/backend/`
     - Swagger UI: `http://localhost/web_programming/backend/public/v1/docs/`
   - **Built-in server:** run `php -S localhost:8000 server.php` from the
     repository root.
     - API: `http://localhost:8000/backend/`
     - Swagger UI: `http://localhost:8000/backend/public/v1/docs/`

## Architecture

```text
request -> .htaccess / server.php -> backend/index.php (FlightPHP)
        -> RequestLogMiddleware::before   remembers the start time
        -> AuthMiddleware::before         verifies the JWT (401)        protected routes
        -> RoleMiddleware::before         checks the role (403)         protected routes
        -> routes/*Routes.php             reads the request, returns JSON
        -> services/*Service.php          validation, business and ownership rules
        -> dao/*Dao.php                   prepared SQL statements (PDO)
        -> MySQL
        <- RequestLogMiddleware::after    writes the request line to info.log
   on any exception: ErrorHandler -> JSON error + error.log (+ request line in info.log)
```

- Routes never call DAOs; only services do.
- A route declares who may call it: `->addMiddleware(authOnly())` (any logged-in
  user) or `->addMiddleware(adminOnly())` (admins), see `routes/RouteHelpers.php`.
- `BaseService` contains shared CRUD, the 404 check, and validation helpers.
- Errors are `HttpException` objects with a status code. `ErrorHandler` returns
  `{"error": "..."}`. Unexpected errors return a generic 500 and are written to
  `backend/logs/error.log`.

## Authentication and roles

- `POST /auth/register` creates a customer (role User) and returns a token (201).
- `POST /auth/login` checks the password with `password_verify()` and returns
  `{token, expires_at, user}`. Wrong email or password: 401; deactivated account: 403.
- The token is signed with `jwt_secret` (HS256) and contains `sub` (user id),
  `role` (`admin` or `user`), `iat`, and `exp`. `AuthMiddleware` verifies it and
  reloads the account on every request, so a deactivated user loses access
  immediately.
- `GET /auth/me` and `PUT /auth/me`: own profile (name, phone, password).

| Endpoint | Guest | User | Admin |
| --- | --- | --- | --- |
| `GET /`, `GET /weather/*` | yes | yes | yes |
| `GET /services`, `GET /drones` (and `/{id}`) | yes | yes | yes |
| `POST/PUT/DELETE /services`, `/drones` | 401 | 403 | yes |
| `GET/PUT /auth/me` | 401 | yes | yes |
| `GET /orders`, `GET /orders/{id}`, `GET /orders/{id}/media` | 401 | own orders only (403) | all |
| `POST /orders` | 401 | for themselves, booking fields only | yes |
| `PUT /orders/{id}` | 401 | only `{"status":"cancelled"}` on own draft/pending order | yes |
| `DELETE /orders/{id}` | 401 | 403 | yes |
| `/roles`, `/users`, `/media`, `/settings` (CRUD) | 401 | 403 | yes |

## Logging

- `Logger::info()` writes to `backend/logs/info.log`: every request
  (`GET /orders 200 user=1 role=admin 35ms`), logins, registrations, profile
  changes, and Open-Meteo calls.
- `Logger::error()` writes to `backend/logs/error.log`: unhandled exceptions and
  database errors (class, message, file, line), failed logins, rejected
  requests (401/403), and Open-Meteo failures.

## Endpoints

All paths start with `/backend`. Every entity supports:

| Method | Path | Success |
| --- | --- | --- |
| GET | `/{entity}` | 200 |
| GET | `/{entity}/{id}` | 200, or 404 |
| POST | `/{entity}` | 201 with the created record |
| PUT | `/{entity}/{id}` | 200 with the updated record (send only the changed fields) |
| DELETE | `/{entity}/{id}` | 200 `{"message": ...}` |

Entities: `roles`, `users`, `services`, `drones`, `orders`, `media`, `settings`.

Extra endpoints and filters:

- `GET /` - health check
- `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `PUT /auth/me`
- `GET /services?active=true` - only bookable services
- `GET /orders` - an admin gets all orders, a customer only their own
- `GET /orders/{id}/media` - delivered files of one order
- `GET /weather/flight-conditions?city=Sarajevo` - current weather and a flight verdict
- `GET /weather/forecast?city=Mostar&days=5` - daily forecast (1-16 days) with a
  verdict per day

Status codes:

| Code | When |
| --- | --- |
| 400 | Invalid JSON, unknown field, missing required field, wrong type or format, bad weather for a booking |
| 401 | Missing, invalid, or expired token; wrong email or password |
| 403 | Role not allowed, another user's order, a field reserved for admins, deactivated account at login |
| 404 | Record, user, location, or endpoint not found |
| 405 | Method not supported on that path |
| 409 | Duplicate unique value (email, serial number, order number, setting key, role name), record still in use, a completed/cancelled order changed, a built-in role renamed or deleted, an admin deactivating or deleting their own account |
| 500 | Unexpected server error (details only in `error.log`) |
| 503 | Open-Meteo is unavailable or returned invalid data (weather endpoints only) |

## External API: Open-Meteo

`services/WeatherService.php` calls the Open-Meteo geocoding and forecast APIs
(https://open-meteo.com). Every call has a timeout. Network errors, non-200
responses, and invalid JSON are written to `error.log` and become a 503 with a
friendly message. Successful calls are written to `info.log`.

**Booking weather check.** `POST /orders` requires `user_id`, `service_id`,
`title`, `location`, and `scheduled_date`. If the scheduled date is less than
7 days away, `OrderService` checks the hourly forecast for that location from
the booked hour for 3 hours. The order is refused with 400
`"Drones do not fly in this weather..."` when it finds a thunderstorm, snow,
rain, drizzle, fog, wind above 38 km/h, or gusts above 43 km/h. Changing `location` or `scheduled_date`
with PUT repeats the check. If Open-Meteo is down, the order is accepted and the
failure is logged, so bookings keep working.

## Tests

```bash
php backend/test/DaoTest.php
```

The script checks sample reads and creates, updates, and deletes a temporary
setting record. The API endpoints were tested manually with curl and Postman.
