// Closes the app. Must keep working on Tizen 3 (Chromium 47).

function errorText(e) {
    return e && (e.message || e.name) || String(e);
}

// Proxy mode only: the page started from the package's own index.html, which may always close the app.
// Ask the service to have index.html exit instead of opening YouTube again, then go back to it.
function exitThroughLauncher(reason) {
    const goBack = () => window.history.go(-(window.history.length - 1));
    const xhr = new XMLHttpRequest();
    xhr.open('POST', 'http://' + window.location.host + '/tizentube/exit?reason=' + encodeURIComponent(reason), true);
    xhr.onload = () => {
        if (xhr.status === 204 && window.history.length > 1) goBack();
        else window.close();
    };
    xhr.onerror = () => window.close();
    xhr.send();
}

export default function exitApp() {
    let reason = 'exit() had no effect';
    try {
        window.tizen.application.getCurrentApplication().exit();
    } catch (e) {
        reason = errorText(e);
    }

    // Still running after a moment: the page is not allowed to close the app itself.
    setTimeout(() => {
        if (window.location.hostname === 'localhost') exitThroughLauncher(reason);
        else window.close();
    }, 1500);
}
