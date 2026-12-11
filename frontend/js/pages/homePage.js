/*
 * Home page (#/home): service and drone catalog from the API and the
 * "Vrijeme za let" weather widget (Open-Meteo through our backend).
 */

// Same rule as WeatherService::findLocation() on the server: letters, space . , ' -
const CITY_PATTERN = /^[\p{L}\p{M} .,'-]+$/u;
const WEEKDAYS = ['ned', 'pon', 'uto', 'sri', 'čet', 'pet', 'sub'];

// Flight verdict from the API -> Bosnian text, colors and icon.
const FLIGHT_STATUS_LABELS = {
    good: { text: 'Uslovi za let su dobri', badge: 'bg-success', card: 'weather-day-good', icon: 'bi-check-circle-fill' },
    caution: { text: 'Letite oprezno', badge: 'bg-warning text-dark', card: 'weather-day-caution', icon: 'bi-exclamation-triangle-fill' },
    not_recommended: { text: 'Let se ne preporučuje', badge: 'bg-danger', card: 'weather-day-bad', icon: 'bi-x-octagon-fill' }
};

// Called by main.js after the view is loaded.
function initHomePage() {
    loadCatalog();

    // A logged-in user does not need to register: the button opens the booking form.
    if (AuthService.isLoggedIn()) {
        const ctaButton = document.getElementById('ctaButton');
        ctaButton.href = '#/profile';
        ctaButton.replaceChildren(createElement('i', 'bi bi-calendar-plus me-2'), 'Rezerviši termin');
    }

    const cityInput = document.getElementById('weatherCity');
    document.getElementById('weatherForm').addEventListener('submit', function (event) {
        event.preventDefault();
        loadWeather(cityInput.value);
    });
    loadWeather(cityInput.value);
}

/* ---------- Catalog ---------- */

// Loads active services and drones and shows them as cards.
async function loadCatalog() {
    const servicesBox = document.getElementById('homeServices');
    const dronesBox = document.getElementById('homeDrones');

    try {
        const [services, drones] = await Promise.all([
            CatalogService.getActiveServices(),
            CatalogService.getDrones()
        ]);
        servicesBox.replaceChildren(...services.map(createServiceCard));
        // Retired drones are not shown to customers.
        dronesBox.replaceChildren(...drones.filter(function (drone) {
            return drone.status !== 'retired';
        }).map(createDroneCard));
    } catch (error) {
        const message = 'Ponuda se trenutno ne može učitati. Pokušajte ponovo za nekoliko minuta.';
        servicesBox.replaceChildren(createElement('div', 'alert alert-warning text-center mb-0', message));
        dronesBox.replaceChildren(createElement('div', 'alert alert-warning text-center mb-0', message));
    }
}

// Card image, or an icon when the record has no image_url; tagText is the small label on the image.
function createCardImage(imageUrl, altText, tagText, placeholderIcon) {
    const wrap = createElement('div', 'card-image-wrap');
    if (imageUrl) {
        const image = createElement('img', 'service-image');
        image.src = imageUrl;
        image.alt = altText;
        wrap.append(image);
    } else {
        const placeholder = createElement('div', 'card-image-placeholder');
        placeholder.append(createElement('i', `bi ${placeholderIcon}`));
        wrap.append(placeholder);
    }
    if (tagText) {
        wrap.append(createElement('span', 'card-tag', tagText));
    }
    return wrap;
}

// Service card with price and a "Rezerviši" button.
function createServiceCard(service) {
    const column = createElement('div', 'col-md-6 col-xl-3');
    const card = createElement('article', 'card service-card h-100 border-0');
    const days = Number(service.duration_days);

    const body = createElement('div', 'card-body p-4 d-flex flex-column');
    body.append(
        createElement('h3', 'h5 fw-bold mb-2', service.name),
        createElement('p', 'text-muted flex-grow-1', service.description || '')
    );

    // A logged-in customer goes to the booking form with this service selected.
    const footer = createElement('div', 'd-flex justify-content-between align-items-center gap-2');
    const bookLink = createElement('a', 'btn btn-primary btn-sm rounded-pill px-3', 'Rezerviši');
    bookLink.href = AuthService.isLoggedIn() ? `#/profile?book=${service.id}` : '#/login';
    footer.append(createElement('strong', 'service-price', formatPrice(service.price)), bookLink);
    body.append(footer);

    card.append(createCardImage(service.image_url, service.name, `${days} ${days === 1 ? 'dan' : 'dana'}`, 'bi-camera-reels'), body);
    column.append(card);
    return column;
}

// Drone card with its status.
function createDroneCard(drone) {
    const column = createElement('div', 'col-md-6 col-xl-4');
    const card = createElement('article', 'card drone-card h-100 border-0');

    const body = createElement('div', 'card-body p-4');
    const heading = createElement('div', 'd-flex justify-content-between align-items-start gap-2 mb-2');
    heading.append(createElement('h3', 'h5 fw-bold mb-0', `${drone.brand} ${drone.model}`), createBadge(DRONE_STATUS_LABELS[drone.status]));
    body.append(heading, createElement('p', 'text-muted mb-0', drone.category || 'Dron'));

    card.append(createCardImage(drone.image_url, `${drone.brand} ${drone.model}`, drone.category, 'bi-airplane-engines'), body);
    column.append(card);
    return column;
}

/* ---------- Weather widget ---------- */

// WMO weather code (Open-Meteo) -> Bosnian text and Bootstrap icon.
function describeWeather(code) {
    if (code === 0) return { text: 'Vedro', icon: 'bi-sun' };
    if (code <= 2) return { text: 'Djelimično oblačno', icon: 'bi-cloud-sun' };
    if (code === 3) return { text: 'Oblačno', icon: 'bi-cloud' };
    if (code === 45 || code === 48) return { text: 'Magla', icon: 'bi-cloud-fog2' };
    if (code >= 51 && code <= 57) return { text: 'Rosulja', icon: 'bi-cloud-drizzle' };
    if (code >= 61 && code <= 67) return { text: 'Kiša', icon: 'bi-cloud-rain' };
    if (code >= 71 && code <= 77) return { text: 'Snijeg', icon: 'bi-snow' };
    if (code >= 80 && code <= 82) return { text: 'Pljuskovi', icon: 'bi-cloud-rain-heavy' };
    if (code === 85 || code === 86) return { text: 'Snježni pljuskovi', icon: 'bi-cloud-snow' };
    if (code >= 95) return { text: 'Grmljavina', icon: 'bi-cloud-lightning-rain' };
    return { text: 'Nepoznato', icon: 'bi-question-circle' };
}

// Shows a loading text or an error message above the weather result.
function setWeatherStatus(message, isError) {
    const status = document.getElementById('weatherStatus');
    status.replaceChildren();
    if (isError) {
        status.append(createElement('div', 'alert alert-warning d-inline-block mb-0', message));
    } else if (message) {
        const loading = createElement('span', '');
        loading.append(createElement('span', 'spinner-border spinner-border-sm me-2'), message);
        status.append(loading);
    }
}

// Validates the city, loads current weather + 5-day forecast and shows them (fallback message on errors).
async function loadWeather(cityValue) {
    const city = cityValue.trim();
    const result = document.getElementById('weatherResult');

    if (city === '' || city.length > 100 || !CITY_PATTERN.test(city)) {
        result.classList.add('d-none');
        setWeatherStatus('Unesite ispravan naziv grada (samo slova, razmak, tačka, zarez, crtica).', true);
        return;
    }

    setWeatherStatus('Učitavanje vremenske prognoze...', false);
    try {
        const [conditions, forecast] = await Promise.all([
            WeatherService.getFlightConditions(city),
            WeatherService.getForecast(city, 5)
        ]);
        if (!result.isConnected) {
            return; // the user already opened another page
        }
        renderCurrentWeather(conditions);
        renderForecast(forecast);
        setWeatherStatus(null, false);
        result.classList.remove('d-none');
    } catch (error) {
        if (!result.isConnected) {
            return;
        }
        result.classList.add('d-none');
        setWeatherStatus(error.status === 404
            ? 'Grad nije pronađen. Provjerite naziv i pokušajte ponovo.'
            : 'Vremenska prognoza trenutno nije dostupna. Pokušajte ponovo za nekoliko minuta.', true);
    }
}

// Card with the current weather, the flight verdict and details.
function renderCurrentWeather(data) {
    const weather = data.weather;
    const description = describeWeather(weather.weather_code);
    const verdict = FLIGHT_STATUS_LABELS[data.flight.status];
    const place = [data.location.name, data.location.country].filter(Boolean).join(', ');

    const main = createElement('div', 'd-flex align-items-center gap-3 mb-3');
    const temperature = createElement('div', '');
    temperature.append(
        createElement('div', 'display-6 fw-bold', formatNumber(weather.temperature, '°C', 0)),
        createElement('div', 'text-muted', description.text)
    );
    main.append(createElement('i', `bi ${description.icon} weather-icon text-primary`), temperature);

    const badge = createElement('span', `badge rounded-pill ${verdict.badge} mb-3 px-3 py-2`);
    badge.append(createElement('i', `bi ${verdict.icon} me-1`), verdict.text);

    const details = createElement('ul', 'list-unstyled small mb-0 weather-details');
    [
        ['Vjetar', formatNumber(weather.wind_speed, 'km/h', 0)],
        ['Udari vjetra', formatNumber(weather.wind_gusts, 'km/h', 0)],
        ['Padavine', formatNumber(weather.precipitation, 'mm')],
        ['Vidljivost', weather.visibility === null ? '-' : formatNumber(weather.visibility / 1000, 'km')],
        ['Oblačnost', formatNumber(weather.cloud_cover, '%', 0)]
    ].forEach(function ([label, value]) {
        const item = createElement('li', 'd-flex justify-content-between py-1');
        item.append(createElement('span', 'text-muted', label), createElement('strong', '', value));
        details.append(item);
    });

    document.getElementById('weatherCurrent').replaceChildren(
        createElement('h3', 'h5 fw-bold mb-1', place),
        createElement('p', 'text-muted small mb-3', 'Trenutno'),
        main, badge, details
    );
}

// One small card per forecast day ("pon 14.12.") with its flight verdict.
function renderForecast(data) {
    const container = document.getElementById('weatherForecast');
    container.replaceChildren();

    data.days.forEach(function (day) {
        const description = describeWeather(day.weather_code);
        const verdict = FLIGHT_STATUS_LABELS[day.flight.status];
        const [year, month, dayOfMonth] = day.date.split('-').map(Number);
        const weekday = WEEKDAYS[new Date(year, month - 1, dayOfMonth).getDay()];

        const verdictLine = createElement('div', 'small fw-semibold mt-2 weather-verdict');
        verdictLine.append(createElement('i', `bi ${verdict.icon} me-1`), verdict.text);

        const body = createElement('div', 'card-body p-3');
        body.append(
            createElement('div', 'fw-semibold', `${weekday} ${dayOfMonth}.${month}.`),
            createElement('i', `bi ${description.icon} fs-2 text-primary d-block my-1`),
            createElement('div', 'small text-muted', description.text),
            createElement('div', 'fw-bold mt-1', `${formatNumber(day.temperature_min, '°', 0)} / ${formatNumber(day.temperature_max, '°', 0)}`),
            createElement('div', 'small text-muted', `Vjetar do ${formatNumber(day.wind_gusts, 'km/h', 0)}`),
            createElement('div', 'small text-muted', `Kiša ${formatNumber(day.precipitation_probability, '%', 0)}`),
            verdictLine
        );

        const card = createElement('div', `card border-0 shadow-sm rounded-4 h-100 text-center weather-day ${verdict.card}`);
        card.append(body);
        const column = createElement('div', 'col-6 col-md-4 col-xl');
        column.append(card);
        container.append(column);
    });
}
