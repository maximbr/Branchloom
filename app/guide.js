'use strict';

const offlineWorkspace = location.protocol === 'file:' || companion;
let guideMode;
let guided;
let guideRequest;
let guideTurn;
let guideModel;
let deviceUnavailable = false;
const guideSettings = () => ({ style: $('guide-style').value, lens: $('guide-lens').value });

// Online mode is a property of the build. A stored preference, URL or handoff cannot disable it.
function selectGuideMode(local, deployment, preference) {
  if (!local && deployment === 'copilot') return 'copilot';
  if (deployment === 'hosted') return 'hosted';
  if (!local) return 'browser';
  return ['off', 'tools', 'browser', 'ollama'].includes(preference) ? preference : 'tools';
}

// Checking availability does not create a session or start a model download.
async function browserAvailability() {
  try {
    return await globalThis.LanguageModel?.availability() || 'unavailable';
  } catch {
    return 'unavailable';
  }
}

async function checkDevice() {
  if (await browserAvailability() !== 'unavailable') return;
  deviceUnavailable = true;
  const message = 'This browser can save a draft, but it can’t run the AI guide.';
  $('device-note').hidden = false;
  $('device-note').textContent = message;
  $('guide-privacy').textContent = message + ' Use Share to download your handoff and open it in a supported browser or the local app. ';
  if (offlineWorkspace) $('guide-privacy').append('You can change AI settings below.');
  else $('guide-privacy').append(link('Download Branchloom', downloadUrl));
  $('start-seed').textContent = $('start-branch').textContent = 'Save draft for later';
}

function initGuide() {
  guideMode = selectGuideMode(offlineWorkspace, pilotEnabled ? 'copilot' : document.documentElement.dataset.guide, read('branchloom:ai'));
  guideModel = read('branchloom:guide-model');
  guided = ['browser', 'hosted', 'copilot', 'ollama'].includes(guideMode);
  $('offline-options').hidden = !offlineWorkspace || guideMode === 'hosted';
  $('offline-options').onclick = offlineOptions;
  $('manual').hidden = guided;
  $('guide').hidden = !guided;
  $('agent-tools').hidden = $('ask').hidden = guideMode === 'off';
  if (!guided) {
    if (guideMode === 'off' && !companion)
      $('setup-info').textContent = 'Review saves a draft here. Use the local app or GitHub CLI to publish.';
    return;
  }
  $('seed-options').open = false;
  $('repo-name').required = false;
  $('repo-name').placeholder = 'Suggested from your words';
  $('start-seed').textContent = $('start-branch').textContent = 'Start with the guide';
  $('setup-info').textContent = 'Saved on this device. You decide when to share or make changes on GitHub.';
  $('guide-privacy').textContent = {
    browser: 'Your browser’s AI reads this contribution on your device. A compatible browser and a model download may be needed.',
    copilot: 'Asking or continuing sends your current contribution to GitHub Copilot and uses your Copilot allowance. Leave out secrets. GitHub changes require a separate confirmation.',
    hosted: 'Your replies and current contribution go to Cloudflare Workers AI when you ask or continue. Leave out private details.',
    ollama: 'Your contribution goes to the selected Ollama model on this computer.',
  }[guideMode];
  if (guideMode === 'browser') checkDevice();
  $('guide-details').append($('details'), $('summary').parentElement);
  $('edit-words').append($('notes'));
  $('guide-details').append($('title').previousElementSibling, $('title'));
  $('title').className = '';
  $('title').previousElementSibling.className = 'small';
  $('title').previousElementSibling.textContent = 'Working title';
  $('guide-form').onsubmit = (event) => {
    event.preventDefault();
    askGuide();
  };
  $('stop-guide').onclick = () => {
    resetGuide();
    showGuide();
    guideStatus('Stopped. Your words are saved in this draft.');
  };
  $('keep-guide').onclick = confirmGuide;
  $('answer').oninput = () => {
    write(answerKey(), $('answer').value);
    updateButtons();
    refreshPeek();
  };
  $('observed').onchange = updateButtons;
  for (const id of ['begin', 'contribute']) $(id).addEventListener('input', refreshPeek);
  for (const id of ['guide-style', 'guide-lens']) $(id).onchange = tweakGuide;
  $('reset-tweaks').onclick = () => {
    $('guide-style').value = 'plain';
    $('guide-lens').value = 'people';
    tweakGuide();
  };
}

function offlineOptions() {
  commitEdit();
  const body = modal('AI on this device');
  const choice = el('select');
  choice.setAttribute('aria-label', 'How to work');
  for (const [value, name] of [
    ['off', 'Off · manual workspace'],
    ['tools', 'Optional · draft and review tools'],
    ['browser', 'Guided · browser AI'],
    ...(companion ? [['ollama', 'Guided · local Ollama model']] : []),
  ]) choice.add(new Option(name, value));
  choice.value = guideMode;
  const models = el('select');
  models.setAttribute('aria-label', 'Guide model');
  const message = el('p', '', 'small');
  const save = button('Apply settings', () => {
    if (choice.value === 'ollama' && !write('branchloom:guide-model', models.value)) return;
    if (write('branchloom:ai', choice.value)) location.reload();
  }, 'primary');
  choice.onchange = async () => {
    models.hidden = choice.value !== 'ollama';
    save.disabled = !models.hidden;
    message.textContent = '';
    if (choice.value === 'tools')
      message.textContent = 'Use Draft or Review to copy a prompt into your own AI chat, such as ChatGPT or Gemini. Paste the reply back here. No API key is needed.';
    if (models.hidden) return;
    models.replaceChildren();
    try {
      const result = await post('/models', {});
      if (choice.value !== 'ollama') return;
      for (const name of result.models) models.add(new Option(name, name));
      if (result.models.includes(guideModel)) models.value = guideModel;
      save.disabled = !models.value;
      if (save.disabled) message.textContent = 'Install a local model with structured output support.';
    } catch (error) {
      message.textContent = error.message;
    }
  };
  body.append(el('p', 'This choice applies to this local workspace. Applying it reloads the page.'),
    choice, models, message, save);
  choice.onchange();
}

// Project text stays in the user message. Only current notes are eligible evidence.
// A previous suggestion can help the conversation but cannot substantiate the next step.
function guideInput(record, settings, answer = '', previousQuestion = '', previousSuggestion = '') {
  const state = stateOf(record);
  const data = agentRecord(record);
  const { current, parents, flow, ...facts } = data;
  const notes = [current.notes, answer.trim()].filter(Boolean).join('\n\n');
  const background = {
    ...facts,
    origins: parents.map(({ title, intent, credit }) => ({ title, intent, credit })),
    priorResult: current.result,
    previousSuggestion,
  };
  // Preserve this step's notes verbatim. Shorten long background fields in the preview
  // and the actual request together so a lengthy earlier stage does not block progress.
  let context = JSON.stringify(background);
  for (const limit of [1000, 320, 100]) {
    if (notes.length + context.length <= 24000) break;
    context = JSON.stringify(background, (_, value) =>
      typeof value === 'string' && value.length > limit ? value.slice(0, limit) + '…' : value);
  }
  return {
    stage: state.stage, operation: flow?.change || flow?.kind || 'contribution',
    notes, context, lastQuestion: previousQuestion, ...settings,
  };
}

function answerKey() {
  return 'branchloom:answer:' + active.id + ':' + latest(active).stage;
}

function placePeek(page) {
  $(page + '-peek').append($('peek-panel'));
  $('peek-panel').hidden = false;
  refreshPeek();
}

function showPrompt(messages) {
  return messages.map(({ role, content }) => role.toUpperCase() + '\n' + content).join('\n\n');
}

function nextInput() {
  if (!active) {
    const record = $('seed').hidden ? branchFromForm() : seedFromForm();
    return guideInput(record, guideSettings());
  }
  const question = guideTurn?.reply.question || latest(active).guideQuestion || '';
  return guideInput(active, guideSettings(), $('answer').value, question, guideTurn?.reply.proposal);
}

function refreshPeek() {
  if (!active && $('seed').hidden && !selection) return;
  try {
    $('next-prompt').textContent = showPrompt(guideContract.build(nextInput()));
  } catch (error) {
    $('next-prompt').textContent = error.message;
  }
}

function tweakGuide() {
  if (active && guideTurn) {
    updateButtons();
    guideStatus(preferencesChanged() ? 'Ask again to use your new choices.' : '');
  }
  refreshPeek();
}

function guideStatus(message = '') {
  $('guide-status').textContent = message;
  $('guide-status').hidden = !message;
}

function resetGuide() {
  if (!guided) return;
  guideRequest?.abort();
  guideRequest = guideTurn = null;
  for (const id of ['answer', 'guide-style', 'guide-lens', 'reset-tweaks']) $(id).disabled = false;
  $('observed').checked = false;
  $('last-peek').hidden = true;
  $('last-prompt').textContent = '';
  guideStatus();
}

function invalidateGuide() {
  resetGuide();
  $('guide-reply').replaceChildren();
  $('guide-evidence').replaceChildren();
  $('next-prompt').textContent = 'Finish editing to preview the updated prompt.';
  updateButtons();
  guideStatus('Your contribution changed. Ask the guide to check the new wording.');
}

function preferencesChanged() {
  return guideTurn && canonical(guideTurn.settings) !== canonical(guideSettings());
}

function guideCanShare() {
  return active && !dirty && !$('answer').value.trim() && confirmedForSetup(active);
}

function updateButtons() {
  const thinking = !!guideRequest;
  const writing = !!$('answer').value.trim();
  const ready = guideTurn?.ready && !preferencesChanged() && !writing && !thinking;
  const observed = ['build', 'test'].includes(latest(active).stage);
  $('observed-label').hidden = !ready || !observed;
  $('keep-guide').hidden = !ready;
  $('keep-guide').disabled = !ready || (observed && !$('observed').checked);
  $('keep-guide').textContent = latest(active).stage === steps.at(-1).id ? 'Confirm and share' : 'Confirm and continue';
  $('stop-guide').hidden = !thinking;
  $('send-guide').hidden = thinking;
  $('send-guide').textContent = writing ? 'Send reply' : guideTurn ? 'Ask again' : 'Ask the guide';
  $('send-guide').classList.toggle('primary', !ready);
  for (const id of ['answer', 'guide-style', 'guide-lens', 'reset-tweaks']) $(id).disabled = thinking;
}

function showGuide() {
  const state = stateOf(active);
  $('edit-words').open = false;
  $('journey').replaceChildren();
  const nextOpen = steps.find((step) => !state.done.has(step.id));
  for (const step of steps) {
    const node = el('li');
    const done = state.done.has(step.id);
    const label = (done ? '✓ ' : '') + step.name;
    if (step.id === state.stage) node.setAttribute('aria-current', 'step');
    if ((done || step === nextOpen) && step.id !== state.stage) {
      node.append(button(label, () => update('visit', {}, step.id), 'link'));
    } else node.textContent = label;
    $('journey').append(node);
  }
  $('your-words').replaceChildren();
  if (state.stage !== steps[0].id) {
    $('your-words').append(el('strong', 'Starting point'), el('p', state.intent || state.entries.get(steps[0].id)?.notes || titleOf(state)));
  }
  const entry = state.entries.get(state.stage);
  if (entry?.notes) $('your-words').append(el('strong', 'Your words'), el('p', entry.notes));
  if (entry?.result) $('your-words').append(el('strong', 'Saved result'), el('p', entry.result));
  const approved = state.confirmed.get(state.stage);
  if (approved)
    $('your-words').append(el('strong', 'Confirmed proposal'), el('p', approved));
  $('guide-reply').replaceChildren(el('p', entry?.notes
    ? 'I can review what you’ve shared and help you decide what to try next.'
    : 'Tell me what you know so far, or ask me to suggest a starting point.'));
  if (deviceUnavailable)
    $('guide-reply').textContent = 'The guide needs a compatible browser. You can edit your words and download this draft with Share.';
  $('guide-evidence').replaceChildren();
  $('guide-question').textContent = $('question').textContent;
  $('answer').value = read(answerKey()) || '';
  $('answer').placeholder = entry?.notes ? 'Add a detail or correction, if you like' : 'Reply in your own words';
  $('observed').checked = false;
  placePeek('work');
  updateButtons();
}

function displayTurn(reply, input) {
  const report = assessment(reply, { notes: input.notes });
  guideTurn = { reply, ready: report.ready, revision: latest(active).id, settings: guideSettings() };
  $('guide-reply').replaceChildren(el('p', reply.proposal));
  const checks = $('guide-evidence');
  checks.replaceChildren();
  if (input.notes) {
    checks.append(el('p', 'Open each check to see the words the guide used. Confirm only if the wording is accurate.', 'small'));
    stages.get(input.stage).checks.forEach((criterion, index) => {
      const quote = report.quotes[index];
      const line = el('details');
      line.append(el('summary', (quote ? '✓ ' : '○ ') + criterion));
      line.append(el('p', quote ? '“' + quote + '”' : 'Still looking for support in your words.'));
      checks.append(line);
    });
    if (reply.gap) checks.append(el('p', reply.gap, 'small'));
  }
  if (report.ready) checks.append(el('p', 'Suggested next step · ' + reply.action, 'small'));
  $('guide-question').textContent = reply.question;
  $('answer').placeholder = report.ready ? 'Add a correction or confirm below' : 'Reply in your own words';
  refreshPeek();
}

async function guideResponse(mode, input, messages, signal) {
  if (mode === 'browser') {
    const model = globalThis.LanguageModel;
    const availability = await browserAvailability();
    if (availability === 'unavailable')
      throw Error('This browser can’t run the AI guide. Use Share to download your handoff.');
    if (availability !== 'available') guideStatus('Preparing the browser model. The first download can take a few minutes.');
    const session = await model.create({
      initialPrompts: [messages[0]], signal,
      monitor(m) {
        m.addEventListener('downloadprogress', (event) => {
          if (!signal.aborted) guideStatus('Downloading browser AI · ' + Math.round(event.loaded * 100) + '%');
        });
      },
    });
    try {
      return await session.prompt(messages[1].content, {
        signal, responseConstraint: guideContract.schema, omitResponseConstraintInput: true,
      });
    } finally {
      session.destroy();
    }
  }
  const local = mode === 'ollama';
  const body = local
    ? { model: guideModel, messages, schema: guideContract.schema }
    : { input, digest: await guideContract.digest(messages) };
  if (mode === 'copilot') return pilotPost('/api/guide', body, signal);
  const response = await fetch(local ? '/guide' : '/api/guide', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal, cache: 'no-store', redirect: 'error',
  });
  if (response.status === 409) throw Error('The guide was updated. Reload to see the current prompt.');
  if (response.status === 429) throw Error('The guide is busy. Try again in a minute.');
  if (!response.ok) throw Error(local ? 'Check the selected local model in AI settings.' : 'The guide is unavailable. Please retry.');
  return response.json();
}

async function askGuide() {
  if (!guided || !active || guideRequest) return;
  if (guideMode === 'copilot' && !pilotAccount) {
    guideStatus('Sign in with GitHub at the top of the page to ask Copilot. Your draft stays here.');
    $('pilot-login').focus();
    return;
  }
  commitEdit();
  let input, messages;
  try {
    input = nextInput();
    messages = guideContract.build(input);
  } catch (error) {
    guideStatus(error.message);
    return;
  }
  if ($('answer').value.trim()) {
    $('notes').value = input.notes;
    dirty = true;
    commitEdit(input.lastQuestion ? { guideQuestion: input.lastQuestion } : {});
    write(answerKey(), '');
    $('answer').value = '';
  }
  const record = active;
  const revision = latest(record).id;
  const controller = new AbortController();
  guideRequest = controller;
  guideTurn = null;
  showGuide();
  $('guide-reply').replaceChildren();
  $('last-prompt').textContent = showPrompt(messages);
  $('last-peek').hidden = false;
  guideStatus('Reading your contribution…');
  const timeout = setTimeout(() => controller.abort(), guideMode === 'browser' ? 600000 : 90000);
  try {
    const raw = await guideResponse(guideMode, input, messages, controller.signal);
    if (guideRequest !== controller || active !== record || latest(active).id !== revision) return;
    if (controller.signal.aborted) throw Error('The guide timed out. Try again.');
    const reply = guideContract.check(raw, input.notes);
    displayTurn(reply, input);
    guideStatus();
  } catch (error) {
    if (guideRequest !== controller) return;
    const known = /^(This browser|The guide|Check the selected|Sign in|Copilot|GitHub)/.test(error.message);
    guideStatus((known ? error.message : 'I couldn’t get a usable reply. Try again.') +
      ' Your words are saved here. No step was confirmed.');
  } finally {
    clearTimeout(timeout);
    if (guideRequest === controller) {
      guideRequest = null;
      updateButtons();
    }
  }
}

// Confirmation is the only guided path to completion. The model never supplies an
// event, stage transition, destination or authorization.
function acceptGuideTurn(record, turn, observed) {
  const state = stateOf(record);
  const id = state.stage;
  if (!turn?.ready || turn.revision !== latest(record).id ||
      (['build', 'test'].includes(id) && !observed)) return false;
  const entry = state.entries.get(id);
  const reply = guideContract.check(turn.reply, entry?.notes || '');
  const { quote1, quote2, gap, action, proposal } = reply;
  const review = { quote1, quote2, gap, action, proposal };
  if (!assessment(review, { notes: entry?.notes }).ready) return false;
  // Replacing a previously confirmed proposal also reopens dependent steps.
  if (state.done.has(id) && (!state.confirmed.has(id) || canonical(state.reviews.get(id)) !== canonical(review)))
    checkpoint(record, id, {}, 'reopen');
  if (id === steps.at(-1).id && !state.next) checkpoint(record, id, { next: action });
  checkpoint(record, id, {}, 'review', { review });
  checkpoint(record, id, {}, 'complete', { guide: { ...turn.settings, observed } });
  const next = steps[steps.findIndex((s) => s.id === id) + 1];
  if (next) checkpoint(record, next.id, {}, 'visit');
  return true;
}

function confirmGuide() {
  if (!guided || !active || guideRequest || dirty || !guideTurn || preferencesChanged() || $('answer').value.trim()) return;
  const disk = read(storagePrefix + active.id);
  if (!temporary && disk && compareHistory(active, JSON.parse(disk)) !== 'same') {
    guideStatus('This draft changed in another tab. Reopen it and check the latest wording.');
    return;
  }
  const final = latest(active).stage === steps.at(-1).id;
  if (!acceptGuideTurn(active, guideTurn, $('observed').checked)) return;
  saveRecord(active);
  renderWork();
  if (final) share();
  else {
    $('guide').scrollIntoView({ block: 'start' });
    if ($('peek').open) {
      guideStatus('The next prompt is ready to review. Choose Ask the guide when you’re ready.');
    } else if (!$('answer').value.trim()) askGuide();
  }
}
