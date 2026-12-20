'use strict';

// An edit stores the complete notes for one stage. Show the new part of an
// appended reply once. A rewrite supersedes the old turns in this view only.
function capturedTurns(record, state = stateOf(record)) {
  const notes = new Map(), turns = new Map();
  const events = record.events;
  for (const [order, event] of events.entries()) {
    const { stage, changes } = event;
    if (changes.notes === undefined) continue;
    const prior = notes.get(stage);
    const append = prior && changes.notes.startsWith(prior + '\n\n');
    if (!append) turns.set(stage, []);
    notes.set(stage, changes.notes);
    const text = (append ? changes.notes.slice(prior.length) : changes.notes).trim();
    if (text) turns.get(stage).push({ stage, order, text, question: event.guideQuestion,
      suggestion: event.guideSuggestion, phrases: event.guidePhrases });
  }
  const rows = [...turns.values()].flat();
  for (const [stage, entry] of state.entries) {
    if (entry.result) rows.push({ stage, text: entry.result, label: 'Saved result',
      order: events.findLastIndex(e => e.stage === stage && e.changes.result !== undefined) + 0.1 });
    if (state.confirmed.has(stage)) rows.push({ stage, label: 'Confirmed proposal',
      text: state.confirmed.get(stage), phrases: state.reviews.get(stage)?.phrases,
      order: events.findLastIndex(e => e.stage === stage && e.kind === 'complete') });
  }
  return rows.sort((a, b) => a.order - b.order);
}

// A local fallback also works with older handoffs and providers without phrases.
// Every link targets the contributor's exact wording, never a guide suggestion.
function intentFragments(turns, reply, stage, title) {
  const answers = turns.filter(row => !row.label);
  const fragments = [];
  function add(row, phrase) {
    if (!row || fragments.length >= 4) return;
    let text = phrase.trim();
    // Keep a short answer and its condition together, even when a provider
    // suggests a narrower quote like "Hide shifts" or "already full".
    const answer = row.text.replace(/[.!?]$/, '');
    if (row !== answers[0] && answer.length <= 48 && !/[.!?\n]/.test(answer)) text = answer;
    // Avoid turning "never upload private data" into a link saying "upload private data".
    const prefix = row.text.slice(0, row.text.indexOf(text)).split(/[.!?,;:\n]/).at(-1);
    const qualifier = prefix.match(/(?:^|\s)((?:never|no|not|without|only|cannot|must|לא|בלי|רק)\s+.*)$/i);
    if (qualifier) text = qualifier[1] + text;
    if (text.length < 2 || text.length > 48 || !row.text.includes(text) ||
        !/[\p{L}\p{N}]/u.test(text) || title.toLowerCase().includes(text.toLowerCase()) ||
        fragments.some(f => f.text.toLowerCase() === text.toLowerCase())) return;
    fragments.push({ row, text });
  }
  for (const suggestion of [{ stage, phrases: reply?.phrases }, ...turns.slice().reverse()]) {
    // Leave space for the goal when a later step supplies several new details.
    const limit = suggestion.stage === answers[0]?.stage ? 4 : 2;
    for (const phrase of suggestion.phrases?.split('\n') || []) {
      if (fragments.length >= limit) break;
      add(answers.find(row => row.stage === suggestion.stage && row.text.includes(phrase)), phrase);
      if (fragments.length === 4) break;
    }
    if (fragments.length === 4) break;
  }
  function candidates(row) {
    if (/^(for example|e\.g\.|yes$|no$|ok$)/i.test(row.text)) return [];
    const parts = row.text.split(/[.!?;:\n()]|\s+[-–]\s+|\b(?:that|with|from|for|to|on|of|based|allowing|should|any|the|a|an|their|in|how|it|is|and then|trying|starting|finally|through|or)\b/i);
    return parts.flatMap(part => part.includes(',') && /\band\b/i.test(part)
      ? [part] : part.split(/,|\band\b/i))
      .map(part => part.trim())
      .filter(part => part.length >= 5 && part.length <= 40 &&
        !/^(i want|yes|maybe|before|after|so|best|allow|\w+ly)\b/i.test(part))
      .sort((a, b) => score(b) - score(a));
  }
  function score(text) {
    return (text.includes(',') && text.includes(' and ') ? 40 : 0) +
      (/\b[A-Z]{2,}\b/.test(text) ? 12 : 0) + (text.split(/\s+/).length === 2 ? 6 : 0) -
      Math.abs(text.length - 17);
  }
  // Reserve room for early context as well as the most recent answer.
  const priority = [...new Set([answers[0], answers[1], answers.at(-1)])].filter(Boolean);
  const options = priority.map(candidates);
  for (let i = 0; i < 3 && fragments.length < 4; i++) {
    priority.forEach((row, index) => {
      if (options[index][i]) add(row, options[index][i]);
    });
  }
  for (const row of answers) {
    if (fragments.length === 4) break;
    const [phrase] = candidates(row);
    if (phrase) add(row, phrase);
  }
  return fragments.sort((a, b) => a.row.order - b.row.order ||
    a.row.text.indexOf(a.text) - b.row.text.indexOf(b.text));
}

// A lexical check flags possible loss for the human to resolve. Exact quotes
// establish provenance independently and must still pass the stage checks.
function wordingToCheck(state, proposal) {
  const texts = [state.intent, state.entries.get(state.stage)?.notes];
  if (state.stage === 'define') texts.unshift(state.entries.get('imagine')?.notes);
  const words = text => text.toLowerCase().match(/[\p{L}\p{N}]+(?:['’.\-][\p{L}\p{N}]+)*/gu) || [];
  const skip = /^(?:a|an|i|it|is|the|of|to|and|or|that|this|in|for|with|on|want|should|would|can|be|yes|ok|please|have|we|they)$/;
  const constraint = /^(?:no|not|never|without|only|must|cannot|.*n['’]t|לא|בלי|רק|אל)$|\p{N}/u;
  const offered = new Set(words(proposal));
  const flags = new Map();
  for (const text of texts.filter(Boolean)) {
    // Group multiple gaps in a single response so a long answer stays readable.
    for (const answer of text.split(/\n+/)) {
      const clauses = answer.split(/[.!?;。！？](?:\s+|$)|\s+(?:and|but|also)\s+/i);
      const changed = clauses.some(clause => {
        const terms = [...new Set(words(clause).filter(word => !skip.test(word)))];
        const missing = terms.filter(word => !offered.has(word));
        return missing.some(term => constraint.test(term)) ||
          (terms.length && missing.length >= Math.ceil(terms.length * 0.5));
      });
      if (changed) flags.set(answer.trim(), {
        text: answer.trim(), terms: words(answer).filter(term => !offered.has(term) && !skip.test(term)),
      });
    }
  }
  const source = new Set(words(texts.join(' ')));
  const added = [...offered].filter(word => constraint.test(word) && !source.has(word));
  if (added.length) flags.set(proposal, { text: proposal, terms: added, added: true });
  return [...flags.values()];
}
