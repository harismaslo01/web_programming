/*
 * Admin panel (#/admin?section=...): statistics and full CRUD for all seven entities.
 * Data comes from AdminService (frontend/js/services/adminService.js); every change goes to the
 * REST API, which checks the admin role again (RoleMiddleware) and validates the data (services).
 *
 * One Bootstrap modal (#entityModal) is used for creating and editing every entity.
 * Its fields come from getAdminFormFields(), which follows the validation of the backend services.
 */

const ADMIN_SECTIONS = {
    dashboard: { title: 'Kontrolna tabla' },
    orders: { title: 'Narudžbe', entity: 'orders', addLabel: 'Nova narudžba', noun: 'narudžbu' },
    services: { title: 'Usluge', entity: 'services', addLabel: 'Nova usluga', noun: 'uslugu' },
    drones: { title: 'Dronovi', entity: 'drones', addLabel: 'Novi dron', noun: 'dron' },
    clients: { title: 'Korisnici', entity: 'users', addLabel: 'Novi korisnik', noun: 'korisnika' },
    media: { title: 'Mediji', entity: 'media', addLabel: 'Novi fajl', noun: 'fajl' },
    roles: { title: 'Uloge', entity: 'roles', addLabel: 'Nova uloga', noun: 'ulogu' },
    settings: { title: 'Postavke', entity: 'settings', addLabel: 'Nova postavka', noun: 'postavku' }
};

// Same list as MediaService::ALLOWED_TYPES on the server.
const MEDIA_TYPES = [
    'image/jpeg', 'image/png', 'image/webp', 'image/tiff',
    'video/mp4', 'video/quicktime', 'application/pdf', 'application/zip'
];

// Data loaded once per visit of the admin page; tables and forms read from it.
let adminData = null;
// The record being edited in the modal (null when creating) and the initial input values.
let adminFormState = null;

/* ---------- Page start ---------- */

// Called by main.js: marks the open section, connects the buttons and loads the data.
async function initAdminPage() {
    const section = getAdminSection();
    const config = ADMIN_SECTIONS[section];

    app.querySelectorAll('[data-admin-link]').forEach(function (link) {
        link.classList.toggle('active', link.dataset.adminLink === section);
    });
    document.getElementById('adminTitle').textContent = config.title;
    app.querySelectorAll('[data-admin-section]').forEach(function (element) {
        element.classList.toggle('d-none', element.dataset.adminSection !== section);
    });

    const addButton = document.getElementById('adminAddButton');
    addButton.classList.toggle('d-none', !config.entity);
    if (config.entity) {
        document.getElementById('adminAddLabel').textContent = config.addLabel;
        addButton.addEventListener('click', function () {
            openEntityForm(section, null);
        });
    }

    document.getElementById('entityForm').addEventListener('submit', submitEntityForm);
    document.getElementById('orderStatusFilter').addEventListener('change', function () {
        if (adminData) {
            renderAdminOrders();
        }
    });

    await loadAdminData(section);
}

// The section from #/admin?section=..., or "dashboard".
function getAdminSection() {
    const section = getHashParameter('section');
    return Object.prototype.hasOwnProperty.call(ADMIN_SECTIONS, section) ? section : 'dashboard';
}

// Loads all entities through AdminService and draws the open section.
async function loadAdminData(section) {
    setAdminStatus('Učitavanje podataka...', false);
    try {
        const data = await AdminService.loadAll();
        // The user may have opened another page while the data was loading.
        if (!document.getElementById('adminTitle')) {
            return;
        }
        adminData = data;
        setAdminStatus(null, false);
        renderAdminSection(section);
    } catch (error) {
        if (error.status === 401) {
            return; // main.js already opens the login page
        }
        setAdminStatus('Podaci se trenutno ne mogu učitati. Provjerite da li backend i baza rade.', true);
    }
}

// Loading text or error message above the tables.
function setAdminStatus(message, isError) {
    const status = document.getElementById('adminStatus');
    status.replaceChildren();
    if (message) {
        status.append(createElement('div', isError ? 'alert alert-warning mb-0' : 'text-muted', message));
    }
}

// Calls the draw function of one section.
function renderAdminSection(section) {
    const renderers = {
        dashboard: renderAdminDashboard,
        orders: renderAdminOrders,
        services: renderAdminServices,
        drones: renderAdminDrones,
        clients: renderAdminClients,
        media: renderAdminMedia,
        roles: renderAdminRoles,
        settings: renderAdminSettings
    };
    renderers[section]();
}

/* Edit and delete buttons for one table row. */
function createRowActions(section, record) {
    const actions = createElement('div', 'd-flex justify-content-end gap-1');

    const editButton = createElement('button', 'btn btn-sm btn-outline-primary rounded-pill');
    editButton.type = 'button';
    editButton.title = 'Uredi';
    editButton.append(createElement('i', 'bi bi-pencil'));
    editButton.addEventListener('click', function () {
        openEntityForm(section, record);
    });

    const deleteButton = createElement('button', 'btn btn-sm btn-outline-danger rounded-pill');
    deleteButton.type = 'button';
    deleteButton.title = 'Obriši';
    deleteButton.append(createElement('i', 'bi bi-trash'));
    deleteButton.addEventListener('click', function () {
        deleteRecord(section, record);
    });

    actions.append(editButton, deleteButton);
    return actions;
}

// Short name of a record for titles and confirm dialogs.
function getRecordLabel(section, record) {
    switch (section) {
        case 'orders': return `${record.order_number} ${record.title}`;
        case 'drones': return `${record.brand} ${record.model}`;
        case 'clients': return fullName(record);
        case 'media': return record.file_name;
        case 'settings': return record.key_name;
        default: return record.name;
    }
}

/* ---------- Sections ---------- */

// Statistic cards, the 5 latest orders and orders per status.
function renderAdminDashboard() {
    const { orders, users, drones, services, roles } = adminData;
    const usersById = indexById(users);
    const servicesById = indexById(services);
    const userRole = roles.find(function (role) {
        return role.name === 'User';
    });
    const clients = users.filter(function (user) {
        return userRole && user.role_id === userRole.id;
    });

    const activeOrders = orders.filter(function (order) {
        return ['pending', 'confirmed', 'in_progress'].includes(order.status);
    });
    const revenue = orders
        .filter(function (order) {
            return order.status === 'completed';
        })
        .reduce(function (sum, order) {
            return sum + Number(order.total_price);
        }, 0);

    document.getElementById('statOrders').textContent = orders.length;
    document.getElementById('statOrdersHint').textContent = `${activeOrders.length} aktivnih`;
    document.getElementById('statRevenue').textContent = formatAmount(revenue);
    document.getElementById('statClients').textContent = clients.length;
    document.getElementById('statClientsHint').textContent =
        `${clients.filter(function (user) { return user.is_active; }).length} aktivnih naloga`;
    document.getElementById('statDrones').textContent = drones.length;
    document.getElementById('statDronesHint').textContent =
        `${drones.filter(function (drone) { return drone.status === 'available'; }).length} dostupno`;

    // Five orders with the latest scheduled date.
    const latestOrders = orders
        .slice()
        .sort(function (a, b) {
            return String(b.scheduled_date).localeCompare(String(a.scheduled_date));
        })
        .slice(0, 5);
    fillTable('recentOrdersBody', latestOrders.map(function (order) {
        return createTableRow([
            fullName(usersById[order.user_id]),
            servicesById[order.service_id] ? servicesById[order.service_id].name : '-',
            createBadge(ORDER_STATUS_LABELS[order.status]),
            formatDateTime(order.scheduled_date)
        ]);
    }), 4);

    // Orders per status with a bar showing the share.
    const list = document.getElementById('orderStatusList');
    list.replaceChildren();
    Object.entries(ORDER_STATUS_LABELS).forEach(function ([status, label]) {
        const count = orders.filter(function (order) {
            return order.status === status;
        }).length;
        const percent = orders.length ? Math.round((count / orders.length) * 100) : 0;

        const item = createElement('li', '');
        const header = createElement('div', 'd-flex justify-content-between small mb-1');
        header.append(createElement('span', '', label.text), createElement('strong', '', String(count)));
        const bar = createElement('div', 'progress status-progress');
        const fill = createElement('div', `progress-bar bg-${label.color}`);
        fill.style.width = `${percent}%`;
        bar.append(fill);
        item.append(header, bar);
        list.append(item);
    });
}

// Order table with the status filter.
function renderAdminOrders() {
    const { orders, users, services } = adminData;
    const usersById = indexById(users);
    const servicesById = indexById(services);
    const filter = document.getElementById('orderStatusFilter').value;

    const visibleOrders = orders
        .filter(function (order) {
            return filter === '' || order.status === filter;
        })
        .sort(function (a, b) {
            return String(b.scheduled_date).localeCompare(String(a.scheduled_date));
        });

    document.getElementById('ordersCount').textContent =
        `Prikazano ${visibleOrders.length} od ${orders.length} narudžbi`;

    fillTable('ordersBody', visibleOrders.map(function (order) {
        return createTableRow([
            createElement('span', 'font-monospace small', order.order_number),
            order.title,
            fullName(usersById[order.user_id]),
            servicesById[order.service_id] ? servicesById[order.service_id].name : '-',
            order.location,
            formatDateTime(order.scheduled_date),
            createBadge(ORDER_STATUS_LABELS[order.status]),
            formatPrice(order.total_price),
            createRowActions('orders', order)
        ], [7, 8]);
    }), 9);
}

// Service table with the number of orders per service.
function renderAdminServices() {
    const { services, orders } = adminData;
    fillTable('servicesBody', services.map(function (service) {
        const orderCount = orders.filter(function (order) {
            return order.service_id === service.id;
        }).length;
        return createTableRow([
            createElement('strong', '', service.name),
            service.description,
            formatPrice(service.price),
            `${service.duration_days} ${service.duration_days === 1 ? 'dan' : 'dana'}`,
            orderCount,
            createBadge(service.active
                ? { text: 'Aktivna', color: 'success' }
                : { text: 'Neaktivna', color: 'secondary' }),
            createRowActions('services', service)
        ], [2, 6]);
    }), 7);
}

// Drone table.
function renderAdminDrones() {
    fillTable('dronesBody', adminData.drones.map(function (drone) {
        return createTableRow([
            createElement('strong', '', `${drone.brand} ${drone.model}`),
            drone.category,
            createElement('span', 'font-monospace small', drone.serial_number),
            createBadge(DRONE_STATUS_LABELS[drone.status]),
            drone.battery_level === null ? '-' : `${drone.battery_level}%`,
            formatDateTime(drone.last_service_date),
            createRowActions('drones', drone)
        ], [6]);
    }), 7);
}

// User table with role, order count and account status.
function renderAdminClients() {
    const { users, roles, orders } = adminData;
    const rolesById = indexById(roles);
    fillTable('clientsBody', users.map(function (user) {
        const orderCount = orders.filter(function (order) {
            return order.user_id === user.id;
        }).length;
        const role = rolesById[user.role_id];
        return createTableRow([
            createElement('strong', '', fullName(user)),
            user.email,
            user.phone,
            createBadge(role && role.name === 'Admin'
                ? { text: 'Admin', color: 'primary' }
                : { text: role ? role.name : '-', color: 'secondary' }),
            orderCount,
            createBadge(user.is_active
                ? { text: 'Aktivan', color: 'success' }
                : { text: 'Deaktiviran', color: 'danger' }),
            createRowActions('clients', user)
        ], [6]);
    }), 7);
}

// Media table with links to the files.
function renderAdminMedia() {
    const ordersById = indexById(adminData.orders);
    fillTable('mediaBody', adminData.media.map(function (file) {
        const link = createElement('a', 'fw-semibold text-decoration-none', file.file_name);
        link.href = file.file_url;
        link.target = '_blank';
        link.rel = 'noopener';
        const order = ordersById[file.order_id];
        return createTableRow([
            link,
            order ? `${order.order_number} ${order.title}` : `#${file.order_id}`,
            createElement('span', 'badge bg-light text-dark', file.file_type || '-'),
            formatDateTime(file.uploaded_at),
            createRowActions('media', file)
        ], [4]);
    }), 5);
}

// Role table with the number of users per role.
function renderAdminRoles() {
    fillTable('rolesBody', adminData.roles.map(function (role) {
        const userCount = adminData.users.filter(function (user) {
            return user.role_id === role.id;
        }).length;
        return createTableRow([
            createElement('strong', '', role.name),
            role.description,
            userCount,
            createRowActions('roles', role)
        ], [3]);
    }), 4);
}

// Settings table.
function renderAdminSettings() {
    fillTable('settingsBody', adminData.settings.map(function (setting) {
        return createTableRow([
            createElement('span', 'font-monospace small', setting.key_name),
            createElement('strong', '', setting.value_text || '-'),
            setting.description,
            createRowActions('settings', setting)
        ], [3]);
    }), 4);
}

/* ---------- Form fields per entity (rules follow the backend services) ---------- */

/*
 * Field options:
 *   type        text, email, password, number, textarea, select, checkbox, date, datetime-local
 *   required    required on create (and on edit, except for password)
 *   nullable    an emptied optional field is sent as null on edit (the server accepts null)
 *   numeric     select values are ids and are sent as numbers
 *   col         Bootstrap column width (1-12), default 12
 */
function getAdminFormFields(section) {
    const { users, services, drones, roles, orders } = adminData;
    const fieldsBySection = {
        orders: [
            { name: 'user_id', label: 'Klijent', type: 'select', numeric: true, required: true, col: 6,
                options: users.map(function (user) { return [user.id, `${fullName(user)} (${user.email})`]; }) },
            { name: 'service_id', label: 'Usluga', type: 'select', numeric: true, required: true, col: 6,
                options: services.map(function (service) {
                    return [service.id, service.active ? service.name : `${service.name} (neaktivna)`];
                }) },
            { name: 'title', label: 'Naziv', type: 'text', required: true, maxLength: 150, col: 6 },
            { name: 'location', label: 'Lokacija (grad)', type: 'text', required: true, maxLength: 150, col: 6 },
            { name: 'scheduled_date', label: 'Termin', type: 'datetime-local', required: true, col: 6,
                help: 'Za termine u narednih 7 dana server provjerava vremensku prognozu.' },
            { name: 'drone_id', label: 'Dron', type: 'select', numeric: true, nullable: true, emptyLabel: 'Bez drona', col: 6,
                options: drones.map(function (drone) {
                    return [drone.id, `${drone.brand} ${drone.model} (${DRONE_STATUS_LABELS[drone.status].text})`];
                }) },
            { name: 'status', label: 'Status', type: 'select', defaultValue: 'pending', col: 4,
                options: Object.entries(ORDER_STATUS_LABELS).map(function ([value, label]) { return [value, label.text]; }) },
            { name: 'total_price', label: 'Cijena (KM)', type: 'number', min: 0, max: 99999999.99, step: '0.01', col: 4,
                help: 'Prazno: cijena usluge.' },
            { name: 'order_number', label: 'Broj narudžbe', type: 'text', maxLength: 50, col: 4, help: 'Prazno: automatski.' },
            { name: 'description', label: 'Opis', type: 'textarea', maxLength: 5000, nullable: true },
            { name: 'notes', label: 'Napomena', type: 'textarea', maxLength: 5000, nullable: true }
        ],
        services: [
            { name: 'name', label: 'Naziv', type: 'text', required: true, maxLength: 150, col: 8 },
            { name: 'price', label: 'Cijena (KM)', type: 'number', required: true, min: 0, max: 99999999.99, step: '0.01', col: 4 },
            { name: 'description', label: 'Opis', type: 'textarea', maxLength: 5000, nullable: true },
            { name: 'duration_days', label: 'Trajanje (dana)', type: 'number', min: 1, max: 365, step: '1', defaultValue: 1, col: 4 },
            { name: 'image_url', label: 'Slika (putanja ili URL)', type: 'text', maxLength: 500, nullable: true, col: 8,
                placeholder: 'frontend/static/assets/images/...' },
            { name: 'active', label: 'Aktivna (klijenti je vide i mogu rezervisati)', type: 'checkbox', defaultValue: true }
        ],
        drones: [
            { name: 'brand', label: 'Proizvođač', type: 'text', required: true, maxLength: 100, col: 4 },
            { name: 'model', label: 'Model', type: 'text', required: true, maxLength: 100, col: 4 },
            { name: 'category', label: 'Kategorija', type: 'text', maxLength: 100, nullable: true, col: 4 },
            { name: 'serial_number', label: 'Serijski broj', type: 'text', required: true, maxLength: 100, col: 6 },
            { name: 'status', label: 'Status', type: 'select', defaultValue: 'available', col: 6,
                options: Object.entries(DRONE_STATUS_LABELS).map(function ([value, label]) { return [value, label.text]; }) },
            { name: 'battery_level', label: 'Baterija (%)', type: 'number', min: 0, max: 100, step: '1', nullable: true, col: 4 },
            { name: 'last_service_date', label: 'Zadnji servis', type: 'date', nullable: true, col: 4 },
            { name: 'purchase_date', label: 'Datum kupovine', type: 'date', nullable: true, col: 4 },
            { name: 'image_url', label: 'Slika (putanja ili URL)', type: 'text', maxLength: 500, nullable: true }
        ],
        clients: [
            { name: 'first_name', label: 'Ime', type: 'text', required: true, maxLength: 100, col: 6 },
            { name: 'last_name', label: 'Prezime', type: 'text', required: true, maxLength: 100, col: 6 },
            { name: 'email', label: 'Email', type: 'email', required: true, maxLength: 255, col: 6 },
            { name: 'phone', label: 'Telefon', type: 'text', maxLength: 20, pattern: '\\+?[0-9 \\-\\/]{6,20}', nullable: true, col: 6 },
            { name: 'role_id', label: 'Uloga', type: 'select', numeric: true, required: true, col: 6,
                defaultValue: roles.find(function (role) { return role.name === 'User'; })?.id,
                options: roles.map(function (role) { return [role.id, role.name]; }) },
            { name: 'password', label: 'Lozinka', type: 'password', required: true, minLength: 8, col: 6,
                help: 'Najmanje 8 znakova. Kod izmjene ostavite prazno da lozinka ostane ista.' },
            { name: 'is_active', label: 'Nalog je aktivan (može se prijaviti)', type: 'checkbox', defaultValue: true }
        ],
        media: [
            { name: 'order_id', label: 'Narudžba', type: 'select', numeric: true, required: true,
                options: orders.map(function (order) { return [order.id, `${order.order_number} ${order.title}`]; }) },
            { name: 'file_name', label: 'Naziv fajla', type: 'text', required: true, maxLength: 255, col: 6,
                placeholder: 'npr. snimak-01.jpg' },
            { name: 'file_type', label: 'Tip fajla', type: 'select', nullable: true, emptyLabel: 'Bez tipa', col: 6,
                options: MEDIA_TYPES.map(function (type) { return [type, type]; }) },
            { name: 'file_url', label: 'URL fajla', type: 'text', required: true, maxLength: 500,
                placeholder: '/uploads/orders/snimak-01.jpg ili https://...' }
        ],
        roles: [
            { name: 'name', label: 'Naziv uloge', type: 'text', required: true, maxLength: 50 },
            { name: 'description', label: 'Opis', type: 'text', maxLength: 255, nullable: true }
        ],
        settings: [
            { name: 'key_name', label: 'Ključ', type: 'text', required: true, maxLength: 100, pattern: '[a-z][a-z0-9_]*',
                help: 'Mala slova i donja crta, npr. support_phone.' },
            { name: 'value_text', label: 'Vrijednost', type: 'textarea', maxLength: 5000, nullable: true },
            { name: 'description', label: 'Opis', type: 'text', maxLength: 255, nullable: true }
        ]
    };
    return fieldsBySection[section];
}

/* ---------- Create / edit form ---------- */

/* Value as the input shows it: "2026-11-05 10:00:00" -> "2026-11-05T10:00" for datetime-local. */
function toInputValue(field, value) {
    if (field.type === 'checkbox') {
        return Boolean(value);
    }
    if (value === null || value === undefined) {
        return '';
    }
    if (field.type === 'datetime-local') {
        return String(value).replace(' ', 'T').slice(0, 16);
    }
    return String(value);
}

// Opens the modal form: empty for a new record, filled for editing.
function openEntityForm(section, record) {
    const config = ADMIN_SECTIONS[section];
    const fields = getAdminFormFields(section);
    const isEdit = record !== null;
    const container = document.getElementById('entityFormFields');
    const form = document.getElementById('entityForm');

    form.classList.remove('was-validated');
    hideAlert('entityFormError');
    container.replaceChildren();
    document.getElementById('entityModalTitle').textContent = isEdit
        ? `Uredi ${config.noun}: ${getRecordLabel(section, record)}`
        : config.addLabel;

    const initialValues = {};
    fields.forEach(function (field) {
        const source = isEdit ? record[field.name] : field.defaultValue;
        // A password is never shown; on edit an empty password means "keep the old one".
        const value = field.type === 'password' ? '' : toInputValue(field, source);
        initialValues[field.name] = value;
        container.append(createFormField(field, value, isEdit));
    });

    adminFormState = { section, record, initialValues };
    bootstrap.Modal.getOrCreateInstance(document.getElementById('entityModal')).show();
}

// One form field (input, select, textarea or switch) with the same limits as the server.
function createFormField(field, value, isEdit) {
    const column = createElement('div', `col-md-${field.col || 12}`);
    const inputId = `entityField_${field.name}`;
    let input;

    if (field.type === 'checkbox') {
        const wrap = createElement('div', 'form-check form-switch mt-2');
        input = createElement('input', 'form-check-input');
        input.type = 'checkbox';
        input.id = inputId;
        input.name = field.name;
        input.checked = value;
        const label = createElement('label', 'form-check-label', field.label);
        label.htmlFor = inputId;
        wrap.append(input, label);
        column.append(wrap);
        return column;
    }

    const label = createElement('label', 'form-label fw-semibold', field.label);
    label.htmlFor = inputId;
    column.append(label);

    if (field.type === 'select') {
        input = createElement('select', 'form-select');
        if (!field.required || field.emptyLabel) {
            const empty = createElement('option', '', field.emptyLabel || '-');
            empty.value = '';
            input.append(empty);
        } else if (value === '') {
            const placeholder = createElement('option', '', 'Izaberite...');
            placeholder.value = '';
            input.append(placeholder);
        }
        field.options.forEach(function ([optionValue, optionText]) {
            const option = createElement('option', '', optionText);
            option.value = String(optionValue);
            input.append(option);
        });
        input.value = value;
    } else if (field.type === 'textarea') {
        input = createElement('textarea', 'form-control');
        input.rows = 3;
        input.value = value;
    } else {
        input = createElement('input', 'form-control');
        input.type = field.type;
        input.value = value;
        if (field.type === 'password') {
            input.autocomplete = 'new-password';
        }
    }

    input.id = inputId;
    input.name = field.name;
    // Client-side validation with the same limits as the server.
    input.required = Boolean(field.required) && !(isEdit && field.type === 'password');
    if (field.maxLength) input.maxLength = field.maxLength;
    if (field.minLength) input.minLength = field.minLength;
    if (field.min !== undefined) input.min = field.min;
    if (field.max !== undefined) input.max = field.max;
    if (field.step) input.step = field.step;
    if (field.pattern) input.pattern = field.pattern;
    if (field.placeholder) input.placeholder = field.placeholder;

    column.append(input, createElement('div', 'invalid-feedback', 'Provjerite ovo polje.'));
    if (field.help) {
        column.append(createElement('div', 'form-text', field.help));
    }
    return column;
}

/* Builds the JSON body: on create every filled field, on edit only the fields that changed. */
function collectEntityPayload(fields, form, isEdit) {
    const payload = {};

    fields.forEach(function (field) {
        const input = form.elements[field.name];
        const raw = field.type === 'checkbox'
            ? input.checked
            : (field.type === 'password' ? input.value : input.value.trim());

        if (field.type === 'password') {
            if (raw !== '') {
                payload[field.name] = raw;
            }
            return;
        }
        if (isEdit && raw === adminFormState.initialValues[field.name]) {
            return; // unchanged
        }

        let value = raw;
        if (field.type !== 'checkbox') {
            if (raw === '') {
                value = null;
            } else if (field.type === 'number' || field.numeric) {
                value = Number(raw);
            }
        }

        // Empty values are left out, except an optional field that was cleared on edit.
        if (value === null && !(isEdit && field.nullable)) {
            return;
        }
        payload[field.name] = value;
    });

    return payload;
}

// Validates the form and sends POST (new) or PUT (edit), then reloads the data.
async function submitEntityForm(event) {
    event.preventDefault();
    const form = event.target;
    const { section, record } = adminFormState;
    const config = ADMIN_SECTIONS[section];
    const fields = getAdminFormFields(section);
    const isEdit = record !== null;
    hideAlert('entityFormError');

    if (!form.checkValidity()) {
        form.classList.add('was-validated');
        return;
    }

    const payload = collectEntityPayload(fields, form, isEdit);
    const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('entityModal'));
    if (isEdit && Object.keys(payload).length === 0) {
        modal.hide();
        showNotice('Nema promjena za spremanje.', 'info');
        return;
    }

    const button = form.querySelector('button[type="submit"]');
    setButtonLoading(button, true, 'Spremanje...');
    try {
        if (isEdit) {
            await AdminService.update(config.entity, record.id, payload);
        } else {
            await AdminService.create(config.entity, payload);
        }
        modal.hide();
        showNotice(isEdit ? 'Promjene su sačuvane.' : 'Zapis je dodan.', 'success');
        await loadAdminData(section);
    } catch (error) {
        if (error.status !== 401) {
            showAlert('entityFormError', error.message);
        }
    } finally {
        setButtonLoading(button, false);
    }
}

// Asks for confirmation and sends DELETE; a 409 (record in use) is shown as a warning.
async function deleteRecord(section, record) {
    const config = ADMIN_SECTIONS[section];
    if (!confirm(`Obrisati ${config.noun} "${getRecordLabel(section, record)}"? Ova radnja se ne može poništiti.`)) {
        return;
    }

    try {
        await AdminService.remove(config.entity, record.id);
        showNotice('Zapis je obrisan.', 'success');
        await loadAdminData(section);
    } catch (error) {
        if (error.status === 409) {
            showNotice(error.message, 'warning');
        } else if (error.status !== 401 && error.status !== 403) {
            showNotice(error.message, 'danger');
        }
    }
}
