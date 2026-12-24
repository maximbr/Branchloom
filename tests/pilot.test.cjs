const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { resolve } = require('node:path');
const script = readFileSync(resolve(__dirname, '../app/pilot.js'), 'utf8');
const site = 'https://www.branchloom.org';
const service = 'https://pilot.branchloom.org';

function tab(origin = service, api = service, guide = 'pilot') {
  const values = new Map();
  const requests = [];
  const sessionStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  const location = { origin, reload() { this.reloaded = true; }, hash: '#branch/ada/garden', assign: url => location.url = new URL(url) };
  const document = { documentElement: { dataset: { guide, copilotApi: api, githubClient: 'client' } } };
  const history = { replaceState: (_, __, url) => history.url = url };
  let reply = () => Response.json({ session: 'opaque', login: 'ada', userId: 42, provider: 'copilot', ttl: 3600 });
  document.body = { classList: { toggle() {} } };
  const element = () => ({ classList: { toggle() {} } });
  async function fetch(url, options) {
    requests.push({ url, ...options });
    return reply();
  }
  const flow = new Function('setTimeout', 'commitEdit', 'resetGuide', 'location', 'sessionStorage', 'document', 'history', 'fetch', 'uid', '$',
    script + '\nreturn {pilotEnabled, beginLogin, finishLogin, pilotPost, resumeLogin, finishAccess, result: () => accessResult, account: () => pilotAccount};')(
    () => 1, () => {}, () => {}, location, sessionStorage, document, history, fetch, () => 'nonce', element);
  return { ...flow, location, history, requests, values, respond: fn => reply = fn };
}

test('Pages cannot use the pilot even with a configured API', async () => {
  for (const context of [
    tab('file://'), tab('http://127.0.0.1:8765'), tab('https://example.org'),
    tab(site, ''), tab(site, service, 'hosted'), tab(site, service, 'browser'),
    tab(site, site, 'pilot'), tab(site, 'https://example.org', 'browser'),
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
  assert.equal(searchParams.get('redirect_uri'), service + '/');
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

test('the Render preview only contacts its own HTTPS origin', async () => {
  const origin = 'https://branchloom-pilot-test.onrender.com';
  for (const page of [tab(origin, service, 'pilot'), tab(origin, origin, 'browser'),
    tab('https://pilot.example.org', 'https://pilot.example.org', 'pilot'), tab(origin, origin, 'hosted')]) {
    assert.equal(page.pilotEnabled, false);
  }
  const page = tab(origin, origin, 'pilot');
  assert.equal(page.pilotEnabled, true);
  await page.beginLogin();
  const query = page.location.url.searchParams;
  assert.equal(query.get('redirect_uri'), origin + '/');
  await page.finishLogin(new URLSearchParams({ code: 'demo', state: query.get('state') }));
  assert.equal(page.requests[0].url, origin + '/auth/login');
  await page.resumeLogin();
  assert.equal(page.requests[1].url, origin + '/auth/session');
  assert.equal(page.requests[1].headers.Authorization, 'Bearer opaque');
  assert.equal(page.account().login, 'ada');
  page.respond(() => Response.json({ error: 'Expired' }, { status: 401 }));
  await assert.rejects(page.resumeLogin(), /Sign in again/);
  assert.equal(page.values.has('branchloom:pilot'), false);
  assert.equal(page.account(), null);
  assert.equal(page.location.reloaded, true);
  await assert.rejects(page.pilotPost('/github/publish', {}), /Sign in/);
  assert.equal(page.requests.length, 3);
});

test('the Render pilot follows main and Pages stays client-only', () => {
  const read = path => readFileSync(resolve(__dirname, '..', path), 'utf8');
  const service = read('render.yaml');
  assert.match(service, /^    branch: main$/m);
  assert.match(service, /key: PILOT_GITHUB_IDS\s+value: "\*"/);
  assert.match(service, /^    autoDeployTrigger: commit$/m);
  assert.match(service, /^    dockerfilePath: \.\/hosted\/Dockerfile$/m);
  assert.match(read('index.html'), /data-guide="browser" data-copilot-api="" data-github-client=""/);
});

test('saved tab data cannot supply the identity or the provider', async () => {
  const client = tab();
  client.values.set('branchloom:pilot', JSON.stringify({
    session: 'demo', userId: 1, login: 'untrusted', provider: 'copilot', expires: Date.now() + 60000,
  }));
  client.respond(() => Response.json({ userId: 2, login: 'ben', ttl: 60 }));
  await assert.rejects(client.resumeLogin(), /Sign in again with GitHub/);
  assert.ok(!client.account());
  await assert.rejects(client.pilotPost('/github/plan', {}), /Sign in/);
  client.respond(() => Response.json({ userId: 2, login: 'ben', provider: 'copilot', ttl: 60 }));
  await client.resumeLogin();
  assert.equal(client.account().userId, 2);
  assert.equal(client.account().login, 'ben');
});

test('public routes and examples never initialize the workspace or follow arbitrary redirects', () => {
  const read = path => readFileSync(resolve(__dirname, '..', path), 'utf8');
  const html = read('index.html');
  for (const id of ['home', 'work', 'setup', 'loom', 'nav-explore', 'nav-loom', 'experiment', 'amend'])
    assert.match(html, new RegExp('id="' + id + '"[^>]* hidden'));
  const setup = new Function('location', 'document', 'window', 'pilotEnabled', 'offlineWorkspace',
    'pilotAccount', ['.branchloom/manifest.js', '.branchloom/process.js', 'app/core.js', 'app/workspace.js'].map(read).join('\n') + `
    const guided = false;
    const livingLoom = { show() {} };
    function clearAgent() {}
    function resetGuide() {}
    function showFieldGuide(view) { document.view = view; }
    const loomStudio = { render() {} };
    function openExplorer() { throw Error('Unexpected scan'); }
    function renderLoom() { throw Error('Unexpected Loom'); }
    function showSetup() { throw Error('Unexpected setup'); }
    return { route, workspaceOpen, workspaceLink };`);
  const location = { replace(url) { this.target = url; } };
  const elements = { modal: { close() {} } };
  const doc = { documentElement: { dataset: { guide: 'browser' } },
    getElementById: id => elements[id] ??= {} };
  const win = { addEventListener() {}, scrollTo() {} };
  for (const pilot of [false, true]) {
    const guest = setup(location, doc, win, pilot, false, null);
    for (const hash of ['', '#welcome', '#offline', '#studio/recipe', '#ideas', '#about', '#learn', '#idea', '#seed', '#home', '#branch/a/b', '#fork', '#work/123', '#loom/test', '#living/ada/garden', '#join/ada/garden']) {
      location.hash = hash;
      location.target = '';
      guest.route();
      if (pilot && ['#welcome', '#offline', '#about', '#learn'].includes(hash)) {
        assert.equal(location.target, site + '/' + hash);
        continue;
      }
      const pages = { '': 'start', '#welcome': 'start', '#offline': 'offline', '#studio/recipe': 'studio', '#ideas': 'ideas', '#about': 'about', '#learn': 'learn' };
      const workspace = { '#living/ada/garden': 'living' };
      assert.equal(doc.view, (pilot ? workspace : pages)[hash] || 'signin');
      assert.ok(['home', 'work', 'setup', 'loom'].every(name => elements[name].hidden));
    }
    if (!pilot) {
      assert.equal(guest.workspaceLink('#fork/a/b'), 'https://pilot.branchloom.org/#fork/a/b');
      assert.equal(guest.workspaceLink('#living/a/b'), service + '/#living/a/b');
      for (const invalid of ['#living/a/..', '#living/a/b?q=private', '#living/a/b#bad', '#studio/local', '#join/a/b'])
        assert.equal(guest.workspaceLink(invalid), service + '/#home');
      assert.equal(guest.workspaceLink('#work/private'), 'https://pilot.branchloom.org/#home');
      assert.equal(guest.workspaceLink('//example.org'), 'https://pilot.branchloom.org/#home');
    }
  }
  assert.ok(setup(location, doc, win, false, true).workspaceOpen());
  for (const account of [null, { login: 'ben' }, { provider: 'copilot', expires: 1 }])
    assert.ok(!setup(location, doc, win, true, false, account).workspaceOpen());
  assert.ok(setup(location, doc, win, true, false, { provider: 'copilot', expires: Date.now() + 60000 }).workspaceOpen());
});

test('duplicate OAuth parameters never exchange a code', async () => {
  for (const suffix of ['&state=nonce', '&code=demo']) {
    const client = tab();
    await client.beginLogin();
    await assert.rejects(client.finishLogin(new URLSearchParams('code=demo&state=nonce' + suffix)), /expired/);
    assert.equal(client.history.url, '/');
    assert.equal(client.requests.length, 0);
  }
});

test('an unsolicited, ambiguous or cross-account installation return cannot resume an action', async () => {
  for (const [extra, overrides] of [
    ['&state=wrong', {}], ['', {}], ['&state=nonce&state=nonce', {}],
    ['&state=nonce&installation_id=3', {}], ['&state=nonce&code=demo', {}],
    ['&state=nonce', { userId: 99 }], ['&state=nonce', { at: Date.now() - 600001 }],
  ]) {
    const client = tab();
    client.values.set('branchloom:pilot', JSON.stringify({ session: 'opaque', expires: Date.now() + 60000 }));
    client.values.set('branchloom:access', JSON.stringify({
      installation: null, userId: 42, at: Date.now(), intent: { draft: 'garden' }, state: 'nonce', ...overrides,
    }));
    await client.finishAccess(new URLSearchParams('installation_id=82&setup_action=install' + extra));
    assert.equal(client.history.url, '/#home');
    assert.equal(client.values.has('branchloom:access'), false);
    assert.ok(client.result().error);
    assert.equal(client.account().login, 'ada');
    assert.deepEqual(client.requests.map(r => r.url), [service + '/auth/session']);
  }
});

test('the pilot uses the exact canonical origin and isolates recovery from sessions', async () => {
  const current = 'https://pilot.branchloom.org';
  const old = 'https://branchloom-pilot.onrender.com';
  const pilot = tab(current, current, 'pilot');
  assert.equal(pilot.pilotEnabled, true);
  await pilot.beginLogin();
  assert.equal(pilot.location.url.searchParams.get('redirect_uri'), current + '/');
  await assert.rejects(pilot.pilotPost('/auth/recover', {}));
  for (const host of [current + '.example', 'https://other.branchloom.org', 'http://pilot.branchloom.org', old])
    assert.equal(tab(host, host, 'pilot').pilotEnabled, false);
  const legacy = tab(old, current, 'pilot');
  assert.equal(legacy.pilotEnabled, false);
  await assert.rejects(legacy.pilotPost('/auth/login', {}));
  await assert.rejects(legacy.pilotPost('/auth/session', {}, null, 'ignored'));
  await legacy.pilotPost('/auth/recover', { code: 'test' });
  assert.equal(legacy.requests.length, 1);
  assert.equal(legacy.requests[0].url, old + '/auth/recover');
  assert.equal(legacy.requests[0].headers.Authorization, undefined);
});

test('both tuning links resume their original route and request guide access after sign-in', async () => {
  for (const hash of ['#idea', '#idea/branchloom', '#idea/feedback', '#idea/feedback/create', '#idea/cards/masterwork', '#idea/how']) {
    const client = tab();
    client.location.hash = hash;
    await client.beginLogin();
    await client.finishLogin(new URLSearchParams({ state: 'nonce', code: 'test' }));
    assert.equal(client.history.url, '/' + hash);
    assert.equal(client.requests.length, 1);
    assert.equal(client.requests[0].url, service + '/auth/login');
    assert.equal(JSON.parse(client.requests[0].body).mode, undefined);
  }
});
