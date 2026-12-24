'use strict';

// View composition only. Data from a checkout is trusted code. Hand-offs are text.
function initFieldGuide() {
  $('tagline').textContent = design.tagline;
  const [lead, accent, end] = design.headline;
  $('welcome-title').append(lead, el('em', accent), end);
  $('invitation').textContent = design.invitation;
  for (const [container, order] of [['home', design.home], ['opportunities', design.columns]]) {
    for (const child of [...$(container).children]) child.hidden = !order.includes(child.id);
    $(container).append(...order.map($));
  }
  initTasks();
  initMaps();
  initCustomization();
}

function showFieldGuide(view, id) {
  $('welcome').hidden = view !== 'home' || pilotEnabled;
  $('toolbar').hidden = !['home', 'learn', 'loom'].includes(view);
  $('toolbar').querySelector('.starts').hidden = view !== 'home';
  $('crumb').hidden = view === 'home';
  document.body.dataset.view = view;
  if (view === 'learn') $('crumb-name').textContent = 'Garden Shifts';
  if (view === 'loom' && stages.has(id)) {
    selectedRecord = '';
    showStage(stages.get(id));
    switchMapView(false);
  }
}

function initTasks() {
  const projects = new Set(design.roles.flatMap(role => role.tasks.map(task => task.project)));
  for (const name of projects) $('task-project').add(new Option(name, name));
  let activeRole = design.roles.find(role => role.label === design.defaultRole) || design.roles[0];
  for (const role of design.roles) {
    const tab = button(role.label, () => {
      activeRole = role;
      render();
    });
    tab.prepend($('art-' + role.icon).content.cloneNode(true));
    $('roles').append(tab);
  }
  $('task-project').onchange = render;
  function render() {
    const filter = $('task-project').value;
    [...$('roles').children].forEach((tab, i) =>
      tab.setAttribute('aria-pressed', String(design.roles[i] === activeRole)));
    const tasks = activeRole.tasks.filter(task => !filter || task.project === filter);
    $('task-list').replaceChildren(...tasks.map(taskRow));
    if (!tasks.length) $('task-list').append(el('p', 'No tasks here yet. Try another project.'));
  }
  render();
}

function taskRow(task) {
  const row = el('div', undefined, 'task-row');
  const copy = el('div');
  const sample = task.project === 'Garden Shifts';
  const art = $('art-' + (sample ? 'plant' : 'phone')).content.cloneNode(true);
  copy.append(el('p', task.project + (sample ? ' · Example' : ''), 'eyebrow'),
    el('h3', task.title), el('span', task.hint));
  const stage = stages.get(task.stage);
  const detail = el('small', stage.name + ' · ' + stage.question, 'workflow-info');
  copy.append(detail, el('code', stage.checks.join(' / '), 'protocol-info'));
  const action = task.action === 'experiment'
    ? button('Try it →', () => $('experiment').click()) : link('Try it →', task.href.startsWith('#learn') ? welcomeLink(task.href) : task.href);
  action.className = 'button';
  action.setAttribute('aria-label', 'Try it: ' + task.title);
  row.append(art, copy, action);
  return row;
}

// File paths and literal labels only. Never include draft contents or remote records.
const editTargets = {
  workshop: { 'Try, build and return': 'app/journey.js, app/returns.js, app/journey.css, hosted/returns.py' },
  start: { 'Welcome, link previews and guided entry': 'index.html, app/journey.js, app/welcome-help.js, app/watercolor.css, app/workspace.js, app/studio.css, robots.txt, sitemap.xml' },
  offline: { 'Offline briefs, Looming and Designs': 'app/studio.js, app/examples.js, app/designs.js, app/studio.css' },
  living: { 'Public GitHub activity and pins': 'app/activity.js, app/living.js, app/studio.js, app/studio.css' },
  about: { 'Public introduction and sign-in': 'index.html, app/field-guide.css, app/watercolor.css, app/workspace.js, app/pilot.js' },
  home: {
    'Homepage and tasks': 'app/design.js, app/field-guide.js, app/field-guide.css',
    'Search, records and filters': 'app/explorer.js, app/explorer.css, app/discovery.js',
  },
  learn: { 'Learning story and slider': 'app/learn.js, app/design.js, app/explorer.css, app/watercolor.css' },
  loom: {
    'Contribution maps': 'app/maps.js, app/design.js, app/field-guide.css',
    'Comparison and combining': 'app/workspace.js (renderLoom, renderCompare), app/core.js',
  },
  setup: { 'Idea, step help, Seed and Fork': 'app/projects.js, app/learn.js, app/design.js, app/workspace.js' },
  work: {
    'Draft editor and history': 'app/workspace.js (renderWork, showHistory), app/core.js',
    'Share and credit': 'app/workspace.js (share), app/projects.js, app/core.js',
  },
  guide: {
    'AI guide and preferences': 'app/guide.js, app/guide-contract.js, app/agent.js',
    'Stage questions and checks': '.branchloom/process.js, .branchloom/manifest.js, PROTOCOL.md',
    'GitHub sign-in and AI access': 'app/pilot.js, hosted/COPILOT.md, hosted/pilot.py',
    'Site-wide appearance': 'app/theme.css, app/style.css',
  },
};

function initCustomization() {
  const trigger = $('customize');
  trigger.hidden = location.protocol !== 'file:' &&
    !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  trigger.onclick = () => {
    const body = modal('Customize your checkout');
    const target = el('select');
    target.setAttribute('aria-label', 'Choose a feature');
    const targets = Object.assign({}, editTargets[document.body.dataset.view], ...Object.values(editTargets));
    for (const name of Object.keys(targets)) target.add(new Option(name, name));
    const request = el('textarea');
    request.rows = 3;
    request.placeholder = 'For example, put public branches first and make the portraits smaller.';
    request.setAttribute('aria-label', 'What should change?');
    const brief = el('textarea');
    brief.rows = 7;
    brief.readOnly = true;
    brief.setAttribute('aria-label', 'Preview the request');
    request.oninput = target.onchange = () => {
      brief.value = [
        'Edit my local Branchloom checkout. Read AGENTS.md and DESIGN.md first.',
        'Feature: ' + target.value + '. Start in index.html, ' + targets[target.value] + '.',
        'Requested change: ' + (request.value.trim() || '[describe the change here]'),
        'Preserve offline use, handoffs and approval steps. Test on desktop and mobile, run the repo checks and summarize the diff. Keep changes local.',
      ].join('\n');
    };
    target.onchange();
    body.append(el('p', 'Describe a change, then paste this request into your coding assistant with the repository open. Nothing is sent automatically.'),
      target, request, brief, button('Copy request', () => copyText(brief.value, body), 'primary'));
  };
}
