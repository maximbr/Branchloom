'use strict';

const livingLoom = (() => {
  const githubURL = repo => 'https://github.com/' + repo;
  const address = repo => '#living/' + repo;
  const share = repo => 'https://pilot.branchloom.org/' + address(repo);
  const group = (style, ...items) => {
    const node = el('div', undefined, style);
    node.append(...items);
    return node;
  };
  const note = value => el('p', value, 'small');
  const time = value => Number.isFinite(Date.parse(value)) ?
    new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  const open = r => r.state === 'Open' || r.state === 'Draft';

  const parallelWork = data => [...data.requests.filter(open), ...data.lines]
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  function reference(item, root) {
    const { repo, sha, ref, by, title, number } = item;
    const source = number ? githubURL(root) + '/pull/' + number : githubURL(repo) + '/commit/' + sha;
    return { repo, revision: sha, follow: root, branch: ref, scope: 'Public work',
      what: [ref, title, source].filter(Boolean).join(' · '),
      rights: [by, 'Review contributors and license before reuse'].filter(Boolean).join(' · ') };
  }

  function card(item, data) {
    const { repo, sha, ref, title, kind, number } = item;
    const box = el('article', undefined, 'living-card');
    const type = kind === 'commit' ? 'Commit' : kind === 'branch' ?
      (repo === data.repo ? 'Branch' : 'Fork') : item.state + ' · #' + number;
    const caption = group('row between', el('span', type, 'kicker'),
      el('small', [item.by, time(item.date)].filter(Boolean).join(' · ')));
    const actions = group('row');
    const heading = el('h3');
    if (number) {
      heading.append(link(title || 'Pull request', githubURL(data.repo) + '/pull/' + number));
    } else heading.textContent = title || ref;
    box.append(caption, heading);
    if (kind === 'branch' && title) box.append(note(ref));
    if (number || repo !== data.repo) {
      const from = repo ? repo + (number ? ' / ' + ref : '') : 'Source unavailable';
      box.append(note(from + (item.target ? ' → ' + item.target : '')));
    }
    if (repo && sha) {
      const url = githubURL(repo) + '/tree/' + sha;
      const pin = reference(item, data.repo);
      actions.append(link('View ' + sha.slice(0, 8), url));
      const base = data.commits[0]?.sha;
      if (kind === 'branch' && base && sha !== base)
        actions.append(link('Compare', githubURL(data.repo) + '/compare/' + base + '...' + sha));
      if (workspaceOpen()) actions.append(button('Pin to idea', () => loomStudio.pin(pin)));
      actions.append(button('Copy starting point', () => copyText([url, 'Branch · ' + ref,
          'Public project · ' + share(data.repo)].join('\n'), box), 'link'));
    }
    box.append(actions);
    return box;
  }

  function show(root = project.origin) {
    const panel = $('living');
    const repoInput = $('living-repo');
    const status = $('living-status');
    const result = $('living-result');
    const check = $('living-refresh');
    const related = $('living-related');
    const filter = $('living-filter');
    const query = $('living-query');
    const controls = $('living-controls');
    const label = $('living-project');
    let snapshot, subscription, limit = 12;
    repoInput.value = root;
    filter.value = 'active';
    query.value = '';
    controls.hidden = check.hidden = true;
    result.replaceChildren();
    related.replaceChildren();
    label.replaceChildren();
    status.textContent = '';
    panel.querySelector('.copy-status')?.remove();
    $('living-form').onsubmit = event => {
      event.preventDefault();
      let next;
      try { next = parseAddress(repoInput.value); } catch { /* Show the same hint for every invalid path. */ }
      if (!validRepo(next)) {
        repoInput.setCustomValidity('Enter owner/repository or a GitHub repository URL.');
        repoInput.reportValidity();
      } else if (root === next && subscription) subscription.refresh();
      else location.hash = address(next);
    };
    repoInput.setCustomValidity('');
    repoInput.oninput = () => repoInput.setCustomValidity('');
    if (!validRepo(root)) {
      status.textContent = 'Enter a public repository as owner/repository.';
      return;
    }
    function draw() {
      if (!snapshot) return;
      const { commits, requests, forks, repo, primary } = snapshot;
      const term = query.value.trim().toLowerCase();
      const matches = item => [item.title, item.ref, item.target, item.by, item.repo, item.sha, item.state,
        item.number && '#' + item.number].join(' ').toLowerCase().includes(term);
      const parallel = parallelWork(snapshot);
      const other = requests.filter(r => !open(r));
      const sections = {
        active: [['Latest on ' + primary, commits.slice(0, 1)], ['In progress', parallel]],
        history: [['Recent commits', commits], ['Merged and closed', other]],
        forks: [['Public forks', forks.map(repo => ({ kind: 'fork', repo }))]],
        all: [['In progress', parallel], ['Recent commits', commits], ['Merged and closed', other]],
      };
      const parts = [];
      let remaining = limit, total = 0;
      for (const [title, rows] of sections[filter.value]) {
        const items = rows.filter(matches);
        total += items.length;
        if (!items.length || !remaining) continue;
        const list = group('living-list');
        parts.push(el('h2', title + (items.length > 1 ? ' (' + items.length + ')' : '')), list);
        for (const item of items.slice(0, remaining)) {
          list.append(item.kind === 'fork' ?
            group('living-card row between', link(item.repo + ' →', address(item.repo)),
              link('GitHub', githubURL(item.repo))) : card(item, snapshot));
          remaining--;
        }
      }
      if (!total) parts.push(note(term ? 'No matches in this view. Try another word or view.' : 'No work to show in this view yet.'));
      else if (total > limit) parts.push(button('Show more', () => { limit += 12; draw(); }));
      parts.push(group('row', link('All branches', githubURL(repo) + '/branches'),
        link('Pull requests', githubURL(repo) + '/pulls'), link('Forks', githubURL(repo) + '/forks')));
      result.replaceChildren(...parts);
    }
    filter.onchange = query.oninput = () => { limit = 12; draw(); };
    check.hidden = false;
    check.onclick = () => subscription.refresh();
    subscription = publicActivity.watch(root, root.toLowerCase() === project.origin.toLowerCase(), ({ data, last, busy, message }) => {
      check.disabled = !!busy;
      if (busy) {
        status.textContent = 'Checking public work on GitHub…';
        return;
      }
      if (!data) {
        status.textContent = message;
        snapshot = null;
        controls.hidden = true;
        for (const node of [label, result, related]) node.replaceChildren();
        return;
      }
      const { repo, gaps, projects, upstream } = data;
      status.textContent = 'Checked at ' + new Date(last).toLocaleTimeString() +
        ' · Updates about every ' + Math.ceil(data.interval / 60000) + ' min while open.' +
        (gaps.length ? ' Partial results · ' + gaps.join(' · ') : '');
      if (JSON.stringify(data) === JSON.stringify(snapshot)) return;
      snapshot = data;
      const tools = group('row', link(repo, githubURL(repo)),
        button('Copy Loom link', () => copyText(share(repo), tools), 'link'));
      if (upstream) tools.append(link('From ' + upstream + ' →', address(upstream)));
      label.replaceChildren(tools);
      if (data.description) label.append(note(data.description));
      controls.hidden = false;
      filter.options[2].textContent = 'Forks (' + data.forks.length + ')';
      related.replaceChildren();
      if (projects.length) related.append(el('h2', 'More public projects'),
        note('Recently updated projects mentioning Branchloom in their README. Anyone can publish one.'),
        group('row', ...projects.map(name => link(name + ' →', address(name)))));
      draw();
    });
    return subscription;
  }

  function preview(pin) {
    const node = group('stack hint');
    const title = link(pin.follow + ' · Living Loom →', address(pin.follow));
    const subscription = publicActivity.watch(pin.follow, false, ({ data, message, busy }) => {
      if (!data) return node.replaceChildren(title, note(busy ? 'Checking public work…' : message));
      const parallel = parallelWork(data);
      const current = [data.commits[0], ...parallel].find(item =>
        item?.repo === pin.repo && item.ref === pin.branch);
      const status = current && current.sha !== pin.revision ?
        'This branch changed. Your pin still points to ' + pin.revision.slice(0, 8) + '.' :
        'Pinned at ' + pin.revision.slice(0, 8) + '.';
      const latest = data.commits[0];
      node.replaceChildren(title, note(status + (data.gaps.length ? ' Partial results.' : '')));
      if (latest) node.append(el('strong', data.primary + ' · ' + (latest.title || latest.sha.slice(0, 8))));
      for (const item of parallel.slice(0, 3))
        node.append(link((item.title || item.ref) + ' · ' + (item.by || item.repo),
          item.number ? githubURL(data.repo) + '/pull/' + item.number : githubURL(item.repo) + '/tree/' + item.sha));
      if (parallel.length > 3) node.append(link('See all ' + parallel.length + ' in progress →', address(pin.follow)));
    });
    return { node, pin, stop: subscription.stop };
  }
  return { show, preview, reference };
})();
