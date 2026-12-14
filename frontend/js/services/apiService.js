/*
 * Shared AJAX helper for our REST API (backend/). Only the files in services/ call it.
 * - The JWT from the login is sent with every request: "Authorization: Bearer <token>".
 * - 401: the session is cleared and main.js opens the login page ("dronepilot:unauthorized").
 * - 403: main.js shows a "no permission" message ("dronepilot:forbidden").
 */
const API_BASE_URL = 'backend/';
const TOKEN_STORAGE_KEY = 'dronepilot_token';
const USER_STORAGE_KEY = 'dronepilot_user';

// Error with the HTTP status (0 = no connection to the server).
class ApiError extends Error {
    constructor(message, status) {
        super(message);
        this.status = status;
    }
}

// The saved JWT, or null when nobody is logged in.
function getStoredToken() {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
}

// Removes the token and the saved user (logout or expired session).
function clearStoredSession() {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
}

// Sends one request with fetch() and returns the JSON answer, or throws ApiError.
async function apiRequest(method, path, options = {}) {
    const url = new URL(path, new URL(API_BASE_URL, window.location.href));
    Object.entries(options.params || {}).forEach(function ([key, value]) {
        url.searchParams.set(key, value);
    });

    const headers = { Accept: 'application/json' };
    const token = getStoredToken();
    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }
    const fetchOptions = { method, headers };
    if (options.body !== undefined) {
        headers['Content-Type'] = 'application/json';
        fetchOptions.body = JSON.stringify(options.body);
    }

    let response;
    try {
        response = await fetch(url, fetchOptions);
    } catch (error) {
        throw new ApiError('Nema veze sa serverom.', 0);
    }

    const data = await response.json().catch(function () {
        return null;
    });

    if (!response.ok) {
        // The API answers errors as {"error": "..."}.
        const message = data && data.error ? data.error : `HTTP ${response.status}`;
        // Only a request with a token means "session over"; a wrong password on the login form is a normal 401.
        if (response.status === 401 && token) {
            clearStoredSession();
            window.dispatchEvent(new CustomEvent('dronepilot:unauthorized'));
        } else if (response.status === 403 && token) {
            window.dispatchEvent(new CustomEvent('dronepilot:forbidden'));
        }
        throw new ApiError(message, response.status);
    }

    return data;
}

// GET with optional query parameters, e.g. apiGet('weather/forecast', { city: 'Mostar' }).
function apiGet(path, params = {}) {
    return apiRequest('GET', path, { params });
}

// POST with a JSON body.
function apiPost(path, body) {
    return apiRequest('POST', path, { body });
}

// PUT with a JSON body.
function apiPut(path, body) {
    return apiRequest('PUT', path, { body });
}

// DELETE.
function apiDelete(path) {
    return apiRequest('DELETE', path);
}
