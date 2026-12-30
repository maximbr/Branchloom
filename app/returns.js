'use strict';

// Receipts are pointers, never proof of a build. GitHub is checked on every visit and before each run.
const returnDesk = (() => {
  const cache = new Map();
  const prefix = 'branchloom:receipt:1:';
  const lastKey = 'branchloom:last-receipt:1';
  let controller;

  function all() {
    const items = new Map(),
      start = accountPrefix + prefix;
    function add(key, value) {
      if (!key.startsWith(start)) return;
      try {
        const item = Continuation.receipt(JSON.parse(value));
        if (
          item.repository.split('/')[0].toLowerCase() === pilotAccount.login.toLowerCase() &&
          key === start + item.contribution
        )
          items.set(item.contribution, item);
      } catch {
        /* Ignore malformed local pointers. */
      }
    }
    try {
      for (const key of Object.keys(localStorage)) if (key.startsWith(start)) add(key, localStorage.getItem(key));
    } catch {}
    for (const [key, value] of cache) add(key, value);
    return items;
  }

  function keep(value) {
    const saved = Continuation.receipt(value);
    const key = prefix + saved.contribution;
    cache.set(accountPrefix + key, JSON.stringify(saved));
    write(key, JSON.stringify(saved));
    write(lastKey, saved.contribution);
  }

  function stop() {
    controller?.abort();
    controller = null;
  }

  function open(target, id) {
    const { box, anchor, field, input, hint, discover } = journeyUI;
    controller = new AbortController();
    const signal = controller.signal;
    const receipts = all();
    const title = (key) => library.has(key) ? titleOf(stateOf(library.get(key))) : receipts.get(key).repository;
    // Recheck one project on entry. Nothing runs or publishes on a visit.
    // Never substitute a different project for an explicit missing link.
    const overview = !id;
    const last = receipts.get(read(lastKey)) || (receipts.size === 1 ? receipts.values().next().value : null);
    const saved = overview ? last : receipts.get(id);
    if (overview || !saved) {
      const drafts = journeyUI.requestDrafts();
      const notes = [...library.values()].filter((record) => !receipts.has(record.id))
        .sort((a, b) => Date.parse(latest(b).at) - Date.parse(latest(a).at));
      const sheet = box('sheet stack desk');
      const top = box('desk-title stack tight', el('h1', 'My work'));
      target.append(top);
      if (id) sheet.append(el('p', 'This handoff isn’t saved here. Recover it from GitHub below.', 'warning'));
      if (drafts.length) sheet.append(box('stack tight', el('h2', 'In this tab'), ...drafts));
      for (const item of receipts.values()) {
        if (saved === item) continue;
        sheet.append(box('stack tight panel',
          anchor(title(item.contribution) + ' →', '#returns/' + item.contribution, 'text-link'),
          hint(item.repository + ' · ' + item.visibility)));
      }
      if (notes.length) {
        const links = notes.map((record) =>
          anchor(titleOf(stateOf(record)) + ' →', '#work/' + record.id, 'text-link'));
        sheet.append(box('stack tight', el('h2', 'Your ideas'), ...links.slice(0, 3)));
        if (links.length > 3) sheet.append(discover('More ideas', ...links.slice(3)));
      }
      const empty = !id && !receipts.size && !drafts.length && !notes.length;
      if (empty) sheet.append(box('stack tight panel wash',
        el('h2', 'What would you like to change?'),
        el('p', 'Your GitHub projects will appear here after you save a request. Apps you keep on this device are on Welcome.'),
        anchor('Try a change on Branchloom →', welcomeLink('#welcome/gallery'), 'button primary')));
      const url = input('', 420),
        visibility = el('select'),
        message = el('p');
      for (const scope of ['private', 'public', 'internal']) visibility.add(new Option(scope, scope));
      const recover = button('Check and restore', async () => {
        recover.disabled = true;
        message.textContent = 'Checking the saved version…';
        try {
          const pointer = Continuation.fromLink(url.value, visibility.value);
          await pilotPost('/github/check', { saved: pointer }, signal);
          if (signal.aborted) return;
          keep(pointer);
          const hash = '#returns/' + pointer.contribution;
          if (location.hash === hash) route();
          else location.hash = hash;
        } catch (error) {
          message.textContent = error.message;
          offerAccess(error, sheet, { journey: location.hash });
        } finally {
          recover.disabled = false;
        }
      });
      const restore = discover(
        'Restore a handoff from GitHub',
        hint('Paste the link to your contribution JSON at its starting commit. Use the same GitHub account.'),
        field('GitHub file permalink', url),
        field('Repository visibility', visibility),
        recover,
        githubActions.badge('restore', () => ({ target: url.value, visibility: visibility.value })),
        message,
      );
      restore.open = Boolean(id);
      sheet.append(
        box('row buttons', anchor('Improve an open-source app', '#make/other'), anchor('Make a new app', '#make/new')),
        restore,
      );
      target.append(sheet);
      if (!saved) return;
      const current = box('desk-current');
      top.after(current);
      target = current;
      id = saved.contribution;
    } else {
      write(lastKey, saved.contribution);
    }

    const github = 'https://github.com/' + saved.repository;
    const permalink = github + '/blob/' + saved.commit + '/' + saved.path;
    const folder = 'branchloom:result:' + saved.repository + ':' + id + ':' + saved.commit;
    const action = box('stack tight');
    action.append(el('h2', 'Ready for your agent'), agentControls(saved));
    const detail = discover(
      'Branch and recovery link',
      anchor('Open my branch ↗', github + '/tree/' + saved.branch, 'text-link'),
      hint('Restore this starting point in My work with the same GitHub account and visibility.'),
      anchor('View the saved request ↗', permalink, 'text-link'),
      button('Copy recovery link', () => copyText(permalink, detail)),
    );
    const heading = el(overview ? 'h2' : 'h1', title(id));
    heading.dir = 'auto';
    const intro = box(
      'stack',
      overview ? el('span', 'Last opened', 'eyebrow') : anchor('← All my work', '#returns', 'text-link'),
      heading,
      box('row', repositoryLink(saved.repository), hint(saved.visibility)),
      detail,
    );
    // A restored permalink alone cannot opt a project into anonymous lookups.
    // Only follow a reviewed public destination, while the reader asks for it.
    const record = library.get(id);
    if (record && (confirmedStage(record) || read('branchloom:published:' + id) === saved.repository))
      intro.append(anchor('Continue with the guide →', '#work/' + id, 'text-link'));
    if (saved.visibility === 'public' && record?.flow?.visibility === 'public' &&
        read('branchloom:published:' + id) === saved.repository) {
      const follow = record.flow.kind === 'branch' ? record.flow.repo : saved.repository;
      if (validRepo(follow)) {
        const panel = box('stack tight');
        const threads = discover('Follow this thread in ' + follow, panel);
        let watch;
        threads.ontoggle = () => {
          watch?.stop();
          panel.replaceChildren();
          if (!threads.open || signal.aborted) return;
          watch = livingLoom.preview({ follow, repo: saved.repository, branch: saved.branch, revision: saved.commit });
          panel.append(watch.node);
        };
        signal.addEventListener('abort', () => watch?.stop(), { once: true });
        intro.append(threads, githubActions.badge('live', { target: follow, public: true }));
      }
    }
    const pane = box('stack preview-pane'),
      status = box('stack tight'),
      announcement = hint('');
    announcement.setAttribute('role', 'status');
    const choice = input('', 340);
    choice.placeholder = 'Branch, commit or GitHub link';
    const branches = el('select');
    branches.onchange = () => {
      choice.value = branches.value;
    };
    const metadata = { target: saved.repository, visibility: saved.visibility, revision: saved.commit };
    const other = discover(
      'Did your agent use another branch?',
      hint('Choose a branch or enter a commit from this same repository.'),
      field('Other branches', branches),
      field('Result to check', choice),
      githubActions.badge('result', () => ({ ...metadata, branch: choice.value.trim() })),
      button('Check this result', () => check(choice.value.trim())),
      githubActions.badge('result', { ...metadata, branch: saved.branch }),
      button('Use the original branch', () => check(saved.branch)),
    );
    const refresh = button('Check for changes', () => check(ref));
    const revision = hint('');
    detail.append(revision);
    const readBadge = githubActions.badge('result', () => ({ ...metadata, branch: ref }));
    const group = box('stack panel return-panel', status, announcement, box('tight stack', box('row', refresh, readBadge), other));
    target.append(box('spread', intro, group), pane);

    let ref = read(folder + ':ref') || saved.branch,
      busy = false,
      checked = 0;
    function candidate(value) {
      if (value.startsWith(github + '/tree/')) value = decodeURIComponent(value.slice(github.length + 6));
      if (value.startsWith(github + '/commit/')) {
        value = value.slice(github.length + 8);
        if (!validSha(value)) throw Error('Use the full commit link.');
      }
      if (!value || value.includes(':')) throw Error('Use a branch name or commit in ' + saved.repository + '.');
      return value;
    }

    function followUp(c) {
      const note = input('', 800, 3);
      const reply = box('stack tight');
      note.oninput = () => reply.replaceChildren();
      const fix = button('Copy follow-up for my agent', () => {
        const text = [
          'Continue in ' + saved.repository + ' from ' + c.head + ' (' + c.ref + ').',
          'Verify the starting point. Preserve ' + saved.path + ' and all prior work.',
          'Test the requested behavior and update the working app and its standalone HTML at .branchloom/previews/' +
            id +
            '.html.',
          'Use inline scripts, styles and sample data only, no dependencies, secrets, network or storage. Stay under 800 KB.',
          Continuation.previewCheck,
          'Report checks. Ask before pushing to the result branch or a new branch from this commit. Leave the default branch untouched.',
          note.value.trim()
            ? 'My feedback: ' + JSON.stringify(note.value.trim())
            : 'Repair the missing or unusable preview.',
        ].join(' ');
        copyText(text, reply);
      });
      return box('stack tight', field('What needs changing? (optional)', note), fix, reply);
    }

    async function run(c, trigger) {
      if (busy) return;
      busy = trigger.disabled = true;
      try {
        const result = await pilotPost(
          '/github/check',
          { saved, ref: c.ref, open: true, expected: c.head },
          signal,
        );
        if (signal.aborted) return;
        if (!result.ticket || result.head !== c.head) throw Error('Check this version again.');
        const frame = el('iframe', undefined, 'frame');
        frame.name = 'result-' + crypto.randomUUID();
        frame.title = 'Working preview of ' + saved.repository;
        frame.setAttribute('sandbox', 'allow-scripts');
        frame.referrerPolicy = 'no-referrer';
        const form = el('form'),
          ticket = el('input');
        form.target = frame.name;
        form.action = '/preview';
        form.method = 'post';
        ticket.type = 'hidden';
        ticket.name = 'ticket';
        ticket.value = result.ticket;
        form.append(ticket);
        const feedback = box('stack tight');
        const close = button('Close preview', () => {
          pane.replaceChildren();
          trigger.focus();
        });
        const yes = button(
          'Works for me',
          () => {
            write(folder + ':tried:' + c.head, 'yes');
            feedback.replaceChildren(
              el('p', 'You marked this version as working on this device.'),
              anchor('Open this version on GitHub ↗', github + '/tree/' + c.head, 'text-link'),
              hint(
                saved.visibility === 'public'
                  ? 'Anyone can inspect the public history. Reuse depends on the license. Others decide whether to take part.'
                  : 'Only authorized people can see this project. Review the license and history before sharing.',
              ),
            );
          },
          'primary',
        );
        const no = button('Something is missing', () => {
          write(folder + ':tried:' + c.head, 'no');
          feedback.replaceChildren(followUp(c));
        });
        const test = hint(c.test || 'Try your goal, including the edge case.');
        test.dir = 'auto';
        pane.replaceChildren(
          el('h2', 'Try version ' + c.head.slice(0, 8)),
          test,
          frame,
          form,
          box('row buttons', yes, no, close),
          feedback,
        );
        form.submit();
        form.remove();
        pane.scrollIntoView({ block: 'start' });
      } catch (error) {
        announcement.textContent = error.message;
      } finally {
        busy = trigger.disabled = false;
      }
    }

    async function check(value) {
      if (busy || signal.aborted) return;
      busy = refresh.disabled = true;
      checked = Date.now();
      announcement.textContent = 'Checking GitHub…';
      revision.textContent = '';
      try {
        const request = candidate(value);
        const c = await pilotPost('/github/check', { saved, ref: request, list: true }, signal);
        if (signal.aborted) return;
        heading.textContent = c.title || title(id);
        branches.replaceChildren(
          new Option('Choose a branch', ''),
          ...c.choices.map((name) => new Option(name, name)),
        );
        const verdict = read(folder + ':tried:' + c.head);
        const state = Continuation.status(
          saved,
          { ...c, confirmedCandidate: c.ref === request },
          { repository: c.repository, commit: c.head, state: c.preview, approvedSource: true },
          { repository: c.repository, commit: c.head, contribution: id, tried: verdict === 'yes' },
        );
        status.replaceChildren();
        revision.textContent = c.ref + (c.head ? ' · ' + c.head.slice(0, 8) : ' · unavailable');
        announcement.textContent = c.head ? 'Checked version ' + c.head.slice(0, 8) : 'Branch unavailable';
        if (state === 'review') {
          status.append(
            el('h2', 'Check the result branch'),
            hint(
              'The branch is missing, has a different history or changed your original request. Choose a result based on the saved version.',
            ),
          );
          other.open = true;
          return;
        }
        ref = c.ref;
        write(folder + ':ref', ref);
        other.open = false;
        if (state === 'waiting') {
          status.append(
            action,
            hint(
              'Waiting for code. Come back here after the push.' +
                (c.choices.length ? ' Other branches are available below.' : ''),
            ),
          );
          return;
        }
        const changed = state === 'changed' || state === 'failed';
        const view = anchor(
          'Review source ↗',
          github + (changed ? '/tree/' + c.head : '/blob/' + c.head + '/' + c.previewPath),
          'text-link',
        );
        if (changed) {
          status.append(
            el('h2', 'Changes found'),
            hint('This version needs a new standalone HTML preview. Ask your agent to include one.'),
            view,
            followUp(c),
          );
          return;
        }
        if (!['ready', 'tried'].includes(state)) throw Error('Check the result and try again.');
        const trigger = button('Try this version', () => run(c, trigger), 'primary');
        status.append(
          el(
            'h2',
            state === 'tried'
              ? 'You tried this version'
              : verdict === 'no'
                ? 'Needs another look'
                : 'Ready to try',
          ),
          hint('Open only code you trust. Use sample data and keep passwords out of the preview.'),
          view,
          trigger,
          githubActions.badge('preview', { ...metadata, branch: c.ref, revision: c.head }),
          discover('Ask for another change', followUp(c)),
        );
      } catch (error) {
        status.replaceChildren(el('h2', 'Couldn’t check this version'));
        announcement.textContent = error.message;
        offerAccess(error, status, { journey: location.hash });
      } finally {
        busy = refresh.disabled = false;
      }
    }

    const resume = () => {
      if (
        !document.hidden &&
        !pane.childElementCount &&
        !other.open &&
        !status.querySelector('details[open]') &&
        !status.querySelector('textarea') &&
        Date.now() - checked > 8000
      )
        check(ref);
    };
    document.addEventListener('visibilitychange', resume, { signal });
    window.addEventListener('focus', resume, { signal });
    check(ref);
  }
  return { open, keep, stop };
})();
