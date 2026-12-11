/*
 * Orders of the logged-in customer (profile page).
 * The backend makes sure a customer only sees and cancels their own orders.
 */
const OrderService = {
    // GET /orders: for a customer the API returns only their own orders.
    getMyOrders() {
        return apiGet('orders');
    },

    // POST /orders: refused with 400 when the forecast shows bad flying weather.
    book(data) {
        return apiPost('orders', data);
    },

    // PUT /orders/{id} with {"status": "cancelled"} (only draft or pending orders).
    cancel(orderId) {
        return apiPut(`orders/${orderId}`, { status: 'cancelled' });
    },

    // GET /orders/{id}/media: delivered files of one order.
    getMedia(orderId) {
        return apiGet(`orders/${orderId}/media`);
    }
};
