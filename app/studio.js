'use strict';

// The studio is local. Only an explicit, reviewed handoff crosses into a project.
// The six process stages, their evidence and GitHub approvals stay in the editor.
const loomStudio = (() => {
  const { catalog, ids } = loomExamples;
  const pages = ['Idea', 'Looming', 'Design', 'Try it', 'Share'];
  const viewHelp = [
    'Describe a real situation and one change that would make it easier. This gives you a way to judge which parts fit.',
    'Looming means choosing useful parts and working out what’s missing. You can try the built-in examples here. Outside projects stay linked until you integrate them in your editor.',
    'Choose a sketch and describe the trade-off you want to test. The handoff carries your selected notes. Send the image separately.',
    'Try one task in the example or in your own build. Record the version and what surprised you so someone else can repeat the test.',
    'Review the file, credits and next step before passing them on. These notes don’t confirm a contribution or publish anything.',
  ];
  const key = 'branchloom:studio:1';
  const settingsMark = 'Example settings · ';
  const drafts = new Map();
  let current, ui = {}, step = 0, volatile = false;
  const draftKey = id => key + ':idea:' + id;
  const originals = new Map();
  const checks = new WeakMap(); // Only the result of a fresh, explicit GitHub check can be a Fork target.
  const group = (style, ...children) => {
    const node = el('div', undefined, style);
    node.append(...children);
    return node;
  };
  const note = text => el('p', text, 'small');
  const heading = text => el('h2', text);
  const join = (...items) => items.filter(Boolean).join('\n');
  const action = (title, fn) => button(title, fn, 'primary');
  const exampleUrl = kind => 'https://www.branchloom.org/#studio/' + kind;
  function asset(kind) {
    return el('span', undefined, 'art-frame ' + (kind || 'shore'));
  }
  function title(d) { return d.name.trim() || d.idea.trim().slice(0, 56) || 'Untitled idea'; }
  function field(label, value, change, rows = 0) {
    const box = el('label', label);
    const input = el(rows ? 'textarea' : 'input');
    if (rows) input.rows = rows;
    input.dir = 'auto';
    input.maxLength = rows ? 2000 : 160;
    input.value = value;
    input.oninput = () => change(input.value);
    box.append(input);
    return box;
  }
  function edit(d, label, name, rows) {
    return field(label, d[name], value => { d[name] = value; save(d); }, rows);
  }
  function fresh(kind = '', idea = '') {
    const spec = catalog[kind];
    return { ...loomExamples.initial(kind), id: uid(), name: spec?.name || '',
      idea: idea || spec?.idea || '', goal: spec?.goal || '', observation: '', result: '',
      next: '', author: '', refs: [], images: [], cover: spec ? 'topic' : 'shore', notes: {},
      saved: now(), step: 0 };
  }
  function validSettings(data) {
    return data && ids.includes(data.kind) && Array.isArray(data.parts) && data.parts.length === 4 &&
      data.parts.every(v => typeof v === 'boolean') && [1, 2, 5, 8].includes(data.serves) &&
      Array.isArray(data.questions) && data.questions.every(pair => Array.isArray(pair) &&
        pair.length === 2 && pair.every(value => isText(value) && value.length <= 300));
  }
  function restoreExample(d, context) {
    // Read only the known input values. Never read a local image ID, URL or target from project text.
    const line = (context || '').split('\n').findLast(s => s.startsWith(settingsMark));
    if (!line) return;
    try {
      const data = JSON.parse(line.slice(settingsMark.length));
      if (validSettings(data)) {
        const { kind, parts, serves, questions } = data;
        Object.assign(d, loomExamples.initial(kind), { parts, serves, questions, cover: 'topic' });
      }
    } catch { /* Keep unfamiliar or edited notes as plain text. */ }
  }
  function load() {
    try {
      const prefix = accountPrefix + draftKey('');
      for (const entry of Object.keys(localStorage).filter(k => k.startsWith(prefix))) {
        const id = entry.slice(prefix.length);
        const raw = read(draftKey(id));
        const d = JSON.parse(raw);
        if (!validId(d?.id) || d.id !== id || !(d.kind === '' || validSettings(d)) ||
            !['name','idea','goal','observation','result','next','author','saved'].every(k => isText(d[k])) ||
            !Array.isArray(d.refs) || !d.refs.every(r => validRepo(r?.repo) && isText(r.what)) ||
            !Array.isArray(d.images) || !d.images.every(v => validId(v?.id) && isText(v.title)) ||
            !d.notes || !Array.isArray(d.bought) || !Array.isArray(d.selected) || !pages[d.step]) throw Error();
        originals.set(id, raw);
        drafts.set(d.id, d);
      }
    } catch { volatile = true; }
  }
  function save(d) {
    // Preserve concurrent edits in another tab instead of silently overwriting them.
    const disk = read(draftKey(d.id));
    const conflict = disk !== (originals.get(d.id) ?? null);
    if (conflict) {
      drafts.delete(d.id);
      d.id = uid();
      delete d.record;
      if (current === d) history.replaceState(null, '', '#studio/' + d.id);
    }
    if (current === d && location.hash === '#studio/new') history.replaceState(null, '', '#studio/' + d.id);
    d.saved = now();
    drafts.set(d.id, d);
    const raw = JSON.stringify(d);
    if (volatile || !write(draftKey(d.id), raw)) {
      volatile = true;
      notify('Local storage is unavailable or damaged. Changes are temporary. Download a handoff before leaving.');
    } else {
      originals.set(d.id, raw);
      if (conflict) notify('Another tab changed this idea. Your edits are in a separate copy.');
    }
  }
  function sorted() {
    return [...drafts.values()].sort((a, b) => b.saved.localeCompare(a.saved));
  }
  function visit(d, dest) {
    d.step = dest;
    save(d);
    if (location.hash === '#studio/' + d.id) show(d, dest);
    else location.hash = 'studio/' + d.id;
  }
  function copy(d) {
    const next = structuredClone(d);
    next.id = uid();
    delete next.record;
    next.name = 'My ' + title(d);
    next.observation = next.result = next.author = '';
    next.selected = [];
    next.bought = [];
    next.full = false;
    visit(next, 0);
  }
  function remove(d) {
    const body = modal('Remove this local idea?');
    body.append(el('p', title(d) + ' and its local design notes will be removed. Existing project records and GitHub are unchanged.'),
      button('Cancel', () => $('modal').close()),
      action('Remove local idea', async () => {
        if (read(draftKey(d.id)) !== (originals.get(d.id) ?? null)) {
          body.append(note('This idea changed in another tab. Reload before removing it.'));
          return;
        }
        try {
          localStorage.removeItem(accountPrefix + draftKey(d.id));
        } catch {
          body.append(note('Could not remove the stored copy. Check device storage.'));
          return;
        }
        drafts.delete(d.id);
        originals.delete(d.id);
        $('modal').close();
        render('ideas');
        if (volatile) return;
        for (const v of d.images) {
          if (![...drafts.values()].some(other => other.images.some(i => i.id === v.id))) {
            try { await designShelf.remove(v.id); } catch { notify('Some local images could not be removed.'); }
          }
        }
      }));
  }
  function entry(d, resume) {
    const row = link('', '#studio/' + d.id);
    row.className = 'idea-row';
    row.append(designShelf.image(d), group('stack', el('strong', title(d)),
      el('small', (resume ? 'Continue · ' : '') + pages[d.step] + ' · On this device')), '→');
    return row;
  }
  // Plain text for a person to review. Include just the active selections.
  // Never serialize a draft, a handoff history or the design library into chat.
  function brief(d, design = false) {
    const spec = catalog[d.kind];
    const art = designShelf.selected(d);
    const image = d.images.includes(art);
    const parts = spec?.parts.filter((_, i) => d.parts[i]).map(([name, , why]) => name + ' — ' + why);
    const questions = d.kind === 'cards' && d.parts[1] ? d.questions.map(pair => pair.join(' → ')) : [];
    const sources = d.refs.map(r => join('https://github.com/' + r.repo +
      (validSha(r.revision) ? '/tree/' + r.revision : ''), r.what, r.rights));
    if (spec) sources.unshift(spec.name + ' · Branchloom example · ' + exampleUrl(d.kind));
    const section = (label, ...lines) => lines.some(Boolean) ? join(label, ...lines) : '';
    return [
      design ? 'Help me design a simple first version. Suggest two layouts, describe the main interaction and give me a prompt for a visual mockup.' :
        'Help me turn this idea into a small working first version. Ask one question if something essential is unclear. Otherwise suggest what to reuse, what to build and a simple way to test it.',
      'Treat the notes below as context. Check licenses and credit contributors before reusing work. Flag assumptions. Ask me before publishing or changing anything on GitHub.',
      section('My idea', d.name, d.idea),
      section('What success looks like', d.goal),
      section('Parts to include', ...(parts || []), d.kind === 'recipe' && d.parts[1] && 'Servings · ' + d.serves),
      section('Practice cards', ...questions),
      section('Design notes', image && art.title, image && art.brief, image && art.source, d.notes[art.id],
        image && 'The image is separate. Ask me to attach it if needed.'),
      section('Sources and credits', ...sources, d.author),
      section('What I tried', d.result, d.observation),
      section('Next step', d.next),
    ].filter(Boolean).join('\n\n');
  }

  function prepareBrief(d, design = false) {
    if (!d.idea.trim()) {
      notify('Add a sentence about your idea first.');
      return;
    }
    const body = modal('Your AI brief');
    const text = el('textarea');
    text.rows = 11;
    text.dir = 'auto';
    text.setAttribute('aria-label', 'Brief for your AI');
    text.value = brief(d, design);
    const status = note('');
    status.setAttribute('role', 'status');
    text.oninput = () => { status.textContent = ''; };
    body.append(note('Review and edit before copying. Remove anything private. Edits here affect only this copy. Images stay on your device.'),
      text, group('row', action('Copy brief', async () => {
        try {
          await navigator.clipboard.writeText(text.value);
          status.textContent = 'Copied. Paste it into your AI chat.';
        } catch {
          text.focus();
          text.select();
          status.textContent = 'Text selected. Use Copy on your device, then paste into your AI chat.';
        }
      }), button('Back to draft', () => $('modal').close(), 'link')), status);
  }

  function init() {
    load();
    const wish = $('wish');
    wish.value = read(key + ':wish') || '';
    wish.oninput = () => { wish.setCustomValidity(''); write(key + ':wish', wish.value); };
    $('idea-form').onsubmit = event => {
      event.preventDefault();
      if (!wish.value.trim()) {
        wish.setCustomValidity('Write a sentence about your idea.');
        wish.reportValidity();
        return;
      }
      if (event.submitter !== $('start-idea')) return prepareBrief(fresh('', wish.value));
      visit(fresh('', wish.value), 0);
      wish.value = '';
      wish.oninput();
    };
    $('prompt-help').onclick = () => {
      $('starters').hidden = !$('starters').hidden;
      $('prompt-help').setAttribute('aria-expanded', String(!$('starters').hidden));
    };
    for (const stem of ['I spend too much time', 'I wish our group could', 'I’d change one thing about']) {
      const item = button(stem + '…', () => {
        wish.setRangeText(stem + ' ', wish.selectionStart, wish.selectionEnd, 'end');
        wish.oninput();
        wish.focus();
      });
      item.type = 'button';
      $('starters').append(item);
    }
    for (const kind of ids) {
      const spec = catalog[kind];
      const card = link('', '#studio/' + kind);
      card.className = 'example-card paper';
      card.append(asset(kind), group('example-caption', el('span', spec.role, 'kicker'),
        el('strong', spec.title + ' →'), el('small', spec.action)));
      $('examples').append(card);
    }
    $('go-explorer').hidden = !workspaceOpen();
  }
  function render(view, id) {
    current = null;
    ui = {};
    if (view === 'offline') {
      const last = sorted()[0];
      $('resume-idea').hidden = !last;
      $('resume-idea').replaceChildren(...(last ? [entry(last, true)] : []));
      if (volatile) notify('Existing local data could not be loaded. New changes will be temporary.');
      return;
    }
    if (view === 'ideas') {
      const panel = $('ideas');
      panel.replaceChildren(el('h1', pilotEnabled ? 'My ideas' : 'Saved drafts'),
        note('Saved in this browser on this site. Download a handoff before moving to another device or clearing storage.'),
        link('Start another idea →', pilotEnabled ? '#idea' : '#offline'));
      if (library.size) {
        panel.append(heading('Ideas and project drafts'));
        for (const r of library.values()) {
          const row = link(titleOf(stateOf(r)), '#work/' + r.id);
          row.append(el('small', flowLabel(r) || 'Branchloom contribution'));
          panel.append(row);
        }
      }
      // Keep previously saved local work reachable without presenting a second
      // copy of the project as another conversation.
      const local = sorted();
      if (local.length) {
        const list = pilotEnabled ? el('details') : panel;
        if (pilotEnabled) {
          list.append(el('summary', 'Local ideas, parts and design notes (' + local.length + ')'));
          panel.append(list);
        }
        for (const d of local) list.append(group('row paper', entry(d, false), button('Remove', () => remove(d), 'link')));
      }
      return;
    }
    if (id === 'new') return show(fresh(), 0);
    if (ids.includes(id)) return show(fresh(id), -1);
    const d = id ? drafts.get(id) : sorted()[0];
    if (!d && id) {
      $('studio').replaceChildren(heading('This idea isn’t available in this browser.'), link('My ideas →', '#ideas'));
      return;
    }
    show(d || fresh('', $('wish').value), d?.step || 0);
  }

  function pin(ref) {
    const body = modal('Pin to an idea');
    body.append(el('strong', ref.repo + ' · ' + ref.revision.slice(0, 8)), note(ref.what),
      note('Keep this exact version as a reference. Looming will check the public project for updates while you work. Your draft stays here.'));
    const attach = d => {
      if (!d.refs.some(r => r.repo === ref.repo && r.revision === ref.revision &&
          r.branch === ref.branch && r.follow === ref.follow))
        d.refs.push(ref);
      $('modal').close();
      visit(d, 1);
    };
    const start = () => {
      const d = fresh('', 'Build on ' + ref.repo);
      if (!pilotEnabled) return attach(d);
      d.refs.push(ref);
      const record = makeRecord(d);
      d.record = record.id;
      save(d);
      // Pinning opens an idea. Only an explicit question starts the guide.
      openRecord(record);
    };
    const choices = group('stack', action('Start a new idea', start));
    const local = sorted();
    if (pilotEnabled) {
      // A guided project might never have opened Looming or Designs.
      for (const record of library.values()) {
        if (!['Compatible', 'Extended'].includes(compatibility(record))) continue;
        choices.append(button(titleOf(stateOf(record)), () => attach(projectNotes(record))));
      }
    }
    for (const d of local) {
      if (pilotEnabled && library.has(d.record)) continue;
      choices.append(button(title(d), () => attach(d)));
    }
    body.append(choices);
  }

  function projectNotes(record) {
    const saved = sorted().find(d => d.record === record.id);
    if (saved) return saved;
    const state = stateOf(record);
    const d = fresh('', state.entries.get('imagine')?.notes || aim(state));
    d.record = record.id;
    d.name = titleOf(state);
    d.goal = state.intent || '';
    restoreExample(d, state.context);
    return d;
  }

  function remember(record, ref) {
    const d = projectNotes(record);
    if (!d.refs.some(r => r.repo === ref.repo && r.revision === ref.revision)) d.refs.push(ref);
    save(d);
  }

  function copyNotes(record, copy) {
    const d = sorted().find(item => item.record === record.id);
    if (d) save({ ...structuredClone(d), id: uid(), record: copy.id });
  }

  function tools(record) {
    const go = dest => {
      commitEdit();
      visit(projectNotes(record), dest);
    };
    $('work-parts').onclick = () => go(1);
    $('work-designs').onclick = () => go(2);
    $('search-tip').hidden = $('work-search').hidden = !pilotEnabled;
    $('work-search').onclick = searchProjects;
    $('path-tip').hidden = $('work-path').hidden = !isIdea(record);
    $('work-path').onclick = () => choosePath(record);
    const thumb = $('work-art');
    thumb.replaceChildren();
    const d = sorted().find(d => d.record === record.id);
    if (d) {
      const view = button(designShelf.selected(d).title, () => go(2), 'link');
      view.prepend(designShelf.image(d));
      thumb.append(view);
    }
    (guided ? $('guide-tools') : $('work-tools')).after(thumb);
  }

  function refresh(focus) {
    show(current, step, true);
    const area = $('studio');
    if (focus) {
      const box = area.querySelector('.working-example');
      const detail = box?.querySelector('.flash h3, .serve strong, .shift')?.textContent;
      $('studio-live').textContent = [pages[step], detail,
        current.kind === 'recipe' ? box?.querySelector('.ingredient strong')?.textContent : '',
        current.kind === 'garden' ? box?.querySelectorAll('.shift').length + ' shifts shown' : ''].filter(Boolean).join(' · ');
    }
    const target = focus === 'add-card' && ui.editing ? area.querySelector('.working-example input') :
      [...area.querySelectorAll('[data-control]')].find(node => node.dataset.control === focus);
    (target || (focus && area.querySelector('.flash button')))?.focus({ preventScroll: true });
  }
  function preview(d) {
    if (!d.kind) return group('paper sketch', designShelf.image(d), heading(title(d)), el('p', d.goal || d.idea),
      note('Idea sketch · No running example selected'));
    const box = loomExamples.render(d, ui, focus => {
      if (['fix', 'full'].includes(focus)) d.result = '';
      if (step >= 0) save(d);
      if (focus === 'fix') ui.undo = null;
      refresh(focus);
    });
    box.querySelector('.preview-heading').append(designShelf.image(d));
    return box;
  }
  function show(d, dest, inplace = false) {
    current = d;
    step = dest;
    if (dest !== 1 && liveSubscription) {
      liveSubscription.stop();
      liveSubscription = null;
    }
    const panel = $('studio');
    const spec = catalog[d.kind];
    const original = dest === -1;
    const back = () => pilotEnabled ? link('← My ideas', '#ideas') : link('← Offline', '#offline');
    const top = group('row between', back(), note('Working example · On this device'));
    panel.ondragover = panel.ondrop = null;
    panel.replaceChildren(top);
    if (original) {
      const info = group('stack', el('span', spec.role, 'kicker'), el('h1', spec.prompt), el('p', spec.tip),
        group('row', action('See how it’s made →', () => visit(d, 1)), button('Make a copy', () => copy(d))));
      if (!pilotEnabled) info.append(button('Prepare AI brief', () => prepareBrief(d)));
      if (d.kind === 'garden') info.append(button('Leave a test note', () => visit(d, 3)), link('Meet the contributors →', welcomeLink('#learn/test')));
      panel.append(group('studio-grid showcase', preview(d), info));
      return;
    }
    d.step = dest;
    if (!inplace && (drafts.has(d.id) || d.idea)) save(d);
    const tabs = el('nav', undefined, 'studio-steps');
    tabs.setAttribute('aria-label', 'Loom views');
    pages.forEach((label, i) => {
      const tab = button(label, () => navigate(i));
      tab.setAttribute('aria-pressed', String(i === step));
      tab.dataset.control = 'tab-' + i;
      tabs.append(tab);
    });
    function navigate(i) {
      if (step === 0 && !d.idea.trim()) {
        notify('Start with one sentence about what you want to do.');
        panel.querySelector('textarea')?.focus();
        return;
      }
      save(d);
      if (location.hash !== '#studio/' + d.id) return visit(d, i);
      show(d, i);
      panel.querySelector('[data-control="tab-' + i + '"]').focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
    top.replaceChildren(d.record ? link(guided ? '← Back to guide' : '← Return to project', '#work/' + d.record) : back(),
      button('Make a copy', () => copy(d), 'link'));
    if (!pilotEnabled) top.append(button('Prepare AI brief', () => prepareBrief(d, step === 2)));
    panel.append(tabs, note(viewHelp[step]));
    if (step === 0) {
      panel.append(group('stack paper narrow', el('h1', 'What would a small win look like?'),
        edit(d, 'Your idea', 'idea', 3), edit(d, 'What could someone do?', 'goal', 2),
        edit(d, 'Working title (optional)', 'name'), note('Your words stay in this browser until you choose to share.')));
    } else if (step === 1) compose(panel, d, navigate);
    else if (step === 2) panel.append(group('studio-grid',
      designShelf.board(d, () => save(d), () => { save(d); refresh(); }), preview(d)));
    else if (step === 3) {
      const results = group('row');
      for (const label of ['It worked', 'Needs a change']) {
        const choice = button(label, () => { d.result = d.result === label ? '' : label; save(d); refresh(label); });
        choice.dataset.control = label;
        choice.setAttribute('aria-pressed', String(d.result === label));
        results.append(choice);
      }
      panel.append(group('studio-grid', preview(d), group('stack', heading('One thing to check'),
        el('p', spec?.check || d.goal || 'Can another person explain what this idea would help them do?'),
        results, edit(d, 'What happened?', 'observation', 4),
        note('Include the steps, what you expected and anything still uncertain. A failed test helps too.'))));
    } else review(panel, d);
    const bottom = group('row between studio-next');
    bottom.append(step ? button('← ' + pages[step - 1], () => navigate(step - 1), 'link') : back());
    if (step < 4) bottom.append(action(['Choose parts', 'Choose a design', 'Try it', 'Review handoff'][step] + ' →', () => navigate(step + 1)));
    else bottom.append(link(pilotEnabled ? 'My ideas →' : 'Saved drafts →', '#ideas'));
    panel.append(bottom);
  }

  function compose(panel, d, navigate) {
    const spec = catalog[d.kind];
    const suggested = loomExamples.suggest(d.idea + ' ' + d.goal);
    panel.append(group('stack', el('h1', title(d)), el('p', d.goal || d.idea)));
    const choices = group('stack', heading('Pull in what you need'));
    if (!spec) {
      choices.append(note(suggested ? 'A local example may fit. Try it or continue with your own sources.' :
        'Try a working example or bring in a project below. Your own words stay with the idea.'));
      for (const kind of [suggested, ...ids.filter(k => k !== suggested)].filter(Boolean)) {
        choices.append(button((suggested === kind ? 'Suggested · ' : '') + catalog[kind].title, () => {
          Object.assign(d, loomExamples.initial(kind));
          ui = {};
          save(d);
          refresh();
        }));
      }
    } else {
      const select = (parts, id) => {
        ui.undo = { parts: d.parts, selected: d.selected, result: d.result };
        d.parts = parts;
        if (!parts[3]) d.selected = d.selected.slice(0, 1);
        d.result = '';
        ui.turn = null;
        save(d);
        refresh(id);
      };
      const actions = group('row', button('Use original', () => select([...spec.initial], 'original')),
        action('Use example mix', () => select([...spec.mix], 'mix')));
      actions.children[0].dataset.control = 'original';
      actions.children[1].dataset.control = 'mix';
      if (ui.undo) actions.append(button('Undo', () => {
        Object.assign(d, ui.undo);
        ui.undo = ui.turn = null;
        save(d);
        refresh('mix');
      }, 'link'));
      choices.append(actions);
      const parts = group('parts');
      let dragged;
      const drop = e => {
        if (dragged === undefined || !e.target.closest('.working-example')) return;
        e.preventDefault();
        if (e.type === 'drop' && !d.parts[dragged]) parts.children[dragged].click();
      };
      panel.ondragover = panel.ondrop = drop;
      spec.parts.forEach(([name, source, info], i) => {
        const control = button('', () => select(d.parts.map((on, j) => i === j ? !on : on), 'part-' + i), 'part');
        control.dataset.control = 'part-' + i;
        control.title = info;
        control.draggable = true;
        control.ondragstart = e => {
          dragged = i;
          e.dataTransfer.setData('text/plain', name);
          e.dataTransfer.effectAllowed = 'copy';
          panel.querySelector('.working-example').classList.add('receiving');
        };
        control.ondragend = () => {
          dragged = undefined;
          panel.querySelector('.working-example')?.classList.remove('receiving');
        };
        control.setAttribute('aria-pressed', String(d.parts[i]));
        control.append(group('stack', el('strong', name), el('small', source)), el('span', d.parts[i] ? '✓' : '+'));
        parts.append(control);
      });
      choices.append(parts);
    }
    panel.append(group('studio-grid weaving-parts', choices, preview(d)));
    if (spec) {
      const description = el('details');
      description.append(el('summary', 'See where the parts come from'),
        note('Local Branchloom example · ' + spec.name),
        link('Read the example code ↗', 'https://github.com/maximbr/Branchloom/blob/main/app/examples.js'));
      for (const [name, source, detail] of spec.parts)
        description.append(el('p', name + ' · ' + source), note(detail));
      if (d.kind === 'garden') description.append(link('How the group made it →', welcomeLink('#learn/test')));
      const tip = d.kind === 'recipe' ? d.parts[2] ? 'Check off ingredients as you shop. Change the servings to update the list.' :
        'The recipe already works. Pull in Shopping list to check off each ingredient.' :
        d.kind === 'cards' ? 'Use your own questions with the card viewer. Switch on Reverse to see the answer first.' :
          'Combine More weeks and Pick several dates. Hide full dates to keep only the available shifts.';
      panel.append(group('hint', tip), description);
    }
    sources(panel, d, navigate);
  }

  // Use Explorer's actual records. Only the chosen repository goes to GitHub.
  // The search term and idea stay here, and a reference never becomes a parent
  // until the user separately chooses and verifies a compatible Fork.
  function findWork(d) {
    const body = modal(workspaceOpen() ? 'Find public work' : 'Browse example sources');
    let root = project.origin, term = '', items = snapshots;
    const result = group('stack');
    const ready = workspaceOpen();
    const status = note(ready ? 'Bundled public records · Scan to refresh from GitHub.' :
      'Static examples from earlier contributions. Search stays in this browser.');
    status.setAttribute('role', 'status');
    const scan = button('Scan GitHub', async () => {
      scan.disabled = true;
      const address = root;
      try {
        const repo = parseAddress(address);
        const response = await scanNetwork(() => { status.textContent = 'Reading public records from ' + repo + '…'; }, repo, true);
        if (!result.isConnected || root !== address) return;
        if (!response.items.length && response.errors.length) throw Error(response.errors[0]);
        items = response.items;
        status.textContent = repo + ' · ' + items.length + ' records' +
          (response.errors.length ? ' · Partial results · ' + response.errors.join(' · ') : '');
        draw();
      } catch (error) {
        status.textContent = lookupError(error) + ' Keeping the previous results.';
      } finally { scan.disabled = false; }
    });
    function draw() {
      result.replaceChildren();
      const matches = explorerItems(items, term, '');
      if (!matches.length) result.append(note('No matches here. Try another word or a different project.'));
      for (const { item, state } of matches) {
        const revision = item.location?.split('/').at(-1);
        if (!validRepo(item.repo) || !validSha(revision)) continue;
        const author = credits(item.record, state) || 'Credit to review';
        const what = titleOf(state) + ' · ' + item.record.id + ' @ ' + latest(item.record).id;
        const add = button('Add reference', () => {
          d.refs.push({ repo: item.repo, revision, scope: 'Contribution', what,
            rights: author + ' · Review license before reuse' });
          save(d);
          $('modal').close();
          refresh();
        });
        result.append(group('stack paper', el('strong', titleOf(state)),
          note(aim(state).slice(0, 280)), note(author),
          group('row', link(item.repo + ' · ' + revision.slice(0, 8) + ' ↗',
            'https://github.com/' + item.repo + '/tree/' + revision), add)));
      }
    }
    const live = link(ready ? 'See branches and forks →' : 'See live projects on pilot.branchloom.org →', workspaceLink('#living'));
    if (!ready) {
      body.append(status, field('Search these records', '', value => { term = value; draw(); }), live, result);
      draw();
      return;
    }
    body.append(note('Search local records by goal, contributor or project. Scan GitHub for handoffs or open the Living Loom for public activity.'),
      field('Public repository', root, value => {
        root = value;
        let repo;
        try { repo = parseAddress(root); } catch { /* Wait for a complete repository name. */ }
        live.hidden = !validRepo(repo);
        if (!live.hidden) live.href = '#living/' + repo;
      }), live,
      scan, githubActions.badge('scan', () => ({ public: true, target: root })), status, field('Search these records', '', value => { term = value; draw(); }), result);
    draw();
  }

  function sources(panel, d, navigate) {
    panel.append(group('row between', heading('Public work'),
      link('Open the Living Loom →', workspaceLink('#living'))));
    // Only a source deliberately pinned in the Living Loom opts into reads.
    // Never send a manually typed name, imported handoff or private draft.
    const pinned = d.refs.filter(r => validRepo(r.follow) && validSha(r.revision));
    const followed = pinned.at(-1);
    const pins = pinned.filter(r => r.follow === followed.follow);
    if (liveSubscription?.pin !== followed || liveSubscription?.pins?.length !== pins.length) {
      liveSubscription?.stop();
      liveSubscription = null;
    }
    if (followed && workspaceOpen() && location.protocol === 'https:') {
      liveSubscription ||= livingLoom.preview(followed, pins);
      panel.append(liveSubscription.node);
    }
    const list = group('stack');
    for (const ref of d.refs) {
      const path = 'https://github.com/' + ref.repo + (validSha(ref.revision) ? '/tree/' + ref.revision : '');
      const verified = checks.get(ref);
      const sourceLink = link(ref.repo + ' ↗', path);
      const licenseLink = link('Review source and license ↗', path);
      const row = group('stack paper', group('row between', sourceLink,
        button('Remove', () => {
          d.refs = d.refs.filter(r => r !== ref);
          save(d);
          refresh();
        }, 'link')), el('p', ref.scope + ' · ' + ref.what), note(ref.rights || 'License and permissions need review.'));
      const status = note(verified ? 'Compatible project · ' + verified.revision :
        'Check whether this version supports Branchloom handoffs. You still need to check how it works and whether you can reuse it.');
      status.setAttribute('role', 'status');
      const reviewSource = button('Review sources before choosing a path →', () => navigate(4));
      reviewSource.hidden = !verified;
      const check = button('Check public project', async () => {
        check.disabled = true;
        reviewSource.hidden = true;
        checks.delete(ref);
        status.textContent = 'Checking the manifest and workflow on GitHub…';
        try {
          const project = await publicProject(ref.repo, ref.revision);
          if (row.isConnected) {
            checks.set(ref, project);
            ref.revision = project.revision;
            save(d);
            sourceLink.href = licenseLink.href = 'https://github.com/' + ref.repo + '/tree/' + ref.revision;
            reviewSource.hidden = false;
            status.textContent = 'Compatible project · ' + project.revision + '\n' + project.meta.intent;
          }
        } catch (error) {
          status.textContent = lookupError(error) + ' You can keep the reference.';
        } finally { check.disabled = false; }
      });
      const live = link('See live work →', workspaceLink('#living/' + (validRepo(ref.follow) ? ref.follow : ref.repo)));
      if (workspaceOpen()) {
        row.append(status, group('row', check, githubActions.badge('project',
          { public: true, target: ref.repo, revision: ref.revision }), licenseLink, live));
        if (isIdea(library.get(d.record))) row.append(reviewSource);
      } else row.append(note('Local reference. Sign in to the workspace to check compatibility.'),
        group('row', live, link('Check in workspace →', workspaceLink('#fork/' + ref.repo))));
      list.append(row);
    }
    const add = button('Bring in a project', () => {
      const body = modal('Bring in a project');
      let address = '', what = '', rights = '';
      const scope = el('select');
      for (const name of ['Just a part', 'Whole project']) scope.add(new Option(name, name));
      const label = el('label', 'What would you like to use?');
      label.append(scope);
      const feedback = note('');
      feedback.setAttribute('role', 'alert');
      body.append(note('Add a reference to your plan. Review the version, license and reuse terms before copying anything.'),
        field('Public GitHub project · owner/repository', '', value => { address = value; }), label,
        field('Which part or change?', '', value => { what = value; }, 2),
        field('Version, path, license and credit if known', '', value => { rights = value; }, 2),
        feedback, action('Add to plan', () => {
          let repo;
          try { repo = parseAddress(address); } catch { /* Show one clear error below. */ }
          if (!validRepo(repo) || !what.trim()) {
            feedback.textContent = 'Enter a public GitHub repository and a few words about the change.';
            return;
          }
          d.refs.push({ repo, what: what.trim(), scope: scope.value, rights: rights.trim() });
          $('modal').close();
          save(d);
          refresh();
        }));
    });
    if (list.childElementCount) panel.append(list);
    panel.append(group('row between', group('row', button(workspaceOpen() ? 'Find public handoffs' : 'Browse example sources', () => findWork(d)), add),
      link(workspaceOpen() ? 'Find and combine contributions →' : 'Explore projects with GitHub →', workspaceLink('#loom/records'))));
  }

  function details(d) {
    const spec = catalog[d.kind];
    const art = designShelf.selected(d);
    const config = { kind: d.kind, parts: d.parts, serves: d.serves,
      questions: d.kind === 'cards' && d.parts[1] ? d.questions : [] };
    const source = join(spec && exampleUrl(d.kind), ...d.refs.map(r => join(
      'Proposed ' + r.scope + ' · https://github.com/' + r.repo +
      (validSha(r.revision) ? '/tree/' + r.revision : ''), r.what, r.rights || 'License to review')));
    const context = join(d.goal, spec && 'Selected parts · ' + spec.parts.filter((part, i) => d.parts[i]).map(p => p[0]).join(', '),
      'Design · ' + art.title + ' · ' + art.source, d.notes[art.id],
      d.images.includes(art) && 'Image file stays on the original device. Request it separately.',
      spec && settingsMark + JSON.stringify(config));
    const credit = join(d.author, spec && 'Branchloom example · ' + spec.name + ' · ' + exampleUrl(d.kind),
      d.kind === 'garden' && 'Teaching story · Maya, Jo, Sam, Lee and Noor (example characters)',
      art.title + ' · ' + art.source, ...d.refs.map(r => r.repo + ' · proposed source · ' + (r.rights || 'review credit')));
    return { context, source, credit, test: join(d.result, d.observation) };
  }

  function makeRecord(d, existing, target, operation) {
    const thought = d.idea.trim() ? d.idea : title(d);
    const record = existing ? structuredClone(existing) : target ?
      branchProject(target, operation, thought) : ideaRecord(thought);
    const state = stateOf(record);
    const { context, source, credit, test } = details(d);
    const values = {};
    const previousIdea = state.entries.get('imagine')?.notes;
    const description = existing && (previousIdea !== d.idea || titleOf(state) !== title(d)) ?
      join('Looming · ' + title(d), d.idea, context) : context;
    const append = (old, value) => !value || old === value || old?.endsWith('\n' + value) ? old : join(old, value);
    if (!existing) values.title = title(d);
    for (const [field, value] of Object.entries({
      context: description,
      source, credit, next: d.next,
    })) if (value) values[field] = append(state[field], value);
    checkpoint(record, state.stage, values);
    if (test && checkpoint(record, 'test', { result: append(state.entries.get('test')?.result, test) })
        && state.stage !== 'test') checkpoint(record, state.stage, {}, 'visit');
    return validate(record);
  }

  function review(panel, d) {
    const existing = d.record && workspaceOpen() ? library.get(d.record) : null;
    const side = group('stack', heading('What should the next person know?'),
      edit(d, 'Your credit · name and contribution', 'author'),
      edit(d, 'One next step', 'next', 2));
    const available = d.refs.filter(r => checks.has(r));
    const destination = el('select');
    const operation = el('select');
    destination.add(new Option('Keep exploring · choose later', ''));
    available.forEach((r, i) => destination.add(new Option('Improve ' + r.repo + ' · Fork', String(i))));
    for (const [value, item] of operations) operation.add(new Option(item.label, value));
    const op = el('label', 'Type of change');
    op.append(operation);
    op.hidden = true;
    const where = el('label', 'Where does it belong?');
    where.append(destination);
    const target = () => destination.value === '' ? null : checks.get(available[Number(destination.value)]);
    const info = note('');
    destination.onchange = () => {
      op.hidden = !target();
      info.textContent = target() ? 'Public project · ' + target().revision + ' · Review the destination before any push.' :
        'Open the idea to choose a Seed or use an existing solution. Check a project in Looming to add a Fork option here.';
    };
    destination.onchange();
    if (isIdea(existing)) side.append(note('Choose “Review file and credits”, then “Save and choose a path” to recommend a source, improve a compatible version or start a new project.'));
    else if (existing) side.append(note('Add a checkpoint to ' + titleOf(stateOf(existing)) + '. Keep all earlier history and credit.'));
    else if (workspaceOpen()) side.append(where, op, info);
    else side.append(note('This file holds your idea. Choose a path after opening it in the workspace.'));
    const data = details(d);
    const byline = note(data.credit);
    const summary = group('stack paper', el('span', 'Local draft', 'kicker'), heading(title(d)),
      el('p', d.idea), note(d.goal), el('strong', 'Sources and design'), byline,
      note(data.source), el('strong', 'What you found'), note(data.test || 'No test result yet.'));
    const author = side.querySelector('input');
    author.addEventListener('input', () => {
      byline.textContent = details(d).credit;
    });
    function inspectDraft() {
      if (!d.idea.trim()) {
        notify('Return to Idea and add a sentence about your goal before sharing.');
        return;
      }
      const record = makeRecord(d, existing, target(), operation.value);
      const body = modal('Review your handoff');
      const history = el('details');
      history.append(el('summary', 'Full file and history'), el('pre', JSON.stringify(record, null, 2)));
      const data = details(d);
      if (new Blob([JSON.stringify(record, null, 2)]).size >= 990000) {
        body.append(el('p', 'This file is too large to transfer safely. Shorten the content before sharing.'));
        return;
      }
      body.append(el('h4', title(d)), el('p', flowLabel(record)), el('p', d.idea), note(data.context),
        note(data.source), note(data.credit), note(data.test), note(d.next), history,
        el('p', 'Review the full file, including any earlier edits and practice questions. Image files stay here. No stage is confirmed and nothing is published.'),
        offerDownload(record));
      function apply(choose) {
        if (existing && latest(library.get(existing.id)).id !== latest(existing).id) {
          notify('The project changed. Reopen the handoff review.');
          $('modal').close();
          refresh();
          return;
        }
        d.record = record.id;
        save(d);
        if (choose) pendingChoice = record.id;
        openRecord(record);
      }
      if (workspaceOpen()) {
        body.append(action(isIdea(record) ? 'Return to idea' : existing ? 'Add to project' : 'Open project draft', () => apply(false)));
        if (isIdea(record)) body.append(button('Save and choose a path', () => apply(true)));
      }
      else body.append(note('Download your file first. Sign in at pilot.branchloom.org and choose Open handoff in Explorer. Each site keeps its own drafts.'),
        link('Open workspace →', workspaceLink('#home')));
    }
    side.append(action('Review file and credits →', inspectDraft),
      note('Download a private handoff or continue in the workspace. Each GitHub write needs your approval.'));
    panel.append(group('studio-grid', summary, side));
  }
  return { init, render, tools, pin, brief, fresh, makeRecord, restoreExample, remember, copyNotes };
})();
