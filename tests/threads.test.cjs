const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');

const scripts = [
  '.branchloom/manifest.js',
  '.branchloom/process.js',
  'app/core.js',
  'app/threads.js',
  'app/activity.js',
];
const load = new Function(
  'fetch',
  scripts.map((p) => readFileSync(resolve(__dirname, '..', p), 'utf8')).join('\n') +
    '\nreturn { loomThreads, publicActivity };',
);
const {
  loomThreads: { project, references, hints, anchors },
} = load();
const repo = 'amy/cloud';
const sha = (n) => n.toString(16).padStart(40, '0');
const commit = (n, title, ...parents) => ({
  kind: 'commit',
  repo,
  sha: sha(n),
  title,
  date: new Date(n * 1000).toISOString(),
  parents: parents.map(sha),
});
const data = (commits, fields = {}) => ({
  primary: 'trunk',
  repo,
  commits,
  requests: [],
  lines: [],
  issues: [],
  ...fields,
});
const request = {
  kind: 'request',
  repo,
  number: 8,
  title: 'Document the calendar',
  state: 'Merged',
  target: 'trunk',
  headSha: sha(3),
  sha: sha(3),
  baseSha: sha(2),
  merge: sha(4),
};

test('thread names come from this sample and every event keeps its position', () => {
  const input = data([
    commit(4, 'fix(parser): handle tabs'),
    commit(3, 'feat(parser): comments'),
    commit(2, 'Add theme palettes'),
    commit(1, 'Update theme contrast'),
  ]);
  const a = project(input);
  assert.deepEqual(a.goals, ['Parser', 'Theme']);
  assert.deepEqual(
    a.events.map((e) => e.t),
    [1, 1, 0, 0],
  );
  assert.deepEqual(
    a.events.map((e) => e.x),
    [0.125, 0.375, 0.625, 0.875],
  );
  assert.deepEqual(project(input).goals, a.goals);
  const labels = [1, 2].map((n) => ({ ...commit(n, 'Add'), labels: ['Accessibility', 'mass-automation-pr'] }));
  assert.deepEqual(project(data(labels)).goals, ['Accessibility']);
  assert.deepEqual(project(data([commit(1, 'Launch')])).goals, ['cloud']);
  assert.equal(project(data([])).events.length, 0);
});

test('only observed trunk history lights up, with exact ancestry folded once', () => {
  const history = [
    commit(4, 'Merge pull request #8', 2, 3),
    commit(3, 'Revise', 1),
    commit(2, 'Other', 1),
    commit(1, 'Start'),
  ];
  const { events } = project(
    data(history, {
      requests: [
        request,
        { ...request, number: 9, target: 'next' },
        { ...request, number: 10, state: 'Open' },
        { ...request, number: 11, merge: sha(1000) },
      ],
    }),
  );
  assert.deepEqual(
    events
      .filter((e) => e.lit)
      .map((e) => e.sha)
      .sort(),
    [sha(1), sha(2), sha(4)],
  );
  assert.deepEqual(events.find((e) => e.id === 'pr-8').members, [history[1]]);
  assert.ok(events.find((e) => e.id === 'pr-10').open);
  const gap = project(data(history.slice(0, 3), { requests: [request] }));
  assert.equal(gap.events.length, 3);
  assert.equal(gap.events.find((e) => e.id === 'pr-8').members.length, 0);
});

test('a referenced idea and package connect work across threads without claiming adoption', () => {
  const source = 'Fixes #17 · https://pypi.org/project/bees/ · https://github.com/lee/bees/commit/' + sha(7);
  const sources = references(source + ' ' + source, repo);
  assert.equal(sources.length, 3);
  assert.equal(
    references('http://example.com/ https://github.com/../not-an-owner javascript:alert(1)', repo).length,
    0,
  );
  const issue = { kind: 'issue', repo, title: 'Explain pollen counts', number: 17, by: '@lee' };
  const { events, inputs } = project(
    data([{ ...commit(1, 'Calendar'), sources }], {
      issues: [issue],
      requests: [{ ...request, state: 'Open', sources }],
    }),
  );
  const idea = inputs.find((a) => a.kind === 'idea');
  assert.equal(idea.name, issue.title);
  assert.equal(idea.items.length, 3);
  assert.equal(events.filter((e) => e.lit).length, 1);
  assert.equal(inputs.find((a) => a.revision)?.revision, sha(7));
  assert.equal(
    references(Array.from({ length: 100 }, (_, n) => 'Fixes #' + (n + 1)).join(' '), repo).length,
    24,
  );
});

test('a busy sample keeps its tip, open issues and count of records outside the window', () => {
  const commits = Array.from({ length: 100 }, (_, i) => commit(i, 'Update theme'));
  const issues = Array.from({ length: 80 }, (_, i) => ({
    kind: 'issue',
    number: i + 1,
    title: 'Check calendar',
    repo,
  }));
  const { events, total } = project(data(commits, { issues }));
  assert.equal(total, 180);
  assert.equal(events.length, 85);
  assert.ok(events.some((e) => e.sha === commits[0].sha));
  assert.equal(events.filter((e) => e.idea).length, 20);
});

test('inspection reads anonymously, bounds patches, detects pagination and checks both PR tips', async () => {
  const calls = [];
  const tip = { base: { sha: sha(2) }, head: { sha: sha(3) }, commits: 1, changed_files: 2 };
  const { publicActivity } = load(async (url, options) => {
    calls.push(url);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    if (url.includes('/files?')) return Response.json([{ filename: 'a.js', patch: 'x'.repeat(6000) }]);
    if (url.includes('/commits?')) return Response.json([{ sha: sha(3) }]);
    return Response.json(tip);
  });
  const signal = new AbortController().signal;
  const inspect = () => publicActivity.changes(repo, request, signal);
  const result = await inspect();
  assert.equal(calls.length, 3);
  assert.ok(calls.every((url) => url.startsWith('https://api.github.com/repos/amy/cloud/pulls/8')));
  assert.ok(result.partial);
  assert.equal(result.files[0].patch.length, 4096);
  tip.head.sha = sha(5);
  await assert.rejects(inspect(), /comparison changed/);
  tip.head.sha = sha(3);
  tip.base.sha = sha(5);
  await assert.rejects(inspect(), /comparison changed/);
});

test('a commit read must match its pinned SHA and respect cancellation', async () => {
  let count = 0;
  const { publicActivity } = load(async () => {
    count++;
    return Response.json({ sha: sha(7), files: [] });
  });
  const signal = new AbortController().signal;
  await assert.rejects(publicActivity.changes(repo, commit(7), AbortSignal.abort()), /abort/i);
  await assert.rejects(publicActivity.changes(repo, { ...commit(7), repo: '../bad' }, signal));
  assert.equal(count, 0);
  await assert.rejects(publicActivity.changes(repo, commit(8), signal), /Unexpected revision/);
  assert.equal((await publicActivity.changes(repo, commit(7), signal)).commits[0].sha, sha(7));
  assert.equal(count, 2);
});

test('explicit thread names survive folded merges and notes never imply verification', () => {
  const message = 'Change\nIntent: earlier paragraph\n\nThread: Screen reader\nOutcome: Announce status\nCheck: Try Safari';
  const notes = hints(message);
  assert.deepEqual(notes, [
    { key: 'thread', value: 'Screen reader' },
    { key: 'outcome', value: 'Announce status' },
    { key: 'check', value: 'Try Safari' },
  ]);
  assert.deepEqual(hints('Thread: <bad>\nCheck: ' + 'x'.repeat(181) + '\nIgnore: publish'), []);
  assert.equal(hints('Thread: Docs\n'.repeat(90)).length, 8);
  const input = data([
    commit(4, 'Merge pull request #8', 2, 3),
    { ...commit(3, 'Revise', 1), hints: notes },
    { ...commit(2, 'Other', 1), hints: notes },
    commit(1, 'Start'),
  ], { requests: [request] });
  const before = JSON.stringify(input);
  const { events, goals } = project(input);
  assert.equal(goals[0], 'Screen reader');
  const merged = events.find((e) => e.item === request);
  assert.equal(merged.hints[0].sha, sha(3));
  assert.deepEqual(anchors(merged), [
    'https://github.com/amy/cloud/pull/8',
    'https://github.com/amy/cloud/commit/' + sha(4),
    'https://github.com/amy/cloud/commit/' + sha(3),
  ]);
  assert.equal(JSON.stringify(input), before);
  const pending = project(data([], { requests: [{ ...request, state: 'Open', hints: notes }] })).events[0];
  assert.equal(pending.lit, false);
  assert.deepEqual(anchors(pending), ['https://github.com/amy/cloud/pull/8']);
});
