'use strict';
let mode;
let pendingTask;

function clearAgent() {
  taskVersion++;
  if (pendingTask) post('/cancel', pendingTask).catch(() => {});
  pendingTask = null;
  $('waiting').hidden = true;
  $('assistant').hidden = true;
  $('reply').value = '';
  $('assistant').querySelector('.copy-status')?.remove();
  $('feedback').textContent = '';
  $('task').textContent = '';
  for (const name of ['draft', 'review']) $(name).setAttribute('aria-pressed', 'false');
}
function prepare(name) {
  commitEdit();
  clearAgent();
  mode = name;
  $('assistant').hidden = false;
  $(name).setAttribute('aria-pressed', 'true');
  $('instructions').textContent =
    mode === 'review'
      ? 'Paste the prompt into your AI chat. Bring back its JSON review.'
      : 'Copy the prompt to your AI chat, then paste the useful parts here.';
  $('prompt').value = promptFor(active, mode);
  $('apply').textContent = mode === 'review' ? 'Check review' : 'Append draft';
}
function applyReply() {
  const raw = $('reply').value.trim();
  if (!raw) return;
  if (mode === 'draft') {
    const result = [$('result').value, raw].filter(Boolean).join('\n\n');
    if ($('result').value.trim().endsWith(raw)) {
      $('feedback').textContent = 'Already in the result.';
      return;
    }
    checkpoint(active, latest(active).stage, { result }, 'draft');
    saveRecord(active);
    renderWork();
    $('feedback').textContent = 'Draft added. Check it before sharing.';
    return;
  }
  try {
    const input = JSON.parse(raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
    const { quote1, quote2, gap, action } = input;
    const review = { quote1, quote2, gap, action };
    assessment(review, stateOf(active).entries.get(latest(active).stage));
    update('review', { review });
  } catch {
    $('feedback').textContent =
      'Paste a JSON review with quote1, quote2, gap and action. Your notes are safe.';
  }
}
async function post(path, data) {
  if (pilotEnabled && path.startsWith('/github/')) return pilotPost(path, data);
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  const value = await response.json();
  if (!response.ok) throw Error(value.error || 'Check the local server.');
  return value;
}
function receive(reply) {
  if (reply.pending) {
    $('feedback').textContent = 'Waiting for a reply.';
    return;
  }
  if (pendingTask) post('/cancel', pendingTask).catch(() => {});
  pendingTask = null;
  $('waiting').hidden = true;
  $('task').textContent = '';
  $('feedback').textContent = '';
  if (mode === 'draft') $('reply').value = reply.text;
  else {
    $('reply').value = JSON.stringify({
      quote1: reply.checks[0].quote,
      quote2: reply.checks[1].quote,
      gap: reply.gap,
      action: reply.action,
    });
    applyReply();
  }
}
async function requestAgent() {
  prepare(mode);
  const version = taskVersion;
  const provider = $('provider').value;
  const data = { mode, model: $('model').value, prompt: $('prompt').value, record: agentRecord(active) };
  try {
    if (provider === 'local' && !data.model) throw Error('Find and select a local model first.');
    $('task').textContent = 'Preparing…';
    const reply = await post(provider === 'local' ? '/' + mode : '/prepare', data);
    if (version !== taskVersion) {
      if (reply.token) post('/cancel', reply).catch(() => {});
      return;
    }
    if (provider === 'local') {
      receive(reply);
      return;
    }
    pendingTask = reply;
    $('task').textContent =
      'In ' +
      provider +
      ', ask:\nUse read_stage with token ' +
      reply.token +
      ' and return the ' +
      mode +
      ' using return_' +
      mode +
      '.\nThen choose Get reply. Expires in 15 minutes.';
    $('waiting').hidden = false;
  } catch (error) {
    if (version === taskVersion) $('task').textContent = error.message;
  }
}
$('draft').onclick = () => prepare('draft');
$('review').onclick = () => prepare('review');
$('copy').onclick = () => copyText($('prompt').value, $('assistant'));
$('apply').onclick = applyReply;
$('request').onclick = requestAgent;
$('cancel').onclick = clearAgent;
$('collect').onclick = async () => {
  const task = pendingTask;
  try {
    const reply = await post('/collect', task);
    if (pendingTask === task) receive(reply);
  } catch (error) {
    if (pendingTask === task) $('feedback').textContent = error.message;
  }
};
$('refresh').onclick = async () => {
  const select = $('model');
  select.replaceChildren();
  try {
    const reply = await post('/models', {});
    for (const name of reply.models) select.add(new Option(name, name));
    if (!reply.models.length) $('task').textContent = 'Install a local Ollama model first.';
  } catch (error) {
    $('task').textContent = error.message;
  }
};
$('agent-provider').onclick = () => {
  const local = $('provider').value === 'local';
  const body = modal($('agent-provider').textContent);
  body.append(el('p', local ? 'Model · ' + ($('model').value || 'No model selected') :
    'Your connected agent chooses the model. Preparing a handoff does not start a model call.'),
    el('p', 'Operation · ' + mode + (local ? ' on this computer using your prompt and project context.' : ' via the local bridge.')));
  if (local) {
    const status = link('Local Ollama status ↗', 'http://127.0.0.1:11434/');
    status.target = '_blank';
    status.rel = 'noopener noreferrer';
    body.append(status);
  }
};
$('provider').onchange = () => {
  $('agent-provider').textContent = $('provider').selectedOptions[0].textContent;
  prepare(mode);
  $('models').hidden = $('provider').value !== 'local';
};
$('model').onchange = () => prepare(mode);
$('bridge').hidden = location.origin !== 'http://127.0.0.1:8765';
