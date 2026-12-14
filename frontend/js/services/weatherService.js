/*
 * Weather endpoints of our backend. The backend calls Open-Meteo,
 * so the browser never talks to the external API directly.
 */
const WeatherService = {
    // GET /weather/flight-conditions?city=...: current weather + flight verdict.
    getFlightConditions(city) {
        return apiGet('weather/flight-conditions', { city });
    },

    // GET /weather/forecast?city=...&days=...: daily forecast + verdict per day.
    getForecast(city, days = 5) {
        return apiGet('weather/forecast', { city, days });
    }
};
