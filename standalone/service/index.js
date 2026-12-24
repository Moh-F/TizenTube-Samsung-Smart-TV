"use strict";

// TizenTube Standalone service

const express = require('express');
const app = express();
const PORT = 8100;
const STATUS_PORT = 8102;
const VERSION = '__TIZENTUBE_VERSION__';
const CONFIG_BACKUP_PATH = '/home/owner/share/tizentube-config.json';
const TELEMETRY_PATH = '/home/owner/share/tizentube-stats.json';
const fs = require('fs');
const fetch = require('node-fetch');
const cobaltSetup = require('./utils/cobaltSetup.js');
const startServer = require('./utils/cobaltProxyServer.js');
const URL = require('url');
const path = require('path');
const injector = require('./utils/injector.js');
const { getUserscript, hasBundled } = require('./utils/userscript.js');
const { createTelemetry } = require('./utils/telemetry.js');
const {
    hostMatches,
    rewriteLocation,
    rewriteCookie,
    isTextContentType,
    shouldInjectUserscript,
    rewriteBody,
    createTextCache,
    createOneShot,
    isCacheableStatic
} = require('./utils/proxyUtils.js');

// Rewritten player scripts, kept in memory (about 16 MB at most).
const textCache = createTextCache(16 * 1024 * 1024);

// Counters shown on /tizentube/status.
const stats = { startedAt: new Date().toISOString(), requests: 0, failures: 0, cacheHits: 0, lastErrors: [] };

// The token the page last used for its own API calls. YouTube's history reports are sent as image and
// beacon requests, which cannot carry an Authorization header, so they get this one (see the handler).
let lastAuthorization = null;
let lastAuthorizationAt = 0;
let lastMode = 'unknown';
// What the page last said about its skip intro button (see mods/features/skipIntro.js).
let skipIntroState = null;

// Set when the page could not close the app itself; index.html then exits instead of opening YouTube.
const exitRequest = createOneShot(8000);

// YouTube's player sends its history reports (/api/stats/playback, /watchtime and /qoe) to
// //www.youtube.com. From a page served by this proxy that is a plain http request straight to YouTube,
// without the account, so nothing is recorded. This sends them through the proxy instead.
const historyReportsScript = String.raw`<script>(function () {
  function route(u) {
    try {
      var s = String(u);
      if (s.indexOf('/api/stats/') === -1) return u;
      var a = document.createElement('a');
      a.href = s;
      if (a.host !== location.host && /(^|\.)youtube\.com$/.test(a.hostname)) {
        return location.origin + a.pathname + a.search;
      }
    } catch (e) {}
    return u;
  }
  var open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    arguments[1] = route(url);
    return open.apply(this, arguments);
  };
  if (window.fetch) {
    var fetchOriginal = window.fetch;
    window.fetch = function (input, init) {
      return fetchOriginal.call(this, typeof input === 'string' ? route(input) : input, init);
    };
  }
  if (navigator.sendBeacon) {
    var beacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url, data) { return beacon(route(url), data); };
  }
  try {
    var src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    if (src && src.set) {
      Object.defineProperty(HTMLImageElement.prototype, 'src', {
        configurable: true,
        get: src.get,
        set: function (value) { src.set.call(this, route(value)); }
      });
    }
  } catch (e) {}
})();</script>`;

app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, PUT, PATCH, DELETE');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }
    next();
});

app.get('/tizentube/getState', (req, res) => {
    injector.canConnectToDaemon().then(r => {
        lastMode = r.canConnectToDaemon ? 'injector' : 'proxy';
        r.exitRequested = exitRequest.take();
        res.json(r);
    });
});

app.post('/tizentube/exit', (req, res) => {
    exitRequest.set();
    // Shown on the status page, to see why the direct way did not work.
    stats.lastErrors.unshift({ time: new Date().toISOString(), url: 'exit', error: String(req.query.reason || 'unknown') });
    if (stats.lastErrors.length > 20) stats.lastErrors.length = 20;
    res.status(204).end();
});

// Version and health of the service. Also served to the local network on STATUS_PORT, so it can be
// opened from a PC browser at http://<TV IP>:8102/ when something goes wrong.
function statusPayload() {
    return {
        version: VERSION,
        mode: lastMode,
        userscript: hasBundled() ? 'bundled' : 'cdn',
        startedAt: stats.startedAt,
        requests: stats.requests,
        failures: stats.failures,
        cacheHits: stats.cacheHits,
        cacheBytes: textCache.size,
        hasAccountToken: !!lastAuthorization,
        skipIntro: skipIntroState,
        lastErrors: stats.lastErrors
    };
}

app.post('/tizentube/skipIntro', express.text({ type: '*/*', limit: '4kb' }), (req, res) => {
    try {
        skipIntroState = JSON.parse(req.body);
    } catch (e) {
        return res.status(400).json({ error: String(e) });
    }
    res.status(204).end();
});

app.get('/tizentube/status', (req, res) => {
    res.json(statusPayload());
});

// Backup of the TizenTube settings. Settings live in the page's localStorage, which belongs to one
// origin (localhost:8100 or youtube.com); the userscript copies them here so they survive a change.
app.get('/tizentube/config', (req, res) => {
    try {
        if (!fs.existsSync(CONFIG_BACKUP_PATH)) return res.status(404).json(null);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.send(fs.readFileSync(CONFIG_BACKUP_PATH, 'utf8'));
    } catch (e) {
        res.status(500).json({ error: String(e) });
    }
});

app.post('/tizentube/config', express.text({ type: '*/*', limit: '1mb' }), (req, res) => {
    try {
        JSON.parse(req.body);
    } catch (e) {
        return res.status(400).json({ error: String(e) });
    }
    try {
        fs.writeFileSync(CONFIG_BACKUP_PATH, req.body);
        res.status(204).end();
    } catch (e) {
        res.status(500).json({ error: String(e) });
    }
});

// Anonymous statistics and error reports (see utils/telemetry.js). It stays silent until the page says the
// setting is on; the answer can carry a message from the developer for the screen.
const telemetry = createTelemetry({
    file: TELEMETRY_PATH,
    version: VERSION,
    fetch: fetch,
    device: () => {
        const capability = (name, fallback) => {
            try {
                return tizen.systeminfo.getCapability(name) || fallback;
            } catch (e) {
                return fallback;
            }
        };
        return {
            model: `Samsung ${capability('http://tizen.org/system/model_name', 'TV')}`,
            os: `Tizen ${capability('http://tizen.org/feature/platform.version', '')}`.trim()
        };
    }
});
telemetry.startTimer();
process.on('uncaughtException', (error) => {
    console.error(error && error.stack || error);
    telemetry.record('fatal', 'service', String(error), error && error.stack);
    // Without another handler the process would have ended here; keep it that way.
    if (process.listeners('uncaughtException').length === 1) process.exit(1);
});

app.post('/tizentube/telemetry', express.text({ type: '*/*', limit: '64kb' }), (req, res) => {
    let body;
    try {
        body = JSON.parse(req.body);
    } catch (e) {
        return res.status(400).json({ error: String(e) });
    }
    if (body && body.error) {
        telemetry.record('error', 'page', String(body.error.message), String(body.error.stack || ''));
        return res.json({});
    }
    telemetry.hello(body || {}).then(notice => res.json({ notice: notice }));
});

app.get('/tizentube/debugger', (req, res) => {
    const args = req.originalUrl.split('?')[1] || '';
    const startedAt = Date.now();
    const interval = setInterval(() => {
        // Give up after a minute instead of polling forever.
        if (Date.now() - startedAt > 60000) {
            clearInterval(interval);
            return;
        }
        tizen.application.getAppsContext((appsContext) => {
            const packageId = tizen.application.getAppInfo().packageId;
            const app = appsContext.find(app => app.appId === `${packageId}.TizenTubeStandalone`);
            if (!app) {
                injector.startDebugger(args);
                clearInterval(interval)
            }
        });
    }, 50);
    res.status(202).end();
});

// The userscript, built from this repository's mods/ folder and shipped inside the package
// (see utils/userscript.js). Falls back to the npm copy when the package has none.
app.get('/tizentube/userScript.js', (req, res) => {
    getUserscript(PORT)
        .then(result => {
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('X-TizenTube-Userscript', result.source);
            res.send(result.code);
        })
        .catch(e => {
            console.error(`Failed to load userscript: ${e}`);
            stats.lastErrors.unshift({ time: new Date().toISOString(), url: 'userScript.js', error: String(e) });
            res.status(502).send('// Failed to load TizenTube userscript');
        });
});

app.all('*', (req, res) => {
    const isCorsBypass = req.path.indexOf('/cors-bypass/') === 0;

    let targetUrl;
    if (isCorsBypass) {
        const rawTarget = req.url.substring('/cors-bypass/'.length);
        targetUrl = rawTarget.indexOf('http') === 0 ? rawTarget : `https://${rawTarget}`;
    } else {
        targetUrl = `https://www.youtube.com${req.url}`;
    }

    // Player scripts are versioned by URL, so a rewritten copy can be answered from memory.
    if (req.method === 'GET') {
        const cached = textCache.get(targetUrl);
        if (cached) {
            stats.cacheHits++;
            res.setHeader('Content-Type', cached.contentType);
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Cache-Control', 'public, max-age=31536000');
            return res.send(cached.text);
        }
    }

    const headers = {};
    for (const key in req.headers) {
        if (Object.prototype.hasOwnProperty.call(req.headers, key)) {
            if (key === 'cookie') {
                headers[key] = req.headers[key]
                    .replace(/__LocalSecure-/g, '__Secure-')
                    .replace(/__LocalHost-/g, '__Host-');
                continue;
            }
            headers[key] = req.headers[key]
        }
    }

    let target = null;
    try {
        target = URL.parse(targetUrl);
        headers['host'] = target.host;
    } catch (e) {
        headers['host'] = 'www.youtube.com';
    }

    headers['origin'] = 'https://www.youtube.com';
    if (headers['referer']) {
        headers['referer'] = 'https://www.youtube.com/tv';
    }

    headers['accept-encoding'] = 'gzip, deflate';

    // History reports cannot carry an Authorization header themselves, so give them the token
    // the page used for its own API calls.
    if (req.path.indexOf('/youtubei/') === 0 && headers['authorization']) {
        lastAuthorization = headers['authorization'];
        lastAuthorizationAt = Date.now();
    }
    // The player response's playbackTracking URLs point at s.youtube.com, which the rewrite rules
    // send through /cors-bypass/, so match on the target URL rather than on the request path.
    const isHistoryReport = !!target && hostMatches(target.hostname, 'youtube.com')
        && (target.pathname || '').indexOf('/api/stats/') === 0;
    // Account tokens last an hour; an older one would only be rejected.
    if (isHistoryReport && !headers['authorization'] && lastAuthorization
        && Date.now() - lastAuthorizationAt < 60 * 60 * 1000) {
        headers['authorization'] = lastAuthorization;
    }

    const hasBody = ['POST', 'PUT', 'PATCH'].indexOf(req.method) !== -1;
    const fetchOptions = {
        method: req.method,
        headers: headers,
        body: hasBody ? req : undefined,
        redirect: 'manual',
        // Time to wait for YouTube's answer to start. Streaming a video segment is not limited by it.
        timeout: 30000
    };

    stats.requests++;
    fetch(targetUrl, fetchOptions)
        .then((response) => {
            if (req.method === 'OPTIONS') {
                res.status(200);
            } else {
                res.status(response.status);
            }

            const contentType = response.headers.get('content-type') || '';
            const isText = isTextContentType(contentType);
            const isCompressed = !!response.headers.get('content-encoding');

            const headerKeys = response.headers.raw();
            for (const key in headerKeys) {
                if (Object.prototype.hasOwnProperty.call(headerKeys, key)) {
                    const lowerKey = key.toLowerCase();
                    const skipHeaders = ['content-encoding', 'transfer-encoding', 'content-security-policy', 'alt-svc'];
                    // The length only changes when the body is decompressed or rewritten. Keeping it on
                    // video segments lets the player buffer and seek normally.
                    if (isText || isCompressed) skipHeaders.push('content-length');
                    if (isCorsBypass) skipHeaders.push('access-control-allow-origin');

                    if (skipHeaders.indexOf(lowerKey) !== -1) continue;

                    const value = response.headers.get(key);
                    if (lowerKey === 'set-cookie') {
                        const rawCookies = headerKeys[key];
                        if (Array.isArray(rawCookies)) {
                            res.setHeader('Set-Cookie', rawCookies.map(rewriteCookie));
                            continue;
                        }
                    }

                    if (lowerKey === 'location') {
                        res.setHeader(key, rewriteLocation(value, PORT));
                        continue;
                    }

                    res.setHeader(key, value);
                }
            }

            res.setHeader('Access-Control-Allow-Origin', '*');

            if (isText) {
                return response.text().then((text) => {
                    if (shouldInjectUserscript(req.url, contentType)) {
                        // Insert the userscript for TizenTube
                        text += `<script src="http://localhost:${PORT}/tizentube/userScript.js?ver=${Date.now()}"></script>`;
                        text += historyReportsScript;
                    }

                    text = rewriteBody(text, PORT);

                    if (response.status === 200 && isCacheableStatic(req.method, req.url, contentType)) {
                        textCache.set(targetUrl, contentType, text);
                    }

                    res.send(text);
                });
            } else {
                if (response.body) {
                    response.body.on('error', (e) => {
                        console.error(`Stream error for [${targetUrl}]: ${e}`);
                        res.end();
                    });
                    response.body.pipe(res);
                } else {
                    res.end();
                }
            }
        })
        .catch((error) => {
            console.error(`Proxy Error for [${targetUrl}]: ${error}`);
            console.error(error.stack)
            stats.failures++;
            stats.lastErrors.unshift({ time: new Date().toISOString(), url: targetUrl.split('?')[0], error: String(error) });
            if (stats.lastErrors.length > 20) stats.lastErrors.length = 20;
            if (!res.headersSent) {
                const timedOut = error && error.type === 'request-timeout';
                res.status(timedOut ? 504 : 502).send('Proxy Connection Broken');
            } else {
                res.end();
            }
        });
});

app.listen(PORT, '127.0.0.1');

const statusApp = express();
statusApp.get('/', (req, res) => {
    const s = statusPayload();
    const rows = s.lastErrors.map(e => `<tr><td>${e.time}</td><td>${escapeHtml(e.url)}</td><td>${escapeHtml(e.error)}</td></tr>`).join('');
    res.send(`<!DOCTYPE html><meta charset="utf-8"><title>TizenTube status</title>
<style>body{font-family:sans-serif;background:#0f0f0f;color:#eee;padding:20px}td,th{border:1px solid #444;padding:4px 8px;text-align:left}table{border-collapse:collapse}</style>
<h1>TizenTube ${escapeHtml(s.version)}</h1>
<p>Mode: <b>${s.mode}</b> &middot; Userscript: <b>${s.userscript}</b> &middot; Running since ${s.startedAt}</p>
<p>Requests: ${s.requests} &middot; Failed: ${s.failures} &middot; Served from cache: ${s.cacheHits} (${Math.round(s.cacheBytes / 1024)} KB) &middot; Account token seen: ${s.hasAccountToken ? 'yes' : 'no'}</p>
<p>Skip intro (last video): ${s.skipIntro ? escapeHtml(JSON.stringify(s.skipIntro)) : 'no video yet'}</p>
<h2>Last errors</h2><table><tr><th>Time (UTC)</th><th>URL</th><th>Error</th></tr>${rows || '<tr><td colspan="3">None</td></tr>'}</table>`);
});
statusApp.get('/status', (req, res) => res.json(statusPayload()));
try {
    statusApp.listen(STATUS_PORT, '0.0.0.0').on('error', e => console.error(`Status server: ${e}`));
} catch (e) {
    console.error(`Status server failed: ${e}`);
}

function escapeHtml(value) {
    return String(value).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}


if (cobaltSetup()) {
    startServer();
} else {
    // Start the DIAL server
    global.isTizenTube = true;
    require(path.join(__dirname, '../../../dist/service.js'));
}

// To avoid issues on newer versions of Tizen.
module.exports = {
    onStart: () => {},
    onRequest: () => {},
    onStop: () => {}
};
