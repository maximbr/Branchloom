const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const modules = ['.branchloom/manifest.js', '.branchloom/process.js', 'app/core.js',
  'app/examples.js', 'app/designs.js', 'app/studio.js'];
const { examples, studio, project, validate, stateOf, checkpoint } = new Function(
  modules.map(path => readFileSync(resolve(__dirname, '..', path), 'utf8')).join('\n') +
  '\nreturn { examples: loomExamples, studio: loomStudio, project, validate, stateOf, checkpoint };'
)();

test('a one-sentence offline brief works without an example, account or design', () => {
  const idea = 'Help our group plan a trip.';
  const text = studio.brief(studio.fresh('', idea));
  assert.ok(text.includes(idea));
  assert.match(text, /what to reuse, what to build/);
  assert.match(text, /Ask me before publishing/);
  assert.doesNotMatch(text, /Design notes|Sources and credits|undefined|null|Shoreline/);
});

test('the editable design brief includes the selected notes and credit, never image data or draft history', () => {
  const d = studio.fresh('cards');
  d.parts[1] = true;
  d.questions.push(['שלום', 'Hello']);
  d.cover = 'internal-image-id';
  d.images.push({ id: d.cover, title: 'Two columns', brief: 'Large type', source: 'Artist', bytes: 'data:image/png;base64,abc' },
    { id: 'unused', title: 'Earlier version', source: 'Other artist' });
  d.notes = { [d.cover]: 'Allow for longer translations', unused: 'Private note' };
  d.history = ['Removed text'];
  d.author = 'Teacher';
  const revision = 'a'.repeat(40);
  d.refs.push({ repo: 'maker/deck', revision, what: 'Layout', rights: 'Credit the author' });
  const before = structuredClone(d);
  const text = studio.brief(d, true);
  for (const part of ['Suggest two layouts', 'שלום → Hello', 'Two columns', 'Large type', 'Artist',
    'Allow for longer translations', 'Teacher', 'https://github.com/maker/deck/tree/' + revision, 'Layout', 'Credit the author'])
    assert.ok(text.includes(part), part);
  assert.doesNotMatch(text, /internal-image-id|data:image|Earlier version|Other artist|Private note|Removed text/);
  assert.deepEqual(d, before);
  d.parts[1] = false;
  assert.doesNotMatch(studio.brief(d), /שלום|Hello|\n\nPractice cards\n/);
});

test('scaling is reversible, independent of shopping state and input order', () => {
  const draft = studio.fresh('recipe');
  draft.bought = [1];
  for (const [count, amount] of [[2, 240], [5, 600], [8, 960], [2, 240]]) {
    draft.serves = count;
    assert.equal(examples.amounts(draft)[0][1], amount);
  }
  assert.deepEqual(draft.bought, [1]);
  assert.equal(examples.suggest('Plan my meal'), 'recipe');
  assert.equal(examples.suggest('Plan a train trip'), '');
});

test('only revealed, missed questions move to retry, even with no samples', () => {
  const draft = studio.fresh('cards');
  draft.parts[0] = false;
  draft.questions.push(['שלום', 'Hello'], ['Two plus one?', '3']);
  const turn = examples.round(draft);
  examples.grade(turn, true);
  assert.equal(turn.cards.length, 2);
  turn.revealed = true;
  examples.grade(turn, true);
  turn.revealed = true;
  examples.grade(turn, false);
  assert.deepEqual(turn.missed, [['שלום', 'Hello']]);
  assert.equal(turn.cards.length, 0);
  assert.equal(examples.round(draft).cards.length, 2);
});

test('filter keeps only open Saturdays and handles an empty schedule', () => {
  assert.deepEqual(examples.shifts(false, false, true).map(r => r.day), [15]);
  assert.deepEqual(examples.shifts(true, false, true).map(r => r.day), [15, 22, 29]);
  assert.deepEqual(examples.shifts(true, true, true), []);
  assert.equal(examples.shifts(false, false, false).find(r => r.day === 8).places, 0);
});

test('handing off a card set preserves inputs without publishing images or confirming stages', () => {
  const draft = studio.fresh('cards');
  draft.questions.push(['<input>', 'Literal text']);
  draft.cover = 'local-art-id';
  draft.images.push({ id: draft.cover, title: 'Card cover', source: 'Artist' });
  draft.notes[draft.cover] = 'Larger image';
  draft.refs.push({ repo: 'maker/deck', what: 'Layout', scope: 'Whole project' });
  draft.observation = 'I missed a question.';
  const record = validate(studio.makeRecord(draft));
  assert.equal(record.flow.kind, 'seed');
  assert.equal(record.flow.visibility, 'private');
  assert.deepEqual(record.parents, []);
  const state = stateOf(record);
  assert.equal(state.done.size, 0);
  assert.deepEqual(studio.makeRecord(draft, record), record);
  assert.equal(state.entries.get('test').result, draft.observation);
  assert.match(state.context, /Larger image/);
  assert.match(state.credit, /Artist/);
  assert.ok(!JSON.stringify(record).includes(draft.cover));
  const local = studio.fresh();
  studio.restoreExample(local, state.context);
  assert.deepEqual(local.questions, draft.questions);
  assert.equal(local.cover, 'topic');
  draft.parts[1] = false;
  assert.ok(!JSON.stringify(studio.makeRecord(draft)).includes('Literal text'));
});

test('imported settings cannot load a script, repository or device image', () => {
  const d = studio.fresh();
  const data = { ...studio.fresh('recipe'), serves: 5, cover: 'private', refs: [{repo:'untrusted/data'}] };
  for (const invalid of [{ kind: 'constructor' }, { serves: -1 }, { questions: [null] }, { parts: [2] }]) {
    studio.restoreExample(d, 'Example settings · ' + JSON.stringify({ ...data, ...invalid }));
    assert.equal(d.kind, '');
  }
  studio.restoreExample(d, 'Example settings · ' + JSON.stringify(data));
  assert.equal(d.serves, 5);
  assert.equal(d.cover, 'topic');
  assert.deepEqual(d.refs, []);
});

test('verified Fork keeps exact target and parent, editing an existing record preserves history and credit', () => {
  const draft = studio.fresh('garden');
  draft.author = 'Tester';
  const revision = 'f'.repeat(40);
  const record = studio.makeRecord(draft, null,
    { repo: 'open/roster', revision, visibility: 'public', meta: project }, 'change');
  assert.equal(record.flow.revision, revision);
  assert.equal(record.flow.change, 'change');
  assert.equal(record.parents[0].revision, revision);
  checkpoint(record, 'imagine', {}, 'complete');
  const before = structuredClone(record);
  draft.author = 'Designer';
  draft.goal = 'Exclude unavailable shifts';
  const changed = studio.makeRecord(draft, record);
  assert.deepEqual(record, before);
  assert.deepEqual(changed.events.slice(0, before.events.length), before.events);
  assert.deepEqual(changed.parents, before.parents);
  assert.match(stateOf(changed).credit, /Tester/);
  assert.match(stateOf(changed).credit, /Designer/);
  assert.equal(stateOf(changed).done.size, 0);
});
