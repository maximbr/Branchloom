const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync(require.resolve('../app/welcome-status.js'), 'utf8');
const pages = 'https://www.branchloom.org';
const pilot = 'https://pilot.branchloom.org';
const key = 'a'.repeat(43);
const live = { session: key, expires: Date.now() + 300000 };

function load({ location, top = true, session, reply, hidden = false, mode = 'browser' }) {
  const calls = [], events = {}, messages = [], frames = [], idle = [], timers = [];
  const target = {
    addEventListener: (name, fn) => { events[name] = fn; },
    removeEventListener: (name, fn) => { if (events[name] === fn) delete events[name]; },
  };
  const window = { ...target, requestIdleCallback: fn => idle.push(fn) };
  window.top = window.parent = top ? window : { postMessage: (...args) => messages.push(args) };
  const link = {
    textContent: 'My work',
    setAttribute: (name, value) => { link[name] = value; },
    removeAttribute: name => { delete link[name]; },
  };
  const document = {
    ...target, hidden, documentElement: { dataset: { guide: mode } },
    getElementById: name => name === 'my-results' ? link : { hidden: false },
    createElement(tag) {
      assert.equal(tag, 'iframe');
      return { contentWindow: {}, remove() { this.removed = true; } };
    },
    body: { append: frame => frames.push(frame) },
  };
  const sessionStorage = { getItem(name) {
    assert.equal(name, 'branchloom:pilot');
    if (session === 'blocked') throw Error('Storage unavailable');
    return JSON.stringify(session);
  } };
  const fetch = async (...args) => { calls.push(args); return reply; };
  new Function('location', 'window', 'document', 'sessionStorage', 'fetch', 'setTimeout', 'clearTimeout', source)(
    new URL(location), window, document, sessionStorage, fetch, cb => timers.push(cb), () => {},
  );
  return { events, calls, frames, messages, link, document, idle, timers };
}

test('one lazy load on visible Welcome, only on the official host', () => {
  for (const opts of [
    { location: 'file:///welcome' }, { location: 'https://example.org' },
    { location: pages, mode: 'hosted' }, { location: pages, top: false },
    { location: pages + '/#offline' }, { location: pages + '/#learn' }, { location: pilot },
  ]) {
    const site = load(opts);
    site.events.pageshow?.();
    assert.equal(site.idle.length, 0);
    assert.equal(site.frames.length, 0);
  }
  const site = load({ location: pages + '/?private=1#welcome/gallery', hidden: true });
  site.events.pageshow();
  assert.equal(site.idle.length, 0);
  site.document.hidden = false;
  site.events.visibilitychange();
  assert.equal(site.frames.length, 0);
  site.idle.shift()();
  assert.equal(site.frames[0].src, pilot + '/welcome-status');
  assert.equal(site.frames[0].referrerPolicy, 'no-referrer');
  assert.equal(site.frames[0].hidden, true);
  site.events.hashchange();
  assert.equal(site.idle.length, 0);
  assert.deepEqual(site.calls, []);
});

test('the header trusts only a boolean from the exact pilot frame and clears on leaving', () => {
  const site = load({ location: pages });
  site.events.pageshow();
  site.idle.shift()();
  const frame = site.frames[0];
  const expected = { origin: pilot, source: frame.contentWindow, data: true };
  for (const override of [{ origin: pages }, { source: {} }, { data: 'true' }, { data: { active: true } }]) {
    site.events.message({ ...expected, ...override });
    assert.equal(site.link.textContent, 'My work');
  }
  site.events.message(expected);
  assert.equal(site.link.textContent, 'Resume →');
  assert.equal(frame.removed, true);
  assert.equal(site.events.message, undefined);
  site.events.pagehide();
  assert.equal(site.link.textContent, 'My work');
  site.events.pageshow();
  site.idle.shift()();
  site.timers.at(-1)();
  assert.equal(site.frames[1].removed, true);
  assert.equal(site.events.message, undefined);
  assert.equal(site.link.textContent, 'My work');
});

test('no request for absent, blocked, expired or malformed handles', async () => {
  for (const session of [null, 'blocked', { ...live, expires: 1 }, { ...live, session: 'bad' }]) {
    const site = load({ location: pilot + '/welcome-status', top: false, session });
    await new Promise(setImmediate);
    assert.deepEqual(site.calls, []);
    assert.deepEqual(site.messages, [[false, pages]]);
  }
  for (const location of [pilot, 'https://other.example/welcome-status']) {
    const site = load({ location, top: false, session: live });
    await new Promise(setImmediate);
    assert.deepEqual(site.calls, []);
    assert.deepEqual(site.messages, []);
  }
});

test('pilot checks the session internally and only reports whether it is active', async () => {
  for (const [reply, valid] of [
    [Response.json({ login: 'ada', userId: 7, provider: 'github', ttl: 60 }), true],
    [Response.json({ login: 'ada', userId: 7, provider: 'copilot', ttl: 30 }), true],
    [Response.json({ userId: 7, provider: 'github', ttl: 0 }), false],
    [Response.json({}, { status: 401 }), false],
    [undefined, false],
  ]) {
    const site = load({ location: pilot + '/welcome-status', top: false, session: live, reply });
    await new Promise(setImmediate);
    assert.equal(site.calls.length, 1);
    const [[path, opts]] = site.calls;
    assert.equal(path, '/auth/session');
    assert.equal(opts.credentials, 'omit');
    assert.equal(opts.redirect, 'error');
    assert.equal(opts.headers.Authorization, 'Bearer ' + key);
    assert.deepEqual(site.messages, [[valid, pages]]);
  }
});
