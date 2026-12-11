/*
 * Public catalog for the home page and the booking form (no login needed).
 */
const CatalogService = {
    // GET /services?active=true: only services that can be booked.
    getActiveServices() {
        return apiGet('services', { active: 'true' });
    },

    // GET /drones
    getDrones() {
        return apiGet('drones');
    }
};
