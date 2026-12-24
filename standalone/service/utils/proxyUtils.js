// Pure helpers for the TizenTube proxy (kept free of Tizen APIs so they can be unit tested on a PC).
// Keep this file Node 4 friendly at runtime: no Buffer.from, Array.prototype.includes, Object.values etc.

const PROXIED_HOST_SUFFIXES = [
    'googlevideo.com',
    'youtube.com',
    'gstatic.com',
    'ggpht.com',
    'googleusercontent.com',
    'googleapis.com'
];

function hostMatches(hostname, domain) {
    hostname = (hostname || '').toLowerCase();
    return hostname === domain || hostname.slice(-(domain.length + 1)) === '.' + domain;
}

function isProxiedHost(hostname) {
    if (hostMatches(hostname, 'clients1.google.com')) return true;
    for (let i = 0; i < PROXIED_HOST_SUFFIXES.length; i++) {
        if (hostMatches(hostname, PROXIED_HOST_SUFFIXES[i])) return true;
    }
    return false;
}

// A 3xx answer from YouTube points at https://www.youtube.com/...; sent to the page as it is, the page
// leaves the proxy and opens on the youtube.com origin, where the accounts and settings are different.
function rewriteLocation(location, port) {
    if (!location) return location;
    const match = /^(https?:)?\/\/([^\/?#]+)(.*)$/i.exec(location);
    if (!match) return location; // Relative, already on the proxy.

    const host = match[2].toLowerCase();
    const rest = match[3] || '/';
    if (host === 'www.youtube.com' || host === 'youtube.com') {
        return `http://localhost:${port}${rest}`;
    }
    if (host === `localhost:${port}`) return location;
    if (isProxiedHost(host.split(':')[0])) {
        return `http://localhost:${port}/cors-bypass/https://${host}${rest}`;
    }
    return location;
}

function rewriteCookie(cookieStr) {
    return cookieStr
        .replace(/^__Secure-/i, '__LocalSecure-')
        .replace(/^__Host-/i, '__LocalHost-')
        .replace(/Domain=[^;]+/i, 'Domain=localhost')
        .replace(/;\s*Secure/i, '')
        .replace(/;\s*SameSite=None/i, '')
        .replace(/;\s*;/g, ';')
        .replace(/;\s*$/, '');
}

function isTextContentType(contentType) {
    contentType = contentType || '';
    return contentType.indexOf('text/html') !== -1 ||
        contentType.indexOf('application/json') !== -1 ||
        contentType.indexOf('javascript') !== -1 ||
        contentType.indexOf('text/css') !== -1;
}

function shouldInjectUserscript(url, contentType) {
    return (contentType || '').indexOf('text/html') !== -1 &&
        url.indexOf('/tv') === 0 && url.indexOf('/tv_config') === -1;
}

// Rewrite rules for replacing URLs so CORS and presumably YT is happy.
function rewriteBody(text, port) {
    const proxyPrefix = `http://localhost:${port}/cors-bypass/`;
    const local = `http://localhost:${port}`;

    text = text.replace(/https:\/\/([a-zA-Z0-9-.]+)\.googlevideo\.com/g, `${proxyPrefix}https://$1.googlevideo.com`);
    text = text.replace(/https:\\\/\\\/([a-zA-Z0-9-.]+)\.googlevideo\.com/g, `http:\\\/\\\/localhost:${port}\\\/cors-bypass\\\/https:\\\/\\\/$1.googlevideo.com`);
    text = text.replace(/"\/\/([a-zA-Z0-9-.]+)\.googlevideo\.com/g, `"${proxyPrefix}https://$1.googlevideo.com`);

    text = text.replace(/https:\/\/www\.gstatic\.com/g, `${proxyPrefix}https://www.gstatic.com`);
    text = text.replace(/http:\/\/www\.gstatic\.com/g, `${proxyPrefix}https://www.gstatic.com`);
    text = text.replace(/"\/\/www\.gstatic\.com/g, `"${proxyPrefix}https://www.gstatic.com`);
    text = text.replace(/\(\/\/www\.gstatic\.com/g, `(${proxyPrefix}https://www.gstatic.com`);

    text = text.replace(/https:\/\/yt3\.ggpht\.com/g, `${proxyPrefix}https://yt3.ggpht.com`);

    text = text.replace(/https:\/\/clients1\.google\.com/g, `${proxyPrefix}https://clients1.google.com`);
    text = text.replace(/http:\/\/clients1\.google\.com/g, `${proxyPrefix}https://clients1.google.com`);
    text = text.replace(/"\/\/clients1\.google\.com/g, `"${proxyPrefix}https://clients1.google.com`);

    text = text.replace('Set(["www.youtube.com","accounts.google.com"]);', 'Set(["www.youtube.com", "accounts.google.com", "localhost"]);');
    text = text.replace(/:document\.location\.toString\(\)/g, `:document.location.toString().replace("${local}", "https://www.youtube.com")`);
    text = text.replace(/euri:[^,]+,/g, `euri:document.location.toString().replace("${local}", "https://www.youtube.com"),`);
    text = text.replace(/https:\/\/s\.youtube\.com/g, `${proxyPrefix}https://s.youtube.com`);
    text = text.replace(/redirector.googlevideo.com/g, `${proxyPrefix}https://redirector.googlevideo.com`);
    text = text.replace(/this.scheme="https"/, 'this.scheme="http"');
    text = text.replace(/https\:\/\/jnn-pa.googleapis.com/g, `${proxyPrefix}https://jnn-pa.googleapis.com`);
    text = text.replace(/https:\/\/yt3\.googleusercontent\.com/g, `${proxyPrefix}https://yt3.googleusercontent.com`);
    text = text.replace(/"\/\/yt3\.googleusercontent\.com/g, `"${proxyPrefix}https://yt3.googleusercontent.com`);

    // In order to fix history not working
    text = text.replace(/=window\.location\.href;/, `=window.location.href.replace("${local}", "https://www.youtube.com");`);
    text = text.replace(/=document\.location\.href/, `=document.location.href.replace("${local}", "https://www.youtube.com")`);

    return text;
}

// Static player scripts (/s/...) are versioned by URL and never change, but rewriting a multi-megabyte
// base.js takes seconds on a 2017 TV. Keep the rewritten copies in memory, within a byte budget.
function createTextCache(maxBytes) {
    const entries = [];
    let size = 0;
    return {
        get(key) {
            for (let i = 0; i < entries.length; i++) {
                if (entries[i].key === key) {
                    const entry = entries.splice(i, 1)[0];
                    entries.push(entry);
                    return entry;
                }
            }
            return null;
        },
        set(key, contentType, text) {
            if (text.length > maxBytes) return;
            entries.push({ key, contentType, text });
            size += text.length;
            while (size > maxBytes && entries.length) {
                size -= entries.shift().text.length;
            }
        },
        get size() { return size; }
    };
}

// A request that is answered once, and only within maxAgeMs, so a stale one cannot close the app later.
function createOneShot(maxAgeMs, now) {
    now = now || Date.now;
    let setAt = null;
    return {
        set() { setAt = now(); },
        take() {
            const valid = setAt !== null && now() - setAt < maxAgeMs;
            setAt = null;
            return valid;
        }
    };
}

function isCacheableStatic(method, url, contentType) {
    return method === 'GET' && url.indexOf('/s/') === 0 &&
        ((contentType || '').indexOf('javascript') !== -1 || (contentType || '').indexOf('text/css') !== -1);
}

module.exports = {
    hostMatches,
    isProxiedHost,
    rewriteLocation,
    rewriteCookie,
    isTextContentType,
    shouldInjectUserscript,
    rewriteBody,
    createTextCache,
    createOneShot,
    isCacheableStatic
};
