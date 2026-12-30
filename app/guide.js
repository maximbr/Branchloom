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
  for (const id of ['start-seed', 'start-branch']) $(id).classList.remove('guide-action');
  const message = 'This browser can save a draft, but it can’t run the AI guide.';
  $('device-note').hidden = false;
  $('device-note').textContent = message;
  $('guide-privacy').textContent = message + ' Use Share to download your handoff and open it in a supported browser or the local app. ';
  if (offlineWorkspace) $('guide-privacy').append('You can change AI settings below.');
  else $('guide-privacy').append(link('Download Branchloom', downloadUrl));
  $('start-seed').textContent = $('start-branch').textContent = 'Save draft for later';
}

function providerSettings() {
  const provider = guideProviders[guideMode];
  const setting = id => $(id).selectedOptions[0].textContent;
  const model = provider.model || guideModel || 'No model selected';
  const operation = guideRequest ? 'Waiting for a reply' : deviceUnavailable ? 'Unavailable' : 'Idle';
  return [operation, 'Model: ' + model, setting('guide-style'), setting('guide-lens')].join(' · ');
}

function providerDisclosure(node, provider, text = provider.disclosure) {
  node.textContent = text;
  if (provider.help) node.append(' ', $(provider.help).querySelector('a').cloneNode(true));
  if (provider.status) {
    const status = link('Provider status ↗', provider.status);
    status.target = '_blank';
    status.rel = 'noopener noreferrer';
    node.append(' · ', status);
  }
}

function providerBadge(provider, context = 'Guide', preview) {
  const badge = el('button', provider.badge || provider.name, 'provider-badge');
  badge.type = 'button';
  badge.setAttribute('aria-haspopup', 'dialog');
  badge.title = provider.name + ' · Settings and activity';
  badge.setAttribute('aria-label', badge.title);
  if (provider.mark) {
    badge.classList.add('provider-mark');
    badge.replaceChildren($('guide-provider').querySelector('svg').cloneNode(true));
  }
  badge.onclick = () => {
    if (provider === guideProviders.copilot && pilotEnabled && pilotAccount)
      return focusDesk.historyPanel(context, preview);
    const body = modal(provider.name);
    const privacy = $('guide-privacy').cloneNode(true);
    privacy.removeAttribute('id');
    body.append(el('p', providerSettings()), el('p', 'The Guide suggests wording. You decide what to publish.'), privacy);
  };
  return badge;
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
  $('start-seed').textContent = $('start-branch').textContent = 'Ask the guide';
  for (const id of ['start-seed', 'start-branch']) $(id).classList.add('guide-action');
  $('setup-info').textContent = 'Saved on this device. You decide when to share or make changes on GitHub.';
  $('hint-help').append($('step-help'));
  $('guide-tools').append($('work-tools'));
  $('thread-bar').append($('handoff'));
  $('draft-actions').append($('work-map'), $('vary'));
  $('guide-details').append($('project-info'), $('lineage'));
  $('guide-notes').append($('work-status'));
  initGuideBranches();
  const provider = guideProviders[guideMode];
  providerDisclosure($('guide-privacy'), provider);
  $('provider-label').textContent = provider.badge || provider.name;
  $('guide-provider').setAttribute('aria-label', provider.name + ' · Settings and activity');
  $('peek').ontoggle = () => { if (active) updateButtons(); };
  const mark = $('guide-provider').querySelector('svg');
  $('guide-provider').title = provider.name + ' · Settings and activity';
  if (provider.mark) {
    mark.querySelector('use').setAttribute('href', '#' + provider.mark);
    $('guide-provider').classList.add('provider-mark');
    $('provider-label').className = 'sr';
  }
  else mark.remove();
  for (const id of ['start-seed', 'start-branch', 'ask-again']) $(id).after(providerBadge(provider));
  if (guideMode === 'browser') checkDevice();
  $('guide-details').append($('details'), $('summary').parentElement);
  $('edit-words').append($('notes'));
  $('edit-words').append($('title').previousElementSibling, $('title'));
  $('title').className = '';
  $('title').previousElementSibling.className = 'small';
  $('title').previousElementSibling.textContent = 'Working title';
  $('guide-form').onsubmit = (event) => {
    event.preventDefault();
    if (!$('send-guide').disabled) askGuide();
  };
  $('ask-again').onclick = askGuide;
  $('stop-guide').onclick = () => {
    resetGuide();
    showGuide();
    guideStatus('Stopped. Your words are in the draft.' +
      (guideMode === 'copilot' ? ' A request already sent may still count toward your allowance.' : ''));
    $('send-guide').focus({ preventScroll: true });
  };
  $('keep-guide').onclick = confirmGuide;
  $('stage-publish').onclick = () => {
    if (guideRequest || dirty || $('answer').value.trim() || !confirmedStage(active)) return;
    const published = read('branchloom:published-stage:' + active.id) === latest(active).id;
    if (published && pilotEnabled) location.hash = '#returns/' + active.id;
    else if (isIdea(active)) choosePath(active, true);
    else if (guideCanShare()) reviewProject(active);
  };
  $('answer').oninput = () => {
    write(answerKey(), $('answer').value);
    updateButtons();
    refreshPeek();
  };
  $('observed').onchange = $('checked-wording').onchange = updateButtons;
  $('jump-latest').onclick = () => {
    expandConversation(false);
    focusLatest(true);
  };
  $('see-earlier').onclick = () => {
    showGuideBranch();
    expandConversation($('see-earlier').getAttribute('aria-expanded') !== 'true');
  };
  for (const id of ['begin', 'contribute']) $(id).addEventListener('input', refreshPeek);
  for (const id of ['guide-style', 'guide-lens']) $(id).onchange = tweakGuide;
  $('reset-tweaks').onclick = () => {
    $('guide-style').value = 'plain';
    $('guide-lens').value = 'people';
    tweakGuide();
  };
}

// These views share the live form. Reading a hint or opening a tool must not
// rebuild a turn, discard an unsent reply or start a request.
const guideBranches = { hints: 'guide-hints', explore: 'guide-explore', draft: 'guide-notes' };

function disclosure(control, panel, open) {
  $(control).setAttribute('aria-expanded', String(open));
  $(panel).hidden = !open;
}

function showGuideBranch(name) {
  for (const [key, id] of Object.entries(guideBranches))
    disclosure('thread-' + key, id, key === name);
  $('guide-panel').hidden = !name;
  if (!name) return;
  const button = $('thread-' + name);
  $('guide-panel-title').textContent = button.textContent.trim();
  $('guide-panel').scrollIntoView({ block: 'nearest' });
}

function resumeGuide() {
  showGuideBranch();
  (guideRequest ? $('stop-guide') : $('answer')).focus({ preventScroll: true });
  $('guide-card').scrollIntoView({ block: 'nearest' });
}

function initGuideBranches() {
  for (const [key, id] of Object.entries(guideBranches)) {
    $('thread-' + key).onclick = () => {
      if (!$(id).hidden) return resumeGuide();
      showGuideBranch(key);
    };
  }
  $('resume-guide').onclick = resumeGuide;
  $('guide-branches').onkeydown = $('guide-panel').onkeydown = event => {
    if (event.key === 'Escape' && !$('guide-panel').hidden && !event.defaultPrevented) resumeGuide();
  };
  for (const [control, panel] of [['thread-progress', 'journey'], ['guide-provider', 'provider-details']]) {
    $(control).onclick = () => {
      if (control === 'guide-provider') {
        const settings = $('provider-settings');
        settings.textContent = providerSettings();
        if (guideMode === 'copilot') {
          $('provider-details').querySelector('.gh-prompt')?.remove();
          settings.after(guideRequestDetails());
        }
      }
      disclosure(control, panel, $(panel).hidden);
    };
    $(control).onkeydown = $(panel).onkeydown = event => {
      if (event.key !== 'Escape' || $(panel).hidden) return;
      disclosure(control, panel, false);
      $(control).focus();
    };
  }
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
function guideInput(record, settings, answer = '', previousQuestion = '', previousSuggestion = '', repository) {
  const state = stateOf(record);
  const data = agentRecord(record);
  const { current, parents, flow, context: inherited, ...facts } = data;
  const notes = [current.notes, answer.trim()].filter(Boolean).join('\n\n');
  const background = {
    ...facts,
    repository: seedRepository(record, repository),
    originalGoal: state.intent || state.entries.get('imagine')?.notes?.split('\n\n')[0] || '',
    projectBackground: {
      notes: inherited,
      origins: parents.map(({ title, intent, credit }) => ({ title, intent, credit })),
    },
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

function suggestionKey() {
  return 'branchloom:suggestion:' + active.id + ':' + latest(active).stage;
}

function placePeek(page) {
  $(page + '-peek').append($('peek-panel'));
  $('peek-panel').append($('peek'));
  if (page === 'seed') {
    const options = $('idea-options').hidden ? $('seed-options') : $('idea-options');
    $('seed-action').after(options);
    options.after($('peek'));
  }
  if (page === 'branch') $('branch-action').after($('peek'));
  if (page === 'work') $('provider-details').append($('guide-privacy'));
  else $('peek-panel').prepend($('guide-privacy'));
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
  // An interrupted reply is already in the notes. Retry against its original
  // question without appending the contributor’s words a second time.
  const saved = latest(active);
  const answer = $('answer').value;
  const question = guideTurn?.reply.question || (answer.trim() ? $('guide-question').textContent : saved.guideQuestion);
  const suggestion = guideTurn?.reply.proposal ?? (!answer.trim() ? saved.guideSuggestion : undefined);
  return guideInput(active, guideSettings(), answer, question, suggestion,
    read('branchloom:published:' + active.id));
}

function guideRequestDetails(preview) {
  const details = el('details', undefined, 'gh-prompt');
  const payload = el('pre', preview ? JSON.stringify(preview, null, 2) : $('next-prompt').textContent);
  details.append(el('summary', 'What goes to GitHub AI'),
    el('p', 'Uses your AI allowance as @' + pilotAccount.login + '. No repository changes.'), payload);
  return details;
}

function refreshPeek() {
  if (!active && $('seed').hidden && !selection) return;
  try {
    $('next-prompt').textContent = showPrompt(guideContract.build(nextInput()));
  } catch (error) {
    $('next-prompt').textContent = error.message;
  }
  const preview = $('provider-details').querySelector('.gh-prompt pre');
  if (preview) preview.textContent = $('next-prompt').textContent;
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
}

function showPending(pending) {
  $('guide-dots').hidden = $('stop-guide').hidden = !pending;
  $('guide-form').hidden = $('guide-response').hidden = pending;
  $('guide-response').setAttribute('aria-busy', String(pending));
  $('resume-guide').textContent = pending ? 'Back to guide ↑' : 'Back to reply ↑';
  for (const id of ['answer', 'guide-style', 'guide-lens', 'reset-tweaks']) $(id).disabled = pending;
}

function resetGuide() {
  if (!guided) return;
  guideRequest?.abort();
  guideRequest = guideTurn = null;
  showPending(false);
  $('observed').checked = false;
  $('last-peek').hidden = true;
  $('last-prompt').textContent = '';
  guideStatus();
}

function invalidateGuide() {
  resetGuide();
  $('working-title').textContent = $('title').value;
  $('working-title').hidden = !$('title').value;
  guideContext();
  $('guide-question').textContent = $('question').textContent;
  $('hint-line').textContent = stagePurpose[latest(active).stage].split(/(?<=\.) /)[0];
  $('guide-evidence').replaceChildren();
  $('guide-checks').hidden = $('guide-coverage').hidden = true;
  $('checked-wording').checked = false;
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
  $('keep-guide').disabled = !ready || (observed && !$('observed').checked) ||
    (guideTurn?.differences.length > 0 && !$('checked-wording').checked);
  const stage = latest(active).stage;
  const next = steps[steps.findIndex(step => step.id === stage) + 1];
  const feedback = isFeedback(active) && stage === 'imagine';
  $('keep-guide').textContent = feedback ? 'Confirm and review commit' :
    'Confirm ' + stages.get(stage).name + (next ? ' → ' + next.name : ' and review');
  githubActions.beside($('keep-guide'), ready && feedback ? 'review' : null,
    { record: active, feedback: true, confirming: true });
  $('confirm-tip').hidden = !ready;
  $('confirm-tip').textContent = feedback ? 'Review sends all revisions to the publisher. You choose when to publish.' :
    'Saved here until you publish.';
  const completed = !thinking && !writing && !dirty && !guideTurn && confirmedStage(active);
  $('stage-record').hidden = !completed;
  if (completed) {
    const saved = pilotEnabled && read('branchloom:published-stage:' + active.id) === latest(active).id;
    const restricted = active.flow?.visibility && active.flow.visibility !== 'public';
    $('stage-saved').textContent = '✓ ' + stages.get(completed).name + (saved ?
      (restricted ? ' saved on GitHub' : ' published') : ' confirmed');
    if (saved) {
      githubActions.beside($('stage-publish'), 'result', {
        target: read('branchloom:published:' + active.id), branch: branchName(active), visibility: active.flow?.visibility,
      });
    } else githubActions.beside($('stage-publish'), isFeedback(active) ? 'review' : null, { record: active, feedback: true });
    $('stage-publish').textContent = saved ? 'Open My work' : isIdea(active) ?
      'Choose where to publish' : restricted ? 'Review private save' : 'Review & publish';
  }
  showPending(thinking);
  $('send-label').textContent = writing || guideTurn ? 'Send reply' : 'Ask the guide';
  $('send-guide').disabled = thinking || (!!guideTurn && !writing);
  $('ask-again').hidden = !guideTurn || thinking || writing;
}

function focusLatest(focus = false) {
  if (focus) $('guide-focus').focus({ preventScroll: true });
  $('guide-focus').scrollIntoView({ block: 'start' });
}

// Only restore a pending question for this account, draft, revision and settings.
// As with a new reply, verify quotes again and require fresh human confirmation.
function restoreSuggestion(state) {
  try {
    const cached = JSON.parse(read(suggestionKey()));
    if (!cached || cached.revision !== latest(active).id || cached.provider !== guideMode || cached.model !== guideModel ||
        canonical(cached.settings) !== canonical(guideSettings())) return;
    const notes = state.entries.get(state.stage)?.notes || '';
    displayTurn(guideContract.check(cached.reply, notes), { notes, stage: state.stage });
  } catch {
    write(suggestionKey(), '');
  }
}

function expandConversation(open) {
  $('see-earlier').setAttribute('aria-expanded', String(open));
  $('see-earlier').textContent = open ? 'Hide earlier answers' : 'Earlier answers';
  $('guide-history').querySelector('.trail-heading').hidden = !open;
  for (const node of $('captured').children) node.hidden = !open && !node.classList.contains('current-turn');
}

// Only a guide-confirmed title can be refined automatically. A contributor's
// own title stays in place until they clear it in My draft.
function workingTitle(record, state, reply) {
  if (!reply?.title) return state.title || '';
  const last = record.events.findLast(event => Object.hasOwn(event.changes, 'title'));
  return state.title?.trim() && !last?.guide ? state.title : reply.title;
}

function renderConversation(state, reply) {
  const working = workingTitle(active, state, reply);
  $('working-title').textContent = working;
  $('working-title').hidden = !working;
  const turns = capturedTurns(active, state);
  const last = turns.at(-1);
  const current = last?.stage === state.stage && !last.label ? last : null;
  const nodes = new Map();
  function reveal(turn, phrase) {
    const item = nodes.get(turn);
    showGuideBranch();
    if (!$('see-earlier').hidden) expandConversation(true);
    for (const mark of $('captured').querySelectorAll('mark')) mark.replaceWith(mark.textContent);
    const body = item.querySelector('.captured-text');
    const more = body.closest('details');
    if (more) more.open = true;
    const index = phrase ? turn.text.indexOf(phrase) : -1;
    if (index >= 0) body.replaceChildren(turn.text.slice(0, index), el('mark', phrase),
      turn.text.slice(index + phrase.length));
    item.focus({ preventScroll: true });
    (body.querySelector('mark') || item).scrollIntoView({ block: 'center' });
  }
  // Keep a reader's open details, keyboard focus and scroll position while the
  // model responds. Its answer does not change any captured turns.
  for (const [index, turn] of turns.entries()) {
    if (reply) {
      nodes.set(turn, $('captured').children[index]);
      continue;
    }
    const item = el('article', undefined, 'captured-turn');
    item.tabIndex = -1;
    if (turn === current) item.classList.add('current-turn');
    if (turn.question || turn.suggestion) {
      const guide = el('div', undefined, 'previous-guide');
      guide.append(el('small', 'Loom Guide'));
      if (turn.suggestion) {
        const detail = el('details');
        const suggestion = el('p', turn.suggestion);
        suggestion.dir = 'auto';
        detail.append(el('summary', 'View suggestion'), suggestion);
        guide.append(detail);
      }
      if (turn.question) {
        const question = el('p', turn.question, 'answered-question');
        question.dir = 'auto';
        guide.append(question);
      }
      item.append(guide);
    }
    const bubble = el('div', undefined, turn.label ? 'saved-turn' : 'user-turn');
    bubble.append(el('small', (turn.label || 'You') + (turn === current ? '' : ' · ' + stages.get(turn.stage).name)));
    const words = el('p', turn.text, 'captured-text');
    words.dir = 'auto';
    if (turn.text.length > 240 || turn.text.split('\n').length > 5) {
      const detail = el('details');
      const heading = el('summary', 'Full message');
      const excerpt = el('span', turn.text.slice(0, 140).trimEnd() + '… ', 'short-turn');
      excerpt.dir = 'auto';
      heading.prepend(excerpt);
      detail.append(heading, words);
      bubble.append(detail);
    } else bubble.append(words);
    item.append(bubble);
    nodes.set(turn, item);
  }
  if (!reply) {
    $('captured').replaceChildren(...nodes.values());
    $('guide-history').hidden = !turns.length;
    $('see-earlier').hidden = turns.length <= (current ? 1 : 0);
    expandConversation(false);
  }
  const title = working || titleOf(state);
  // A short opening sentence already appears verbatim in its own bubble.
  $('intent-strip').hidden = !!current && turns.length === 1 && !state.title && !state.intent &&
    current.text.replace(/[.!?]$/, '') === title;
  $('intent-title').textContent = title;
  const fragments = intentFragments(turns, reply, state.stage, title);
  $('intent-phrases').replaceChildren(...fragments.map(({ text, row }) => {
    const node = button(text, () => reveal(row, text), 'intent-phrase');
    node.type = 'button';
    node.title = 'Show this phrase in your answer';
    return node;
  }));
  return last;
}

// A conversational recap is disposable. Keep the full proposal in view whenever
// the person can confirm it, even for a cached reply without a separate recap.
function guideContext(text = '', proposal = '', ready = false) {
  $('guide-reply').textContent = text;
  $('guide-wording').replaceChildren();
  $('guide-draft').open = false;
  $('guide-draft').hidden = ready || !proposal || proposal === text;
  $('guide-draft-text').textContent = $('guide-draft').hidden ? '' : proposal;
  if (ready) {
    const wording = el('p', proposal);
    wording.dir = 'auto';
    $('guide-wording').append(el('strong', 'Proposed wording'), wording);
  }
}

function showGuide() {
  const state = stateOf(active);
  showGuideBranch();
  disclosure('thread-progress', 'journey', false);
  disclosure('guide-provider', 'provider-details', false);
  $('edit-words').open = false;
  $('guide-details').open = false;
  $('journey').replaceChildren();
  $('thread-knots').replaceChildren();
  for (const step of steps) {
    const node = el('li');
    const done = state.done.has(step.id);
    const knot = el('i', undefined, step.id === state.stage ? 'here' : done ? 'done' : '');
    $('thread-knots').append(knot);
    const label = (done ? '✓ ' : '') + step.name;
    if (step.id === state.stage) node.setAttribute('aria-current', 'step');
    if (step.id !== state.stage) {
      node.append(button(label, () => {
        update('visit', {}, step.id);
        focusLatest(true);
      }, 'link'));
    } else node.textContent = label;
    $('journey').append(node);
  }
  $('your-words').replaceChildren();
  if (state.stage !== steps[0].id) {
    $('your-words').append(el('strong', 'Starting point'), el('p', state.intent || state.entries.get(steps[0].id)?.notes || titleOf(state)));
  }
  const entry = state.entries.get(state.stage);
  if (entry?.result) $('your-words').append(el('strong', 'Saved result'), el('p', entry.result));
  const approved = state.confirmed.get(state.stage);
  if (approved)
    $('your-words').append(el('strong', 'Confirmed proposal'), el('p', approved));
  const opening = entry?.notes
    ? 'Your notes are here. Add a detail or ask me to read them with you.'
    : stagePurpose[state.stage].split(/(?<=\.) /)[0];
  guideContext(guideRequest ? '' : deviceUnavailable
    ? 'The guide needs a compatible browser. You can edit your words and download this draft with Share.'
    : opening);
  $('guide-evidence').replaceChildren();
  $('guide-checks').hidden = $('guide-coverage').hidden = true;
  $('checked-wording').checked = false;
  $('guide-question').textContent = guideRequest ? '' : $('question').textContent;
  $('answer').value = read(answerKey()) || '';
  $('answer').placeholder = entry?.notes ? 'Add a detail or correction, if you like' : 'Reply in your own words';
  $('observed').checked = false;
  $('guide-stage').textContent = stages.get(state.stage).name;
  $('hint-line').textContent = stagePurpose[state.stage].split(/(?<=\.) /)[0];
  renderConversation(state);
  if (!guideRequest && !guideTurn) restoreSuggestion(state);
  placePeek('work');
  updateButtons();
}

function displayTurn(reply, input) {
  const report = assessment(reply, { notes: input.notes });
  const state = stateOf(active);
  const differences = report.ready ? wordingToCheck(state, reply.proposal) : [];
  guideTurn = { reply, ready: report.ready, revision: latest(active).id, settings: guideSettings(), differences };
  const last = renderConversation(state, reply);
  $('guide-checks').hidden = !input.notes;
  $('guide-checks').open = false;
  $('guide-coverage').hidden = !differences.length || !report.ready;
  $('guide-coverage').open = false;
  $('checked-wording').checked = false;
  $('coverage-summary').textContent = differences.length === 1
    ? 'Review 1 detail before confirming' : 'Review ' + differences.length + ' details before confirming';
  $('coverage-list').replaceChildren(...differences.map(({ text, terms, added }) => {
    const item = el('li');
    const highlight = new Set(terms);
    if (added) item.append(el('strong', 'New in the proposal · '));
    for (const part of text.split(/([\p{L}\p{N}]+(?:['’.\-][\p{L}\p{N}]+)*)/gu))
      item.append(highlight.has(part.toLowerCase()) ? el('mark', part) : part);
    return item;
  }));
  let recap = reply.recap || '';
  if (report.ready && recap === reply.proposal) recap = '';
  if (!report.ready && !recap) {
    recap = reply.proposal.length <= 200 ? reply.proposal :
      'I’ve drafted some wording. One detail is still open.';
  }
  // A short proposal already visible word for word can stay in its own bubble.
  const same = report.ready && !last?.label && last?.stage === state.stage &&
    last.text === reply.proposal && last.text.length <= 240 && last.text.split('\n').length <= 5;
  if (same) guideContext(recap || 'I’ll keep your wording.');
  else guideContext(recap, reply.proposal, report.ready);
  if (reply.action && reply.action.length <= 160) $('hint-line').textContent = reply.action;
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
  $('answer').placeholder = report.ready ? 'Suggest a change or confirm below' : 'Write your reply…';
  refreshPeek();
}

async function guideResponse(mode, input, messages, signal) {
  if (mode === 'browser') {
    const model = globalThis.LanguageModel;
    const availability = await browserAvailability();
    signal?.throwIfAborted();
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
  signal?.throwIfAborted();
  if (mode === 'copilot') {
    if (typeof focusDesk !== 'undefined') focusDesk.track();
    try { return await pilotPost('/api/guide', body, signal); }
    finally { if (typeof focusDesk !== 'undefined') focusDesk.refresh(); }
  }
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
    guideStatus('Sign in with GitHub to ask the guide. Your draft stays here.');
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
    const previous = guideTurn?.reply;
    commitEdit({ guideQuestion: input.lastQuestion,
      ...(previous ? { guideSuggestion: previous.proposal } : {}),
      ...(previous?.phrases ? { guidePhrases: previous.phrases } : {}) });
    write(answerKey(), '');
    $('answer').value = '';
  }
  const record = active;
  const revision = latest(record).id;
  const controller = new AbortController();
  guideRequest = controller;
  guideTurn = null;
  write(suggestionKey(), '');
  showGuide();
  focusLatest();
  $('last-prompt').textContent = showPrompt(messages);
  $('last-peek').hidden = false;
  guideStatus(input.lastQuestion ? 'Thinking about your reply' : input.notes ? 'Thinking it through' : 'Preparing the next question');
  $('stop-guide').focus({ preventScroll: true });
  const timeout = setTimeout(() => controller.abort(), guideMode === 'browser' ? 600000 : 90000);
  try {
    const raw = await guideResponse(guideMode, input, messages, controller.signal);
    if (guideRequest !== controller || active !== record || latest(active).id !== revision) return;
    if (controller.signal.aborted) throw Error('The guide timed out. Try again.');
    const reply = guideContract.check(raw, input.notes);
    displayTurn(reply, input);
    write(suggestionKey(), JSON.stringify({
      revision, settings: guideTurn.settings, reply, provider: guideMode, model: guideModel,
    }));
    guideStatus();
  } catch (error) {
    if (guideRequest !== controller) return;
    const known = /^(This browser|The guide|Check the selected|Sign in|GitHub)/.test(error.message);
    const problem = controller.signal.aborted ? 'The guide timed out. Try again.' :
      known ? error.message : 'I couldn’t get a usable reply. Try again.';
    $('guide-question').textContent = $('question').textContent;
    guideStatus(problem + ' Your words are in the draft. No step was confirmed.');
  } finally {
    clearTimeout(timeout);
    if (guideRequest === controller) {
      const returnFocus = document.activeElement === $('stop-guide');
      guideRequest = null;
      updateButtons();
      if (returnFocus) $('guide-response').focus({ preventScroll: true });
    }
  }
}

// Confirmation is the only guided path to completion. The model never supplies an
// event, stage transition, destination or authorization.
function acceptGuideTurn(record, turn, observed, checkedWording = false) {
  const state = stateOf(record);
  const id = state.stage;
  if (!turn?.ready || turn.revision !== latest(record).id ||
      (['build', 'test'].includes(id) && !observed)) return false;
  const entry = state.entries.get(id);
  const reply = guideContract.check(turn.reply, entry?.notes || '');
  const { quote1, quote2, gap, action, proposal } = reply;
  if (!checkedWording && wordingToCheck(state, proposal).length) return false;
  const review = { quote1, quote2, gap, action, proposal };
  if (reply.phrases) review.phrases = reply.phrases;
  if (!assessment(review, { notes: entry?.notes }).ready) return false;
  // Replacing a previously confirmed proposal also reopens dependent steps.
  if (state.done.has(id) && (!state.confirmed.has(id) || canonical(state.reviews.get(id)) !== canonical(review)))
    checkpoint(record, id, {}, 'reopen');
  if (id === steps.at(-1).id && !state.next) checkpoint(record, id, { next: action });
  checkpoint(record, id, {}, 'review', { review });
  const changes = { title: workingTitle(record, state, reply) };
  const metadata = { guide: { ...turn.settings, observed } };
  // Reconfirming the same evidence can still refine its working title.
  if (!checkpoint(record, id, changes, 'complete', metadata) && state.done.has(id))
    checkpoint(record, id, changes, 'edit', metadata);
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
  const feedback = isFeedback(active) && latest(active).stage === 'imagine';
  const key = suggestionKey();
  if (!acceptGuideTurn(active, guideTurn, $('observed').checked, $('checked-wording').checked)) return;
  write(key, '');
  saveRecord(active);
  renderWork();
  if (feedback && guideCanShare()) reviewProject(active);
  else if (final) share();
  else {
    // Show the next question locally. Publishing this exact checkpoint remains
    // available before the next answer changes the record.
    focusLatest(true);
    if ($('peek').open) showGuideBranch('hints');
  }
}
