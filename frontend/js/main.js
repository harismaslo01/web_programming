/*
 * main.js: hash router, shared navbar, session handling (401/403) and small shared helpers.
 * Page logic lives in frontend/js/pages/; API calls go through frontend/js/services/.
 */
const app = document.getElementById('app');
const navbar = document.getElementById('mainNavbar');

/*
 * Hash routes: #/<route> loads frontend/views/<route>.html into #app and calls its init function.
 * requiresAuth = logged-in users only, adminOnly = administrators only, guestOnly = login/register.
 * These guards only change the UI; the API checks the same rules again.
 */
const routes = {
    home: { title: 'DronePilot Services', bodyClass: 'bg-light', init: 'initHomePage' },
    login: { title: 'Prijava - DronePilot Services', bodyClass: 'bg-light', showNavbar: false, guestOnly: true, init: 'initLoginPage' },
    register: { title: 'Registracija - DronePilot Services', bodyClass: 'auth-body', showNavbar: false, guestOnly: true, init: 'initRegisterPage' },
    profile: { title: 'Moj profil - DronePilot', bodyClass: 'bg-light', requiresAuth: true, init: 'initProfilePage' },
    admin: { title: 'Admin panel - DronePilot', bodyClass: 'admin-body', requiresAuth: true, adminOnly: true, init: 'initAdminPage' }
};

// Status from the database -> Bosnian label and Bootstrap color.
const ORDER_STATUS_LABELS = {
    draft: { text: 'Nacrt', color: 'secondary' },
    pending: { text: 'Na čekanju', color: 'warning' },
    confirmed: { text: 'Potvrđeno', color: 'primary' },
    in_progress: { text: 'U toku', color: 'info' },
    completed: { text: 'Završeno', color: 'success' },
    cancelled: { text: 'Otkazano', color: 'danger' }
};

const DRONE_STATUS_LABELS = {
    available: { text: 'Dostupan', color: 'success' },
    reserved: { text: 'Rezervisan', color: 'primary' },
    maintenance: { text: 'Na servisu', color: 'warning' },
    retired: { text: 'Povučen', color: 'secondary' }
};

// Home page section to scroll to after #/home is rendered (navbar link clicked on another page).
let pendingSection = null;

// "admin" from "#/admin?section=orders"; "home" when the hash is empty.
function getCurrentRoute() {
    const match = window.location.hash.match(/^#\/([^?]*)/);
    return match && match[1] ? match[1] : 'home';
}

// A parameter from the hash, e.g. "orders" from "#/admin?section=orders".
function getHashParameter(name) {
    return new URLSearchParams(window.location.hash.split('?')[1] || '').get(name);
}

/* ---------- Navbar ---------- */

// Shows the navbar items allowed for the current role and marks the active link.
function updateNavigation(route) {
    navbar.classList.toggle('d-none', Boolean(routes[route] && routes[route].showNavbar === false));

    const user = AuthService.getUser();
    const role = user ? user.role : 'guest';

    document.getElementById('navOrders').classList.toggle('d-none', role !== 'admin');
    document.getElementById('navAdmin').classList.toggle('d-none', role !== 'admin');
    document.getElementById('navProfile').classList.toggle('d-none', role === 'guest');
    document.getElementById('loginBtn').classList.toggle('d-none', role !== 'guest');
    document.getElementById('registerBtn').classList.toggle('d-none', role !== 'guest');
    document.getElementById('logoutBtn').classList.toggle('d-none', role === 'guest');

    const userBadge = document.getElementById('userBadge');
    userBadge.classList.toggle('d-none', role === 'guest');
    userBadge.textContent = user ? `${user.first_name} · ${role === 'admin' ? 'Admin' : 'Klijent'}` : '';

    // Page links are active on their own route; section links only after they are clicked.
    navbar.querySelectorAll('.nav-link').forEach(function (link) {
        link.classList.toggle('active', !link.dataset.section && link.getAttribute('href') === `#/${route}`);
    });
}

// Marks one navbar link as active (e.g. "Usluge" after scrolling there).
function activateNavLink(activeLink) {
    navbar.querySelectorAll('.nav-link').forEach(function (link) {
        link.classList.toggle('active', link === activeLink);
    });
}

// Smoothly scrolls to a section of the home page.
function scrollToSection(sectionId) {
    const section = document.getElementById(sectionId);
    if (section) {
        section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

/* ---------- Session ---------- */

// Logs out and shows the home page.
function logout() {
    AuthService.logout();
    showNotice('Odjavljeni ste.', 'info');
    if (getCurrentRoute() === 'home') {
        renderRoute(); // the same hash would not fire "hashchange"
    } else {
        window.location.hash = '#/home';
    }
}

// Opens the login page with a message and remembers where to return after the login.
function sendToLogin(message) {
    sessionStorage.setItem('dronepilot_login_notice', message);
    if (getCurrentRoute() !== 'login') {
        sessionStorage.setItem('dronepilot_return_route', window.location.hash);
    }
    window.location.hash = '#/login';
}

// Reads a value from sessionStorage once and deletes it.
function takeSessionValue(key) {
    const value = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    return value;
}

// 401 from the API (apiService.js): the token is no longer valid.
window.addEventListener('dronepilot:unauthorized', function () {
    updateNavigation(getCurrentRoute());
    sendToLogin('Vaša sesija je istekla ili više nije važeća. Prijavite se ponovo.');
});

// 403 from the API: the role is not allowed.
window.addEventListener('dronepilot:forbidden', function () {
    showNotice('Nemate dozvolu za ovu radnju.', 'warning');
});

/* ---------- Router ---------- */

// Removes a modal that was open while the page changed (it would leave a dark backdrop).
function closeOpenModals() {
    document.querySelectorAll('.modal.show').forEach(function (modal) {
        bootstrap.Modal.getInstance(modal).hide();
    });
    document.querySelectorAll('.modal-backdrop').forEach(function (backdrop) {
        backdrop.remove();
    });
    document.body.removeAttribute('style');
}

// Checks the route guards, loads the view into #app and calls the page's init function.
async function renderRoute() {
    const route = getCurrentRoute();
    const page = routes[route] || routes.home;

    if (page.requiresAuth && !AuthService.isLoggedIn()) {
        sendToLogin('Prijavite se da biste nastavili.');
        return;
    }
    if (page.adminOnly && !AuthService.isAdmin()) {
        showNotice('Samo administrator može otvoriti admin panel.', 'warning');
        window.location.hash = '#/profile';
        return;
    }
    if (page.guestOnly && AuthService.isLoggedIn()) {
        window.location.hash = AuthService.isAdmin() ? '#/admin' : '#/profile';
        return;
    }

    try {
        // no-cache: the browser always asks the server for the newest view.
        const response = await fetch(`frontend/views/${routes[route] ? route : 'home'}.html`, { cache: 'no-cache' });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        closeOpenModals();
        document.title = page.title;
        document.body.className = page.bodyClass;
        app.innerHTML = await response.text();
        updateNavigation(route);
        window[page.init]();

        if (pendingSection) {
            scrollToSection(pendingSection);
            activateNavLink(navbar.querySelector(`[data-section="${pendingSection}"]`));
            pendingSection = null;
        } else {
            window.scrollTo(0, 0);
        }
    } catch (error) {
        app.replaceChildren(createElement('p', 'container py-5 text-danger', 'Stranica se ne može učitati. Pokušajte ponovo.'));
    }
}

/* ---------- Shared UI helpers ---------- */

// Creates an element with an optional class and text (textContent, never innerHTML).
function createElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) {
        element.className = className;
    }
    if (text !== undefined) {
        element.textContent = text;
    }
    return element;
}

// Short message in the corner (Bootstrap toast). type: success, danger, warning, info.
function showNotice(message, type = 'info') {
    const toast = createElement('div', `toast align-items-center text-bg-${type} border-0`);
    toast.setAttribute('role', 'status');
    const row = createElement('div', 'd-flex');
    const closeButton = createElement('button', 'btn-close btn-close-white me-2 m-auto');
    closeButton.type = 'button';
    closeButton.setAttribute('data-bs-dismiss', 'toast');
    row.append(createElement('div', 'toast-body', message), closeButton);
    toast.append(row);
    document.getElementById('toastContainer').append(toast);

    toast.addEventListener('hidden.bs.toast', function () {
        toast.remove();
    });
    bootstrap.Toast.getOrCreateInstance(toast, { delay: 5000 }).show();
}

// Shows an alert box that already exists in the view (e.g. #loginError).
function showAlert(elementId, message) {
    const element = document.getElementById(elementId);
    element.textContent = message;
    element.classList.remove('d-none');
}

// Hides an alert box.
function hideAlert(elementId) {
    document.getElementById(elementId).classList.add('d-none');
}

// Fills a result box with a colored Bootstrap alert. type: success, danger, warning, info.
function showResult(elementId, type, message) {
    const element = document.getElementById(elementId);
    element.replaceChildren(createElement('div', `alert alert-${type} mb-3`, message));
    element.classList.remove('d-none');
}

// Empties and hides a result box.
function hideResult(elementId) {
    const element = document.getElementById(elementId);
    element.classList.add('d-none');
    element.replaceChildren();
}

// Disables a button and shows a spinner while a request runs; false restores it.
function setButtonLoading(button, isLoading, text) {
    if (isLoading) {
        button.dataset.originalContent = button.innerHTML;
        button.disabled = true;
        button.replaceChildren(createElement('span', 'spinner-border spinner-border-sm me-2'), text || '');
    } else if (button.dataset.originalContent !== undefined) {
        button.innerHTML = button.dataset.originalContent;
        delete button.dataset.originalContent;
        button.disabled = false;
    }
}

// 12.345 -> "12.3 km/h"; "-" when the value is missing.
function formatNumber(value, unit, decimals = 1) {
    return value === null || value === undefined ? '-' : `${Number(value).toFixed(decimals)} ${unit}`;
}

// 150 -> "150,00 KM"
function formatPrice(value) {
    return `${Number(value).toFixed(2).replace('.', ',')} KM`;
}

// 1100 -> "1.100 KM" (stat cards)
function formatAmount(value) {
    return `${Math.round(value).toLocaleString('de-DE')} KM`;
}

// "2026-11-05 10:00:00" -> "05.11.2026. 10:00"; "2026-11-05" -> "05.11.2026."
function formatDateTime(value) {
    if (!value) {
        return '-';
    }
    const [datePart, timePart] = String(value).split(' ');
    const [year, month, day] = datePart.split('-');
    return timePart ? `${day}.${month}.${year}. ${timePart.slice(0, 5)}` : `${day}.${month}.${year}.`;
}

// Colored pill for a status label { text, color }.
function createBadge(label) {
    return createElement('span', `badge rounded-pill bg-${label.color}-subtle text-${label.color}-emphasis`, label.text);
}

// One table row; each cell is text or a DOM element. alignEndIndexes = right-aligned columns.
function createTableRow(cells, alignEndIndexes = []) {
    const row = document.createElement('tr');
    cells.forEach(function (cell, index) {
        const td = createElement('td', alignEndIndexes.includes(index) ? 'text-end' : '');
        if (cell instanceof Node) {
            td.append(cell);
        } else {
            td.textContent = cell === null || cell === undefined || cell === '' ? '-' : String(cell);
        }
        row.append(td);
    });
    return row;
}

// Puts rows into a table body, or "Nema podataka." when there are none.
function fillTable(tbodyId, rows, columnCount) {
    const tbody = document.getElementById(tbodyId);
    if (rows.length === 0) {
        const cell = createElement('td', 'text-center text-muted py-4', 'Nema podataka.');
        cell.colSpan = columnCount;
        const emptyRow = document.createElement('tr');
        emptyRow.append(cell);
        tbody.replaceChildren(emptyRow);
        return;
    }
    tbody.replaceChildren(...rows);
}

// [{id: 1, ...}] -> {1: {...}}, so tables can show names instead of ids.
function indexById(items) {
    const map = {};
    items.forEach(function (item) {
        map[item.id] = item;
    });
    return map;
}

// "Haris Maslo" from a user object.
function fullName(user) {
    return user ? `${user.first_name} ${user.last_name}` : '-';
}

/* ---------- Global events ---------- */

// One click handler for the whole page: logout button and section links (data-section="usluge").
document.addEventListener('click', function (event) {
    if (event.target.closest('#logoutBtn')) {
        logout();
    }

    const link = event.target.closest('a[data-section]');
    if (link) {
        event.preventDefault();
        if (getCurrentRoute() === 'home') {
            scrollToSection(link.dataset.section);
            if (navbar.contains(link)) {
                activateNavLink(link);
            }
        } else {
            pendingSection = link.dataset.section;
            window.location.hash = '#/home';
        }
    }

    // Closes the mobile menu after any click on a navbar link or button.
    const openMenu = navbar.querySelector('.navbar-collapse.show');
    if (openMenu && event.target.closest('#mainNavbar a, #mainNavbar button:not(.navbar-toggler)')) {
        bootstrap.Collapse.getOrCreateInstance(openMenu).hide();
    }
});

// Back/forward buttons and link clicks change the hash -> render the new page.
window.addEventListener('hashchange', renderRoute);

renderRoute();
