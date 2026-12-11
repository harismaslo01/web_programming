/*
 * Login (#/login) and registration (#/register).
 * The browser checks the form rules first (required, email, minlength); the server checks again.
 */

// Login form: on success goes back to the page that needed a login, or to the role's start page.
function initLoginPage() {
    const form = document.getElementById('loginForm');

    // Message left by main.js (expired session, protected page).
    const notice = takeSessionValue('dronepilot_login_notice');
    if (notice) {
        showAlert('loginNotice', notice);
    }

    form.addEventListener('submit', async function (event) {
        event.preventDefault();
        hideAlert('loginError');
        if (!form.checkValidity()) {
            form.classList.add('was-validated');
            return;
        }

        const button = form.querySelector('button[type="submit"]');
        setButtonLoading(button, true, 'Prijava...');
        try {
            const user = await AuthService.login(
                document.getElementById('loginEmail').value.trim(),
                document.getElementById('loginPassword').value
            );
            showNotice(`Dobrodošli, ${user.first_name}!`, 'success');
            const returnRoute = takeSessionValue('dronepilot_return_route');
            window.location.hash = returnRoute || (user.role === 'admin' ? '#/admin' : '#/profile');
        } catch (error) {
            showAlert('loginError', translateAuthError(error));
            setButtonLoading(button, false);
        }
    });
}

// Registration form: creates a customer account and logs it in.
function initRegisterPage() {
    const form = document.getElementById('registerForm');
    const password = document.getElementById('registerPassword');
    const confirmation = document.getElementById('registerPasswordConfirm');

    // The browser has no "fields must match" rule, so it is set with setCustomValidity.
    function checkPasswordsMatch() {
        confirmation.setCustomValidity(confirmation.value === password.value ? '' : 'mismatch');
    }
    password.addEventListener('input', checkPasswordsMatch);
    confirmation.addEventListener('input', checkPasswordsMatch);

    form.addEventListener('submit', async function (event) {
        event.preventDefault();
        hideAlert('registerError');
        checkPasswordsMatch();
        if (!form.checkValidity()) {
            form.classList.add('was-validated');
            return;
        }

        const data = {
            first_name: document.getElementById('registerFirstName').value.trim(),
            last_name: document.getElementById('registerLastName').value.trim(),
            email: document.getElementById('registerEmail').value.trim(),
            password: password.value
        };
        const phone = document.getElementById('registerPhone').value.trim();
        if (phone !== '') {
            data.phone = phone;
        }

        const button = form.querySelector('button[type="submit"]');
        setButtonLoading(button, true, 'Kreiranje naloga...');
        try {
            const user = await AuthService.register(data);
            showNotice(`Nalog je kreiran. Dobrodošli, ${user.first_name}!`, 'success');
            window.location.hash = '#/profile';
        } catch (error) {
            showAlert('registerError', translateAuthError(error));
            setButtonLoading(button, false);
        }
    });
}

// The most common server messages (English) shown in Bosnian.
function translateAuthError(error) {
    const translations = {
        'Invalid email or password.': 'Pogrešan email ili lozinka.',
        'This account is deactivated. Please contact the administrator.': 'Ovaj nalog je deaktiviran. Kontaktirajte administratora.',
        'A user with this email already exists.': 'Nalog s ovom email adresom već postoji.',
        'The phone number is not valid.': 'Broj telefona nije ispravan.'
    };
    return translations[error.message] || error.message;
}
