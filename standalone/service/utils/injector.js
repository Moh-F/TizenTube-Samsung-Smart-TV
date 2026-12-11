// The TizenBrew-way of TizenTube. Uses CDP and SDB to inject the userscript.

const adbhost = require('adbhost');
const CDP = require('chrome-remote-interface');
const fetch = require('node-fetch');
const { getUserscript } = require('./userscript.js');

// The DIAL server of the standalone app (service/service.js) listens on 8095.
const DIAL_URL = 'http%3A%2F%2Flocalhost%3A8095%2Fdial%2Fapps%2FYouTube';


var isConnecting = false;
const isTizen3 = tizen.systeminfo.getCapability('http://tizen.org/feature/platform.version').startsWith('3.0');

function connectToDebugger(host, port, args) {
    fetch(`http://${host}:${port}`).then(_ => {
        CDP({ host, port, local: true }, client => {
            isConnecting = false;
            client.Runtime.enable();
            client.Page.enable();

            client.on('Runtime.executionContextCreated', m => {
                getUserscript(8100).then(result => {
                    client.Runtime.evaluate({ expression: result.code, contextId: m.context.id });
                }).catch(e => {
                    client.Runtime.evaluate({ expression: 'alert("Failed to load the TizenTube userscript.")', contextId: m.context.id });
                });
            });

            client.Page.navigate({ url: `https://youtube.com/tv?additionalDataUrl=${DIAL_URL}${args ? `&${args}` : ''}` });

            client.Page.setBypassCSP({ enabled: true });
        })
    }).catch(e => {
        return setTimeout(() => connectToDebugger(host, port, args), 250);
    })
}

// Asks the TV's own API whether Developer Mode points at the TV itself. Retries a few times while the
// API starts up; if it never answers, reports false so the app uses the proxy instead of waiting forever.
function canConnectToDaemon(attempt) {
    attempt = attempt || 0;
    return fetch('http://127.0.0.1:8001/api/v2/', { timeout: 3000 }).then(res => res.json())
        .then(json => {
            return { canConnectToDaemon: (json.device.developerIP === '127.0.0.1' || json.device.developerIP === '1.0.0.127') && json.device.developerMode === '1', ip: json.device.ip, isConnecting }
        }).catch(e => {
            if (attempt >= 10) {
                console.error(`TV API did not answer, using the proxy: ${e}`);
                return { canConnectToDaemon: false, ip: null, isConnecting };
            }
            return new Promise(resolve => setTimeout(resolve, 500)).then(() => canConnectToDaemon(attempt + 1));
        });
}

function startDebugger(args) {
    return canConnectToDaemon().then(res => {
        if (!res.canConnectToDaemon) return false;
        const client = adbhost.createConnection({ host: '127.0.0.1', port: 26101 });

        client._stream.on('connect', () => {
            const packageId = tizen.application.getAppInfo().packageId;
            isConnecting = true;
            const shellCmd = client.createStream(`shell:0 debug ${packageId}.TizenTubeStandalone${isTizen3 ? ' 0' : ''}`);
            shellCmd.on('data', (data) => {
                const dataString = data.toString();
                if (dataString.includes('debug')) {
                    const port = Number(dataString.substr(dataString.indexOf(':') + 1, 6).replace(' ', ''));
                    connectToDebugger(res.ip, port, args);
                    setTimeout(() => client._stream.end(), 1000);
                }
            });
        });

        return true;
    });
}

module.exports = {
    startDebugger,
    canConnectToDaemon
};