/*
 * Profile page (#/profile): personal dashboard of the logged-in user.
 * Own data (GET /auth/me), booking with the weather check (POST /orders),
 * own orders with cancel and files (GET/PUT /orders), profile edit (PUT /auth/me).
 */

// Same rule as OrderService on the server: only waiting orders can be cancelled.
const CANCELLABLE_STATUSES = ['draft', 'pending'];

// Active services, used for the select box and the order table.
let profileServices = [];

// Called by main.js: fills the header, connects the forms and loads the data.
async function initProfilePage() {
    renderProfileHeader(AuthService.getUser());
    document.getElementById('bookingForm').addEventListener('submit', submitBooking);
    document.getElementById('profileForm').addEventListener('submit', submitProfile);
    setBookingDateMinimum();

    try {
        const [profile, services] = await Promise.all([AuthService.getProfile(), CatalogService.getActiveServices()]);
        profileServices = services;
        fillProfileForm(profile);
        fillServiceSelect(services);
    } catch (error) {
        if (error.status !== 401) { // 401 already opens the login page
            showResult('profileResult', 'danger', 'Podaci profila se ne mogu učitati. Pokušajte ponovo.');
        }
    }

    loadMyOrders();
}

// Initials, greeting, email and role at the top of the page.
function renderProfileHeader(user) {
    document.getElementById('profileAvatar').textContent = `${user.first_name[0]}${user.last_name[0]}`.toUpperCase();
    document.getElementById('profileGreeting').textContent = `Dobrodošli, ${user.first_name}!`;
    document.getElementById('profileEmail').textContent = user.email;
    document.getElementById('profileRole').textContent = user.role === 'admin' ? 'Administrator' : 'Klijent';
}

// Puts the saved profile into the edit form.
function fillProfileForm(profile) {
    document.getElementById('profileFirstName').value = profile.first_name;
    document.getElementById('profileLastName').value = profile.last_name;
    document.getElementById('profilePhone').value = profile.phone || '';
    document.getElementById('profileEmailInput').value = profile.email;
}

// Fills the service select; "Rezerviši" on the home page preselects a service (#/profile?book=2).
function fillServiceSelect(services) {
    const select = document.getElementById('bookingService');
    const placeholder = createElement('option', '', 'Izaberite uslugu');
    placeholder.value = '';
    select.replaceChildren(placeholder);

    services.forEach(function (service) {
        const option = createElement('option', '', `${service.name} (${formatPrice(service.price)})`);
        option.value = service.id;
        select.append(option);
    });

    const preselected = getHashParameter('book');
    if (preselected) {
        select.value = preselected;
    }
}

// The date picker does not allow dates in the past (min = now, local time).
function setBookingDateMinimum() {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    document.getElementById('bookingDate').min = now.toISOString().slice(0, 16);
}

/* ---------- Booking ---------- */

// Validates the form and sends the booking; the server may refuse it because of the weather.
async function submitBooking(event) {
    event.preventDefault();
    const form = event.target;
    hideResult('bookingResult');

    const location = document.getElementById('bookingLocation');
    location.setCustomValidity(CITY_PATTERN.test(location.value.trim()) ? '' : 'invalid');
    if (!form.checkValidity()) {
        form.classList.add('was-validated');
        return;
    }

    const data = {
        service_id: Number(document.getElementById('bookingService').value),
        title: document.getElementById('bookingTitle').value.trim(),
        location: location.value.trim(),
        scheduled_date: document.getElementById('bookingDate').value,
        description: document.getElementById('bookingDescription').value.trim() || null,
        notes: document.getElementById('bookingNotes').value.trim() || null
    };
    // An admin books for a chosen user, so the server needs user_id; here it is the admin's own id.
    const user = AuthService.getUser();
    if (user.role === 'admin') {
        data.user_id = user.id;
    }

    const button = form.querySelector('button[type="submit"]');
    setButtonLoading(button, true, 'Provjera vremena i slanje...');
    try {
        const order = await OrderService.book(data);
        showResult('bookingResult', 'success', `Rezervacija ${order.order_number} je poslana. Javit ćemo vam se s potvrdom.`);
        form.reset();
        form.classList.remove('was-validated');
        loadMyOrders();
    } catch (error) {
        showBookingError(error);
    } finally {
        setButtonLoading(button, false);
    }
}

// A weather refusal gets its own yellow box; other errors a red one.
function showBookingError(error) {
    if (error.message.startsWith('Drones do not fly in this weather')) {
        const box = createElement('div', 'alert alert-warning booking-weather-alert');
        const title = createElement('div', 'fw-bold mb-1');
        title.append(createElement('i', 'bi bi-cloud-lightning-rain me-2'), 'Dron ne leti po ovom vremenu');
        box.append(
            title,
            createElement('div', 'small', translateWeatherRefusal(error.message)),
            createElement('div', 'small mt-2 fw-semibold', 'Izaberite drugi datum ili sat i pokušajte ponovo.')
        );
        const result = document.getElementById('bookingResult');
        result.replaceChildren(box);
        result.classList.remove('d-none');
    } else if (error.status !== 401 && error.status !== 403) {
        showResult('bookingResult', 'danger', error.message);
    }
}

// "Forecast for Mostar on 26.11.2026. at 12:00: Rain expected. (12:00)" -> Bosnian.
function translateWeatherRefusal(message) {
    return message
        .replace('Drones do not fly in this weather. ', '')
        .replace(/^Forecast for (.+?) on (.+?) at (\d{2}:\d{2}):/, 'Prognoza za $1, $2 u $3:')
        .replace(/Thunderstorm expected\./g, 'grmljavina')
        .replace(/Snow expected\./g, 'snijeg')
        .replace(/Rain expected\./g, 'kiša')
        .replace(/Drizzle expected\./g, 'rosulja')
        .replace(/Fog expected\./g, 'magla')
        .replace(/Wind gusts (\d+) km\/h are above the (\d+) km\/h limit\./g, 'udari vjetra $1 km/h (granica $2 km/h)')
        .replace(/Wind (\d+) km\/h is above the (\d+) km\/h limit\./g, 'vjetar $1 km/h (granica $2 km/h)');
}

/* ---------- Own orders ---------- */

// Loads the customer's orders (GET /orders returns only their own).
async function loadMyOrders() {
    try {
        const orders = await OrderService.getMyOrders();
        if (document.getElementById('myOrdersBody')) {
            renderMyOrders(orders);
        }
    } catch (error) {
        if (document.getElementById('myOrdersBody') && error.status !== 401) {
            fillTable('myOrdersBody', [createTableRow(['Narudžbe se trenutno ne mogu učitati.'])], 5);
        }
    }
}

// Statistics cards and the order table with "files" and "cancel" buttons.
function renderMyOrders(orders) {
    const servicesById = indexById(profileServices);

    document.getElementById('statMyOrders').textContent = orders.length;
    document.getElementById('statMyActive').textContent = orders.filter(function (order) {
        return ['pending', 'confirmed', 'in_progress'].includes(order.status);
    }).length;
    document.getElementById('statMyCompleted').textContent = orders.filter(function (order) {
        return order.status === 'completed';
    }).length;

    fillTable('myOrdersBody', orders.map(function (order) {
        const service = servicesById[order.service_id];
        const title = createElement('div', '');
        title.append(
            createElement('div', 'fw-semibold', order.title),
            createElement('div', 'small text-muted', `${order.order_number} · ${service ? service.name : 'Usluga'} · ${order.location || '-'}`)
        );

        const actions = createElement('div', 'd-flex justify-content-end gap-1');
        const filesButton = createElement('button', 'btn btn-sm btn-outline-secondary rounded-pill');
        filesButton.type = 'button';
        filesButton.title = 'Isporučeni materijali';
        filesButton.append(createElement('i', 'bi bi-folder2-open'));
        filesButton.addEventListener('click', function () {
            showOrderMedia(order);
        });
        actions.append(filesButton);

        if (CANCELLABLE_STATUSES.includes(order.status)) {
            const cancelButton = createElement('button', 'btn btn-sm btn-outline-danger rounded-pill', 'Otkaži');
            cancelButton.type = 'button';
            cancelButton.addEventListener('click', function () {
                cancelMyOrder(order, cancelButton);
            });
            actions.append(cancelButton);
        }

        return createTableRow([
            title,
            formatDateTime(order.scheduled_date),
            createBadge(ORDER_STATUS_LABELS[order.status]),
            formatPrice(order.total_price),
            actions
        ], [3, 4]);
    }), 5);
}

// Asks for confirmation and cancels the order (PUT status = cancelled).
async function cancelMyOrder(order, button) {
    if (!confirm(`Otkazati narudžbu ${order.order_number} (${order.title})?`)) {
        return;
    }
    setButtonLoading(button, true, '...');
    try {
        await OrderService.cancel(order.id);
        showNotice(`Narudžba ${order.order_number} je otkazana.`, 'success');
        loadMyOrders();
    } catch (error) {
        setButtonLoading(button, false);
        if (error.status !== 401 && error.status !== 403) {
            showNotice(error.message, 'danger');
        }
    }
}

// Opens a modal with the delivered files of one order.
async function showOrderMedia(order) {
    const body = document.getElementById('mediaModalBody');
    document.getElementById('mediaModalTitle').textContent = `Materijali: ${order.order_number}`;
    body.replaceChildren(createElement('div', 'text-muted', 'Učitavanje...'));
    bootstrap.Modal.getOrCreateInstance(document.getElementById('mediaModal')).show();

    try {
        const files = await OrderService.getMedia(order.id);
        if (files.length === 0) {
            body.replaceChildren(createElement('p', 'text-muted mb-0', 'Za ovu narudžbu još nema isporučenih materijala.'));
            return;
        }
        const list = createElement('ul', 'list-group list-group-flush');
        files.forEach(function (file) {
            const item = createElement('li', 'list-group-item d-flex justify-content-between align-items-center px-0');
            const link = createElement('a', 'text-decoration-none', file.file_name);
            link.href = file.file_url;
            link.target = '_blank';
            item.append(link, createElement('span', 'badge bg-light text-dark', file.file_type || 'fajl'));
            list.append(item);
        });
        body.replaceChildren(list);
    } catch (error) {
        body.replaceChildren(createElement('p', 'text-danger mb-0', 'Materijali se trenutno ne mogu učitati.'));
    }
}

/* ---------- Profile form ---------- */

// Saves name, phone and (optionally) a new password.
async function submitProfile(event) {
    event.preventDefault();
    const form = event.target;
    hideResult('profileResult');

    const password = document.getElementById('profilePassword');
    const confirmation = document.getElementById('profilePasswordConfirm');
    confirmation.setCustomValidity(confirmation.value === password.value ? '' : 'mismatch');
    if (!form.checkValidity()) {
        form.classList.add('was-validated');
        return;
    }

    const data = {
        first_name: document.getElementById('profileFirstName').value.trim(),
        last_name: document.getElementById('profileLastName').value.trim(),
        phone: document.getElementById('profilePhone').value.trim() || null
    };
    if (password.value !== '') {
        data.password = password.value;
    }

    const button = form.querySelector('button[type="submit"]');
    setButtonLoading(button, true, 'Spremanje...');
    try {
        await AuthService.updateProfile(data);
        renderProfileHeader(AuthService.getUser());
        updateNavigation('profile');
        form.reset();
        fillProfileForm({ ...data, email: AuthService.getUser().email });
        form.classList.remove('was-validated');
        showResult('profileResult', 'success', 'Promjene su sačuvane.');
    } catch (error) {
        if (error.status !== 401) {
            showResult('profileResult', 'danger', error.message);
        }
    } finally {
        setButtonLoading(button, false);
    }
}
