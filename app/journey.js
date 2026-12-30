'use strict';

// Only predefined example names cross from Welcome to the pilot. Issue text
// is separate and goes directly to GitHub only on explicit review.
const journeyUI = (() => {
  const presets = {
    readable: [
      'Make Welcome easier to read',
      'Let me adjust text size and line spacing separately across Welcome and the examples. Remember my settings.',
      'At the largest size on a phone both choices are readable without sideways scrolling. Reset restores the original layout.',
    ],
    language: [
      'A bilingual welcome',
      'Let me switch the whole welcome experience between English and Hebrew, including the examples.',
      'Both starting options read right to left in Hebrew. Changing back to English keeps the current example.',
    ],
    other: ['Improve another open-source app', '', ''],
    create: [
      'Dinner for five',
      'Build an editable recipe scaler with a shopping list. Start with a chickpea salad for two.',
      '240 g of chickpeas becomes 600 g for five. Returning to two restores 240 g and preserves my checks.',
      'dinner-for-five',
    ],
    cards: [
      'Practice what I missed',
      'Build a study app where I can enter my own cards and retry the questions I missed.',
      'After one right and one wrong answer, retry only the missed card. A perfect round finishes immediately.',
      'practice-cards',
    ],
    garden: [
      'Find a shift',
      'Help volunteers see open Saturday shifts. Let the organizer edit the sample schedule locally.',
      'Hide full shifts. If none are open, say so and let me return to the full list.',
      'open-shifts',
    ],
    new: ['Make a new app', '', '', ''],
  };
  const makeURL = (key) => workspaceOrigin + '/#make/' + key;
  const box = (style, ...children) => {
    const node = el('div', undefined, style);
    node.append(...children);
    return node;
  };
  const anchor = (name, url, style = 'button') => {
    const a = link(name, url);
    a.className = style;
    return a;
  };
  const hint = (text) => el('p', text, 'small');
  function discover(title, ...children) {
    const item = el('details');
    item.append(el('summary', title), box('stack tight', ...children));
    return item;
  }
  const field = (text, node, style) => {
    const label = el('label', undefined, style);
    if (style === 'inline') label.append(node, text);
    else label.append(text, node);
    return label;
  };
  function input(value, limit, rows) {
    const node = el(rows ? 'textarea' : 'input');
    if (rows) node.rows = rows;
    node.maxLength = limit;
    node.value = value || '';
    node.dir = 'auto';
    return node;
  }
  function check(text) {
    const node = el('input');
    node.type = 'checkbox';
    return { node, label: field(text, node, 'inline') };
  }

  function splitBill() {
    const total = $('bill-total');
    const people = $('bill-people');
    const result = $('bill-result');
    function update() {
      if (!total.validity.valid || !people.validity.valid) {
        result.textContent = 'Enter a total from 0.01 to 999,999.99 and a whole number of people from 1 to 1,000.';
        return;
      }
      const n = people.valueAsNumber;
      const cents = Math.round(total.valueAsNumber * 100);
      const extra = cents % n;
      const each = Math.floor(cents / n);
      const money = c => (c / 100).toFixed(2);
      const group = (count, cost) => count === 1 ? '1 person pays ' + money(cost) : count + ' people pay ' + money(cost) + ' each';
      result.textContent = extra
        ? group(extra, each + 1) + ' and ' + group(n - extra, each) + '.'
        : group(n, each) + '.';
    }
    $('bill-demo').oninput = update;
    update();
    $('bill-demo').hidden = false;
  }
  splitBill();

  const original = new Map();
  const reading = 'branchloom:reading:1';
  // Keep the visitor's choice apart from a temporary or shared preview.
  const viewKey = 'branchloom:welcome-view:1';
  let gallerySaved, comparing = false, shared = false;
  function gallery(he) {
    const say = (en, translated) => he ? translated : en;
    if (gallerySaved === undefined) {
      gallerySaved = false;
      try { gallerySaved = localStorage.getItem(viewKey) === 'gallery'; } catch {}
    }
    const incoming = location.hash === '#welcome/gallery';
    if (incoming !== shared) {
      shared = incoming;
      comparing = incoming && !gallerySaved;
    }
    const next = $('change-view');
    const undo = $('undo-view');
    const result = $('view-result');
    const pass = $('pass-view');
    const publicHome = location.origin === 'https://www.branchloom.org';
    function releaseLink() {
      if (!shared) return;
      shared = false;
      history.replaceState(null, '', '#welcome');
    }
    function render(message) {
      const illustrated = comparing ? !gallerySaved : gallerySaved;
      $('stories').classList.toggle('gallery', illustrated);
      tryHere.preview(illustrated, he);
      $('grove-kicker').textContent = illustrated
        ? say('Live previews', 'תצוגות חיות') : say('Branchloom apps', 'יישומי Branchloom');
      $('grove-note').textContent = illustrated && !comparing
        ? say('Your view', 'התצוגה שלך') : say('No sign-in needed', 'ללא הרשמה');
      $('preview-credit').hidden = !illustrated || !comparing;
      $('preview-credit').textContent = say('From Branchloom contributors', 'מאת קהילת Branchloom');
      $('view-actions').classList.toggle('kept', illustrated && !comparing);
      $('change-label').textContent = comparing
        ? illustrated ? say('Keep previews', 'שמירת התצוגות') : say('Keep list', 'שמירת הרשימה')
        : illustrated ? say('Back to list', 'הצגה כרשימה') : say('Try adding live previews', 'ניסיון של תצוגות חיות');
      undo.hidden = !comparing;
      undo.textContent = say('Undo', 'ביטול');
      pass.hidden = comparing || !gallerySaved || shared;
      pass.textContent = publicHome ? say('Copy preview link', 'העתקת קישור לגלריה') : say('Preview shared view', 'תצוגה לשיתוף');
      result.textContent = message;
    }
    next.onclick = () => {
      releaseLink();
      if (!comparing) {
        comparing = true;
        render('');
        return;
      }
      comparing = false;
      gallerySaved = !gallerySaved;
      try {
        if (gallerySaved) localStorage.setItem(viewKey, 'gallery');
        else localStorage.removeItem(viewKey);
        render(say('Saved in this browser.', 'התצוגה נשמרה בדפדפן הזה.'));
      } catch {
        render(say('Kept for this visit. Browser storage is off.', 'התצוגה נשמרה רק לביקור הנוכחי.'));
      }
    };
    undo.onclick = () => {
      releaseLink();
      comparing = false;
      render(say('Original view restored.', 'התצוגה הקודמת שוחזרה.'));
      next.focus({ preventScroll: true });
    };
    pass.onclick = () => {
      if (publicHome) {
        result.replaceChildren();
        copyText('https://www.branchloom.org/#welcome/gallery', result);
      } else location.hash = '#welcome/gallery';
    };
    render(shared ? say('Shared view · Your own settings are unchanged.', 'תצוגה משותפת · ההעדפות שלך לא השתנו.') : '');
    $('view-actions').hidden = false;
  }

  function welcome() {
    let setting = '';
    try {
      setting = localStorage.getItem(reading);
    } catch {}
    const he = setting === 'he',
      large = setting === 'large';
    const hero = $('grove');
    hero.dir = he ? 'rtl' : 'ltr';
    hero.lang = he ? 'he' : 'en';
    hero.classList.toggle('large', large);
    const translated = {
      'grove-kicker': 'נסו כאן ב־Branchloom',
      'grove-title': 'מה הייתם משנים?',
      'first-note': 'לשתי האפשרויות נדרשת גישה ל־GitHub AI.',
      'film-sound-label': 'צליל',
      'film-close-label': 'סגירה',
      'watch-film': 'ניגון הסרטון',
      'film-credit': 'קרדיטים',
      'anything-title': 'התאימו יישום לצרכים שלכם',
      'anything-hint': 'שפרו יישום קוד פתוח שאתם אוהבים או צרו יישום משלכם.',
      'loom-title': 'שפרו את Branchloom',
      'loom-hint': 'שנו כל תכונה של Branchloom.',
      'why-github': 'למה GitHub?',
      'run-own': 'הפעלה עצמאית',
      'gallery-kind': 'נסו כאן בלי להירשם',
      'gallery-title': 'נסו יישום לפני שתפתחו אותו.',
      'gallery-hint': 'הוסיפו תצוגות מקדימות ושמרו בדפדפן את התצוגה שמתאימה לכם.',
      'grove-intro': 'התאימו יישום לצרכים שלכם בעזרת AI. שתפו את הגרסה שלכם כדי שאחרים יוכלו לשפר אותה.',
      'improve-title': 'הגדלת הטקסט בעמוד',
      'create-title': 'נסו את רשימת הקניות',
      'grove-note': 'בלי הרשמה',
      'shelf-recipe': 'רשימת קניות',
      'shelf-cards': 'כרטיסיות לימוד',
      'shelf-garden': 'משמרות בגינה',
    };
    for (const [id, text] of Object.entries(translated)) {
      const node = $(id);
      if (!original.has(id)) original.set(id, node.cloneNode(true));
      if (he) node.textContent = text;
      else node.replaceChildren(...original.get(id).cloneNode(true).childNodes);
    }
    tryHere.recents(he);
    gallery(he);
    const reset = $('reset-reading');
    reset.hidden = !he && !large;
    reset.replaceChildren(
      button(he ? 'English' : 'Restore standard text', () => {
        try {
          localStorage.removeItem(reading);
        } catch {}
        welcome();
      }),
    );
  }
  function readingTrial(target) {
    const live = box('grove stack');
    const save = button(
      'Use this on Welcome',
      () => {
        try {
          localStorage.setItem(reading, selected);
          location.hash = '#welcome';
        } catch {
          notify('Storage is off. You can still try the change on this screen.');
        }
      },
      'primary',
    );
    const build = anchor('Use my coding agent →', makeURL('readable'));
    let selected = 'large';
    const large = button('Larger text', () => draw('large'));
    const he = button('עברית', () => draw('he'));
    he.lang = 'he';
    const normal = button('Original', () => draw('normal'));
    const draw = (choice) => {
      selected = choice;
      const rtl = choice === 'he';
      live.lang = rtl ? 'he' : 'en';
      live.dir = rtl ? 'rtl' : 'ltr';
      live.classList.toggle('large', choice === 'large');
      for (const [b, name] of [
        [large, 'large'],
        [he, 'he'],
        [normal, 'normal'],
      ])
        b.setAttribute('aria-pressed', String(choice === name));
      save.hidden = choice === 'normal';
      build.href = makeURL(rtl ? 'language' : 'readable');
      live.replaceChildren(
        el('h2', rtl ? 'מה הייתם משנים?' : 'What would you change?'),
        el('p', rtl ? 'התאימו יישום לצרכים שלכם בעזרת AI. שתפו את הגרסה שלכם כדי שאחרים יוכלו לשפר אותה.' : 'Make an app work your way with AI. Share your version so others can build on it.'),
        el('strong', rtl ? 'התאימו יישום לצרכים שלכם' : 'Tune anything'),
        el('strong', rtl ? 'שפרו את Branchloom' : 'Tune the Loom'),
      );
    };
    live.setAttribute('aria-live', 'polite');
    draw(selected);
    target.append(
      box(
        'spread',
        box(
          'stack',
          el('p', 'Improve an open-source app', 'eyebrow'),
          el('h1', 'Make Branchloom easier to read.'),
          el(
            'p',
            'Compare the text sizes or try a different language. Keep your choice in this browser.',
            'lead',
          ),
          hint('This preference changes the Welcome introduction only. The rest of the site stays in English.'),
          box('row buttons', build),
          anchor('I want to change something else →', makeURL('other'), 'text-link'),
          discover(
            'What if my app is closed source?',
            el(
              'p',
              'Work from an open-source project whose license lets you make the change. If the source is closed or the terms are unclear, describe your task and build independently.',
            ),
            anchor('Start an independent app', makeURL('new')),
          ),
        ),
        box(
          'stack panel demo',
          box('row', large, he, normal),
          live,
          box('row', save),
        ),
      ),
    );
  }

  function appTrial(target, key) {
    const panel = box('stack');
    const task = presets[key];
    const app = tryHere.example(key);
    const kept = tryHere.controls(app);
    const tools = box('row buttons');
    const transfer = box('stack tight');
    function offerCopy(label, sample) {
      const copied = box('stack tight');
      transfer.replaceChildren(
        discover(
          label,
          hint(
            'Copy these details, then paste them into your request on the next screen. Remove any personal information before saving.',
          ),
          el('pre', sample),
          button('Copy example details', () => copyText(sample, copied)),
          copied,
        ),
      );
    }
    if (key === 'create') {
      const recipe = app.model;
      const shareRecipe = () =>
        offerCopy(
          'Include my recipe in the request',
          recipe.name +
            ' for ' +
            recipe.base +
            '. Scale to ' +
            recipe.count +
            '.\n' +
            recipe.items.map(([name, amount, unit]) => amount + ' ' + unit + ' ' + name).join('\n'),
        );
      kitchen(panel, recipe, () => { kept.changed(); shareRecipe(); });
      shareRecipe();
      tools.append(
        button(
          'Download my app',
          () => {
            const url = URL.createObjectURL(new Blob([portable(recipe)], { type: 'text/html' }));
            const a = link('', url);
            a.download = 'My-Recipe.html';
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
          },
          'primary',
        ),
      );
    } else {
      const { model, ui } = app;
      const render = (id) => {
        panel.replaceChildren(loomExamples.render(model, ui, render));
        if (id) kept.changed();
        if (model.questions.length)
          offerCopy('Include my cards in the request', model.questions.map((pair) => pair.join(' → ')).join('\n'));
        const control = id && panel.querySelector('[data-control="' + id + '"]');
        if (control) control.focus({ preventScroll: true });
      };
      render();
    }
    tools.append(anchor('Use my coding agent →', makeURL(key)));
    const intro =
      key === 'create'
        ? 'Edit a recipe and change the servings. Download your shopping list as an app you can use offline or pass on with its source.'
        : key === 'cards'
          ? 'Add a question. Miss one, then give it another go.'
          : 'Try the filter, then fill every shift. This example uses practice dates and makes no bookings.';
    target.append(
      box(
        'spread',
        box(
          'stack',
          el('p', 'Make a new app', 'eyebrow'),
          el('h1', key === 'create' ? 'Make a shopping list.' : task[0]),
          el('p', intro, 'lead'),
          tools,
          discover('What travels with me?',
            hint('Keep saves this app in this browser. Your coding agent gets the example request. Add your edits separately if you want to include them.'),
            ...(key === 'create' ? [hint('The download includes your recipe and an editor. Shopping checks reset on reopening.')] : [])),
          transfer,
          anchor('I have my own idea →', makeURL('new'), 'text-link'),
          box(
            'row',
            ...['create', 'cards', 'garden']
              .filter((name) => name !== key)
              .map((name) => anchor(presets[name][0], '#try/' + name)),
          ),
        ),
        box('demo stack', panel, kept.row),
      ),
    );
  }

  // A tab-scoped draft survives the OAuth redirect. Signed-in drafts are kept separate by account.
  function draftSession(key) {
    const guest = 'branchloom:request:' + key;
    const name = accountPrefix + guest;
    let draft = {};
    try {
      if (pilotAccount && sessionStorage.getItem(guest) && !sessionStorage.getItem(name)) {
        sessionStorage.setItem(name, sessionStorage.getItem(guest));
        sessionStorage.removeItem(guest);
      }
      draft = JSON.parse(sessionStorage.getItem(name)) || {};
    } catch {}
    return {
      draft,
      store(value) {
        try {
          sessionStorage.setItem(name, JSON.stringify(value));
          return true;
        } catch {
          return false;
        }
      },
      forget() {
        try {
          sessionStorage.removeItem(name);
        } catch {}
      },
    };
  }

  function requestDrafts() {
    const drafts = [];
    for (const [key, [title]] of Object.entries(presets)) {
      try {
        const data = JSON.parse(sessionStorage.getItem(accountPrefix + 'branchloom:request:' + key));
        if (typeof data?.goal === 'string' && typeof data.test === 'string')
          drafts.push(anchor('Continue draft · ' + (data.goal.trim().slice(0, 60) || title), '#make/' + key, 'text-link'));
      } catch {}
    }
    return drafts;
  }

  function prepare(target, key) {
    const [title, initialGoal, initialTest, seedName] = presets[key];
    const fork = seedName === undefined;
    const { draft, store, forget } = draftSession(key);
    const goal = input(draft.goal ?? initialGoal, 4000, 3);
    const test = input(draft.test ?? initialTest, 1200, 3);
    goal.placeholder = 'Describe a task and who needs it.';
    test.placeholder = 'What should happen? What if something is missing?';
    const destination = input(
      draft.destination ?? (key === 'other' ? '' : fork ? project.origin : seedName),
      fork ? 170 : 100,
    );
    destination.dir = 'ltr';
    destination.placeholder = fork ? 'owner/repository' : 'my-first-app';
    const credit = input(draft.credit, 140);
    credit.placeholder = 'Name or handle and your contribution';
    const visibility = el('select');
    visibility.add(new Option('Private · only authorized people and tools', 'private'));
    visibility.add(new Option('Public · anyone can see the history', 'public'));
    visibility.value = draft.visibility === 'public' ? 'public' : 'private';
    const permission = check('I checked the source license and can reuse it with credit.');
    const confirm = check('This describes my goal and how to check it.');
    const message = el('p', undefined, 'error');
    message.setAttribute('role', 'status');
    const status = box('stack tight');
    const license = el('div');
    const details = box('stack tight');
    const step = el('p', undefined, 'small');
    const changes = box(
      'stack',
      field(fork ? 'Open-source project on GitHub' : 'Project name on GitHub', destination),
      fork ? license : field('Who can see it?', visibility),
      step,
    );
    if (pilotAccount && fork) changes.append(permission.label);
    if (pilotAccount) changes.append(field('Credit (optional)', credit));
    const controls = box(
      'stack',
      field('What do you want to change or make?', goal),
      hint('Keep private details out of your request.'),
      field('How will you check it?', test),
      ...(pilotAccount ? [changes] : []),
    );
    const values = () => ({
      goal: goal.value,
      test: test.value,
      destination: destination.value,
      credit: credit.value,
      visibility: visibility.value,
    });
    const stateKey = () => JSON.stringify([values(), confirm.node.checked, permission.node.checked]);
    let generation = 0;
    const local = box('stack tight');
    function invalidate() {
      generation++;
      local.replaceChildren();
      message.textContent = '';
      status.replaceChildren();
      if (fork) {
        let repo;
        try {
          repo = parseAddress(destination.value);
        } catch {}
        license.replaceChildren();
        if (validRepo(repo)) {
          const source = anchor(
            repo === project.origin ? 'Branchloom · MIT license ↗' : 'Inspect the project and license ↗',
            'https://github.com/' + repo + (repo === project.origin ? '/blob/main/LICENSE' : ''),
            'text-link',
          );
          source.target = '_blank';
          source.rel = 'noopener noreferrer';
          license.append(source);
        }
      }
      step.textContent = !pilotAccount ? '' :
        fork || visibility.value === 'public'
          ? 'Public on GitHub. Anyone can see your request, credit and future changes. A reply or merge is up to others.' +
            (fork ? '' : ' Choose an open license with your agent before inviting reuse.')
          : 'Starts private. Choose a license and review the full history before making this work public.';
    }
    invalidate();
    const edited = (e) => {
      if (e.target === destination) permission.node.checked = false;
      confirm.node.checked = false;
      invalidate();
      if (!store(values())) message.textContent = 'Tab storage is unavailable. Copy your request before leaving.';
    };
    controls.oninput = edited;
    if (!pilotAccount) changes.oninput = edited;
    confirm.node.onchange = invalidate;
    const localTask = button('Prepare a local request', () => {
      if (!goal.value.trim() || !test.value.trim()) {
        message.textContent = 'Include both a goal and a way to test it.';
        return;
      }
      let start = 'Create a new independent app locally.';
      if (fork) {
        let repo;
        try {
          repo = parseAddress(destination.value);
        } catch {}
        if (!validRepo(repo) || !permission.node.checked) {
          message.textContent = 'Check the source and confirm reuse rights first.';
          return;
        }
        start =
          'Inspect https://github.com/' +
          repo +
          ', verify reuse rights, preserve attribution and work in a local branch. If unclear, stop and ask.';
      }
      const text =
        start +
        ' Implement ' +
        JSON.stringify(goal.value) +
        '. Check ' +
        JSON.stringify(test.value) +
        '. Show a working preview or exact run steps and what you verified. Ask before pushing anything.';
      local.replaceChildren(
        el('pre', text),
        button('Copy local request', () => copyText(text, local)),
      );
    });
    const next = button(
      pilotAccount ? 'Review GitHub destination →' : 'Sign in with GitHub →',
      async () => {
        const current = values();
        if (!current.goal.trim() || !current.test.trim()) {
          message.textContent = 'Describe your goal and one way to try it.';
          return;
        }
        if (!pilotAccount) {
          if (!store(current)) {
            message.textContent = 'Enable tab storage to resume after sign-in, or copy a local request.';
            return;
          }
          try {
            await beginLogin();
          } catch {
            message.textContent = 'Sign-in is unavailable. Allow tab storage and retry.';
          }
          return;
        }
        let repo;
        if (fork) {
          try {
            repo = parseAddress(current.destination);
          } catch {}
          if (!validRepo(repo) || !permission.node.checked) {
            message.textContent = 'Check the project and confirm its license permits your change.';
            return;
          }
        } else if (!validName(current.destination)) {
          message.textContent =
            'Start the project name with a letter or digit. Use only letters, numbers, dots, hyphens and underscores.';
          return;
        }
        if (!confirm.node.checked) {
          message.textContent = 'Confirm that these are the goal and checks you want.';
          return;
        }
        invalidate();
        const ticket = generation,
          snapshot = stateKey();
        const valid = () => target.isConnected && ticket === generation && snapshot === stateKey();
        next.disabled = true;
        status.append(hint('Checking your GitHub destination…'));
        try {
          let record;
          if (fork) {
            const source = await pilotPost('/github/project', { repo, openSource: true });
            if (source.visibility !== 'public')
              throw Error('Choose an open-source public project. Use Fork in the guide for private work.');
            if (!source.external) verifyProcess(source.process);
            const meta = source.external
              ? {
                  id: source.project,
                  name: repo,
                  extensions: [],
                  intent: 'Improve ' + repo + ' under its existing license (' + source.external.spdx + ').',
                }
              : projectManifest(source.manifest);
            record = branchProject(
              { repo, revision: source.revision, visibility: source.visibility, meta },
              'change',
              current.goal,
            );
            if (source.external) record.flow.external = source.external;
          } else record = seedProject(current.destination, current.goal, current.visibility);
          checkpoint(record, 'define', {
            intent: current.goal,
            notes: current.test,
            credit: current.credit,
            title: current.goal === initialGoal ? title : titleOf({ intent: current.goal }),
            next:
              'Implement the goal and test it. Include a standalone HTML preview and keep the source credits.' +
              (fork ? '' : ' Help me choose an open license before sharing.'),
          });
          checkpoint(record, 'define', {}, 'complete');
          if (!valid()) return;
          if (!confirmedPersonal(validate(record))) throw Error('Review the goal and test before continuing.');
          const plan = await pilotPost('/github/plan', { record, personal: true });
          if (!valid()) return;
          const publish = button(
            plan.action,
            async () => {
              if (!valid() || publish.disabled) return;
              publish.disabled = next.disabled = true;
              const locked = target.querySelectorAll('input,textarea,select');
              locked.forEach((node) => (node.disabled = true));
              status.append(hint('Saving the approved version…'));
              try {
                const result = await pilotPost('/github/publish', {
                  record,
                  plan,
                  personal: true,
                  confirmed: true,
                });
                const saved = Continuation.receipt({
                  repository: plan.repo,
                  commit: result.commit,
                  contribution: record.id,
                  branch: plan.branch,
                  visibility: plan.visibility,
                });
                saveRecord(record);
                write('branchloom:published:' + record.id, plan.repo);
                returnDesk.keep(saved);
                forget();
                if (valid()) location.hash = '#returns/' + record.id;
                else notify('Your branch was saved. Open My work to continue.');
              } catch (error) {
                message.textContent = 'Check GitHub before retrying. ' + error.message;
                status.replaceChildren();
                offerAccess(error, status, { journey: location.hash });
              } finally {
                next.disabled = false;
                locked.forEach((node) => (node.disabled = false));
              }
            },
            'primary',
          );
          status.replaceChildren(
            el('h2', 'Ready to save?'),
            el('strong', plan.repo + ' · ' + plan.visibility),
            hint(
              fork
                ? 'Save your request on a separate branch based on ' +
                    repo +
                    ' at ' +
                    record.flow.revision.slice(0, 8) +
                    '. The original app stays unchanged.'
                : 'Save the project setup and your request. Your coding agent builds the app in the next step.',
            ),
            ...(record.flow.external
              ? [
                  hint(
                    'Detected license · ' +
                      record.flow.external.spdx +
                      '. Check that it covers everything you want to reuse.',
                  ),
                ]
              : []),
            discover(
              'Check the files, branch and full request',
              el('pre', plan.summary),
              el('pre', JSON.stringify(record, null, 2)),
            ),
            githubActions.badge('write', { record, plan }),
            publish,
            offerDownload(record),
          );
          publish.focus({ preventScroll: true });
          status.scrollIntoView({ block: 'center' });
        } catch (error) {
          if (!valid()) return;
          message.textContent = error.message;
          status.replaceChildren();
          offerAccess(error, status, { journey: location.hash });
          if (fork)
            status.append(
              hint(
                'Automatic setup supports Branchloom projects and public repositories with a recognized license. You can also work locally after checking permissions.',
              ),
            );
        } finally {
          next.disabled = false;
        }
      },
      'primary',
    );
    if (pilotAccount) details.append(confirm.label);
    else details.append(hint('Sign in to choose where to save. Nothing is published until you approve.'));
    details.append(pilotAccount ? githubActions.badge('review', () => ({
      target: destination.value.trim(), visibility: fork ? 'public' : visibility.value, seed: !fork,
    })) : githubActions.badge('login', { personal: true }), next, message, status);
    const intro = box(
      'stack',
      el('p', fork ? 'Improve an open-source app' : 'Make a new app', 'eyebrow'),
      el('h1', title),
      el(
        'p',
        'Save your goal and test on a GitHub branch. Ask your coding agent to build a working version, then try it in My work.',
        'lead',
      ),
    );
    if (pilotAccount) intro.append(hint('Draft in this tab · Review the destination before publishing.'));
    if (!pilotAccount && fork) {
      changes.append(permission.label);
    }
    const alternatives = discover('Other starting points',
      ...(fork ? [hint('If the source is closed or the license is unclear, describe your task and start independently.'),
        anchor('Start an independent app →', '#make/new', 'text-link')] : []),
      anchor('Find existing public work →', '#living', 'text-link'));
    const submit = box(
      'stack panel',
      controls,
      details,
      discover(
        'Work locally without GitHub',
        hint('Build in your editor. Automatic return checks require a saved GitHub branch.'),
        ...(!pilotAccount && fork ? [changes] : []),
        localTask,
        local,
      ),
      alternatives,
    );
    if (!pilotAccount && $('pilot-note').textContent) intro.append(hint($('pilot-note').textContent));
    target.append(box('spread', intro, submit));
  }

  // The badge answers the local part first. Only an allowlisted example
  // and question travel to the guide, never a recipe, flashcard, draft or account.
  const help = new Map([
    ['improve', ['Welcome', 'Try larger text or switch the introduction language. You can undo either change on Welcome.']],
    ['create', ['Shopping list', 'Change the servings or edit the recipe. Check off items as you shop.']],
    ['cards', ['Flashcards', 'Add a question, then choose Try again to practice only the cards you missed.']],
    ['garden', ['Garden shifts', 'Compare the two filters and see what happens when every shift is full.']],
  ]);

  // A request needs only an issue title. Keep drafts in memory per example.
  // Never serialize an example, account, location or guide conversation into the URL.
  const requests = new Map();
  const examples = new Map([
    ['improve', 'Let me adjust line spacing as well as text size.'],
    ['create', 'Let me share the shopping list with my family.'],
    ['cards', 'Let me hear each word before I see the answer.'],
    ['garden', 'Show the next shift that still has two places.'],
  ]);
  function prepareRequest(key = '') {
    const example = help.get(key)?.[0];
    const he = !example && $('grove').lang === 'he';
    const dialog = $('request-help');
    const field = $('request-text');
    const url = 'https://www.branchloom.org/' + (example ? '#try/' + key : '#welcome');
    const area = example ? 'Branchloom · ' + example : 'Branchloom';
    dialog.dir = he ? 'rtl' : 'ltr';
    dialog.lang = he ? 'he' : 'en';
    $('request-title').textContent = he ? 'בקשת תכונה חדשה' : 'Request a feature';
    dialog.querySelector('[aria-label]').setAttribute('aria-label', he ? 'סגירה' : 'Close');
    $('request-label').textContent = he ? 'מה הייתם מוסיפים ל־Branchloom?' :
      'What would you add to ' + (example || 'Branchloom') + '?';
    $('request-best').textContent = he ? 'מומלץ · GitHub AI' : 'Recommended · GitHub AI';
    $('request-benefit').textContent = he ?
      'תארו מה חסר לכם. המדריך יעזור לכם לנסח שינוי שאפשר לבדוק.' :
      'Describe what you need' + (example ? ' in ' + example : '') + '. The guide helps you turn it into a change someone can try.';
    $('feedback-link').href = workspaceOrigin + '/#idea/feedback' + (example ? '/' + key : '');
    $('feedback-link').textContent = he ? 'המשך עם GitHub AI ←' : 'Continue with GitHub AI →';
    $('request-plan').textContent = he ?
      'רק לאחר אישורכם תישמר ההצעה כ־commit פומבי בעותק שלכם ב־GitHub. כך אחרים יוכלו להמשיך ממנה ולתת לכם קרדיט.' :
      'After your review, save a public commit in your own copy of Branchloom (a fork). Others can build on it and credit you.';
    $('issue-toggle').textContent = he ? 'פתיחת פנייה פשוטה ללא AI' : 'Open a simple issue without AI';
    $('issue-option').open = location.hash === '#welcome/issue' || !!requests.get(key);
    $('issue-option').ontoggle = () => { if ($('issue-option').open && dialog.open) field.focus(); };
    field.value = requests.get(key) || '';
    field.placeholder = he ? 'הייתי רוצה לראות מה התחדש מאז הביקור האחרון.' :
      examples.get(key) || 'Let me see what’s new since my last visit.';
    $('request-privacy').textContent = he ?
      'הבקשה תופיע בקישור ל־GitHub. אל תכללו מידע פרטי. היכנסו לחשבון ובדקו את הנוסח. לחיצה על Create תפרסם את הבקשה בשמכם.' :
      'Leave out private details. Your sentence goes in the link. On GitHub, review the issue and choose Create to post it publicly.';
    $('request-review').textContent = he ? 'בדיקה ב־GitHub ←' : 'Review on GitHub →';
    $('request-credit').textContent = he ? 'פנייה פותחת דיון פומבי. היא אינה יוצרת עותק או commit.' :
      'An issue starts a public discussion. It does not create a commit or fork.';
    $('request-source').value = 'Feature requested from [' + area + '](' + url + ').\n\n' +
      '[View requests in the Living Loom](https://pilot.branchloom.org/#living/' + project.origin + ')';
    field.oninput = () => {
      requests.set(key, field.value);
      $('request-review').disabled = !field.value.trim();
    };
    field.oninput();
    const issueTitle = () => (example ? example + ' · ' : '') + field.value.trim().replace(/\s+/g, ' ');
    githubActions.beside($('request-review'), 'issue', () => ({
      target: project.origin, text: issueTitle() + '\n' + $('request-source').value,
    }));
    $('request-form').onformdata = event => event.formData.set('title', issueTitle());
  }

  function guideBadge(key) {
    const [name, tip] = help.get(key);
    const badge = button('Branchloom Guide', () => {
      const panel = modal(name);
      const suggestion = anchor('Suggest a change', '#welcome/request', 'text-link');
      suggestion.onclick = event => {
        event.preventDefault();
        $('modal').close();
        prepareRequest(key);
        $('request-help').showModal();
      };
      panel.append(box('stack',
        el('p', tip),
        suggestion,
        button('Try it here', () => $('modal').close(), 'primary'),
        el('strong', 'What would you try next?'),
        box('guide-starters', ...guideModes.map(mode => {
          const item = anchor('', workspaceOrigin + '/#idea/' + key + '/' + mode.toLowerCase(), 'guide-choice');
          item.append(el('strong', mode));
          return item;
        })),
        anchor('Ask the GitHub AI guide →', workspaceOrigin + '/#idea/' + key),
        hint('Sign in with GitHub. Only the example and question you choose travel with you. Asking a question uses your AI allowance.'),
        anchor('Use my own coding agent →', makeURL(key === 'improve' ? 'readable' : key), 'text-link')));
    }, 'help-badge');
    const mark = el('img');
    mark.src = 'app/sprout.webp';
    mark.alt = '';
    mark.width = mark.height = 24;
    badge.prepend(mark);
    return badge;
  }

  function show(page, id) {
    returnDesk.stop();
    if (page === 'learn' || page === 'welcome') {
      const host = $(page === 'learn' ? 'calendar-learn' : 'calendar-home');
      const calendar = $('garden-calendar');
      if (calendar.parentElement !== host) host.append(calendar);
      if (page === 'welcome') showGardenTest(false);
    }
    const route = $('workshop');
    route.replaceChildren();
    $('my-results').href = pilotEnabled ? '#returns' : workspaceOrigin + '/#returns';
    $('my-results').ariaCurrent = page === 'returns' ? 'page' : null;
    if (page === 'welcome') welcome();
    if (!['make', 'returns', 'try'].includes(page)) return;
    const target = el('div');
    if (page !== 'returns') {
      const bar = box('row between trial-nav', anchor('← Welcome', welcomeLink(), 'text-link'));
      if (page === 'try' && help.has(id)) bar.append(guideBadge(id));
      route.append(bar);
    }
    route.append(target);
    if (page === 'try') {
      if (id === 'improve') readingTrial(target);
      else appTrial(target, ['cards', 'garden'].includes(id) ? id : 'create');
    } else if (page === 'make') prepare(target, Object.hasOwn(presets, id) ? id : 'new');
    else returnDesk.open(target, id);
    route.focus({ preventScroll: true });
  }
  return { show, prepareRequest, box, anchor, field, discover, hint, input, requestDrafts };
})();
