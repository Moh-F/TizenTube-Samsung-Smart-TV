// Anonymous statistics, messages from the developer and error reports of this fork, through the shared
// dashboard (Moh-F/Apps-Dashboard). The page (mods/features/telemetry.js) starts it and says whether the
// setting "Anonymous statistics" is on; until then, and while it is off, nothing is sent.
// Sent: random id, app version, TV model, Tizen version, language, number of errors, and for an error its
// message and stack. Never sent: videos, searches, the account, web addresses, YouTube or network failures.

const fs = require('fs');

const BASE = 'https://apps-dashboard.moh-online83.workers.dev';
const APP = 'tizentube';
const MAX_PENDING = 20;
const PING_GAP_MS = 10 * 60 * 1000;
const PING_EVERY_MS = 12 * 60 * 60 * 1000;
const REPORT_DELAY_MS = 60 * 1000;
const SAME_ERROR_MS = 60 * 60 * 1000;

function clean(text) {
    return String(text)
        .replace(/\b(https?|wss?):\/\/[^\s"')]+/gi, '<url>')
        .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<email>')
        .replace(/(bearer|token|authorization|cookie|password|secret|apikey|api_key|key)(["\s:=]+)[^\s",}&]+/gi, '$1$2<redacted>')
        .replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, '<ip>');
}

// The place in our own script is kept ("userScript.js:1:2345"), the rest of the address is not.
function cleanStack(text) {
    return clean(String(text).replace(/https?:\/\/localhost:\d+\/tizentube\/(userScript\.js)[^:\s)]*/g, '$1'));
}

// 2.2.0 -> 20200, so the dashboard can compare versions.
function buildNumber(version) {
    const p = String(version).split('.');
    return (parseInt(p[0], 10) || 0) * 10000 + (parseInt(p[1], 10) || 0) * 100 + (parseInt(p[2], 10) || 0);
}

function randomId() {
    return require('crypto').randomBytes(16).toString('hex');
}

// options: { file, version, device() -> { model, os }, fetch, now() }
function createTelemetry(options) {
    const now = options.now || Date.now;
    let state = null;
    let enabled = false;
    let language = 'en';
    let lastPing = 0;
    let pinging = null;
    let sending = null;
    let reportTimer = null;
    const reported = {};

    function load() {
        if (state) return state;
        try {
            state = JSON.parse(fs.readFileSync(options.file, 'utf8'));
        } catch (e) {
            state = null;
        }
        if (!state || typeof state !== 'object') state = {};
        if (!Array.isArray(state.pending)) state.pending = [];
        if (!state.errors) state.errors = 0;
        return state;
    }

    function save() {
        try {
            fs.writeFileSync(options.file, JSON.stringify(state));
        } catch (e) {
            console.error(`Telemetry state not saved: ${e}`);
        }
    }

    function device() {
        load();
        if (!state.id) {
            state.id = randomId();
            save();
        }
        const d = options.device();
        return {
            app: APP, id: state.id, ver: options.version, build: buildNumber(options.version), kind: 'tv',
            model: String(d.model).slice(0, 60), android: String(d.os).slice(0, 12)
        };
    }

    function post(path, body) {
        return options.fetch(BASE + path, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
            timeout: 15000
        }).then(r => {
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return r.json();
        });
    }

    function noticeFrom(answer) {
        if (answer.blocked) return { title: 'TizenTube', text: 'This device was blocked by the developer.' };
        const m = answer.message;
        const text = m && m.id && m.id !== state.seen && (m[language] || m.en || m.ar || m.de);
        if (text) return { id: m.id, title: 'TizenTube', text: text };
        return null;
    }

    // Resolves to a notice for the screen, or null. Never rejects.
    function ping() {
        if (!enabled) return Promise.resolve(null);
        if (pinging) return pinging;
        if (lastPing && now() - lastPing < PING_GAP_MS) return Promise.resolve(null);
        lastPing = now();
        const errors = load().errors;
        const body = Object.assign(device(), { lang: language, errors: errors });
        pinging = post('/v1/ping', body).then(answer => {
            state.errors = Math.max(0, state.errors - errors);
            const notice = noticeFrom(answer);
            if (notice && notice.id) state.seen = notice.id;
            save();
            return notice;
        }).catch(e => {
            console.info(`Telemetry ping not sent: ${e}`);
            return null;
        }).then(notice => {
            pinging = null;
            return notice;
        });
        return pinging;
    }

    function sendReports() {
        if (!enabled || sending || !load().pending.length) return Promise.resolve();
        const list = state.pending.slice();
        sending = post('/v1/report', Object.assign(device(), { reports: list })).then(() => {
            state.pending = state.pending.filter(r => list.indexOf(r) === -1);
            save();
        }).catch(e => {
            console.info(`Telemetry report not sent: ${e}`);
        }).then(() => {
            sending = null;
        });
        return sending;
    }

    function record(level, tag, message, stack) {
        if (!enabled) return;
        load();
        const m = cleanStack(message).slice(0, 2000);
        const key = `${tag} ${m}`;
        if (reported[key] && now() - reported[key] < SAME_ERROR_MS) return;
        reported[key] = now();
        const report = { t: new Date(now()).toISOString(), l: level, tag: tag, m: m };
        if (stack) report.st = cleanStack(stack).slice(0, 8000);
        state.errors++;
        state.pending = state.pending.concat(report).slice(-MAX_PENDING);
        save();
        if (!reportTimer) {
            reportTimer = setTimeout(() => {
                reportTimer = null;
                sendReports();
            }, REPORT_DELAY_MS);
            if (reportTimer.unref) reportTimer.unref();
        }
    }

    // The page opened, or its setting changed.
    function hello(settings) {
        enabled = settings.enabled === true;
        language = ['ar', 'de'].indexOf(settings.lang) !== -1 ? settings.lang : 'en';
        if (!enabled) {
            load();
            if (state.pending.length || state.errors) {
                state.pending = [];
                state.errors = 0;
                save();
            }
            return Promise.resolve(null);
        }
        sendReports();
        return ping();
    }

    function startTimer() {
        const timer = setInterval(() => {
            ping();
            sendReports();
        }, PING_EVERY_MS);
        if (timer.unref) timer.unref();
    }

    return { hello, record, sendReports, startTimer, pending: () => load().pending };
}

module.exports = { createTelemetry, clean, cleanStack, buildNumber };
