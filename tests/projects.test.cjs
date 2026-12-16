const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { execFileSync } = require('node:child_process');
const root = resolve(__dirname, '..');
const read = (name) => readFileSync(resolve(root, name), 'utf8');
const scripts = ['.branchloom/manifest.js', '.branchloom/process.js', 'app/core.js',
  'app/discovery.js', 'app/projects.js'];
const expose = 'project,seedProject,branchProject,derive,compatibility,validate,promptFor,agentSetup,' +
  'parseAddress,publicPage,publicProject,projectManifest,verifyProcess,scanNetwork,compareHistory';
function load(fetch) {
  return new Function('fetch', 'location', scripts.map(read).join('\n') + '\nreturn {' + expose + '}')(
    fetch, { origin: 'file://' },
  );
}
const app = load();
const sha = 'b'.repeat(40);
const meta = { ...app.project, id: 'garden', name: 'Gardens', origin: 'other/ignored' };
const source = { repo: 'green/garden', revision: sha, visibility: 'private', meta };
const manifest = 'const project = ' + JSON.stringify(meta) + ';';

test('seeds are independent, even for identical ideas, and survive handoff', () => {
  const a = app.seedProject('garden', 'Track openings', 'private');
  const b = app.seedProject('garden', 'Track openings', 'private');
  assert.notEqual(a.project, b.project);
  assert.equal(a.project, a.id);
  assert.deepEqual(a.parents, []);
  assert.equal(app.compatibility(app.validate(JSON.parse(JSON.stringify(a)))), 'Compatible');
  assert.ok(app.agentSetup(a).includes('private repository garden'));
  assert.ok(app.agentSetup(a).includes('Track openings'));
  assert.throws(() => app.seedProject('owner/other', 'Example', 'public'));
  assert.throws(() => app.seedProject('garden', 'Example', 'unknown'));
});

test('all three branch requests preserve exact revision, operation, target, credit and words', () => {
  for (const change of ['add', 'change', 'remove']) {
    const record = app.branchProject(source, change, 'Keep the map.');
    assert.equal(app.compatibility(app.validate(record)), 'Compatible');
    assert.equal(record.project, meta.id);
    assert.equal(record.parents[0].revision, sha);
    assert.equal(record.parents[0].credit, 'green/garden contributors');
    assert.equal(record.events[0].changes.notes, 'Keep the map.');
    for (const msg of [app.promptFor(record, 'draft'), app.promptFor(record, 'review'), app.agentSetup(record)]) {
      assert.ok(msg.includes('green/garden'));
      assert.ok(msg.includes(sha));
      assert.ok(msg.includes('"change": "' + change + '"'));
      assert.ok(!msg.includes('other/ignored'));
    }
    const child = app.derive([{ record }], 'tests', 'Try a phone');
    assert.deepEqual(child.flow, record.flow);
    assert.equal(child.project, record.project);
    assert.equal(app.compareHistory(record, { ...record, flow: { ...record.flow, revision: 'c'.repeat(40) } }), 'diverged');
  }
});

test('combining different destinations never picks an arbitrary public target', () => {
  const seed = app.seedProject('one', 'Time', 'public');
  const branch = app.branchProject(source, 'change', 'Days');
  const mix = app.derive([{ record: seed }, { record: branch }], 'combines', 'Schedule');
  assert.equal(mix.flow.visibility, 'private');
  assert.equal(mix.flow.kind, 'seed');
  assert.equal(mix.parents.length, 2);
});

test('invalid sources and executable or incompatible definitions fail closed', () => {
  assert.equal(app.parseAddress('https://github.com/green/garden.git'), 'green/garden');
  assert.equal(app.parseAddress('green'), 'green');
  for (const name of ['a/..', '/repo', 'a/b/c', 'https://example.org/a/b', 'a/b?ref=other'])
    assert.throws(() => app.parseAddress(name));
  for (const modification of [{ protocol: '0' }, { process: 'other' }, { id: '../outside' },
    { intent: '  ' }, { extensions: [{ id: 'x', version: '1', required: true }] }])
    assert.throws(() => app.projectManifest('const project = ' + JSON.stringify({ ...meta, ...modification }) + ';'));
  assert.throws(() => app.projectManifest(manifest + 'run();'));
  assert.throws(() => app.verifyProcess(read('.branchloom/process.js').replace('Imagine', 'Changed')));
  assert.throws(() => app.verifyProcess('const workflow = getProcess();'));
  assert.throws(() => app.branchProject({ ...source, revision: 'main' }, 'add', 'Example'));
  assert.throws(() => app.branchProject({ ...source, repo: '../outside' }, 'add', 'Example'));
});

test('public discovery filters unmarked repositories, exposes gaps and verifies at one SHA', async () => {
  const urls = [];
  const mock = load(async (url) => {
    urls.push(url);
    const status = url.includes('/missing/') ? 404 : url.includes('/denied/') ? 500 : 200;
    return {
      ok: status === 200, status,
      json: async () => url.includes('/users/')
        ? ['garden', 'missing', 'denied'].map((name) => ({ full_name: 'green/' + name })) : { sha },
      text: async () => url.endsWith('manifest.js') ? manifest : read('.branchloom/process.js'),
    };
  });
  const page = await mock.publicPage('green', 2);
  assert.equal(page.gaps, 1);
  assert.equal(page.rows.length, 1);
  assert.ok(urls[0].endsWith('&page=2'));
  const target = await mock.publicProject(page.rows[0].repo);
  assert.equal(target.revision, sha);
  assert.equal(target.repo, 'green/garden');
  assert.ok(urls.slice(-2).every((url) => url.includes('/' + sha + '/.branchloom/')));
});

test('the browser can branch from the exact seed files emitted by the publisher', () => {
  const record = app.seedProject('garden', 'Find an open garden.', 'private');
  const generated = JSON.parse(execFileSync('python', ['-c', [
    'import json, publish, sys',
    'record = json.load(sys.stdin)',
    'publish.validate(record)',
    'print(json.dumps(publish.seed_files(record, "green/garden")))',
  ].join('\n')], { cwd: root, input: JSON.stringify(record), encoding: 'utf8' }));
  const meta = app.projectManifest(generated['.branchloom/manifest.js']);
  app.verifyProcess(generated['.branchloom/process.js']);
  assert.equal(meta.id, record.project);
  assert.equal(meta.intent, 'Find an open garden.');
  assert.equal(app.branchProject({ ...source, meta }, 'add', 'List times').project, record.project);
});

test('new and legacy invitations open the same Fork setup without writing to GitHub', () => {
  const setup = { querySelectorAll: () => [] };
  const elements = { setup, toolbar: { querySelector: () => ({}) }, modal: { close() {} }, matches: { replaceChildren() {} } };
  const location = { origin: 'file://' };
  const win = { addEventListener() {}, scrollTo() {} };
  const doc = { body: { dataset: {} }, getElementById: (id) => elements[id] ??= {} };
  const route = new Function('location', 'window', 'document',
    [...scripts, 'app/workspace.js', 'app/field-guide.js'].map(read).join('\n') +
    '\nconst guided = false, offlineWorkspace = true, pilotEnabled = false; function clearAgent() {} function resetGuide() {} return route;'
  )(location, win, doc);
  for (const path of ['fork', 'branch']) {
    location.hash = '#seed';
    route();
    assert.equal(elements.seed.hidden, false);
    location.hash = '#' + path + '/green/garden';
    elements.address = {};
    route();
    assert.equal(elements.setup.hidden, false);
    assert.equal(elements.branch.hidden, false);
    assert.equal(elements.address.value, 'green/garden');
    assert.equal(elements.contribute.hidden, true);
  }
});
