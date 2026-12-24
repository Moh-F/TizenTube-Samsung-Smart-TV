// Run with: npm test (Node 18 or newer on the PC; the TV does not run these).
const test = require('node:test');
const assert = require('node:assert');
const u = require('../utils/proxyUtils.js');

const PORT = 8100;

test('redirects to youtube.com stay on the proxy', () => {
    assert.strictEqual(u.rewriteLocation('https://www.youtube.com/tv?x=1', PORT), 'http://localhost:8100/tv?x=1');
    assert.strictEqual(u.rewriteLocation('https://youtube.com', PORT), 'http://localhost:8100/');
    assert.strictEqual(u.rewriteLocation('//www.youtube.com/a', PORT), 'http://localhost:8100/a');
});

test('redirects to Google media hosts go through /cors-bypass/', () => {
    assert.strictEqual(
        u.rewriteLocation('https://rr1---sn-abc.googlevideo.com/videoplayback?id=1', PORT),
        'http://localhost:8100/cors-bypass/https://rr1---sn-abc.googlevideo.com/videoplayback?id=1');
});

test('relative and foreign redirects are kept', () => {
    assert.strictEqual(u.rewriteLocation('/tv#/browse', PORT), '/tv#/browse');
    assert.strictEqual(u.rewriteLocation('https://accounts.google.com/o', PORT), 'https://accounts.google.com/o');
    assert.strictEqual(u.rewriteLocation('https://notyoutube.com/', PORT), 'https://notyoutube.com/');
    assert.strictEqual(u.rewriteLocation('http://localhost:8100/tv', PORT), 'http://localhost:8100/tv');
});

test('host matching needs a dot boundary', () => {
    assert.ok(u.hostMatches('s.youtube.com', 'youtube.com'));
    assert.ok(u.hostMatches('youtube.com', 'youtube.com'));
    assert.ok(!u.hostMatches('notyoutube.com', 'youtube.com'));
});

test('cookies are made usable on http://localhost', () => {
    assert.strictEqual(
        u.rewriteCookie('__Secure-3PSID=abc; Domain=.youtube.com; Path=/; Secure; HttpOnly; SameSite=None'),
        '__LocalSecure-3PSID=abc; Domain=localhost; Path=/; HttpOnly');
});

test('the userscript is only added to the /tv HTML page', () => {
    assert.ok(u.shouldInjectUserscript('/tv?additionalDataUrl=x', 'text/html; charset=utf-8'));
    assert.ok(!u.shouldInjectUserscript('/tv_config', 'text/html'));
    assert.ok(!u.shouldInjectUserscript('/tv/manifest.json', 'application/json'));
    assert.ok(!u.shouldInjectUserscript('/s/_/ytlr/base.js', 'text/javascript'));
});

test('body rewrites route media and history URLs through the proxy', () => {
    const out = u.rewriteBody('{"url":"https://rr2---sn-x.googlevideo.com/videoplayback","t":"https://s.youtube.com/api/stats/watchtime"}', PORT);
    assert.ok(out.indexOf('http://localhost:8100/cors-bypass/https://rr2---sn-x.googlevideo.com/videoplayback') !== -1);
    assert.ok(out.indexOf('http://localhost:8100/cors-bypass/https://s.youtube.com/api/stats/watchtime') !== -1);
    const escaped = u.rewriteBody('"https:\\/\\/rr3---sn-y.googlevideo.com\\/v"', PORT);
    assert.ok(escaped.indexOf('http:\\/\\/localhost:8100\\/cors-bypass\\/https:\\/\\/rr3---sn-y.googlevideo.com') !== -1);
});

test('the text cache keeps recent entries within its budget', () => {
    const cache = u.createTextCache(10);
    cache.set('a', 'text/javascript', '12345');
    cache.set('b', 'text/javascript', '12345');
    assert.ok(cache.get('a'));
    cache.set('c', 'text/javascript', '12345');
    assert.strictEqual(cache.get('b'), null);
    assert.ok(cache.get('a'));
    assert.ok(cache.get('c'));
    cache.set('big', 'text/javascript', '12345678901');
    assert.strictEqual(cache.get('big'), null);
});

test('only versioned player scripts are cached', () => {
    assert.ok(u.isCacheableStatic('GET', '/s/player/abc/base.js', 'text/javascript'));
    assert.ok(!u.isCacheableStatic('POST', '/s/player/abc/base.js', 'text/javascript'));
    assert.ok(!u.isCacheableStatic('GET', '/youtubei/v1/player', 'application/json'));
    assert.ok(!u.isCacheableStatic('GET', '/tv', 'text/html'));
});

test('an exit request is answered once and expires', () => {
    let time = 0;
    const request = u.createOneShot(1000, () => time);
    assert.strictEqual(request.take(), false);
    request.set();
    assert.strictEqual(request.take(), true);
    assert.strictEqual(request.take(), false);
    request.set();
    time = 1000;
    assert.strictEqual(request.take(), false);
});
