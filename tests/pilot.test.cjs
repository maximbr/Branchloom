const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { resolve } = require('node:path');
const script = readFileSync(resolve(__dirname, '../app/pilot.js'), 'utf8');
const site = 'https://www.branchloom.org';
const service = 'https://pilot.example.org';

function tab(origin = site, api = service, guide = 'browser') {
  const values = new Map();
  const requests = [];
  const sessionStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  const location = { origin, hash: '#branch/ada/garden', assign: url => location.url = new URL(url) };
  const document = { documentElement: { dataset: { guide, copilotApi: api, githubClient: 'client' } } };
  const history = { replaceState: (_, __, url) => history.url = url };
  async function fetch(url, options) {
    requests.push({ url, ...options });
    return Response.json({ session: 'opaque', login: 'ada', ttl: 3600 });
  }
  const flow = new Function('location', 'sessionStorage', 'document', 'history', 'fetch', 'uid',
    script + '\nreturn {pilotEnabled, beginLogin, finishLogin, pilotPost};')(
    location, sessionStorage, document, history, fetch, () => 'nonce');
  return { ...flow, location, history, requests, values };
}

test('only a configured Pages build can use the pilot', async () => {
  for (const context of [
    tab('file://'), tab('http://127.0.0.1:8765'), tab('https://example.org'),
    tab(site, ''), tab(site, service, 'hosted'),
  ]) {
    assert.equal(context.pilotEnabled, false);
    await assert.rejects(context.pilotPost('/auth/login', {}));
    assert.equal(context.requests.length, 0);
  }
});

test('the GitHub callback is single use, checks state and resumes the same project', async () => {
  const client = tab();
  await client.beginLogin();
  const { origin, pathname, searchParams } = client.location.url;
  assert.equal(origin + pathname, 'https://github.com/login/oauth/authorize');
  assert.equal(searchParams.get('redirect_uri'), site + '/');
  assert.equal(searchParams.get('code_challenge_method'), 'S256');
  const callback = new URLSearchParams({ code: 'demo', state: searchParams.get('state') });
  await client.finishLogin(callback);
  assert.equal(client.history.url, '/#branch/ada/garden');
  const login = client.requests[0];
  assert.equal(login.url, service + '/auth/login');
  assert.equal(login.headers.Authorization, undefined);
  const { verifier } = JSON.parse(login.body);
  assert.equal(createHash('sha256').update(verifier).digest('base64url'), searchParams.get('code_challenge'));
  assert.equal(client.values.has('branchloom:oauth'), false);
  await assert.rejects(client.finishLogin(callback), /expired/);
  assert.equal(client.requests.length, 1);
  const controller = new AbortController();
  await client.pilotPost('/api/guide', { input: {} }, controller.signal);
  const next = client.requests[1];
  assert.equal(next.headers.Authorization, 'Bearer opaque');
  assert.equal(next.credentials, 'omit');
  assert.equal(next.redirect, 'error');
  assert.equal(next.signal, controller.signal);
});

test('an unexpected state clears the URL and never redeems the code', async () => {
  const client = tab();
  await client.beginLogin();
  await assert.rejects(client.finishLogin(new URLSearchParams('code=test&state=wrong')), /expired/);
  assert.equal(client.history.url, '/');
  assert.equal(client.values.size, 0);
  assert.equal(client.requests.length, 0);
});
