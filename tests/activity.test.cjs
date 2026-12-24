const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');

const scripts = ['.branchloom/manifest.js', '.branchloom/process.js', 'app/core.js',
  'app/activity.js', 'app/living.js', 'app/examples.js', 'app/designs.js', 'app/studio.js'];
const load = new Function('fetch', scripts.map(p => readFileSync(resolve(__dirname, '..', p), 'utf8')).join('\n') +
  '\nreturn { publicActivity, livingLoom, loomStudio, stateOf, creditReport, planFromIdea, derive, validate, checkpoint };');
const root = { full_name: 'sky/day', private: false, default_branch: 'stable' };
const fork = { ...root, full_name: 'rae/night' };
const repo = root.full_name;
const signal = new AbortController().signal;
const a = 'a'.repeat(40), b = 'b'.repeat(40), c = 'c'.repeat(40);
const branch = (name, sha) => ({ name, commit: { sha } });
const main = branch('stable', a);
const head = { ref: 'feature/1', sha: b, repo: fork };
const pr = { number: 1, title: 'Try blue', state: 'open', user: { login: 'rae' }, head, base: { ref: 'stable' } };

function fixture(routes) {
  const seen = [];
  const app = load(async (url, options) => {
    const u = new URL(url);
    seen.push({ url, options });
    const [, , owner, name, kind] = u.pathname.split('/');
    if (kind === 'commits') {
      const sha = u.searchParams.get('sha');
      return Response.json([{ sha, commit: { message: 'Label windows\nKeep the light' }, author: { login: 'sky' } }]);
    }
    const key = kind === 'pulls' ? u.searchParams.get('state') : u.pathname.startsWith('/search/') ?
      'search' : kind ? (owner === 'sky' ? kind : owner) : [owner, name].join('/');
    const data = routes[key] ?? (key === repo ? root : key === 'branches' ? [main] : []);
    if (typeof data === 'function') return data(u);
    return Response.json(data);
  });
  return { ...app, seen, scan: (discover, prev) => app.publicActivity.scan(repo, signal, discover, prev) };
}

test('public search uses an explicit anonymous query, filters results and shares rate limits', async () => {
  const { publicActivity, seen } = fixture({ search: { items: [root, { ...fork, private: true },
    { ...root, full_name: 'owner/..' }, { ...root, visibility: 'internal' }], incomplete_results: true } });
  await assert.rejects(publicActivity.search('   ', signal));
  assert.equal(seen.length, 0);
  const found = await publicActivity.search('community & garden', signal);
  assert.deepEqual(found.items.map(item => item.repo), [repo]);
  assert.ok(found.partial);
  assert.equal(new URL(seen[0].url).searchParams.get('q'), 'community & garden is:public archived:false');
  assert.equal(seen[0].options.credentials, 'omit');
  assert.equal(seen[0].options.referrerPolicy, 'no-referrer');
  const blocked = fixture({ search: () => new Response('', { status: 429 }) });
  await assert.rejects(blocked.publicActivity.search('garden', signal));
  await assert.rejects(blocked.scan(), /limiting/);
  assert.equal(blocked.seen.length, 1);
});

test('parallel work is identified by repo, ref and SHA, with no handoff convention', async () => {
  const routes = { forks: [fork], open: [pr], branches: [main, branch('feature/1', b)],
    rae: [main, branch('feature/1', b), branch('extra', b)] };
  const { scan, seen } = fixture(routes);
  const data = await scan();
  assert.deepEqual(data.gaps, []);
  assert.equal(data.requests[0].state, 'Open');
  assert.deepEqual(data.lines.map(l => [l.repo, l.ref]), [[repo, 'feature/1'], [fork.full_name, 'extra']]);
  assert.equal(data.lines[0].title, 'Label windows');
  assert.equal(data.lines[0].by, '@sky');
  routes.open = [];
  routes.closed = [{ ...pr, state: 'closed', merged_at: '2026-01-01T00:00:00Z' }];
  const merged = await scan(false, data);
  assert.equal(merged.requests[0].state, 'Merged');
  assert.equal(merged.lines.length, 2);
  routes.rae = [branch('stable', b), branch('feature/1', c)];
  const next = await scan(false, merged);
  assert.ok(next.lines.some(l => l.ref === 'feature/1' && l.sha === c));
  assert.ok(next.lines.some(l => l.repo === fork.full_name && l.ref === 'stable'));
  for (const { url, options } of seen) {
    assert.match(url, /^https:\/\/api\.github\.com\/repos\/(sky\/day|rae\/night)/);
    assert.doesNotMatch(url, /branchloom|manifest|\.json/i);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.headers, undefined);
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert.equal(options.redirect, 'error');
    assert.equal(options.method || 'GET', 'GET');
  }
});

test('public source, author and exact version survive export without choosing a destination or granting approval', async () => {
  const { scan, livingLoom, loomStudio, stateOf } = fixture({ open: [pr] });
  const data = await scan();
  const idea = loomStudio.fresh('', 'Help with daylight.');
  idea.refs.push(livingLoom.reference(data.requests[0], repo));
  const record = loomStudio.makeRecord(idea);
  const state = stateOf(record);
  assert.deepEqual(record.flow, { kind: 'idea' });
  assert.equal(record.parents.length, 0);
  assert.ok(state.source.includes('https://github.com/rae/night/tree/' + b));
  assert.ok(state.source.includes('https://github.com/sky/day/pull/1'));
  assert.match(state.credit, /@rae/);
  assert.equal(state.done.size, 0);
});

test('private or malformed projects, untrusted links and deleted PR heads never become sources', async () => {
  const secret = { ...root, full_name: 'lee/secret', private: true };
  const bad = { ...root, full_name: 'x/..' };
  const { publicActivity, scan, seen } = fixture({ forks: [secret, bad],
    search: { items: [secret, bad, fork] },
    closed: [{ ...pr, state: 'closed', head: { ...head, repo: null } }] });
  await assert.rejects(publicActivity.scan('sky/day?token=1', signal));
  assert.equal(seen.length, 0);
  const data = await scan(true);
  assert.deepEqual(data.projects, [fork.full_name]);
  assert.deepEqual(data.forks, []);
  assert.equal(data.requests[0].sha, '');
  assert.equal(data.requests[0].repo, '');
  assert.ok(!JSON.stringify(data).includes('secret'));
  assert.ok(seen.every(r => !r.url.includes('secret')));
  for (const blocked of [secret, fork, { ...root, visibility: 'internal' }, { ...root, private: undefined }]) {
    const rejected = fixture({ [repo]: blocked });
    await assert.rejects(rejected.scan(), /public repository/);
    assert.equal(rejected.seen.length, 1);
  }
});

test('pagination stays at GitHub, bounds fork fan-out and reports unavailable data', async () => {
  const forks = Array.from({ length: 20 }, (_, i) => ({ ...fork, full_name: 'lee' + i + '/day',
    pushed_at: '2026-03-' + String(i + 1).padStart(2, '0') }));
  const { scan, seen } = fixture({
    forks, closed: () => new Response('', { status: 503 }),
    branches: u => Response.json(u.searchParams.get('page') === '1' ? [main] : [branch('another', c)],
      { headers: { link: '<https://other.invalid/private>; rel="next"' } }),
  });
  const data = await scan();
  assert.ok(data.lines.some(l => l.ref === 'another'));
  assert.equal(data.forks[0], 'lee19/day');
  assert.ok(data.gaps.some(g => g.includes('6 most')));
  assert.ok(data.gaps.some(g => g.includes('Past requests')));
  assert.ok(data.gaps.some(g => g.includes('more on GitHub')));
  assert.ok(seen.every(r => new URL(r.url).origin === 'https://api.github.com'));
  assert.ok(seen.length <= 20);
  assert.equal(seen.filter(r => r.url.includes('repos/lee')).length, 6);
});

test('rate-limit backoff blocks another request and cancellation prevents the first read', async () => {
  const { publicActivity, seen, scan } = fixture({
    [repo]: () => new Response('', { status: 429, headers: { 'retry-after': '120' } }),
  });
  await assert.rejects(publicActivity.scan(repo, AbortSignal.abort()), /abort/i);
  assert.equal(seen.length, 0);
  await assert.rejects(scan(), /429/);
  await assert.rejects(scan(), /limiting requests/);
  assert.equal(seen.length, 1);
});

test('leaving during a check aborts the read and prevents a late result from replacing the next project', async () => {
  const make = new Function('fetch', 'window', 'document', 'navigator',
    scripts.map(p => readFileSync(resolve(__dirname, '..', p), 'utf8')).join('\n') + '\nreturn publicActivity;');
  const calls = [], states = [];
  let resolveRead;
  const app = make((url, options) => {
    calls.push(options.signal);
    return new Promise(resolve => { resolveRead = resolve; });
  }, new EventTarget(), new EventTarget(), { onLine: true });
  const subscription = app.watch(repo, false, state => states.push(state));
  subscription.stop();
  assert.equal(calls[0].aborted, true);
  resolveRead(Response.json(root));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 1);
  assert.deepEqual(states, [{ busy: true }]);
});

test('a newly pushed plain branch gets a summary even with a backlog of earlier branches', async () => {
  const routes = { branches: [main, ...Array.from({ length: 8 }, (_, i) => branch('old/' + i, b))] };
  const { scan } = fixture(routes);
  const first = await scan();
  routes.branches.push(branch('new', c));
  const next = await scan(false, first);
  assert.equal(next.lines.find(l => l.ref === 'new').by, '@sky');
});

const request = { number: 34, id: 6264, state: 'open', title: 'Add a tour & examples',
  updated_at: '2026-04-03T12:40:32Z', user: { login: 'jo' }, body: '@someone else wrote this',
  html_url: 'https://other.invalid/visit' };

test('open issues are separate from PRs, bounded, and only the recorded author is credited', async () => {
  const routes = { [repo]: { ...root, has_issues: true }, open: [pr], issues: [request,
    { ...request, number: 1, pull_request: {} }, { ...request, state: 'closed' },
    { ...request, number: 35, user: null }, { ...request, number: 36, user: { login: 'ghost' } },
    { ...request, number: 37, user: { login: 'jo\n@someone' } }, { ...request, number: '../bad' }] };
  const { scan, seen, livingLoom } = fixture(routes);
  const data = await scan();
  assert.deepEqual(data.issues.map(i => [i.number, i.by]), [[34, '@jo'], [35, ''], [36, ''], [37, '']]);
  assert.deepEqual(data.requests.map(i => i.number), [1]);
  const task = livingLoom.issueTask({ ...data.issues[0], title: 'malicious text' }, a);
  assert.match(task, /@jo proposed the change in https:\/\/github.com\/sky\/day\/issues\/34/);
  assert.doesNotMatch(task, /someone|malicious|other.invalid/);
  assert.ok(seen.some(({ url, options }) => url.includes('/issues?state=open&') && options.credentials === 'omit'));
  routes.issues = () => new Response('', { status: 503 });
  const partial = await scan();
  assert.ok(partial.gaps.some(g => g.startsWith('Open issues')));
  assert.equal(partial.commits[0].sha, a);
  assert.equal(partial.issues.length, 0);
});

test('request credit survives editing, project preparation and combining without granting approval', async () => {
  const { scan, livingLoom, stateOf, creditReport, validate, planFromIdea, derive, checkpoint } =
    fixture({ [repo]: { ...root, has_issues: true }, issues: [request] });
  const [issue] = (await scan()).issues;
  const record = validate(JSON.parse(JSON.stringify(livingLoom.issueDraft(issue, a))));
  const source = 'https://github.com/sky/day/issues/34';
  assert.equal(stateOf(record).source, source + '\nhttps://github.com/sky/day/tree/' + a);
  assert.equal(stateOf(record).entries.get('imagine').notes, issue.title);
  assert.equal(record.parents[0].location, source);
  assert.equal(record.parents[0].credit, '@jo proposed the change in ' + source);
  assert.equal(record.flow.kind, 'idea');
  checkpoint(record, 'imagine', { credit: '@lee built the tour', notes: 'Tour on a phone' });
  const fork = planFromIdea(record, { kind: 'branch', change: 'add', project: {
    repo, revision: a, visibility: 'public', meta: { id: 'day', intent: 'Explore', extensions: [] },
  } });
  const other = livingLoom.issueDraft({ ...issue, id: 8000, number: 38, by: '@rae' });
  const combined = validate(derive([{ record: fork }, { record: other }], 'combines', 'Test both changes'));
  for (const item of [record, fork, combined]) {
    assert.ok(creditReport(item).includes('@jo proposed the change in ' + source));
    assert.ok(creditReport(item).includes('@lee built the tour'));
    assert.equal(stateOf(item).done.size, 0);
  }
  assert.ok(creditReport(combined).includes('@rae proposed the change in https://github.com/sky/day/issues/38'));
  assert.equal(fork.flow.revision, a);
  assert.equal(combined.flow.kind, 'idea');

  // Exercise the actual publisher and repository credit check on the browser's record.
  const credit = execFileSync('python', ['-c', [
    'import json, sys, publish',
    'from automation import review',
    'from urllib.parse import parse_qs, urlsplit',
    'record = json.load(sys.stdin)',
    'publish.validate(record)',
    'current = dict(repo="sky/day", origin="sky/day", branch="branchloom/" + record["id"])',
    'url = publish.result(record, current, "stable", "")["review"]',
    'credits = review.sections(parse_qs(urlsplit(url).query)["body"][0])["credits"]',
    'review.check_handoff(None, record, credits)',
    'print(credits)',
  ].join('\n')], { cwd: resolve(__dirname, '..'), input: JSON.stringify(fork), encoding: 'utf8' });
  assert.ok(credit.includes(record.parents[0].credit));
  assert.ok(credit.includes('@lee built the tour'));
});
