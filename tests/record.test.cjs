const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');

const read = (file) => readFileSync(resolve(__dirname, '..', file), 'utf8');
const files = ['.branchloom/manifest.js', '.branchloom/process.js', 'app/core.js', 'app/discovery.js'];
const exportsList =
  'steps,project,createRecord,checkpoint,stateOf,reference,derive,creditReport,compatibility,validate,migrate,compareHistory,assessment,promptFor,parseManifest,scanNetwork,uniqueItems';
function load(fetch) {
  return new Function('fetch', files.map(read).join('\n') + '\nreturn {' + exportsList + '}')(fetch);
}
const app = load();
function sample() {
  const record = app.createRecord();
  app.checkpoint(
    record,
    'imagine',
    { notes: 'A phone reader needs bigger type.', credit: 'Ada' },
    'create',
  );
  return record;
}

test('each configured stage produces a draft and a review', () => {
  const record = sample();
  for (const step of app.steps) {
    app.checkpoint(record, step.id, {}, 'visit');
    assert.ok(app.promptFor(record, 'draft').includes(step.prompt));
    assert.ok(app.promptFor(record, 'review').includes(step.checks[1]));
    assert.equal(app.promptFor(record, 'draft').split('bigger type').length, 2);
  }
});

test('replaying a checkpoint is a no-op and a divergent edit is detected', () => {
  const a = sample();
  const b = structuredClone(a);
  assert.equal(app.checkpoint(a, 'imagine', a.events[0].changes), false);
  assert.equal(app.compareHistory(a, b), 'same');
  app.checkpoint(b, 'define', { notes: 'Larger text' });
  assert.equal(app.compareHistory(a, b), 'newer');
  assert.equal(app.compareHistory(b, a), 'older');
  app.checkpoint(a, 'define', { notes: 'Zoom' });
  assert.equal(app.compareHistory(a, b), 'diverged');
  a.events.push(a.events[0]);
  assert.throws(() => app.validate(a));
});

test('completion is explicit and editing invalidates downstream evidence without deleting it', () => {
  const record = sample();
  const review = { quote1: 'phone reader', quote2: 'bigger type', gap: '', action: 'Try a phone.' };
  const entry = app.stateOf(record).entries.get('imagine');
  assert.ok(app.assessment(review, entry).ready);
  assert.ok(!app.assessment({ ...review, quote2: 'fabricated' }, entry).ready);
  app.checkpoint(record, 'imagine', {}, 'review', { review });
  assert.equal(app.stateOf(record).done.size, 0);
  app.checkpoint(record, 'imagine', {}, 'complete');
  app.checkpoint(record, 'define', { notes: 'Scale the text' });
  app.checkpoint(record, 'define', {}, 'complete');
  assert.equal(app.stateOf(record).done.size, 2);
  app.checkpoint(record, 'imagine', { notes: 'New observation' });
  assert.equal(app.stateOf(record).done.size, 0);
  assert.equal(app.stateOf(record).reviews.size, 0);
  assert.deepEqual(record.events[1].review, review);
});

test('legacy handoffs retain original data and have stable identity', async () => {
  for (const path of ['contributions/first-handoff.json', 'contributions/founding.json']) {
    const old = JSON.parse(read(path));
    const a = await app.migrate(old);
    assert.deepEqual(a.legacy, old);
    assert.equal(app.compareHistory(a, await app.migrate(old)), 'same');
    assert.equal(app.stateOf(a).stage, 'test');
  }
});

test('branches pin parents and preserve credit', () => {
  const a = sample();
  const b = app.derive([{ record: a }], 'tests', 'Test at narrow widths');
  const c = app.derive([{ record: a }, { record: b }], 'combines', 'Run a typography test');
  assert.equal(c.parents.length, 2);
  assert.equal(c.parents[0].credit, 'Ada');
  assert.equal(c.parents[1].revision, b.events[0].id);
  assert.equal(a.events.length, 1);
  assert.throws(() => app.validate({ ...b, parents: [...b.parents, ...b.parents] }));
});

test('compatibility distinguishes optional, required and future changes', () => {
  const record = sample();
  assert.equal(app.compatibility(record), 'Compatible');
  record.extensions.push({ id: 'new', version: '1.0.0', required: false });
  assert.equal(app.compatibility(record), 'Extended');
  record.extensions[0].required = true;
  assert.equal(app.compatibility(record), 'Partial');
  record.protocol = '3.0.0';
  assert.equal(app.compatibility(record), 'Unknown');
  assert.throws(() => app.parseManifest('const project = alert(1);'));
});

test('discovery handles pagination, duplicate forks, nested forks and partial failures', async () => {
  const record = sample();
  const seen = [];
  const mock = load(async (url) => {
    seen.push(url);
    const fail = url.includes('/other/repo/branches');
    let data = [];
    if (url.endsWith('manifest.js')) data = read('.branchloom/manifest.js');
    if (url.includes('/contributions/')) return { ok: false, status: 404 };
    if (url.endsWith('contribution.json')) data = JSON.stringify(record);
    if (url.includes('/branches?')) data = [{ name: 'branchloom/' + record.id, commit: { sha: '1'.repeat(40) } }];
    if (url.includes('/Branchloom/forks?') && url.endsWith('page=1'))
      data = Array(100).fill({ full_name: 'fork/repo' });
    if (url.includes('fork/repo/forks?')) data = [{ full_name: 'other/repo' }];
    return { ok: !fail, status: 403, json: async () => data, text: async () => data };
  });
  const scan = await mock.scanNetwork(() => {});
  assert.equal(scan.repos.length, 3);
  assert.ok(seen.some((url) => url.endsWith('page=2')));
  assert.equal(scan.errors.length, 1);
  assert.equal(mock.uniqueItems(scan.items).length, 1);
});

test('creative credits pair work with its source and flag gaps without changing the handoff', () => {
  const idea = sample();
  const location = 'https://github.com/ada/garden/tree/' + 'a'.repeat(40);
  const design = app.derive([{ record: idea }], 'extends', 'A larger label');
  app.checkpoint(design, 'design', { credit: 'Jo — label design' });
  const trial = app.createRecord('full-shift');
  app.checkpoint(trial, 'test', { notes: 'Shift is already full.' });
  const build = app.derive([{ record: design, location }, { record: trial }], 'combines', 'Shift filter');
  app.checkpoint(build, 'build', { credit: 'Sam — code\nLee — review' });
  const before = structuredClone(build);
  const report = app.creditReport(build);
  assert.ok(report.includes('Sam — code\nLee — review\nbranchloom/' + build.id));
  assert.ok(report.includes('Jo — label design, Ada'));
  assert.ok(report.includes(design.id + ' @ ' + design.events.at(-1).id + '\n' + location));
  assert.ok(report.includes('Credit needed\nfull-shift @ ' + trial.events[0].id));
  assert.deepEqual(build, before);
});
