/*
 * Admin panel: create, read, update and delete for every entity.
 * entity is the API resource name: services, orders, drones, users, roles, media, settings.
 */
const AdminService = {
    // GET /<entity>
    list(entity) {
        return apiGet(entity);
    },

    // POST /<entity>
    create(entity, data) {
        return apiPost(entity, data);
    },

    // PUT /<entity>/<id>
    update(entity, id, data) {
        return apiPut(`${entity}/${id}`, data);
    },

    // DELETE /<entity>/<id>
    remove(entity, id) {
        return apiDelete(`${entity}/${id}`);
    },

    // Loads all seven lists at once (they are small), so every table and form can use them.
    async loadAll() {
        const [services, orders, drones, users, roles, media, settings] = await Promise.all([
            this.list('services'), this.list('orders'), this.list('drones'), this.list('users'),
            this.list('roles'), this.list('media'), this.list('settings')
        ]);
        return { services, orders, drones, users, roles, media, settings };
    }
};
