'use strict';

// Only a person can add a source or choose a destination. Never interpret a
// model reply, a handoff or a search result as a request to access GitHub.
function ideaPins(source = '') {
  const seen = new Set();
  const pins = [];
  for (const line of source.split('\n')) {
    const match = line.match(/^(?:Proposed [^\n]*? · )?https:\/\/github\.com\/([^/]+\/[^/]+)\/tree\/([a-f0-9]{40})$/);
    if (!match || !validRepo(match[1]) || seen.has(match[1] + '@' + match[2])) continue;
    seen.add(match[1] + '@' + match[2]);
    pins.push({ repo: match[1], revision: match[2] });
  }
  return pins;
}

function currentDraft(record, revision) {
  const saved = read(storagePrefix + record.id);
  return active === record && !dirty && revision === latest(record).id &&
    (temporary || !saved || compareHistory(record, JSON.parse(saved)) === 'same');
}

function offerGuideReturn(body) {
  if (!guided) return;
  body.append(button('Back to guide', () => {
    $('modal').close();
    resumeGuide();
  }, 'link'));
}

function searchProjects() {
  commitEdit();
  const record = active;
  if (!record || !pilotEnabled || !workspaceOpen()) return;
  let revision = latest(record).id;
  const body = modal('Find public work');
  const form = el('form', undefined, 'stack');
  const label = el('label', 'Search GitHub for public projects');
  const input = el('input');
  input.required = true;
  input.maxLength = 120;
  input.placeholder = 'For example, volunteer scheduling';
  label.append(input);
  const status = el('p', '', 'small');
  status.setAttribute('role', 'status');
  const results = el('div', undefined, 'stack');
  const submit = el('button', 'Search GitHub', 'primary');
  const controller = new AbortController();
  const { signal } = controller;
  $('modal').addEventListener('close', () => controller.abort(), { once: true });
  const live = () => form.isConnected && $('modal').open && !signal.aborted;
  const explain = el('p', 'Only your search words go to GitHub. Adding a version saves its link and reopens earlier checks.', 'small');
  form.append(label, explain, submit, githubActions.badge('search', () => ({ public: true, target: input.value })), status, results);
  body.append(form);
  offerGuideReturn(body);
  input.focus();

  function card(item) {
    const { repo, description, license, pushed, language } = item;
    const facts = [language, pushed && 'Last push ' + pushed,
      license && license !== 'NOASSERTION' ? 'License label · ' + license : 'License unknown'].filter(Boolean).join(' · ');
    const panel = el('article', undefined, 'paper stack');
    const actions = el('div', undefined, 'row');
    const pin = button('Add this version', async () => {
      pin.disabled = true;
      status.textContent = 'Checking the latest commit…';
      try {
        const sha = await publicActivity.pinHead(repo, signal);
        if (!live() || !pin.isConnected) return;
        if (!currentDraft(record, revision)) throw Error('The draft changed. Reopen the search.');
        const state = stateOf(record);
        const url = 'https://github.com/' + repo + '/tree/' + sha;
        if (!ideaPins(state.source).some(r => r.repo === repo && r.revision === sha)) {
          const ref = { repo, revision: sha, scope: 'Public work', what: description || repo,
            rights: facts + ' · Check license and contributors before reuse.' };
          const join = (...parts) => parts.filter(Boolean).join('\n');
          checkpoint(record, state.stage, {
            source: join(state.source, 'Proposed Public work · ' + url, ref.what, ref.rights),
            credit: join(state.credit, repo + ' contributors · ' + url + ' · Verify individual credits'),
          });
          revision = latest(record).id;
          saveRecord(record);
          loomStudio.remember(record, ref);
          renderWork();
        }
        pin.textContent = 'Added · ' + sha.slice(0, 8);
        status.textContent = 'Added ' + repo + '. Choose another project or return to the guide.';
      } catch (error) {
        if (live()) {
          pin.disabled = false;
          status.textContent = error.message;
        }
      }
    });
    pin.type = 'button';
    actions.append(pin, githubActions.badge('pin', { public: true, target: repo }), link('See public activity →', '#living/' + repo));
    panel.append(link(repo + ' ↗', 'https://github.com/' + repo), el('p', description || 'No description'),
      el('small', facts), actions);
    return panel;
  }

  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    results.replaceChildren();
    status.textContent = 'Searching GitHub…';
    try {
      const { partial, items } = await publicActivity.search(input.value, signal);
      if (!live()) return;
      results.append(...items.map(card));
      status.textContent = (partial ? 'Partial results. ' : '') + (items.length ?
        'Check the source and license. A recent push alone can’t tell you whether this will work.' :
        'No matches here. Try different words or bring a link into Looming.');
    } catch (error) {
      if (live()) status.textContent = error.message + ' Try again or bring a link into Looming.';
    } finally { submit.disabled = false; }
  };
}

function choosePath(record, publishing = false) {
  commitEdit();
  if (!isIdea(record) || record !== active) return;
  const revision = latest(record).id;
  const state = stateOf(record);
  const pins = ideaPins(state.source);
  const body = modal(publishing ? 'Publish your idea' : 'Choose a path');
  const intro = el('p', publishing ?
    'Choose a public fork or a new repository. You’ll check this stage again in the project copy before approving a commit. Your original idea stays here.' :
    'Choose what fits your goal, or close this window and keep exploring. A project copy keeps your history and reopens the checks for its new destination. Nothing is published.');
  const options = el('div', undefined, 'stack');
  const details = el('div', undefined, 'stack');
  const message = el('p', '', 'small');
  message.setAttribute('role', 'status');
  const field = (label, box) => {
    const row = el('label', label);
    row.append(box);
    return row;
  };
  const choice = (title, hint, open) => {
    const pick = button(title, () => {
      for (const option of options.children) option.setAttribute('aria-pressed', String(option === pick));
      details.replaceChildren();
      message.textContent = '';
      open();
      details.querySelector('input, select, textarea')?.focus();
    }, 'path-option');
    pick.append(el('small', hint));
    options.append(pick);
  };
  function proceed(target) {
    if (!currentDraft(record, revision)) {
      message.textContent = 'This idea changed. Close and review your draft first.';
      return;
    }
    if (guided && $('answer').value.trim()) {
      message.textContent = 'You have an unsent reply. Send it or clear it before making a project copy.';
      return;
    }
    try {
      const copy = planFromIdea(record, target);
      loomStudio.copyNotes(record, copy);
      openRecord(copy);
      notify(target.kind === 'seed' ? 'Seed draft saved here. Confirm a step, then review GitHub setup to create the repository.' :
        'Project copy saved. Review the new destination and confirm a step before publishing.');
    } catch (error) { message.textContent = error.message; }
  }
  const sourceList = () => {
    const select = el('select');
    for (const pin of pins) select.add(new Option(pin.repo + ' · ' + pin.revision.slice(0, 8), pin.repo));
    return select;
  };
  if (!publishing) choice('Use what exists', 'It already solves the problem. Pass on a recommendation without creating a repository.', () => {
    const note = el('textarea');
    note.rows = 3;
    note.maxLength = 2000;
    const source = sourceList();
    if (pins.length) details.append(field('Which version fits?', source));
    details.append(field('What fits, and what should someone try next?', note),
      button('Save recommendation and hand off', () => {
        if (!currentDraft(record, revision)) return void (message.textContent = 'Close and reopen this changed idea.');
        if (!note.value.trim()) return void (message.textContent = 'Add a recommendation in your own words.');
        const pin = pins[source.selectedIndex];
        const picked = pin ? 'https://github.com/' + pin.repo + '/tree/' + pin.revision : '';
        checkpoint(record, state.stage, { next: [state.next, picked, note.value.trim()].filter(Boolean).join('\n') });
        saveRecord(record);
        renderWork();
        share();
      }, 'primary'));
  });
  choice('Improve a project', 'Build on a specific public version. Prepare a Fork to add, change or remove something.', () => {
    const source = sourceList();
    source.add(new Option('Enter a different project', ''));
    const repo = el('input');
    repo.placeholder = 'owner/repository';
    if (state.source === 'https://github.com/' + project.origin) repo.value = project.origin;
    repo.autocapitalize = 'none';
    const address = field('Public GitHub project', repo);
    const result = el('div', undefined, 'stack');
    const clear = () => {
      address.hidden = !!source.value;
      result.replaceChildren();
      message.textContent = '';
    };
    source.onchange = repo.oninput = clear;
    clear();
    if (pins.length) details.append(field('Choose a pinned version', source));
    const check = button('Check project', async () => {
      const pin = pins[source.selectedIndex];
      const marker = el('p', 'Checking the project and process…', 'small');
      result.replaceChildren(marker);
      message.textContent = '';
      try {
        const project = await publicProject(pin?.repo || parseAddress(repo.value), pin?.revision);
        if (!marker.isConnected) return;
        const change = el('select');
        for (const [value, option] of operations) change.add(new Option(option.label, value));
        const url = 'https://github.com/' + project.repo + '/tree/' + project.revision;
        result.replaceChildren(link(project.repo + ' · ' + project.revision, url),
          el('p', project.meta.intent), field('Type of change', change),
          button('Prepare Fork', () => proceed({ kind: 'branch', project, change: change.value }), 'primary'));
      } catch (error) {
        if (marker.isConnected) marker.textContent = lookupError(error) +
          ' You can keep it as a reference or work in your own editor.';
      }
    });
    details.append(address, el('small', 'Check sends the project and version to GitHub to look for Branchloom’s project and workflow files. You can still use other projects as references.'),
      check, githubActions.badge('project', () => ({
        public: true, target: pins[source.selectedIndex]?.repo || repo.value, revision: pins[source.selectedIndex]?.revision,
      })), result);
  });
  choice('Start a new project', 'The idea needs its own home. Prepare an independent Seed, private by default.', () => {
    const name = el('input');
    name.maxLength = 100;
    name.value = titleOf(state).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 42).replace(/^-|-$/g, '') || 'my-project';
    const visibility = el('select');
    visibility.add(new Option('Private · invited people only', 'private'));
    visibility.add(new Option('Public · anyone can see the work', 'public'));
    details.append(field('New repository name', name), field('Who should see it?', visibility),
      el('p', 'This saves a draft on this device. Creating the repository needs your approval in GitHub setup.', 'small'),
      button('Prepare Seed', () => {
        if (!validName(name.value.trim())) {
          message.textContent = 'Use letters or numbers first, then letters, numbers, dots, dashes or underscores.';
          return;
        }
        proceed({ kind: 'seed', name: name.value.trim(), visibility: visibility.value });
      }, 'primary'));
  });
  body.append(intro, options, details, message);
  offerGuideReturn(body);
}
