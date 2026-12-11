// Routes YouTube's own requests through the TizenTube service when the page is served by it
// (proxy mode, http://localhost:8100). Must keep working on Tizen 3 (Chromium 47).

function hostMatches(hostname, domain) {
    return hostname === domain || hostname.slice(-(domain.length + 1)) === '.' + domain;
}

function redirectUrl(originalUrl) {
    if (!originalUrl) return originalUrl;

    try {
        if (typeof originalUrl === 'string' && originalUrl.startsWith('//')) originalUrl = originalUrl.replace('//', 'https://')
        const url = new URL(originalUrl, window.location.origin);
        const hostname = url.hostname;

        if (hostname === 'youtube.com' || hostname === 'www.youtube.com') {
            url.protocol = 'http:';
            url.host = window.location.host;
            return url.toString();
        }

        if (hostMatches(hostname, 'googlevideo.com') || hostMatches(hostname, 'youtube.com')
            || hostMatches(hostname, 'gstatic.com') || hostname.endsWith('.google.com')
            || hostname.endsWith('.googleapis.com') || hostMatches(hostname, 'googleusercontent.com')
            || hostname.endsWith('.ggpht.com')) {
            return 'http://' + window.location.host + '/cors-bypass/' + url.toString();
        }
    } catch (e) {
        console.error('Failed to parse URL during interception:', e);
    }

    return originalUrl;
}

// Builds fetch options that carry everything a Request object holds, since passing the Request
// itself would keep its original (unproxied) URL.
function requestOptions(request, init) {
    const options = {
        method: request.method,
        headers: new Headers(request.headers),
        credentials: request.credentials,
    };
    if (request.mode && request.mode !== 'navigate') options.mode = request.mode;
    if (request.cache) options.cache = request.cache;
    if (request.redirect) options.redirect = request.redirect;
    if (init) {
        for (const key in init) {
            if (Object.prototype.hasOwnProperty.call(init, key)) options[key] = init[key];
        }
    }
    return options;
}

function patchSrc(proto) {
    if (!proto) return;
    const original = Object.getOwnPropertyDescriptor(proto, 'src');
    const setAttribute = Element.prototype.setAttribute;
    try {
        Object.defineProperty(proto, 'src', {
            configurable: true,
            enumerable: original ? original.enumerable : true,
            // Keep the getter: reading img.src or script.src must still work.
            get: original && original.get ? original.get : function () { return this.getAttribute('src') || ''; },
            set: function (value) {
                const redirected = redirectUrl(value);
                if (original && original.set) original.set.call(this, redirected);
                else setAttribute.call(this, 'src', redirected);
            }
        });
    } catch (e) {
        console.error('Failed to patch src:', e);
    }
}

export default function () {
    const originalFetch = window.fetch;
    if (originalFetch) {
        window.fetch = function (input, init) {
            if (typeof Request !== 'undefined' && input instanceof Request) {
                const targetUrl = redirectUrl(input.url);
                if (targetUrl === input.url) return originalFetch.call(window, input, init);

                const options = requestOptions(input, init);
                const method = (options.method || 'GET').toUpperCase();
                // Older engines (e.g. Tizen 3, Chromium 47) don't expose Request.body, so read the
                // body from a clone, or YouTube answers 400 "Precondition check failed".
                if (options.body === undefined && method !== 'GET' && method !== 'HEAD'
                    && !input.bodyUsed && typeof input.clone === 'function') {
                    return input.clone().arrayBuffer().then(function (buffer) {
                        if (buffer.byteLength) options.body = buffer;
                        return originalFetch.call(window, targetUrl, options);
                    });
                }
                return originalFetch.call(window, targetUrl, options);
            }

            let url = input;
            if (typeof URL !== 'undefined' && input instanceof URL) url = input.toString();
            if (typeof url === 'string') url = redirectUrl(url);
            return originalFetch.call(window, url, init);
        };
    }

    const originalOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url) {
        const args = Array.prototype.slice.call(arguments);
        args[1] = redirectUrl(url);
        return originalOpen.apply(this, args);
    };

    if (navigator.sendBeacon) {
        const originalSendBeacon = navigator.sendBeacon;
        navigator.sendBeacon = function (url, data) {
            return originalSendBeacon.apply(this, [redirectUrl(url), data]);
        };
    }

    patchSrc(window.HTMLImageElement && HTMLImageElement.prototype);
    patchSrc(window.HTMLScriptElement && HTMLScriptElement.prototype);
}
