'use strict';

// The story illustrates the installed workflow. Questions and checks come from process.js.
const garden = {
  imagine: ['Maya', 'Volunteer', 'weekends', '“I can only help on Saturdays. Which shifts still have room?”'],
  define: ['Maya', 'Volunteer', 'weekends', '“Show the next open Saturday. If they’re all full, tell me so I can try another week.”'],
  design: ['Jo', 'Designer', 'sketch', '“A checkbox keeps the full calendar within reach. Can people still find the Friday shift when they clear it?”'],
  build: ['Sam', 'Developer', 'filter', '“In Garden Shifts, replay the first build to turn on my filter. I saw both June 8 and June 15.”'],
  test: ['Lee', 'First-time tester', 'full-shift', '“June 8 is full, but it still shows up. I expected only June 15. What if every Saturday fills up?”'],
  share: ['Noor', 'Maintainer', 'prototype', '“Try my fix in Garden Shifts. Only June 15 remains. Maya asked, Jo sketched, Sam built and Lee found the bug. Can someone try it with a screen reader?”'],
};

function showStepHelp(panel, stage) {
  const [name, , , example] = garden[stage.id];
  const checks = el('ul');
  checks.append(...stage.checks.map(check => el('li', check)));
  panel.replaceChildren(
    el('summary', stage.name + ' · What to include and why'),
    el('p', stagePurpose[stage.id]),
    el('strong', 'Garden Shifts example · ' + name),
    el('blockquote', example),
    el('strong', 'Before you confirm'), checks,
  );
}

function gardenBranch(name, branch) {
  return name.toLowerCase() + '/garden · branchloom/' + branch;
}

function showStage(stage) {
  selectExample(stage.id);
  // A direct link should reload the same step after a change in-place.
  const page = document.body.dataset.view;
  if (['learn', 'loom'].includes(page) && location.hash !== '#' + page + '/' + stage.id)
    history.replaceState(null, '', '#' + page + '/' + stage.id);
  const [name, role, branch, words] = garden[stage.id];
  for (const tab of $('story-stages').children)
    tab.setAttribute('aria-pressed', String(tab.dataset.stage === stage.id));
  $('story-person').textContent = name + ' · ' + role;
  $('story-action').textContent = stage.id === 'test' ? '“June 8 is full, but it still shows up.”' : words;
  $('story-summary').textContent = storyNotes[stage.id];
  $('story-purpose').textContent = stagePurpose[stage.id];
  $('comparison').hidden = stage.id !== 'test';
  if (workspaceOpen()) $('story-link').href = '#loom/' + stage.id;
  const next = steps[(steps.indexOf(stage) + 1) % steps.length];
  $('next-person').textContent = 'Next: ' + garden[next.id][0] + ' · ' + next.name + ' →';
  $('next-person').onclick = () => showStage(next);
  $('story-branch').textContent = gardenBranch(name, branch);
  $('story-stage').textContent = stage.name;
  $('story-checks').replaceChildren(...stage.checks.map((check) => el('li', check)));
  $('story-event').textContent = JSON.stringify({
    id: 'garden-' + stage.id, at: '2026-06-01T12:00:00Z', kind: 'edit',
    stage: stage.id, changes: { notes: words.slice(1, -1), credit: name + ' · ' + role },
  }, null, 2);
}

function showExampleRecord() {
  const seed = $('record-example').value === 'seed';
  const { record, location } = snapshots[0];
  const example = seed ? seedProject('garden-shifts', 'Find an open Saturday shift.', 'public') : record;
  $('record-data').textContent = JSON.stringify(example, null, 2);
  $('record-data').scrollTop = 0;
  $('record-source').replaceChildren(seed
    ? 'Generated here as an example. Nothing is saved or pushed.'
    : link('View this handoff on GitHub', location.replace('/tree/', '/blob/') + '/.branchloom/contribution.json'));
}

function setDepth(level, preserve = true) {
  const guide = document.querySelector('main');
  const bar = $('toolbar');
  // Hold the reader's place when earlier chapters grow or shrink above the viewport.
  const top = bar.getBoundingClientRect().bottom;
  const anchor = preserve && bar.getBoundingClientRect().top <= 0 && [...guide.querySelectorAll('section, h3, h4, .paths, .garden, .bylines li')]
    .filter((node) => node.getClientRects().length && node.getBoundingClientRect().top <= top + 52 &&
      Number(node.closest('[data-min]')?.dataset.min || 0) <= level).at(-1);
  const before = anchor && anchor.getBoundingClientRect().top;
  const [summary, action, target] = [
    ['Try the filter, or choose Workflow above for step-by-step help.', 'Try the example ↓', 'story'],
    ['See who contributes, where their work lives and what each stage checks.', 'Explore the checks ↓', 'story'],
    ['Explore the free software movement, Git history and the handoff format.', 'See the technical roots ↓', 'technical-roots'],
  ][level];
  $('depth-summary').textContent = summary;
  $('jump-detail').textContent = action;
  $('jump-detail').onclick = () => {
    $(target).tabIndex = -1;
    $(target).focus({ preventScroll: true });
    $(target).scrollIntoView();
  };
  $('depth').value = level;
  $('story-criteria').open = level > 0;
  document.documentElement.dataset.depth = level;
  for (const choice of guide.querySelectorAll('[data-depth]')) {
    const selected = Number(choice.dataset.depth) === level;
    choice.setAttribute('aria-pressed', String(selected));
    if (selected) $('depth').setAttribute('aria-valuetext', choice.textContent);
  }
  for (const part of guide.querySelectorAll('[data-min]')) part.hidden = level < Number(part.dataset.min);
  if (anchor) window.scrollBy(0, anchor.getBoundingClientRect().top - before);
  if (preserve) {
    try { localStorage.setItem('branchloom:detail', level); } catch { /* Optional preference. */ }
  }
}

function showGardenTest(firstBuild) {
  const filtered = $('saturdays').checked;
  $('saturdays').closest('.garden').classList.toggle('first-build', firstBuild);
  $('replay').textContent = firstBuild ? 'Try Noor’s fix' : 'Replay Lee’s test on the first build';
  $('test-outcome').textContent = !filtered ? '' : firstBuild
    ? 'Lee spotted a full shift in the results. June 8 has no places left.'
    : 'Only June 15 has room. Noor’s fix hides the full shift.';
}

function initLearn() {
  for (const row of loomExamples.shifts(false, false, false)) {
    const item = el('li');
    if (row.saturday) item.className = row.places ? 'available' : 'full';
    item.append(el('span', row.label + ' · ' + row.work), loomExamples.quantity(row.places));
    $('garden-rows').append(item);
  }
  $('saturdays').onchange = () => showGardenTest(false);
  $('replay').onclick = () => {
    $('saturdays').checked = true;
    showGardenTest(!$('replay').closest('.garden').classList.contains('first-build'));
  };
  $('learn-join').href = document.querySelector('.join').href;
  const authors = new Map();
  for (const stage of steps) {
    const [name, role, branch, words] = garden[stage.id];
    const tab = button(stage.name, () => showStage(stage));
    tab.dataset.stage = stage.id;
    tab.append(el('span', name));
    $('story-stages').append(tab);
    if (!authors.has(name)) {
      const row = el('li');
      row.append(el('strong', name), ' · ' + role, Object.assign(el('code', gardenBranch(name, branch)), { className: 'protocol-info' }));
      authors.set(name, row);
      $('bylines').append(row);
    }
    authors.get(name).append(el('p', stage.name + ' · ' + words));
  }
  showStage(stages.get(design.defaultStage));
  $('record-example').onchange = showExampleRecord;
  showExampleRecord();
  const { parents } = derive(snapshots, 'combines', 'Compare the two handoffs on a phone.');
  for (const parent of parents) $('source-lanes').append(el('div', parent.title));
  $('combined-data').textContent = JSON.stringify({ parents }, null, 2);
  const saved = Number(read('branchloom:detail'));
  setDepth([0, 1, 2].includes(saved) ? saved : 0, false);
  $('depth').oninput = () => setDepth(Number($('depth').value));
  for (const choice of $('toolbar').querySelectorAll('[data-depth]'))
    choice.onclick = () => setDepth(Number(choice.dataset.depth));
}
