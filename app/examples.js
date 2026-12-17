'use strict';

// Only these locally shipped components can run in a preview. Never dispatch on
// a URL, a model response or executable code from a handoff.
const loomExamples = (() => {
  const samples = [
    ['Which part of a plant takes in water from the soil?', 'Roots'],
    ['Which gas do leaves absorb for photosynthesis?', 'Carbon dioxide'],
  ];
  const ingredients = [
    ['Cooked chickpeas', 120, 'g'], ['Tomatoes', 60, 'g'],
    ['Cucumber', 50, 'g'], ['Lemon juice', 5, 'ml'],
  ];
  const catalog = {
    recipe: {
      story: 'Turn a recipe for two into a shopping list for five by combining a serving calculator with a checklist.',
      title: 'Cook for more people', role: 'Use it as it is', action: 'Scale a recipe from 2 to 5 servings.',
      name: 'Chickpea salad', idea: 'Our recipe serves two. Five of us are eating tonight.',
      goal: 'Change the servings and see how much of each ingredient to use.',
      prompt: 'How much do I need for five?',
      tip: 'Choose 5 to adjust the whole recipe. Need a shopping list too? Open the parts and add a checklist.',
      check: 'Switch from 2 to 5 servings and back. Do the chickpeas go from 240 g to 600 g and back?',
      parts: [
        ['Quantities', 'Recipe scaler', 'Show amounts with their units.'],
        ['Servings', 'Recipe scaler', 'Recalculate from the original quantities each time.'],
        ['Shopping list', 'Checklist', 'Check off ingredients without losing the amounts.'],
        ['Preparation', 'Recipe notes', 'Keep the instructions alongside the list.'],
      ],
      initial: [true, true, false, false], mix: [true, true, true, true],
    },
    cards: {
      story: 'Use an open flashcard viewer, add your own questions and practice just the ones you missed.',
      title: 'Learn something new', role: 'Make it yours', action: 'Add a question and try it out.',
      name: 'Practice cards', idea: 'I want to practice my own questions and repeat the ones I miss.',
      goal: 'Write a card, reveal its answer and practice only the questions I missed.',
      prompt: 'Can I practice my own questions?',
      tip: 'Try a card or add your own. Keep the viewer and remove the sample questions when you’re ready.',
      check: 'Miss one card and get the rest right. Does only that card appear in the next round?',
      parts: [
        ['Sample questions', 'Practice cards', 'Include two questions about plants.'],
        ['My questions', 'Your words', 'Write your own cards. Removing this part keeps them in your copy.'],
        ['Retry missed cards', 'Practice cards', 'Set aside missed questions for another round.'],
        ['Reverse the cards', 'Variation', 'Start from the answer and recall the question.'],
      ],
      initial: [true, true, true, false], mix: [true, true, true, true],
    },
    garden: {
      story: 'Adapt a shared calendar so volunteers can find Saturday shifts that still have room.',
      title: 'Organize volunteers', role: 'Help improve it', action: 'See if a full shift still shows up.',
      name: 'Garden shifts', idea: 'I can only help on Saturdays. Which shifts still have room?',
      goal: 'See only the Saturdays that have room for a volunteer.',
      prompt: 'Which shifts still have room?',
      tip: 'The first Saturday is full. Try Noor’s fix and leave a note about what changed. No real bookings are made.',
      check: 'Is June 8 hidden while June 15 is still available? What happens when every shift is full?',
      parts: [
        ['Places left', 'Garden Shifts', 'See remaining places before choosing.'],
        ['More weeks', 'Calendar', 'Add two dates, one and two weeks after June 15.'],
        ['Hide full dates', 'Noor’s example fix', 'Remove full shifts and show when none are available.'],
        ['Pick several dates', 'Variation', 'Choose two open Saturdays together.'],
      ],
      initial: [true, false, false, false], mix: [true, true, true, true],
    },
  };
  const ids = Object.keys(catalog);
  // Draft text stays on the device. This is an optional example suggestion.
  function suggest(text) {
    if (/recipe|cook|servings?|meal|ingredients?|מתכון|מנות/i.test(text)) return 'recipe';
    if (/flash.?card|practice|study|learn|quiz|תרגול|ללמוד/i.test(text)) return 'cards';
    if (/shifts?|volunteer|sign.?up|schedule|התנדב|משמר/i.test(text)) return 'garden';
    return '';
  }

  function initial(kind) {
    return { kind, parts: ids.includes(kind) ? [...catalog[kind].initial] : [],
      serves: 2, bought: [], questions: [], selected: [], full: false };
  }
  function round(d) {
    const cards = [...(d.parts[0] ? samples : []), ...(d.parts[1] ? d.questions : [])];
    return { cards, missed: [], revealed: false, number: 1 };
  }
  function grade(turn, missed) {
    if (!turn.revealed || !turn.cards.length) return;
    const card = turn.cards.shift();
    if (missed) turn.missed.push(card);
    turn.revealed = false;
  }
  function amounts(d) {
    const servings = d.parts[1] ? d.serves : 2;
    return ingredients.map(([name, value, unit]) => [name, servings * value, unit]);
  }
  // Both the walkthrough and the working example use this same fixture.
  function shifts(weekly, full, fixed) {
    const rows = [[7, 'Plant herbs', 3], [8, 'Pick peas', 0], [15, 'Sow beans', 2]];
    if (weekly) rows.push([22, 'Water beds', 1], [29, 'Collect seeds', 3]);
    return rows.map(([day, work, places]) => {
      const date = new Date(Date.UTC(2030, 5, day));
      const label = date.toLocaleDateString(undefined,
        { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
      return { day, label, work, places: full ? 0 : places, saturday: date.getUTCDay() === 6 };
    }).filter(item => !fixed || (item.saturday && item.places));
  }
  const quantity = n => n ? n.toLocaleString() + (n === 1 ? ' place' : ' places') : 'Full';
  const toggle = (list, value) => list.includes(value) ? list.filter(i => i !== value) : [...list, value];

  function render(d, ui, change) {
    const box = el('div', undefined, 'working-example paper');
    const heading = el('div', undefined, 'preview-heading');
    heading.append(el('span', 'Working example', 'kicker'), el('h2', catalog[d.kind].name));
    box.append(heading);
    function control(label, id, fn, selected, style) {
      const action = button(label, () => {
        fn();
        change(id);
      }, style);
      action.dataset.control = id;
      if (selected !== undefined) action.setAttribute('aria-pressed', String(selected));
      return action;
    }
    if (d.kind === 'recipe') {
      const row = el('div', undefined, 'row serve');
      row.append(el('strong', 'Serves ' + (d.parts[1] ? d.serves : 2)));
      if (d.parts[1]) for (const n of [1, 2, 5, 8])
        row.append(control(String(n), 'serve-' + n, () => { d.serves = n; }, d.serves === n));
      box.append(row);
      if (d.parts[2]) box.append(el('small', 'Shopping list · ' + d.bought.length + ' of 4 checked'));
      amounts(d).forEach(([name, value, unit], i) => {
        const checked = d.bought.includes(i);
        const item = d.parts[2] ? control((checked ? '✓ ' : '□ ') + name, 'buy-' + i,
          () => { d.bought = toggle(d.bought, i); }, checked, 'ingredient') : el('div', name, 'ingredient');
        if (d.parts[0]) item.append(el('strong', value.toLocaleString() + ' ' + unit));
        box.append(item);
      });
      if (d.parts[3]) box.append(el('p', 'Dice the vegetables. Add the chickpeas, squeeze in lemon juice and toss.'));
    }
    if (d.kind === 'cards') {
      const turn = ui.turn ??= round(d);
      const face = el('div', undefined, 'flash');
      if (turn.cards.length) {
        const side = Number(turn.revealed !== d.parts[3]);
        const text = el('h3', turn.cards[0][side]);
        text.dir = 'auto';
        face.append(el('small', 'Round ' + turn.number + ' · ' + turn.cards.length + ' left'),
          el('span', side ? 'Answer' : 'Question', 'kicker'), text);
        if (turn.revealed) {
          const row = el('div', undefined, 'row');
          if (d.parts[2]) row.append(control('Try again', 'miss', () => grade(turn, true)));
          row.append(control(d.parts[2] ? 'Got it' : 'Next card', 'correct', () => grade(turn, false), undefined, 'primary'));
          face.append(row);
        } else face.append(control(side ? 'Show question' : 'Show answer', 'reveal',
          () => { turn.revealed = true; }, undefined, 'primary'));
      } else if (turn.missed.length) {
        face.append(control('Retry missed cards (' + turn.missed.length + ')', 'retry', () => {
          turn.cards = turn.missed;
          turn.missed = [];
          turn.number++;
        }, undefined, 'primary'));
      } else if (round(d).cards.length) {
        face.append(el('h3', 'All done'), control('Practice again', 'again', () => { ui.turn = round(d); }));
      } else face.append(el('p', d.parts[1] ? 'Add your first card.' : 'Choose a set of questions in Looming.'));
      box.append(face);
      if (d.parts[1]) {
        if (!ui.editing) box.append(control('Add my own question', 'add-card', () => { ui.editing = true; }));
        else {
          const form = el('form', undefined, 'stack');
          for (const [name, key] of [['Question', 'question'], ['Answer', 'answer']]) {
            const label = el('label', name);
            const input = el('input');
            input.dir = 'auto';
            input.required = true;
            input.maxLength = 300;
            input.value = ui[key] || '';
            input.oninput = () => { ui[key] = input.value; input.setCustomValidity(''); };
            label.append(input);
            form.append(label);
          }
          form.append(el('button', 'Add and practice', 'primary'));
          form.onsubmit = event => {
            event.preventDefault();
            for (const input of form.querySelectorAll('input')) if (!input.value.trim()) {
              input.setCustomValidity('Enter a few words.');
              input.reportValidity();
              return;
            }
            const card = [ui.question.trim(), ui.answer.trim()];
            d.questions.push(card);
            ui.question = ui.answer = '';
            ui.editing = turn.revealed = false;
            turn.cards.unshift(card);
            change('reveal');
          };
          box.append(form, control('Cancel', 'cancel', () => { ui.editing = false; }, undefined, 'link'));
        }
      }
    }
    if (d.kind === 'garden') {
      box.append(el('strong', 'Open Saturdays'));
      const rows = shifts(d.parts[1], d.full, d.parts[2]).filter(item => item.saturday);
      d.selected = d.selected.filter(day => rows.some(r => r.day === day && r.places));
      if (!rows.length) box.append(el('p', 'All shifts are full. Try another week.'));
      for (const item of rows) {
        const row = control(item.label, 'shift-' + item.day, () => {
          d.selected = d.parts[3] ? toggle(d.selected, item.day) : [item.day];
        }, d.selected.includes(item.day), 'shift');
        row.disabled = !item.places;
        row.append(el('strong', d.parts[0] || !item.places ? quantity(item.places) : 'Open'));
        box.append(row);
      }
      if (d.selected.length) box.append(el('small', d.selected.length + ' selected · Example only'));
      box.append(control(d.parts[2] ? 'Show original' : 'Try Noor’s fix', 'fix',
        () => { d.parts[2] = !d.parts[2]; }, undefined, 'primary'),
        control(d.full ? 'Restore spaces' : 'What if all shifts fill up?', 'full', () => { d.full = !d.full; }, undefined, 'link'));
    }
    return box;
  }
  return { catalog, ids, initial, suggest, shifts, quantity, round, grade, amounts, render };
})();
