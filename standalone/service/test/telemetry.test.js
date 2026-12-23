const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const t = require('../utils/telemetry.js');

function setup() {
    const env = { sent: [], online: true, answer: {}, time: 1e12 };
    env.file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tt-')), 'stats.json');
    env.create = () => t.createTelemetry({
        file: env.file, version: '2.2.0', device: () => ({ model: 'Samsung UE50', os: 'Tizen 3.0' }), now: () => env.time,
        fetch: (url, o) => {
            env.sent.push({ url, body: JSON.parse(o.body) });
            return env.online ? Promise.resolve({ ok: true, json: () => Promise.resolve(env.answer) }) : Promise.reject(new Error('offline'));
        }
    });
    return env;
}

test('nothing is sent or kept before the page says the setting is on', async () => {
    const env = setup(), tel = env.create();
    tel.record('error', 'page', 'x');
    await tel.sendReports();
    assert.strictEqual(await tel.hello({ enabled: false }), null);
    assert.strictEqual(env.sent.length, 0);
    assert.strictEqual(tel.pending().length, 0);
});

test('a message is shown once, in the language of the page', async () => {
    const env = setup(), tel = env.create();
    env.answer = { message: { id: 'm1', ar: 'مرحبا', en: 'Hello' }, blocked: false };
    assert.strictEqual((await tel.hello({ enabled: true, lang: 'ar' })).text, 'مرحبا');
    env.time += 11 * 60 * 1000;
    assert.strictEqual(await tel.hello({ enabled: true, lang: 'ar' }), null);
    const b = env.sent[0].body;
    assert.deepStrictEqual([b.app, b.ver, b.build, b.kind, b.model, b.android, b.lang], ['tizentube', '2.2.0', 20200, 'tv', 'Samsung UE50', 'Tizen 3.0', 'ar']);
    assert.match(b.id, /^[0-9a-f]{32}$/);
    assert.strictEqual(env.sent[1].body.id, b.id);
});

test('errors wait for the network and a restart, and go once', async () => {
    const env = setup();
    let tel = env.create();
    env.online = false;
    await tel.hello({ enabled: true });
    tel.record('error', 'page', 'x is undefined', 'at a (http://localhost:8100/tizentube/userScript.js?ver=17:1:2345)\nat b (https://www.youtube.com/s/player.js:1:2)');
    tel.record('error', 'page', 'x is undefined', '');
    await tel.sendReports();
    assert.strictEqual(tel.pending().length, 1);
    tel = env.create();
    env.online = true;
    env.time += 11 * 60 * 1000;
    await tel.hello({ enabled: true });
    await new Promise(r => setImmediate(r));
    assert.strictEqual(tel.pending().length, 0);
    const report = env.sent.filter(s => /report$/.test(s.url)).pop().body.reports[0];
    assert.strictEqual(report.st, 'at a (userScript.js:1:2345)\nat b (<url>)');
});

test('private data is removed', () => {
    assert.strictEqual(t.clean('https://www.youtube.com/watch?v=abc me@x.org Bearer ya29.xyz 192.168.1.9'), '<url> <email> Bearer <redacted> <ip>');
});
