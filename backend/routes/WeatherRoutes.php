<?php

/*
 * External API endpoints (Open-Meteo through services/WeatherService.php). Public.
 *   GET /weather/flight-conditions?city=Sarajevo     current weather + flight verdict
 *   GET /weather/forecast?city=Sarajevo&days=5       daily forecast + verdict per day
 */

// Reads the required ?city= parameter (400 if missing).
function getCityParameter(): string
{
    $city = Flight::request()->query['city'] ?? null;
    if (!is_string($city)) {
        throw new HttpException(400, 'The city parameter is required.');
    }
    return $city;
}

Flight::route('GET /weather/flight-conditions', function () {
    Flight::json(Flight::weather_service()->getFlightConditions(getCityParameter()));
});

Flight::route('GET /weather/forecast', function () {
    $days = Flight::request()->query['days'] ?? 5;
    Flight::json(Flight::weather_service()->getForecast(getCityParameter(), $days));
});
