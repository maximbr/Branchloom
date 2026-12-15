const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');

const read = (path) => readFileSync(resolve(__dirname, '..', path), 'utf8');
const scripts = ['.branchloom/manifest.js', '.branchloom/process.js', 'app/core.js',
  'app/discovery.js', 'app/snapshots.js', 'app/explorer.js', 'app/learn.js'];

function load(fetch) {
  return new Function('fetch', scripts.map(read).join('\n') +
    '\nreturn { project, snapshots, validate, compatibility, derive, explorerItems, scanNetwork,' +
    ' steps, garden, latest, branchName, seedProject };')(fetch);
}

test('bundled public examples pin compatible records and preserve both parent checkpoints', () => {
  const app = load();
  const before = structuredClone(app.snapshots);
  for (const { location, branch, repo, record } of app.snapshots) {
    assert.equal(app.compatibility(app.validate(record)), 'Compatible');
    assert.equal(repo, app.project.origin);
    assert.equal(branch, app.branchName(record));
    assert.match(location, /^https:\/\/github\.com\/maximbr\/Branchloom\/tree\/[a-f0-9]{40}$/);
  }
  const combined = app.derive(app.snapshots, 'combines', 'One phone trial');
  assert.deepEqual(combined.parents.map(p => p.revision), before.map(s => app.latest(s.record).id));
  assert.deepEqual(combined.parents.map(p => p.location), before.map(s => s.location));
  assert.equal(combined.flow.visibility, 'private');
  assert.deepEqual(app.snapshots, before);
});

test('Explorer searches across metadata, filters by current stage and separates device data', () => {
  const { explorerItems, snapshots, seedProject } = load();
  const local = [{ record: seedProject('private-idea', 'Plan my weekend', 'private'), local: true }];
  assert.equal(explorerItems(snapshots, 'private-idea', '').length, 0);
  assert.equal(explorerItems(local, 'my WEEKEND', 'imagine').length, 1);
  assert.equal(explorerItems(snapshots, '  PHONE-first ', 'test').length, 1);
  assert.equal(explorerItems(snapshots, 'phone-first', 'share').length, 0);
  assert.equal(explorerItems(snapshots, 'Codex', 'share').length, 1);
  const rows = explorerItems([...snapshots, ...snapshots], '', '');
  assert.deepEqual(rows.map(({ state }) => state.stage), ['share', 'test']);
});

test('initial GitHub reads only the project, using public GETs and pinned branch tips', async () => {
  const calls = [];
  const sha = 'c'.repeat(40);
  const app = load(async (url, options) => {
    calls.push(url);
    assert.equal(options.method ?? 'GET', 'GET');
    assert.equal(options.headers, undefined);
    assert.ok(!url.includes('private-idea'));
    return {
      ok: true,
      json: async () => [{ name: 'main' }, { name: app.snapshots[0].branch, commit: { sha } }],
      text: async () => url.endsWith('manifest.js') ? read('.branchloom/manifest.js') :
        JSON.stringify(app.snapshots[0].record),
    };
  });
  app.project.registered.push('other/project');
  const result = await app.scanNetwork(() => {}, app.project.origin, true);
  assert.equal(result.rootOnly, true);
  assert.equal(result.items.length, 1);
  assert.ok(result.items[0].location.endsWith('/tree/' + sha));
  assert.deepEqual(calls, [
    'https://raw.githubusercontent.com/maximbr/Branchloom/HEAD/.branchloom/manifest.js',
    'https://api.github.com/repos/maximbr/Branchloom/branches?per_page=100&page=1',
    'https://raw.githubusercontent.com/maximbr/Branchloom/' + sha + '/.branchloom/contribution.json',
  ]);
});

test('the story covers every installed stage and Join opens the repository observation form', () => {
  const { garden, steps, project } = load();
  assert.deepEqual(Object.keys(garden), steps.map(stage => stage.id));
  assert.equal(new Set(Object.values(garden).map(([name]) => name)).size, 5);
  const join = read('index.html').match(/<a [^>]*class="button primary join"[^>]*href="([^"]+)"/);
  assert.equal(join[1], 'https://github.com/' + project.origin + '/issues/new?template=thought.md');
  assert.ok(read('.github/ISSUE_TEMPLATE/thought.md').includes('observation'));
});
