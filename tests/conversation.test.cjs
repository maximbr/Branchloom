const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const read = file => readFileSync(resolve(__dirname, '..', file), 'utf8');
const scripts = ['.branchloom/manifest.js', '.branchloom/process.js', 'app/core.js',
  'app/github-actions.js', 'app/projects.js', 'app/workspace.js', 'app/intent.js', 'app/guide-contract.js', 'app/guide.js', 'app/design.js'];
const notes = 'I can only volunteer on Saturdays.';
const reply = { proposal: 'Show open Saturday shifts.', question: 'Should full shifts be hidden?',
  action: 'Try a full shift.', gap: 'What should be hidden?', quote1: 'volunteer', quote2: '' };

// Hold a provider turn open, including after abort, so the actual UI handlers
// can be tested without relying on network timing or a browser installation.
function conversation() {
  const values = new Map();
  const storage = { setItem: (k, v) => values.set(k, v), getItem: k => values.get(k) ?? null };
  const nodes = {};
  function element() {
    const classes = new Set();
    return {
      children: [], value: '', previousElementSibling: {}, parentElement: {},
      classList: { add: c => classes.add(c), contains: c => classes.has(c), toggle() {} },
      append(...items) { this.children.push(...items); },
      prepend(...items) { this.children.unshift(...items); },
      replaceChildren(...items) { this.children = items; },
      setAttribute(k, v) { this[k] = v; }, getAttribute(k) { return this[k]; },
      querySelector(key) { return this[key] ??= element(); },
      cloneNode: element, focus() { doc.activeElement = this; }, scrollIntoView() {}, addEventListener() {}, after() {},
    };
  }
  const doc = { createElement: element, getElementById: id => nodes[id] ??= element() };
  const calls = [];
  const arrivals = Array.from({length: 3}, () => Promise.withResolvers());
  const request = (path, body, signal) => new Promise((resolve, reject) => {
    calls.push({ path, body, signal, resolve, reject });
    arrivals[calls.length - 1].resolve();
  });
  const app = new Function('location', 'window', 'document', 'localStorage', 'pilotPost',
    scripts.map(read).join('\n') + `
    const pilotEnabled = true, pilotAccount = {login:'guest'};
    $('guide-style').value = 'plain';
    $('guide-lens').value = 'people';
    for (const key of Object.keys(guideBranches)) $('thread-' + key).textContent = key;
    initGuide();
    active = ideaRecord(${JSON.stringify(notes)});
    $('notes').value = stateOf(active).entries.get('imagine').notes;
    showGuide();
    return { askGuide, reopen: () => { resetGuide(); showGuide(); }, invalidateGuide,
      turns: () => capturedTurns(active), done: () => stateOf(active).done.size };
    `)({ origin: 'https://pilot.branchloom.org' }, { addEventListener() {} }, doc, storage, request);
  return { ...app, calls, nodes, arrivals };
}

test('the guide keeps context, the question and the contributor’s answer distinct across turns', async () => {
  const { askGuide, calls, nodes, arrivals, reopen, invalidateGuide } = conversation();
  const recap = 'You can only help on Saturdays.';
  const first = askGuide();
  await arrivals[0].promise;
  calls[0].resolve({ ...reply, recap });
  await first;
  assert.equal(nodes['guide-reply'].textContent, recap);
  assert.equal(nodes['guide-question'].textContent, reply.question);
  assert.equal(nodes['send-label'].textContent, 'Send reply');
  assert.equal(nodes['send-guide'].disabled, true);
  assert.equal(nodes['ask-again'].hidden, false);
  nodes['guide-form'].onsubmit({ preventDefault() {} });
  assert.equal(calls.length, 1);
  assert.equal(nodes['guide-draft-text'].textContent, reply.proposal);
  assert.equal(nodes['guide-draft'].hidden, false);
  assert.equal(nodes['guide-draft'].open, false);
  assert.equal(nodes['guide-wording'].children.length, 0);
  reopen();
  assert.equal(nodes['guide-reply'].textContent, recap);
  assert.equal(calls.length, 1);
  nodes.answer.value = 'Hide full shifts.';
  nodes.answer.oninput();
  assert.equal(nodes['send-guide'].disabled, false);
  assert.equal(nodes['ask-again'].hidden, true);
  const next = askGuide();
  await arrivals[1].promise;
  assert.equal(nodes['guide-reply'].textContent, '');
  assert.equal(nodes['guide-draft-text'].textContent, '');
  const [question, answer] = nodes.captured.children.at(-1).children;
  assert.equal(question.children.at(-1).textContent, reply.question);
  assert.equal(answer.className, 'user-turn');
  assert.equal(answer.children.at(-1).textContent, 'Hide full shifts.');
  assert.ok(!JSON.stringify(calls[1].body.input).includes(recap));
  const proposal = 'Show only open Saturday shifts.';
  calls[1].resolve({ ...reply, proposal, recap: 'That rules out full shifts.', quote2: 'Hide full shifts.',
    gap: '', question: 'Does this capture your idea?' });
  await next;
  assert.equal(nodes['guide-draft'].hidden, true);
  assert.equal(nodes['guide-reply'].textContent, 'That rules out full shifts.');
  assert.equal(nodes['guide-wording'].children.at(-1).textContent, proposal);
  assert.equal(nodes['keep-guide'].hidden, false);
  invalidateGuide();
  assert.equal(nodes['guide-wording'].children.length, 0);
  assert.equal(nodes['guide-reply'].textContent, '');
  assert.equal(nodes['keep-guide'].hidden, true);
});

test('older replies and long proposals keep the active question in sight', async () => {
  const { askGuide, calls, nodes, arrivals } = conversation();
  const first = askGuide();
  await arrivals[0].promise;
  calls[0].resolve(reply);
  await first;
  assert.equal(nodes['guide-reply'].textContent, reply.proposal);
  assert.equal(nodes['guide-draft'].hidden, true);
  const second = nodes['ask-again'].onclick();
  await arrivals[1].promise;
  const long = reply.proposal.repeat(20);
  calls[1].resolve({ ...reply, proposal: long, recap: 'Another question?' });
  await second;
  assert.ok(nodes['guide-reply'].textContent.length < 200);
  assert.equal(nodes['guide-question'].textContent, reply.question);
  assert.equal(nodes['guide-draft-text'].textContent, long);
  assert.equal(nodes['guide-draft'].open, false);
});

test('only the active provider owns the waiting indicator and the next question', async () => {
  const { askGuide, calls, nodes, turns, done, arrivals } = conversation();
  assert.equal(calls.length, 0);
  assert.equal(nodes['provider-label'].textContent, 'GitHub AI');
  const first = askGuide();
  assert.equal(nodes['guide-dots'].hidden, false);
  assert.equal(nodes['guide-form'].hidden, true);
  assert.equal(nodes['guide-question'].textContent, '');
  await askGuide(); // a second click must not send twice
  await arrivals[0].promise;
  calls[0].resolve(reply);
  await first;
  assert.equal(calls.length, 1);
  assert.equal(nodes['guide-question'].textContent, reply.question);
  assert.equal(nodes['guide-dots'].hidden, true);
  nodes.answer.value = 'Yes.';
  nodes.answer.oninput();
  const second = askGuide();
  await arrivals[1].promise;
  assert.equal(nodes['guide-status'].textContent, 'Thinking about your reply');
  assert.equal(turns().at(-1).question, reply.question);
  nodes['stop-guide'].onclick();
  assert.ok(calls[1].signal.aborted);
  assert.equal(nodes['guide-dots'].hidden, true);
  const retry = askGuide();
  await arrivals[2].promise;
  assert.deepEqual(calls[2].body, calls[1].body);
  calls[1].resolve({ ...reply, question: 'Stale response' });
  await second;
  assert.equal(nodes['guide-dots'].hidden, false);
  calls[2].reject(Error('Private provider details'));
  await retry;
  assert.match(nodes['guide-status'].textContent, /No step was confirmed/);
  assert.doesNotMatch(nodes['guide-status'].textContent, /Private/);
  assert.equal(nodes['guide-dots'].hidden, true);
  assert.equal(nodes['guide-form'].hidden, false);
  assert.equal(nodes['guide-response']['aria-busy'], 'false');
  assert.deepEqual(turns().map(t => t.text), [notes, 'Yes.']);
  assert.equal(done(), 0);
  assert.ok(calls.every(call => call.path === '/api/guide'));
});

test('side paths preserve a reply and never trigger or accept a guide turn', async () => {
  const { askGuide, calls, nodes, arrivals, turns, done } = conversation();
  const first = askGuide();
  await arrivals[0].promise;
  nodes['thread-hints'].onclick();
  assert.equal(nodes['guide-hints'].hidden, false);
  calls[0].resolve(reply);
  await first;
  assert.equal(nodes['guide-hints'].hidden, false);
  nodes.answer.value = 'Keep my place.';
  nodes.answer.oninput();
  nodes['thread-explore'].onclick();
  assert.equal(nodes['guide-hints'].hidden, true);
  assert.equal(nodes['thread-explore']['aria-expanded'], 'true');
  nodes['thread-draft'].onclick();
  assert.equal(nodes['guide-explore'].hidden, true);
  assert.equal(nodes['guide-notes'].hidden, false);
  nodes['guide-panel'].onkeydown({ key: 'Escape' });
  assert.equal(nodes['guide-panel'].hidden, true);
  assert.equal(nodes['guide-question'].textContent, reply.question);
  assert.equal(nodes.answer.value, 'Keep my place.');
  assert.equal(calls.length, 1);
  assert.equal(done(), 0);
  assert.deepEqual(turns().map(t => t.text), [notes]);
});

test('only GitHub uses the GitHub mark and allowance disclosure', () => {
  const providers = new Function(read('app/design.js') + '\nreturn guideProviders;')();
  assert.equal(providers.copilot.mark, 'github-mark');
  assert.match(providers.copilot.disclosure, /GitHub AI.*allowance/);
  for (const id of ['browser', 'ollama', 'hosted']) {
    assert.notEqual(providers[id].mark, 'github-mark');
    assert.doesNotMatch(providers[id].name + providers[id].disclosure, /GitHub|Copilot/);
  }
});
