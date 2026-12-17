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
      json: async () => url.includes('/contents/') ? [] : url.endsWith('/Branchloom') ? { default_branch: 'main' } :
        [{ name: 'main', commit: { sha } }, { name: 'work/other' }],
      text: async () => url.endsWith('manifest.js') ? read('.branchloom/manifest.js') :
        JSON.stringify(app.snapshots[0].record),
    };
  });
  app.project.registered.push('other/project');
  const result = await app.scanNetwork(() => {}, app.project.origin, true);
  assert.equal(result.rootOnly, true);
  assert.equal(result.items.length, 1);
  assert.equal(result.repos[0].branches, 1);
  assert.equal(result.items[0].branch, 'main');
  assert.equal(result.items[0].onDefault, true);
  assert.equal(app.explorerItems(result.items, 'branchloom/contributor-credits', '').length, 1);
  assert.ok(result.items[0].location.endsWith('/tree/' + sha));
  assert.deepEqual(calls, [
    'https://api.github.com/repos/maximbr/Branchloom',
    'https://raw.githubusercontent.com/maximbr/Branchloom/main/.branchloom/manifest.js',
    'https://api.github.com/repos/maximbr/Branchloom/branches?per_page=100&page=1',
    'https://api.github.com/repos/maximbr/Branchloom/contents/.branchloom/contributions?ref=' + sha,
    'https://raw.githubusercontent.com/maximbr/Branchloom/' + sha + '/.branchloom/contribution.json',
  ]);
});

test('the story covers every installed stage and Join opens the project repository', () => {
  const { garden, steps, project } = load();
  assert.deepEqual(Object.keys(garden), steps.map(stage => stage.id));
  assert.equal(new Set(Object.values(garden).map(([name]) => name)).size, 5);
  const join = read('index.html').match(/<a [^>]*class="button join"[^>]*href="([^"]+)"/);
  assert.equal(join[1], 'https://github.com/' + project.origin);
  assert.ok(read('.github/ISSUE_TEMPLATE/thought.md').includes('observation'));
});

test('non-main defaults, duplicate checkpoints and missing or unreadable handoffs', async () => {
  const sha = 'a'.repeat(40);
  const tip = 'b'.repeat(40);
  let status = 200;
  const app = load(async url => {
    if (url.includes('/contents/')) return new Response('', { status: 404 });
    if (url.endsWith('/Branchloom')) return Response.json({ default_branch: 'trunk' });
    if (url.includes('/branches?')) return Response.json([
      { name: 'trunk', commit: { sha } },
      { name: 'branchloom/contributor-credits', commit: { sha: tip } },
    ]);
    if (url.endsWith('manifest.js')) return new Response(read('.branchloom/manifest.js'));
    if (url.includes(sha) && status !== 200) return new Response('', { status });
    return Response.json(app.snapshots[0].record);
  });
  const scan = () => app.scanNetwork(() => {}, app.project.origin, true);
  const same = await scan();
  assert.deepEqual(same.errors, []);
  const rows = app.explorerItems(same.items, '', '');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].item.locations.length, 2);
  status = 404;
  const starter = await scan();
  assert.equal(starter.items.length, 1);
  assert.equal(starter.repos[0].branches, 1);
  assert.deepEqual(starter.errors, []);
  status = 403;
  const partial = await scan();
  assert.equal(partial.items.length, 1);
  assert.match(partial.errors[0], /trunk.*403/);
});

test('Explorer finds original constraints even if a later definition narrows the summary', () => {
  const { explorerItems, seedProject } = load();
  const record = seedProject('loom', 'Compare public components for maturity and reliability.', 'public');
  record.events.push({ id: 'definition', stage: 'define', kind: 'edit',
    at: new Date().toISOString(), changes: { notes: 'Preview a signup form.' } });
  assert.equal(explorerItems([{ record }], 'maturity', '').length, 1);
  assert.equal(explorerItems([{ record }], 'signup', '').length, 1);
  record.events.push({ ...record.events[1], id: 'revision', changes: { notes: 'Preview a calendar.' } });
  assert.equal(explorerItems([{ record }], 'signup', '').length, 0);
});

function viewModel() {
  return new Function([...scripts, 'app/design.js', 'app/maps.js'].map(read).join('\n') +
    '\nreturn { design, people, stages, garden, storyNotes, stagePurpose, recordTimeline, threadPath, snapshots };')();
}

test('each selectable contribution has a purpose and a matching example from the story', () => {
  const { stages, garden, stagePurpose } = viewModel();
  const options = read('index.html').match(/<select id="idea-stage">([\s\S]+?)<\/select>/)[1];
  assert.deepEqual([...options.matchAll(/value="(\w+)"/g)].map(match => match[1]), [...stages.keys()]);
  for (const id of stages.keys()) {
    assert.ok(stagePurpose[id]?.trim(), id);
    assert.ok(garden[id][3].trim(), id);
  }
});

test('checkout settings refer to real sections, icons, tasks and installed stages', () => {
  const { design, people, garden, storyNotes, stages, threadPath } = viewModel();
  const page = read('index.html');
  for (const id of [...design.home, ...design.columns]) assert.ok(page.includes('id="' + id + '"'));
  assert.ok(design.roles.some(role => role.label === design.defaultRole));
  assert.ok(stages.has(design.defaultStage));
  for (const role of design.roles) {
    assert.ok(page.includes('id="art-' + role.icon + '"'));
    for (const task of role.tasks) {
      assert.ok(stages.has(task.stage));
      if (task.href) assert.match(task.href, /^#(idea|seed|fork|loom|learn)(\/|$)/);
      else assert.equal(task.action, 'experiment');
    }
  }
  for (const person of people) assert.ok(garden[person.stage] && storyNotes[person.stage]);
  for (const route of Object.values(design.threads)) assert.doesNotMatch(threadPath(route), /undefined|NaN/);
  const route = ['imagine', 'test', 'share'];
  const path = threadPath(route);
  people.find(p => p.stage === 'test').x += 5;
  assert.notEqual(threadPath(route), path);
});

test('real maps retain every source and checkpoint in order and do not mutate the record', () => {
  const { recordTimeline, snapshots } = viewModel();
  for (const { record } of snapshots) {
    const before = structuredClone(record);
    assert.deepEqual(recordTimeline(record).map(entry => entry.data), [...before.parents, ...before.events]);
    assert.deepEqual(record, before);
  }
});

test('merged records survive branch removal and copies preserve the selected Git tip', async () => {
  const sha = '7'.repeat(40), fork = 'f'.repeat(40);
  const app = load(async url => {
    if (url.endsWith('/Branchloom')) return Response.json({ default_branch: 'main' });
    if (url.endsWith('manifest.js')) return new Response(read('.branchloom/manifest.js'));
    if (url.includes('/forks?')) return Response.json(url.includes('maximbr/') ?
      [{ full_name: 'sam/fork', default_branch: 'main' }] : []);
    if (url.includes('/branches?')) return Response.json([
      { name: 'main', commit: { sha: url.includes('sam/') ? fork : sha } }]);
    if (url.includes('/contents/')) return Response.json([
      { type: 'file', name: 'field-guide.json' }, { type: 'file', name: 'contributor-credits.json' },
      { type: 'file', name: '../escape.json' }, { type: 'file', name: 'wrong-id.json' }]);
    assert.ok(!url.includes('escape'));
    if (url.endsWith('/contribution.json') || url.endsWith('/wrong-id.json'))
      return new Response(read('.branchloom/contribution.json'));
    return new Response(read('.branchloom/contributions/' + url.split('/').at(-1)));
  });
  const result = await app.scanNetwork(() => {});
  assert.equal(result.errors.length, 2);
  assert.ok(result.errors.every(message => message.includes('mismatch')));
  assert.equal(result.items.length, 4);
  const rows = app.explorerItems(result.items, '', '');
  assert.equal(rows.length, 2);
  assert.ok(rows.every(row => row.item.locations.length === 2));
  const parent = result.items.find(i => i.repo === 'sam/fork' && i.record.id === 'field-guide');
  const child = app.derive([parent], 'extends', 'Compare public components');
  assert.equal(child.parents[0].revision, app.latest(parent.record).id);
  assert.equal(child.parents[0].location, parent.location);
  assert.deepEqual(child.flow, { kind: 'branch', repo: 'sam/fork', revision: fork,
    visibility: 'public', change: 'add' });
  parent.record.events[0].changes.notes = 'A different fork with the same checkpoint ID';
  assert.equal(app.explorerItems(result.items, '', '').length, 3);
});
