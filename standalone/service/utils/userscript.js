// Loads the TizenTube userscript that is injected into YouTube.
//
// The build copies the userscript built from this repository's mods/ folder next to the service
// (service/dist/userScript.js), so the TV runs the code from this repository. Only when that file is
// missing (e.g. an older package) does it fall back to the copy published on npm.

const fs = require('fs');
const path = require('path');
const fetch = require('node-fetch');

const CDN_URL = 'https://cdn.jsdelivr.net/npm/@foxreis/tizentube/dist/userScript.js';

let bundled = null;
let bundledChecked = false;
let cdnCopy = null;

function readBundled() {
    if (bundledChecked) return bundled;
    bundledChecked = true;
    const candidates = [
        path.join(__dirname, 'userScript.js'),
        path.join(__dirname, 'dist', 'userScript.js'),
        path.join(__dirname, '..', 'dist', 'userScript.js')
    ];
    for (let i = 0; i < candidates.length; i++) {
        try {
            if (fs.existsSync(candidates[i])) {
                bundled = fs.readFileSync(candidates[i], 'utf8');
                console.info(`Using bundled userscript: ${candidates[i]}`);
                return bundled;
            }
        } catch (e) {
            // Try the next one.
        }
    }
    console.warn('No bundled userscript found, falling back to the npm copy.');
    return null;
}

// Returns a promise of { code, source }.
function getUserscript(port) {
    const local = readBundled();
    if (local) return Promise.resolve({ code: local, source: 'bundled' });
    if (cdnCopy) return Promise.resolve({ code: cdnCopy, source: 'cdn' });

    return fetch(CDN_URL, { timeout: 20000 })
        .then(r => {
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return r.text();
        })
        .then(code => {
            // The npm userscript may still point its proxy rewrites at the old service port (8099).
            cdnCopy = code.replace(/localhost:8099/g, `localhost:${port}`);
            return { code: cdnCopy, source: 'cdn' };
        });
}

module.exports = {
    getUserscript,
    hasBundled: () => !!readBundled()
};
