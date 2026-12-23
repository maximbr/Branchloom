'use strict';

// Welcome and the larger tools use the same models. Only the three shipped
// examples can run here. No remote code or personal content in share links.
const tryHere = (() => {
  const keys = ['create', 'cards', 'garden'];
  const prefix = 'branchloom:example:1:';
  const sessions = new Map();
  const smallText = (s, limit = 300) => typeof s === 'string' && s.length > 0 && s.length <= limit;
  const portions = (n) => Number.isInteger(n) && n >= 1 && n <= 50;
  const pairs = (a) => Array.isArray(a) && a.every((row) =>
    Array.isArray(row) && row.length === 2 && row.every((s) => smallText(s)));

  // Reconstruct a known shape, including the current practice round. Never
  // pass unknown properties or markup from storage to a renderer or download.
  function restore(key, model, ui, data) {
    if (!Number.isSafeInteger(data?.time) || data.time < 1) return false;
    if (key === 'create') {
      const { name, items, count, base, bought } = data;
      if (!smallText(name, 65) || !portions(count) || !portions(base) ||
          !Array.isArray(items) || !items.length || items.length > 40 ||
          !items.every((row) => Array.isArray(row) && row.length === 3 &&
            smallText(row[0], 2000) && smallText(row[2], 2000) &&
            Number.isFinite(row[1]) && row[1] > 0 && row[1] <= 1e6) ||
          !Array.isArray(bought) || !bought.every((n) => Number.isInteger(n) && n >= 0 && n < items.length)) return false;
      Object.assign(model, { name, count, base, items, bought: [...new Set(bought)] });
    } else if (key === 'cards') {
      if (!pairs(data.questions)) return false;
      model.questions = data.questions;
      const turn = data.turn;
      if (turn && pairs(turn.cards) && pairs(turn.missed) && Number.isSafeInteger(turn.number) && turn.number > 0)
        ui.turn = { cards: turn.cards, missed: turn.missed, revealed: turn.revealed === true, number: turn.number };
    } else {
      if (!Array.isArray(data.selected)) return false;
      model.selected = data.selected.filter(Number.isInteger);
      model.full = data.full === true;
      model.parts[2] = data.filtered === true;
    }
    return true;
  }

  function example(key) {
    if (sessions.has(key)) return sessions.get(key);
    const model = key === 'create' ? {
      name: 'Chickpea salad', count: 5, base: 2, bought: [],
      items: loomExamples.amounts(loomExamples.initial('recipe')),
    } : loomExamples.initial(key);
    if (key !== 'create') model.parts = [...loomExamples.catalog[key].mix];
    if (key === 'cards') model.parts[3] = false;
    const app = { key, model, ui: {}, time: 0 };
    try {
      const data = JSON.parse(localStorage.getItem(prefix + key));
      if (restore(key, model, app.ui, data)) app.time = data.time;
    } catch { /* Storage is optional. */ }
    sessions.set(key, app);
    return app;
  }

  function save(app) {
    const { model, ui, key } = app;
    const content = key === 'create' ? model : key === 'cards'
      ? { questions: model.questions, turn: ui.turn }
      : { selected: model.selected, full: model.full, filtered: model.parts[2] };
    const time = Date.now();
    try {
      localStorage.setItem(prefix + key, JSON.stringify({ time, ...content }));
      app.time = time;
      return true;
    } catch { return false; }
  }

  function controls(app) {
    const row = el('div', undefined, 'device-save');
    const state = el('small');
    state.setAttribute('role', 'status');
    const toggle = button('', () => {
      if (app.time) {
        try {
          localStorage.removeItem(prefix + app.key);
          app.time = 0;
          draw('Saved copy removed. This visit stays open.');
        } catch { draw('Could not remove this copy. Check browser storage.'); }
      } else draw(save(app) ? '' : 'Couldn’t save here. Changes last for this visit.');
    });
    function draw(note) {
      toggle.textContent = app.time ? 'Stop saving and remove copy' : 'Keep on this device';
      state.textContent = note || (app.time ? 'Saved here · Changes save automatically.' :
        'Anyone using this browser can open a saved copy.');
    }
    draw();
    row.append(toggle, state);
    return { row, changed() {
      if (app.time) draw(save(app) ? '' : 'Latest changes couldn’t be saved. Check browser storage.');
    } };
  }

  function recents(he) {
    const group = $('recent-apps');
    group.replaceChildren();
    const kept = keys.map(example).filter((app) => app.time).sort((a, b) => b.time - a.time);
    group.hidden = !kept.length;
    if (!kept.length) return;
    const title = $('grove-title');
    if (he) title.textContent = 'טוב שחזרת.';
    else title.replaceChildren('Welcome ', el('em', 'back.'));
    $('grove-intro').textContent = he ? 'אפשר להמשיך מאיפה שעצרת.' : 'Pick up where you left off.';
    group.append(el('small', he ? 'במכשיר הזה' : 'On this device'));
    for (const { key } of kept) {
      const name = $('shelf-' + (key === 'create' ? 'recipe' : key)).textContent;
      group.append(link((he ? 'להמשיך עם ' : 'Continue ') + name + ' →', '#try/' + key));
    }
  }

  let active = 'create';
  function preview(visible, he) {
    const say = (en, translated) => he ? translated : en;
    const panel = $('quick-try');
    const tiles = [...$('stories').querySelectorAll('article')];
    panel.hidden = !visible;
    panel.replaceChildren();
    for (const [i, tile] of tiles.entries()) {
      const key = keys[i];
      const old = tile.firstElementChild;
      const name = tile.querySelector('h3').textContent;
      if (visible && !tile.querySelector('button')) {
        const tab = button('', () => {
          active = key;
          preview(true, he);
        });
        tab.setAttribute('aria-controls', 'quick-try');
        tab.append(old.querySelector('.art-frame').cloneNode(), el('span', name));
        tile.append(tab);
        old.hidden = true;
      }
      const tab = tile.querySelector('button');
      if (!visible) {
        tab?.remove();
        old.hidden = false;
      } else {
        tab.lastChild.textContent = name;
        tab.setAttribute('aria-pressed', String(key === active));
      }
    }
    if (!visible) return;
    const app = example(active);
    const { model, ui } = app;
    const value = el('div', undefined, 'quick-value');
    value.setAttribute('aria-live', 'polite');
    value.dir = 'auto';
    const action = button('', () => {
      if (active === 'create') model.count = model.count === 5 ? 2 : 5;
      if (active === 'cards') ui.turn.revealed = !ui.turn.revealed;
      if (active === 'garden') model.parts[2] = !model.parts[2];
      draw();
      if (app.time && !save(app)) $('view-result').textContent =
        say('Your latest change couldn’t be saved.', 'השינוי האחרון לא נשמר.');
    });
    function draw() {
      if (active === 'create') {
        const [ingredient, n, unit] = model.items[0];
        const amount = Number((n * model.count / model.base).toFixed(3)) || '<0.001';
        value.replaceChildren(el('strong', say('Serves ', 'מנות · ') + model.count),
          el('span', ingredient + ' · ' + amount + ' ' + unit));
        action.textContent = say('Cook for ', 'להכין ל־') + (model.count === 5 ? 2 : 5);
      } else if (active === 'cards') {
        const turn = ui.turn ??= loomExamples.round(model);
        const card = turn.cards[0];
        value.textContent = card ? card[Number(turn.revealed)] : say('Round complete', 'הסבב הסתיים');
        action.hidden = !card;
        action.textContent = turn.revealed ? say('Question', 'שאלה') : say('Answer', 'תשובה');
      } else {
        const rows = loomExamples.shifts(model.parts[1], model.full, model.parts[2]).filter((r) => r.saturday);
        value.replaceChildren(el('strong', say('June · Saturdays', 'יוני · שבתות')),
          el('span', rows.map((r) => r.day + (r.places ? '' : say(' (full)', ' (מלא)'))).join(' · ') ||
            say('All full', 'הכול מלא')));
        action.textContent = model.parts[2] ? say('Show all', 'הצגת הכול') : say('Hide full', 'רק פנויים');
      }
    }
    draw();
    const open = link(say('Open app →', 'ליישום ←'), '#try/' + active);
    panel.append(value, action, open);
  }
  return { example, controls, recents, preview };
})();
