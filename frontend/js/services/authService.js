/*
 * Login, registration, logout and the own profile.
 * The JWT and a short user object (id, name, email, role) are kept in localStorage.
 * The role only shows or hides parts of the UI; the backend checks it again on every request.
 */
const AuthService = {
    // The logged-in user, or null.
    getUser() {
        const saved = localStorage.getItem(USER_STORAGE_KEY);
        return saved && getStoredToken() ? JSON.parse(saved) : null;
    },

    // True when a user is logged in.
    isLoggedIn() {
        return this.getUser() !== null;
    },

    // True when the logged-in user is an administrator.
    isAdmin() {
        const user = this.getUser();
        return user !== null && user.role === 'admin';
    },

    // POST /auth/login, then saves the token.
    async login(email, password) {
        const session = await apiPost('auth/login', { email, password });
        this.saveSession(session);
        return session.user;
    },

    // POST /auth/register; the new customer is logged in right away.
    async register(data) {
        const session = await apiPost('auth/register', data);
        this.saveSession(session);
        return session.user;
    },

    // Forgets the token (the JWT simply expires on the server side).
    logout() {
        clearStoredSession();
    },

    // GET /auth/me
    getProfile() {
        return apiGet('auth/me');
    },

    // PUT /auth/me, then updates the saved name.
    async updateProfile(data) {
        const profile = await apiPut('auth/me', data);
        const user = this.getUser();
        user.first_name = profile.first_name;
        user.last_name = profile.last_name;
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
        return profile;
    },

    // Saves the token and the user from the login/registration answer.
    saveSession(session) {
        localStorage.setItem(TOKEN_STORAGE_KEY, session.token);
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(session.user));
    }
};
