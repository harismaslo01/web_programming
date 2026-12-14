<?php

require_once __DIR__ . '/../config/AppConfig.php';
require_once __DIR__ . '/../config/Logger.php';
require_once __DIR__ . '/../middleware/HttpException.php';

/*
 * External API: Open-Meteo (https://open-meteo.com).
 *   1. current flight conditions for a city   GET /weather/flight-conditions
 *   2. daily forecast for the next days        GET /weather/forecast
 *   3. booking check used by OrderService      checkBookingWeather()
 * Every call has a timeout; failures go to error.log and become a 503 for the client,
 * successful calls go to info.log.
 */
class WeatherService
{
    // Limits for small drones, in km/h.
    private const WIND_CAUTION = 29.0;
    private const WIND_LIMIT = 38.0;
    private const GUST_LIMIT = 43.0;
    // A booked job is checked from its start hour for 3 hours.
    private const FLIGHT_WINDOW_HOURS = 3;

    private string $forecastUrl;
    private string $geocodingUrl;
    private string $apiKey;
    private int $timeout;
    private int $bookingCheckDays;
    private string $caBundlePath;

    // Reads the API settings from config.php.
    public function __construct()
    {
        $this->forecastUrl = AppConfig::get('weather_api_url', 'https://api.open-meteo.com/v1/forecast');
        $this->geocodingUrl = AppConfig::get('geocoding_api_url', 'https://geocoding-api.open-meteo.com/v1/search');
        $this->apiKey = (string) AppConfig::get('weather_api_key', '');
        $this->timeout = (int) AppConfig::get('weather_api_timeout', 5);
        $this->bookingCheckDays = (int) AppConfig::get('weather_check_days', 7);
        $this->caBundlePath = (string) AppConfig::get('ca_bundle_path', '');
    }

    // Current weather of a city plus a flight verdict.
    public function getFlightConditions(string $city): array
    {
        $location = $this->findLocation($city);
        $response = $this->requestJson($this->forecastUrl, [
            'latitude' => $location['latitude'],
            'longitude' => $location['longitude'],
            'current' => 'temperature_2m,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_gusts_10m,visibility',
            'wind_speed_unit' => 'kmh',
            'timezone' => 'auto'
        ]);

        $current = $response['current'] ?? null;
        if (!is_array($current)) {
            Logger::error('Open-Meteo returned a response without current weather data.');
            throw new HttpException(503, 'Weather data is currently unavailable. Please try again later.');
        }

        $weather = [
            'time' => $current['time'] ?? null,
            'temperature' => $current['temperature_2m'] ?? null,
            'wind_speed' => $current['wind_speed_10m'] ?? null,
            'wind_gusts' => $current['wind_gusts_10m'] ?? null,
            'precipitation' => $current['precipitation'] ?? null,
            'cloud_cover' => $current['cloud_cover'] ?? null,
            'visibility' => $current['visibility'] ?? null,
            'weather_code' => $current['weather_code'] ?? null
        ];

        return [
            'location' => $location,
            'weather' => $weather,
            'flight' => $this->evaluateFlight($weather),
            'source' => 'Open-Meteo.com'
        ];
    }

    // Daily forecast for 1-16 days, each day with a flight verdict.
    public function getForecast(string $city, mixed $days = 5): array
    {
        $days = filter_var($days, FILTER_VALIDATE_INT);
        if ($days === false || $days < 1 || $days > 16) {
            throw new HttpException(400, 'The days parameter must be between 1 and 16.');
        }

        $location = $this->findLocation($city);
        $response = $this->requestJson($this->forecastUrl, [
            'latitude' => $location['latitude'],
            'longitude' => $location['longitude'],
            'daily' => 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,'
                . 'wind_speed_10m_max,wind_gusts_10m_max',
            'wind_speed_unit' => 'kmh',
            'timezone' => 'auto',
            'forecast_days' => $days
        ]);

        $daily = $response['daily'] ?? null;
        if (!is_array($daily) || !isset($daily['time'])) {
            Logger::error('Open-Meteo returned a response without daily forecast data.');
            throw new HttpException(503, 'Weather forecast is currently unavailable. Please try again later.');
        }

        // Open-Meteo returns one array per value; this turns them into one array per day.
        $forecast = [];
        foreach ($daily['time'] as $i => $date) {
            $day = [
                'date' => $date,
                'weather_code' => $daily['weather_code'][$i] ?? null,
                'temperature_min' => $daily['temperature_2m_min'][$i] ?? null,
                'temperature_max' => $daily['temperature_2m_max'][$i] ?? null,
                'precipitation_probability' => $daily['precipitation_probability_max'][$i] ?? null,
                'wind_speed' => $daily['wind_speed_10m_max'][$i] ?? null,
                'wind_gusts' => $daily['wind_gusts_10m_max'][$i] ?? null
            ];
            $day['flight'] = $this->evaluateFlight($day);
            $forecast[] = $day;
        }

        return ['location' => $location, 'days' => $forecast, 'source' => 'Open-Meteo.com'];
    }

    /*
     * Checks the hourly forecast for a booking (start hour + 2 more hours).
     * Returns can_fly and reasons such as "Rain expected. (10:00, 11:00)".
     * Dates further than weather_check_days are not checked (no reliable forecast yet).
     */
    public function checkBookingWeather(string $locationName, string $scheduledDate): array
    {
        $start = new DateTime($scheduledDate);
        if ($start->getTimestamp() - time() >= $this->bookingCheckDays * 86400) {
            return ['checked' => false, 'can_fly' => true, 'reasons' => []];
        }

        try {
            $location = $this->findLocation($locationName);
        } catch (HttpException $exception) {
            if ($exception->getStatusCode() === 404) {
                throw new HttpException(400, sprintf('The location "%s" was not found. Enter a city or place name.', $locationName));
            }
            throw $exception;
        }

        $end = (clone $start)->modify('+' . (self::FLIGHT_WINDOW_HOURS - 1) . ' hours');
        $response = $this->requestJson($this->forecastUrl, [
            'latitude' => $location['latitude'],
            'longitude' => $location['longitude'],
            'hourly' => 'weather_code,wind_speed_10m,wind_gusts_10m',
            'wind_speed_unit' => 'kmh',
            'timezone' => 'auto',
            'start_hour' => $start->format('Y-m-d\TH:00'),
            'end_hour' => $end->format('Y-m-d\TH:00')
        ]);

        $hourly = $response['hourly'] ?? null;
        if (!is_array($hourly) || empty($hourly['time'])) {
            Logger::error('Open-Meteo returned a response without hourly forecast data.');
            throw new HttpException(503, 'Weather forecast is currently unavailable. Please try again later.');
        }

        // Groups the hours per reason: "Rain expected." => ["10:00", "11:00"].
        $hoursByReason = [];
        foreach ($hourly['time'] as $i => $time) {
            $weather = [
                'weather_code' => $hourly['weather_code'][$i] ?? null,
                'wind_speed' => $hourly['wind_speed_10m'][$i] ?? null,
                'wind_gusts' => $hourly['wind_gusts_10m'][$i] ?? null
            ];
            foreach ($this->evaluateFlight($weather)['blocking'] as $reason) {
                $hoursByReason[$reason][] = substr($time, 11, 5);
            }
        }

        $reasons = [];
        foreach ($hoursByReason as $reason => $hours) {
            $reasons[] = sprintf('%s (%s)', $reason, implode(', ', $hours));
        }

        return ['checked' => true, 'can_fly' => $reasons === [], 'reasons' => $reasons, 'location' => $location];
    }

    /*
     * Business rule: weather -> flight verdict.
     * blocking = the drone does not fly (storm, snow, rain, drizzle, fog, wind or gusts over the limit),
     * warning = fly carefully (strong wind). Status: good, caution or not_recommended.
     */
    private function evaluateFlight(array $weather): array
    {
        $blocking = [];
        $warnings = [];
        $code = $weather['weather_code'] ?? null;
        $wind = $weather['wind_speed'] ?? null;
        $gusts = $weather['wind_gusts'] ?? null;

        // WMO weather codes used by Open-Meteo.
        if ($code !== null) {
            $code = (int) $code;
            if ($code >= 95) {
                $blocking[] = 'Thunderstorm expected.';
            } elseif (($code >= 71 && $code <= 77) || $code === 85 || $code === 86) {
                $blocking[] = 'Snow expected.';
            } elseif (($code >= 61 && $code <= 67) || ($code >= 80 && $code <= 82)) {
                $blocking[] = 'Rain expected.';
            } elseif ($code >= 51 && $code <= 57) {
                $blocking[] = 'Drizzle expected.';
            } elseif ($code === 45 || $code === 48) {
                $blocking[] = 'Fog expected.';
            }
        }

        if ($wind !== null && $wind > self::WIND_LIMIT) {
            $blocking[] = sprintf('Wind %.0f km/h is above the %.0f km/h limit.', $wind, self::WIND_LIMIT);
        } elseif ($wind !== null && $wind > self::WIND_CAUTION) {
            $warnings[] = sprintf('Strong wind (%.0f km/h).', $wind);
        }

        if ($gusts !== null && $gusts > self::GUST_LIMIT) {
            $blocking[] = sprintf('Wind gusts %.0f km/h are above the %.0f km/h limit.', $gusts, self::GUST_LIMIT);
        }

        return [
            'status' => $blocking !== [] ? 'not_recommended' : ($warnings !== [] ? 'caution' : 'good'),
            'can_fly' => $blocking === [],
            'reasons' => array_merge($blocking, $warnings),
            'blocking' => $blocking
        ];
    }

    // Finds the coordinates of a city with the Open-Meteo geocoding API (404 if unknown).
    private function findLocation(string $city): array
    {
        $city = trim($city);
        if ($city === '' || mb_strlen($city) > 100 || !preg_match("/^[\\p{L}\\p{M} .,'\\-]+$/u", $city)) {
            throw new HttpException(400, 'Please enter a valid city or place name.');
        }

        // "Sarajevo, Bosnia" -> "Sarajevo"; the API expects only the place name.
        $searchName = trim(explode(',', $city)[0]);
        $response = $this->requestJson($this->geocodingUrl, ['name' => $searchName, 'count' => 1, 'format' => 'json']);

        if (empty($response['results'][0])) {
            throw new HttpException(404, sprintf('Location "%s" was not found.', $city));
        }

        $place = $response['results'][0];
        return [
            'name' => $place['name'] ?? $searchName,
            'country' => $place['country'] ?? null,
            'latitude' => (float) $place['latitude'],
            'longitude' => (float) $place['longitude']
        ];
    }

    // Calls the API with cURL and a timeout, logs the result and returns the decoded JSON (503 on any failure).
    private function requestJson(string $url, array $query): array
    {
        if ($this->apiKey !== '') {
            $query['apikey'] = $this->apiKey;
        }
        $fullUrl = $url . '?' . http_build_query($query);
        // The API key is never written to the logs.
        $logUrl = $this->apiKey !== '' ? str_replace($this->apiKey, '***', $fullUrl) : $fullUrl;
        $startedAt = microtime(true);

        $curl = curl_init($fullUrl);
        curl_setopt_array($curl, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => $this->timeout,
            CURLOPT_TIMEOUT => $this->timeout
        ]);
        // Windows PHP may need a CA certificate file for HTTPS (ca_bundle_path in config.php).
        if ($this->caBundlePath !== '' && is_file($this->caBundlePath)) {
            curl_setopt($curl, CURLOPT_CAINFO, $this->caBundlePath);
        }
        $body = curl_exec($curl);
        $statusCode = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
        $curlError = curl_error($curl);
        $duration = (int) round((microtime(true) - $startedAt) * 1000);

        if ($body === false) {
            Logger::error(sprintf('External API failure GET %s: %s', $logUrl, $curlError));
            throw new HttpException(503, 'The weather service is not responding right now. Please try again in a few minutes.');
        }
        if ($statusCode !== 200) {
            Logger::error(sprintf('External API failure GET %s returned HTTP %d (%dms)', $logUrl, $statusCode, $duration));
            throw new HttpException(503, 'The weather service returned an error. Please try again later.');
        }

        $data = json_decode($body, true);
        if (!is_array($data)) {
            Logger::error(sprintf('External API failure GET %s returned invalid JSON (%dms)', $logUrl, $duration));
            throw new HttpException(503, 'The weather service returned invalid data. Please try again later.');
        }

        Logger::info(sprintf('External API GET %s 200 %dms', $logUrl, $duration));
        return $data;
    }
}
