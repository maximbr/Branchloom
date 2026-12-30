'use strict';

let showingLocal = false;
let scanStarted = false;

// Public and device lists stay separate, even when both contain the same checkpoint.
function explorerItems(items, query, stage) {
  const term = query.trim().toLowerCase();
  return uniqueItems(items).map((item) => ({ item, state: stateOf(item.record) }))
    .filter(({ item, state }) => (!stage || state.stage === stage) &&
      [titleOf(state), aim(state), contributionText(state), state.next, credits(item.record, state), item.repo,
        item.branch, branchName(item.record), flowLabel(item.record), stages.get(state.stage)?.name]
        .join(' ').toLowerCase().includes(term))
    .sort((a, b) => Date.parse(latest(b.item.record).at) - Date.parse(latest(a.item.record).at));
}

function explorerCard(item, state) {
  const { record, local, locations } = item;
  const card = el('article', undefined, 'explore-card');
  const top = el('div', undefined, 'row between');
  const badge = el('span', stages.get(state.stage)?.name || state.stage, 'badge');
  badge.dataset.stage = state.stage;
  if (state.done.has(state.stage)) badge.append(' ✓');
  const date = new Date(latest(record).at);
  const time = el('time', date.toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' }));
  time.dateTime = date.toISOString();
  top.append(badge, time);
  const title = el('h3');
  const editable = local && ['Compatible', 'Extended'].includes(compatibility(record));
  title.append(editable ? link(titleOf(state), '#work/' + record.id)
    : button(titleOf(state), () => inspect(item), 'link'));
  card.append(top, title);
  const description = aim(state);
  if (description !== titleOf(state)) card.append(el('p', description));
  card.append(el('small', state.next || stages.get(state.stage)?.question, 'workflow-info'),
    el('code', record.protocol + ' · ' + record.id + ' @ ' + latest(record).id, 'protocol-info'));
  const bottom = el('div', undefined, 'row between');
  if (locations.length) {
    const source = link(item.onDefault ? item.branch + ' · ' + record.id : item.branch || branchName(record), locations[0]);
    source.title = item.repo;
    source.prepend($('branch-icon').content.cloneNode(true));
    bottom.append(source);
  } else bottom.append(el('span', flowLabel(record) || 'On this device'));
  bottom.append(button('Map', () => {
    selectRecordMap(item);
    location.hash = 'loom';
  }, 'link'));
  bottom.append(button('Inspect →', () => inspect(item), 'link'));
  card.append(bottom);
  return card;
}

function renderExplorer() {
  $('public-work').setAttribute('aria-pressed', String(!showingLocal));
  $('my-work').setAttribute('aria-pressed', String(showingLocal));
  $('public-tools').hidden = showingLocal;
  $('explore-project').hidden = showingLocal || $('choose-repo').getAttribute('aria-expanded') !== 'true';
  const local = [...library.values()].map((record) => ({ record, local: true }));
  $('my-work').textContent = 'On this device' + (local.length ? ' (' + local.length + ')' : '');
  const items = showingLocal ? local : (network?.items ?? snapshots);
  const visible = explorerItems(items, $('explore-query').value, $('explore-stage').value);
  $('results').replaceChildren(...visible.map(({ item, state }) => explorerCard(item, state)));
  if (!visible.length) {
    const empty = el('div', undefined, 'empty');
    if (items.length) {
      empty.append('No contributions match. ', button('Clear filters', () => {
        $('explore-query').value = $('explore-stage').value = '';
        renderExplorer();
      }, 'link'));
    } else if (showingLocal) {
      empty.append('No drafts on this device. ', link('Start an idea', '#idea'), ' or ',
        button('open a handoff', () => $('file').click(), 'link'), '.');
    } else empty.append('No public handoffs found. ', link('Check repository coverage', '#loom'));
    $('results').append(empty);
  }
  $('result-count').textContent = visible.length + (visible.length === 1 ? ' contribution' : ' contributions');
  const recent = showingLocal && visible.find(({ item }) =>
    ['Compatible', 'Extended'].includes(compatibility(item.record)));
  $('resume').hidden = !recent;
  if (recent) {
    $('resume').textContent = 'Continue your draft → ' + titleOf(recent.state);
    $('resume').href = '#work/' + recent.item.record.id;
  }
}

function projectForm(open) {
  $('choose-repo').setAttribute('aria-expanded', String(open));
  $('explore-project').hidden = !open;
  if (open) {
    $('explore-repo').value = $('source-repo').textContent;
    $('explore-repo').select();
  }
}

// Both views inspect the same scan. A failed refresh must not relabel the old rows.
async function loadNetwork(address, automatic = false) {
  if ($('scan').disabled) return;
  const status = (message) => {
    $('explore-status').textContent = $('coverage').textContent = message;
  };
  const controls = [$('scan'), $('reload-project'), ...$('explore-project').querySelectorAll('button:not(.gh-badge)')];
  for (const control of controls) control.disabled = true;
  try {
    const root = parseAddress(address);
    if (!validRepo(root)) throw Error('Enter a GitHub repository as owner/repo.');
    $('explorer-live').href = $('map-live').href = '#living/' + root;
    scanStarted = true;
    const result = await scanNetwork((repo) => status('Checking ' + repo + '…'), root, automatic);
    if (!result.items.length && result.errors.length) {
      throw Error(result.errors[0]);
    }
    network = result;
    $('source-repo').textContent = $('scan-root').value = root;
    if (!automatic) projectForm(false);
    $('explore-status').textContent = result.errors.length
      ? 'Partial results · ' + result.errors.length + ' gaps in the handoff list'
      : automatic ? 'GitHub · project branches' : 'GitHub · including public forks';
    if (!automatic) chosen.clear();
    renderExplorer();
    if (!$('loom').hidden) renderLoom();
  } catch (error) {
    const detail = /403|429/.test(error.message) ? 'GitHub rate limit or access denied.' :
      /404/.test(error.message) ? 'No accessible project found.' : lookupError(error);
    status(detail + (network ? ' Keeping previous results.' : ' Showing bundled snapshots.'));
  } finally {
    for (const control of controls) control.disabled = false;
  }
}

function openExplorer() {
  renderExplorer();
  if (!scanStarted && location.protocol === 'https:' && navigator.onLine !== false)
    loadNetwork(project.origin, true);
}

function initExplorer() {
  $('source-repo').textContent = $('scan-root').value = project.origin;
  $('explore-status').textContent = 'Bundled snapshots · refresh for live branches';
  for (const stage of steps) $('explore-stage').add(new Option(stage.name, stage.id));
  for (const id of ['explore-query', 'explore-stage']) $(id).oninput = renderExplorer;
  for (const id of ['public-work', 'my-work']) $(id).onclick = () => {
    if (showingLocal !== (id === 'my-work')) $('explore-query').value = $('explore-stage').value = '';
    showingLocal = id === 'my-work';
    renderExplorer();
  };
  $('choose-repo').onclick = () => projectForm($('explore-project').hidden);
  githubActions.beside($('reload-project'), 'scan', () => ({ public: true, target: $('source-repo').textContent }));
  githubActions.beside($('scan'), 'scan', () => ({ public: true, target: $('scan-root').value }));
  githubActions.beside($('explore-project').querySelector('button'), 'scan',
    () => ({ public: true, target: $('explore-repo').value }));
  githubActions.beside($('explore-default'), 'scan', { public: true, target: project.origin });
  $('reload-project').onclick = () => loadNetwork($('source-repo').textContent);
  $('explore-project').onsubmit = (event) => {
    event.preventDefault();
    loadNetwork($('explore-repo').value);
  };
  $('explore-default').onclick = () => loadNetwork(project.origin);
  $('scan').onclick = () => loadNetwork($('scan-root').value);
}
