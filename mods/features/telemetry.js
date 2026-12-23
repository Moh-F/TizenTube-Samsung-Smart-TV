// Anonymous statistics, messages from the developer and error reports of this fork. The TizenTube service
// does the sending (standalone/service/utils/telemetry.js); this page only tells it whether the setting is
// on and hands over errors of the TizenTube script itself. Errors of YouTube's own code are left out.
// Only in proxy mode, where the page is served by the service.

import { configRead, configChangeEmitter } from '../config.js';
import { showToast } from '../ui/ytUI.js';
import i18n from 'i18next';

const TELEMETRY_URL = 'http://' + window.location.host + '/tizentube/telemetry';
const MAX_ERRORS = 10;
let errorCount = 0;

function send(body, onAnswer) {
    try {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', TELEMETRY_URL, true);
        xhr.setRequestHeader('Content-Type', 'text/plain');
        xhr.onload = () => {
            if (xhr.status !== 200 || !onAnswer) return;
            try {
                onAnswer(JSON.parse(xhr.responseText));
            } catch (_) {}
        };
        xhr.send(JSON.stringify(body));
    } catch (_) {}
}

function hello() {
    send({
        enabled: !!configRead('enableStatistics'),
        lang: String(i18n.language || 'en').split('-')[0]
    }, answer => {
        if (answer && answer.notice) showToast(answer.notice.title, answer.notice.text);
    });
}

if (window.location.hostname === 'localhost') {
    window.addEventListener('error', event => {
        const stack = String((event.error && event.error.stack) || '');
        if ((event.filename || '').indexOf('/tizentube/userScript.js') === -1 && stack.indexOf('/tizentube/userScript.js') === -1) return;
        if (++errorCount > MAX_ERRORS) return;
        send({ error: { message: String(event.message), stack } });
    });
    configChangeEmitter.addEventListener('configChange', event => {
        if (event.detail.key === 'enableStatistics') hello();
    });
    // After the page has settled, so a message is not lost behind the start screen.
    setTimeout(hello, 15000);
}
