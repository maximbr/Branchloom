'use strict';

// The garden diagram is an illustration. Record maps below use only actual
// parent references and ordered checkpoints, never inferred Git relationships.
let exampleStage = design.defaultStage;
let selectedRecord = '';
let mapSources = new Map();
let zoom = 1;

function portrait(person) {
  const face = el('span', undefined, 'portrait');
  face.style.backgroundPosition = ((person.face - 144) / (1536 - 288) * 100) + '% 93.75%';
  return face;
}

// Join the portrait centers so moving a person in design.js also moves the thread.
function threadPath(route) {
  const points = route.map(stage => people.find(person => person.stage === stage));
  const [{ x, y }] = points;
  let path = 'M' + x + ' ' + y;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const bend = Math.min(13, (b.x - a.x) / 2);
    path += ' C' + [a.x + bend, a.y, b.x - bend, b.y, b.x, b.y].join(' ');
  }
  return path;
}

function drawGarden(target, mini) {
  const diagram = el('div', undefined, 'diagram');
  const threads = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  threads.setAttribute('viewBox', '0 0 100 100');
  threads.setAttribute('preserveAspectRatio', 'none');
  threads.setAttribute('aria-hidden', 'true');
  for (const [color, route] of Object.entries(design.threads)) {
    const path = document.createElementNS(threads.namespaceURI, 'path');
    path.setAttribute('d', threadPath(route));
    path.setAttribute('stroke', 'var(--' + color + ')');
    threads.append(path);
  }
  diagram.append(threads);
  for (const person of people) {
    const name = garden[person.stage][0];
    const node = button(undefined, () => {
      if (mini) location.hash = 'loom/' + person.stage;
      else showStage(stages.get(person.stage));
    }, 'node');
    node.dataset.person = name;
    node.style.left = person.x + '%';
    node.style.top = person.y + '%';
    const caption = el('span', name);
    if (!mini) caption.append(el('small', person.label));
    node.append(portrait(person), caption);
    diagram.append(node);
  }
  target.replaceChildren(diagram);
}

function selectExample(id) {
  exampleStage = id;
  const name = garden[id][0];
  for (const node of document.querySelectorAll('[data-person]'))
    node.setAttribute('aria-pressed', String(node.dataset.step ? node.dataset.step === id : node.dataset.person === name));
  $('open-map').href = '#loom/' + id;
  if (workspaceOpen() && !selectedRecord) showGardenInspector();
}

function showGardenInspector() {
  const [name, role, branch, words] = garden[exampleStage];
  const heading = exampleStage === 'test' ? 'Full shifts still appear' : people.find(p =>
    p.stage === exampleStage)?.action || 'Defines success';
  const data = { stage: exampleStage, author: name };
  if (exampleStage === 'test') Object.assign(data, { expected: ['Jun 15'], observed: ['Jun 8', 'Jun 15'] });
  else data.notes = words.slice(1, -1);
  const build = link('Build on this →', '#idea');
  build.className = 'button primary';
  build.onclick = () => {
    // Offer the example as a starting point without replacing an unfinished idea.
    if (!$('thought').value.trim()) $('thought').value = 'Help volunteers find an open Saturday shift.';
  };
  const fields = Object.entries(data).map(([key, value]) =>
    '  ' + JSON.stringify(key) + ': ' + JSON.stringify(value));
  const serialized = '{\n' + fields.join(',\n') + '\n}';
  const actions = el('div', undefined, 'row');
  actions.append(build, link('Example on GitHub ↗', 'https://github.com/' + project.origin + '/blob/main/app/learn.js'));
  $('inspector').replaceChildren(
    el('p', stages.get(exampleStage).name + ' / ' + name, 'eyebrow'),
    el('h2', heading), el('p', words), el('p', role + ' · ' + storyNotes[exampleStage], 'workflow-info'),
    el('h3', 'Handoff data', 'protocol-info'), el('pre', serialized, 'protocol-info'),
    el('code', gardenBranch(name, branch), 'workflow-info'),
    link('Follow the story →', '#learn/' + exampleStage), actions);
}

function recordKey(item) {
  return item.record.project + '/' + item.record.id + '@' + latest(item.record).id +
    '|' + (item.location || 'device');
}

function selectRecordMap(item) {
  selectedRecord = recordKey(item);
  switchMapView(false);
}

function updateMapSources(all) {
  mapSources = new Map(all.map(item => [recordKey(item), item]));
  const select = $('map-source');
  select.replaceChildren(new Option('Garden Shifts · Example', ''));
  for (const [key, item] of mapSources) {
    const source = item.local ? 'Device' : item.repo;
    select.add(new Option(source + ' · ' + titleOf(stateOf(item.record)), key));
  }
  if (!mapSources.has(selectedRecord)) selectedRecord = '';
  select.value = selectedRecord;
  renderMap();
}

function recordTimeline(record) {
  return [
    ...record.parents.map(parent => ({ title: parent.title, label: parent.relation, data: parent })),
    ...record.events.map((event, index) => ({
      title: stages.get(event.stage)?.name || event.stage,
      label: (index + 1) + ' · ' + event.kind, data: event,
    })),
  ];
}

function drawRecord(item) {
  const { record, locations } = item;
  const state = stateOf(record);
  const timeline = el('div', undefined, 'timeline');
  function choose(index, entry) {
    for (const group of [timeline, $('map-list')])
      [...group.children].forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === index)));
    const panel = $('inspector');
    panel.replaceChildren(el('p', entry.label, 'eyebrow'), el('h2', entry.title),
      el('p', entry.data.changes?.notes || entry.data.intent || entry.data.changes?.result || entry.data.at),
      el('p', entry.data.credit || credits(record, state), 'workflow-info'),
      el('pre', JSON.stringify(entry.data, null, 2), 'protocol-info'),
      el('code', isIdea(record) ? flowLabel(record) : branchName(record), 'workflow-info'),
      button('Inspect handoff', () => inspect(item), 'link'),
      button('Build on this →', () => branchDialog([item]), 'primary'));
    if (locations.length) panel.append(link('View on GitHub ↗', locations[0]));
  }
  const entries = recordTimeline(record);
  entries.forEach((entry, index) => {
    for (const group of [timeline, $('map-list')]) {
      const node = button(entry.label, () => choose(index, entry));
      node.append(el('strong', entry.title));
      if (index < record.parents.length) node.className = 'source-node';
      group.append(node);
    }
  });
  $('full-map').replaceChildren(timeline);
  choose(entries.length - 1, entries.at(-1));
  timeline.scrollTop = timeline.scrollHeight;
}

function renderMap() {
  const item = mapSources.get(selectedRecord);
  $('map-title').textContent = item ? titleOf(stateOf(item.record)) : 'Find an open Saturday';
  $('crumb-name').textContent = item ? item.local ? 'On this device' : item.repo : 'Garden Shifts';
  $('map-caption').textContent = item ? 'Sources and checkpoints' : 'Contribution map · Example';
  $('map-list').replaceChildren();
  if (item) drawRecord(item);
  else {
    drawGarden($('full-map'), false);
    for (const stage of steps) {
      const tab = button(stage.name + ' · ' + garden[stage.id][0], () => showStage(stage));
      tab.dataset.person = garden[stage.id][0];
      tab.dataset.step = stage.id;
      tab.append(el('span', storyNotes[stage.id]));
      $('map-list').append(tab);
    }
    selectExample(exampleStage);
  }
  changeZoom(1);
}

function switchMapView(list) {
  $('map-list').hidden = !list;
  $('map-view').querySelector('.map-paper').hidden = list;
  $('view-map').setAttribute('aria-pressed', String(!list));
  $('view-list').setAttribute('aria-pressed', String(list));
}

function changeZoom(value) {
  zoom = Math.min(2, Math.max(1, value));
  $('full-map').style.width = zoom * 100 + '%';
  $('zoom-out').disabled = zoom === 1;
  $('zoom-in').disabled = zoom === 2;
}

function initPeople() {
  for (const person of people) {
    const name = garden[person.stage][0];
    const card = button(undefined, () => showStage(stages.get(person.stage)));
    card.dataset.person = name;
    card.append(portrait(person), el('strong', name), el('span', person.action));
    $('portraits').append(card);
    const personLink = link('', '#learn/' + person.stage);
    personLink.append(portrait(person), el('strong', name), el('small', person.label));
    $('meet').append(personLink);
  }
}

function initMaps() {
  drawGarden($('mini-map'), true);
  $('map-source').onchange = () => {
    selectedRecord = $('map-source').value;
    history.replaceState(null, '', selectedRecord ? '#loom' : '#loom/' + exampleStage);
    renderMap();
  };
  $('view-list').onclick = () => switchMapView(true);
  $('view-map').onclick = () => switchMapView(false);
  $('zoom-in').onclick = () => changeZoom(zoom + 0.25);
  $('zoom-out').onclick = () => changeZoom(zoom - 0.25);
  $('zoom-reset').onclick = () => changeZoom(1);
  switchMapView(false);
}
