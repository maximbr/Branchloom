'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { receipt, fromLink, prompt, copilot, status } = require('../app/continuation');
const base = 'a'.repeat(40),
  head = 'b'.repeat(40),
  repository = 'reviewer/Branchloom';
const r = receipt({
  repository,
  contribution: 'a-2',
  branch: 'branchloom/a-2',
  commit: base,
  visibility: 'public',
});
const url = 'https://github.com/' + repository + '/blob/' + base + '/' + r.path;
const c = { repository, base, head, ref: r.branch, descendant: true, preservesRecord: true };
const p = { repository, commit: head, approvedSource: true, state: 'ready' };
const h = { repository, contribution: r.contribution, commit: head, tried: true };
test('permalink preserves repository, immutable revision, branch and ID', () => {
  assert.deepEqual(fromLink(url, 'public'), r);
  assert.equal(fromLink(url, 'private').visibility, 'private');
});
test('bad URL, wrong path, query, hostname trick, malformed ID and moving ref rejected', () => {
  for (const bad of [
    url.replace('github.com', 'github.com@other'),
    url.replace('github.com', 'github.com.evil'),
    url.replace('a-2', '_a'),
    url.replace(base, 'main'),
    url + '?q=x',
    url.replace('a-2', '../x'),
    url.replace('Branchloom', '..'),
    url.replace('.branchloom', 'docs'),
    url.replace('https', 'http'),
  ])
    assert.throws(() => fromLink(bad, 'public'));
});
test('never accept mismatched branch, user prose, untrusted path or launcher', () => {
  assert.throws(() => receipt({ ...r, branch: 'main' }));
  assert.throws(() => receipt({ ...r, visibility: 'unknown' }));
  const full = new URL(
    copilot({ ...r, prompt: 'sensitive', token: 'sensitive', path: 'sensitive', url: 'sensitive' }),
  );
  assert.equal(full.origin + full.pathname, 'https://github.com/copilot/app/launch');
  const inside = new URL(full.searchParams.get('open'));
  assert.equal(inside.protocol, 'ghapp:');
  assert.equal(inside.hostname, 'session');
  assert.equal(inside.pathname, '/new');
  assert.deepEqual(Object.fromEntries(inside.searchParams), {
    repo: repository,
    branch: r.branch,
    mode: 'interactive',
    prompt: prompt(r),
  });
  assert.match(prompt(r), /sandbox="allow-scripts".*Form submission is blocked/);
  assert.ok(prompt(r).includes(base) && prompt(r).includes(r.path));
  assert.ok(!full.href.includes('sensitive'));
});
test('recording or checking GitHub is not evidence of a working result', () => {
  assert.equal(status(r), 'waiting');
  assert.equal(status(r, { ...c, head: base }, p, h), 'waiting');
  assert.equal(status(r, { error: 'denied' }), 'unavailable');
  assert.equal(status(r, c), 'changed');
});
test('unrelated, divergent or ambiguous candidates require explicit review', () => {
  for (const diff of [
    { repository: 's/Elsewhere' },
    { base: head },
    { descendant: false },
    { multiple: true },
    { preservesRecord: false },
    { ref: 'copilot/child' },
  ])
    assert.equal(status(r, { ...c, ...diff }, p, h), 'review');
  assert.equal(status(r, { ...c, ref: 'copilot/child', confirmedCandidate: true }, p), 'ready');
});
test('only a trusted matching preview can be ready and only the human can mark it tried', () => {
  for (const diff of [{ state: 'pending' }, { approvedSource: false }, { commit: base }, { repository: 'x/y' }])
    assert.equal(status(r, c, { ...p, ...diff }, h), 'changed');
  assert.equal(status(r, c, { ...p, state: 'failed' }, h), 'failed');
  assert.equal(status(r, c, p), 'ready');
  for (const diff of [{ tried: false }, { contribution: 'other' }, { commit: base }, { repository: 'x/y' }])
    assert.equal(status(r, c, p, { ...h, ...diff }), 'ready');
  assert.equal(status(r, c, p, h), 'tried');
  assert.equal(status(r, { ...c, head: 'c'.repeat(40) }, p, h), 'changed');
});
