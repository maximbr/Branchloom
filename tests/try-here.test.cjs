const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = name => fs.readFileSync(require.resolve('../app/' + name), 'utf8');
const load = new Function('localStorage', 'el', 'button',
  read('examples.js') + '\n' + read('try-here.js') + '\nreturn tryHere;');

function create(storage = new Map()) {
  const local = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, data) => storage.set(key, data),
    removeItem: key => storage.delete(key),
  };
  const el = () => ({ setAttribute() {}, append(...children) { this.children = children; } });
  return load(local, el, (name, click) => ({ click }));
}

test('an example is temporary until kept, then saves subsequent changes until removed', () => {
  const storage = new Map();
  const desk = create(storage);
  const app = desk.example('create');
  const control = desk.controls(app);
  app.model.count = 3;
  control.changed();
  assert.equal(storage.size, 0);
  const toggle = control.row.children[0];
  toggle.click();
  assert.equal(create(storage).example('create').model.count, 3);
  app.model.bought = [0, 2];
  control.changed();
  assert.deepEqual(create(storage).example('create').model.bought, [0, 2]);
  toggle.click();
  assert.equal(storage.size, 0);
  assert.equal(desk.example('create').model.count, 3);
  control.changed();
  assert.equal(create(storage).example('create').model.count, 5);
});

test('kept practice rounds and volunteer filters survive independently', () => {
  const storage = new Map();
  const desk = create(storage);
  const cards = desk.example('cards');
  cards.model.questions = [['Question?', 'Answer']];
  cards.ui.turn = { cards: [], missed: cards.model.questions, number: 2, revealed: false };
  cards.ui.question = 'Unsubmitted';
  const shifts = desk.example('garden');
  shifts.model.parts[2] = false;
  shifts.model.selected = [15];
  for (const app of [cards, shifts]) desk.controls(app).row.children[0].click();
  const next = create(storage);
  assert.equal(next.example('garden').model.parts[2], false);
  assert.deepEqual(next.example('garden').model.selected, [15]);
  assert.deepEqual(next.example('cards').ui.turn, cards.ui.turn);
  assert.ok(!JSON.stringify([...storage.values()]).includes('Unsubmitted'));
});

test('invalid or unavailable storage falls back to a working in-memory app', () => {
  for (const value of ['invalid', '{"time":1,"count":1000}', '{"time":1,"questions":[{}]}']) {
    const desk = create({ get: () => value });
    for (const key of ['create', 'cards', 'garden']) assert.equal(desk.example(key).time, 0);
    const app = desk.example('create');
    const toggle = desk.controls(app).row.children;
    toggle[0].click();
    assert.match(toggle[1].textContent, /couldn’t save/i);
    assert.equal(app.time, 0);
    assert.equal(app.model.count, 5);
  }
});
