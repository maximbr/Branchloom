'use strict';

// Public observations are separate from handoffs. A Git ref is neither a
// checkpoint nor evidence that the project has approved a change.
const publicActivity = (() => {
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  const visible = r => validRepo(r?.full_name) && r.private === false &&
    (!r.visibility || r.visibility === 'public');
  const text = value => typeof value === 'string' ? value.split(/[\r\n]/)[0].slice(0, 280) : '';
  const author = user => text(user?.login) ? '@' + text(user.login) : '';
  const key = (repo, ref, sha) => JSON.stringify([repo.toLowerCase(), ref, sha]);
  const directory = 'search/repositories?q=branchloom+in:readme+is:public&sort=updated&per_page=12';
  const minute = 60000;
  // Reserve part of the anonymous GitHub allowance for other project reads.
  const budget = 20, perRequest = 80000;
  let limitedUntil = 0;

  function summary(c) {
    return { title: text(c.commit?.message), by: author(c.author) || text(c.commit?.author?.name),
      date: text(c.commit?.committer?.date) };
  }

  // Extract immutable source identifiers only. A citation is weaker than
  // membership in the default branch and never authorizes importing anything.
  function citations(message) {
    if (!isText(message)) return [];
    const refs = new Map();
    for (const match of message.slice(0, 64000).matchAll(
      /(?:https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:commit|tree|blob)\/|\(cherry picked from commit )([a-f0-9]{40})(?![\w-])/gi)) {
      if (match[1] && !validRepo(match[1])) continue;
      const sha = match[2].toLowerCase();
      refs.set(sha, { sha, repo: match[1] || refs.get(sha)?.repo || '' });
      if (refs.size === 32) break;
    }
    return [...refs.values()];
  }

  async function readPublic(url, signal) {
    if (signal.aborted) throw signal.reason;
    if (Date.now() < limitedUntil) throw Error('GitHub is limiting requests.');
    const response = await fetch('https://api.github.com/' + url, {
      credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store',
      signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
    });
    const retry = Number(response.headers.get('retry-after'));
    const exhausted = response.headers.get('x-ratelimit-remaining') === '0';
    if (response.status === 429 || response.status === 403 || exhausted) {
      const reset = exhausted && Number(response.headers.get('x-ratelimit-reset')) * 1000;
      limitedUntil = Math.max(limitedUntil, reset || 0, Date.now() + (retry || 60) * 1000);
    }
    if (!response.ok) throw Error('GitHub ' + response.status);
    return { data: await response.json(), more: /rel="next"/.test(response.headers.get('link') || '') };
  }

  // The query is typed separately. Never turn an idea or handoff into a
  // public search request. Results are descriptions, not executable inputs.
  async function search(words, signal) {
    const query = words.trim();
    if (!query || query.length > 120) throw Error('Enter up to 120 characters.');
    const { data } = await readPublic('search/repositories?q=' +
      encodeURIComponent(query + ' is:public archived:false') + '&per_page=6', signal);
    return { partial: !!data.incomplete_results, items: data.items.filter(visible).slice(0, 6).map(r => ({
      repo: r.full_name, description: text(r.description), pushed: text(r.pushed_at).slice(0, 10),
      license: text(r.license?.spdx_id), language: text(r.language),
    })) };
  }

  // Resolve the selected contribution only on demand. A later code commit on
  // the same branch must never replace the author’s handoff as the source.
  async function contributionHistory(repo, head, id) {
    if (!validRepo(repo) || !validSha(head) || !validId(id)) throw Error('Invalid contribution.');
    const file = '.branchloom/contributions/' + id + '.json';
    const query = new URLSearchParams({ sha: head, path: file, per_page: '100' });
    const { data, more } = await readPublic('repos/' + repo + '/commits?' + query, AbortSignal.timeout(12000));
    if (!Array.isArray(data) || !data.length || data.some(row => !validSha(row?.sha)))
      throw Error('No matching commits.');
    return { file, shas: [...new Set(data.map(row => row.sha))], more };
  }

  // Inspect only the pinned public project. Never submit draft text to GitHub.
  // Favor explicitly credited work, then shared terms, then recent checkpoints.
  async function feedbackThreads(record, signal, read = rawFile) {
    if (!isFeedback(record) || !validSha(record.flow.revision)) throw Error('Check the feedback source.');
    const { repo, revision } = record.flow;
    const base = 'repos/' + repo + '/';
    const directory = '.branchloom/contributions';
    const { data } = await readPublic(base + 'contents/' + directory + '?ref=' + revision, signal);
    if (!Array.isArray(data)) throw Error('No contribution list.');
    const ids = data.filter(row => row?.type === 'file' && isText(row.name) && row.name.endsWith('.json'))
      .map(row => row.name.slice(0, -5)).filter(id => validId(id) && id !== record.id);
    const parents = new Set(record.parents.map(parent => parent.id));
    const words = value => new Set(value.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []);
    const goal = words(titleOf(stateOf(record)));
    const results = await Promise.allSettled(ids.sort((a, b) => parents.has(b) - parents.has(a)).slice(0, 8).map(async id => {
      const file = 'contributions/' + id + '.json';
      const source = validate(JSON.parse(await read(repo, revision, file)));
      if (source.id !== id || source.project !== project.id || source.flow?.visibility !== 'public' ||
          (source.flow.kind === 'branch' && !same(source.flow.repo, repo)) ||
          !['Compatible', 'Extended'].includes(compatibility(source))) throw Error('Unverified handoff.');
      const state = stateOf(source);
      const event = source.events.findLast(e => e.kind !== 'visit');
      if (!event) throw Error('No stage.');
      const stage = confirmedStage(source) || event.stage;
      // Old feedback often opens with a long story. Prefer the confirmed
      // contributor's exact words for this stage when there is no title.
      const quote = state.confirmed.has(stage) && state.reviews.get(stage)?.quote1;
      const title = !state.title?.trim() && quote?.length >= 12 ? quote.slice(0, 100) : titleOf(state);
      const overlap = [...words(title)].filter(w => goal.has(w)).length;
      return { id, file, title, stage, parent: parents.has(id), overlap,
        at: Date.parse(event.at) || 0 };
    }));
    const rows = results.filter(r => r.status === 'fulfilled').map(r => r.value);
    if (!rows.length && results.length) throw Error('Could not verify handoffs.');
    rows.sort((a, b) => b.parent - a.parent || b.overlap - a.overlap || b.at - a.at);
    return Promise.all(rows.slice(0, 2).map(async row => {
      const path = '.branchloom/' + row.file;
      const query = new URLSearchParams({ sha: revision, path, per_page: '1' });
      try {
        const { data } = await readPublic(base + 'commits?' + query, signal);
        if (validSha(data[0]?.sha)) row.date = summary(data[0]).date;
      } catch (error) {
        if (signal.aborted) throw error;
      }
      return { ...row, url: 'https://github.com/' + repo + '/blob/' + revision + '/' + path };
    }));
  }

  async function pinHead(repo, signal) {
    if (!validRepo(repo)) throw Error('Invalid project.');
    const { data } = await readPublic('repos/' + repo + '/commits/HEAD', signal);
    if (!validSha(data.sha)) throw Error('No commit available.');
    return data.sha;
  }

  const labels = item => (item.labels || []).slice(0, 8).map(l => text(l.name)).filter(Boolean);

  // Read file lists only on demand. A PR branch may move during the read.
  // Recheck both tips and derive the URLs from validated identifiers.
  async function changes(repo, item, signal) {
    if (!validRepo(repo)) throw Error('Invalid project.');
    const path = 'repos/' + repo;
    let files, commits, partial;
    if (item.kind === 'request') {
      if (!Number.isSafeInteger(item.number) || item.number < 1 || !validSha(item.headSha) || !validSha(item.baseSha))
        throw Error('This request has no readable comparison. Open it on GitHub.');
      const endpoint = path + '/pulls/' + item.number;
      const result = await readPublic(endpoint + '/files?per_page=100', signal);
      const revisions = await readPublic(endpoint + '/commits?per_page=100', signal);
      const { data: current } = await readPublic(endpoint, signal);
      if (current.head?.sha !== item.headSha || current.base?.sha !== item.baseSha)
        throw Error('This comparison changed. Check the project again.');
      files = result.data;
      commits = revisions.data;
      partial = result.more || revisions.more || current.changed_files !== files.length || current.commits !== commits.length;
    } else {
      if (!validSha(item.sha) || !validRepo(item.repo)) throw Error('No readable revision.');
      const result = await readPublic('repos/' + item.repo + '/commits/' + item.sha + '?per_page=100', signal);
      if (result.data.sha !== item.sha) throw Error('Unexpected revision.');
      files = result.data.files;
      commits = [result.data];
      partial = result.more;
    }
    return { partial, files: files.slice(0, 100).map(f => ({
      name: isText(f.filename) ? f.filename : '', added: f.additions, removed: f.deletions, status: text(f.status),
      patch: typeof f.patch === 'string' ? f.patch.slice(0, 4096) : '',
    })), commits: commits.filter(c => validSha(c.sha)).slice(0, 100).map(c => ({ sha: c.sha, ...summary(c) })) };
  }

  async function scan(root, signal, discover = false, previous) {
    if (!validRepo(root)) throw Error('Enter a public GitHub repository as owner/repository.');
    const gaps = new Set();
    let count = 0;
    const path = repo => 'repos/' + repo;

    async function get(url) {
      if (count >= budget) throw Error('Request budget reached.');
      count++;
      return readPublic(url, signal);
    }

    // Follow pagination only on our fixed endpoint. Never fetch a supplied URL.
    async function list(repo, endpoint, label, pages = 1) {
      const rows = [];
      try {
        for (let page = 1; page <= pages; page++) {
          const sep = endpoint.includes('?') ? '&' : '?';
          const { data, more } = await get(path(repo) + '/' + endpoint + sep + 'per_page=100&page=' + page);
          if (!Array.isArray(data)) throw Error('Invalid list');
          rows.push(...data.filter(Boolean));
          if (!more) break;
          if (page === pages) gaps.add(label + ' · more on GitHub');
        }
      } catch (error) {
        if (signal.aborted) throw error;
        gaps.add(label + ' · unavailable');
      }
      return rows;
    }
    const { data: meta } = await get(path(root));
    if (!visible(meta) || !same(root, meta.full_name)) throw Error('No public repository found.');
    const repo = meta.full_name;
    const primary = text(meta.default_branch);
    const branches = name => list(name, 'branches', name + ' branches', 3);
    const [refs, open, closed, forks, inbox] = await Promise.all([
      branches(repo),
      list(repo, 'pulls?state=open&sort=updated&direction=desc', 'Open requests', 2),
      list(repo, 'pulls?state=closed&sort=updated&direction=desc', 'Past requests'),
      list(repo, 'forks?sort=newest', 'Forks', 2),
      meta.has_issues ? list(repo, 'issues?state=open&sort=updated&direction=desc', 'Open issues') : [],
    ]);
    // GitHub includes pull requests in this endpoint. Keep issue text out of
    // commands and links. Only the observed account can supply attribution.
    const issues = [];
    for (const item of inbox) {
      if (item.pull_request || item.state !== 'open') continue;
      const { number, id, user, updated_at: date, title } = item;
      if (!Number.isSafeInteger(number) || number < 1 || !Number.isSafeInteger(id) || id < 1 ||
          !isText(title) || !title.trim() || !isText(date) || !Number.isFinite(Date.parse(date))) {
        gaps.add('Some issue details unavailable');
        continue;
      }
      const by = validOwner(user?.login) && user.login !== 'ghost' ? author(user) : '';
      issues.push({ kind: 'issue', repo, number, id, by, date, title, labels: labels(item) });
    }
    const main = refs.find(b => b.name === primary);
    const projects = [];
    async function findProjects() {
      try {
        const { data } = await get(directory);
        if (data.incomplete_results) gaps.add('Project search incomplete');
        for (const r of data.items)
          if (visible(r) && !same(repo, r.full_name)) projects.push(r.full_name);
      } catch (error) {
        if (signal.aborted) throw error;
        gaps.add('Related projects unavailable');
      }
    }
    const unique = new Map(forks.filter(visible).map(f => [f.full_name.toLowerCase(), f]));
    const activeForks = [...unique.values()].sort((a, b) => text(b.pushed_at).localeCompare(text(a.pushed_at)));
    // Rank by last push, never by a branch prefix, PR, star count or tool.
    // Retain links even for forks outside the automatic inspection window.
    const trees = new Map([[repo, refs]]);
    const inspect = activeForks.slice(0, 6);
    if (activeForks.length > inspect.length) gaps.add('Branches in the 6 most recently pushed listed forks only');
    async function loadForks() {
      for (let i = 0; i < inspect.length; i += 3) {
        await Promise.all(inspect.slice(i, i + 3).map(async f => {
          trees.set(f.full_name, await branches(f.full_name));
        }));
      }
    }
    const commits = [];
    async function history() {
      if (!validSha(main?.commit?.sha) && !refs.length && meta.size === 0) return;
      try {
        const sha = validSha(main?.commit?.sha) ? '&sha=' + main.commit.sha : '';
        const { data, more } = await get(path(repo) + '/commits?per_page=100' + sha);
        if (more) gaps.add('Latest 100 default-branch commits only');
        for (const c of data) {
          if (validSha(c?.sha)) commits.push({ kind: 'commit', repo, ref: primary, sha: c.sha,
            cites: citations(c.commit?.message), sources: loomThreads.references(c.commit?.message, repo),
            hints: loomThreads.hints(c.commit?.message),
            parents: (c.parents || []).map(p => p.sha).filter(validSha), ...summary(c) });
        }
      } catch (error) {
        if (signal.aborted) throw error;
        gaps.add('Recent commits unavailable');
      }
    }
    await Promise.all([history(), loadForks(), discover && findProjects()]);
    const requests = [], lines = [], represented = new Set(), numbers = new Set();
    for (const pr of [...open, ...closed]) {
      if (!Number.isSafeInteger(pr.number) || pr.number < 1 || numbers.has(pr.number)) continue;
      numbers.add(pr.number);
      const head = pr.head;
      const source = visible(head?.repo) && validSha(head.sha) ? head.repo.full_name : '';
      const state = pr.merged_at ? 'Merged' : pr.state === 'closed' ? 'Closed' : pr.draft ? 'Draft' : 'Open';
      // A reused branch is independent as soon as its SHA changes.
      if (source && (pr.state === 'open' || (pr.merged_at && pr.base?.ref === primary)))
        represented.add(key(source, head.ref, head.sha));
      requests.push({ kind: 'request', number: pr.number, state, title: text(pr.title),
        sources: loomThreads.references([text(pr.title), pr.body].join(' '), repo),
        labels: labels(pr),
        mergedAt: text(pr.merged_at), baseSha: text(pr.base?.sha), headSha: text(head?.sha),
        merge: pr.merged_at && validSha(pr.merge_commit_sha) ? pr.merge_commit_sha : '',
        cites: pr.merged_at && pr.base?.ref === primary ? citations(pr.body) : [],
        repo: source, sha: source ? head.sha : '', ref: source ? text(head.ref) : '',
        target: text(pr.base?.ref), by: author(pr.user), date: text(pr.updated_at) });
    }
    const upstream = new Map(refs.map(b => [b.name, b.commit?.sha]));
    for (const name of [repo, ...inspect.map(f => f.full_name)]) {
      const seen = new Set();
      for (const b of trees.get(name)) {
        if (seen.has(b.name)) continue;
        seen.add(b.name);
        const sha = b.commit?.sha;
        if (!validSha(sha) || !text(b.name)) { gaps.add(name + ' · invalid branch'); continue; }
        if (name === repo && b.name === primary) {
          if (!commits.length) commits.push({ kind: 'commit', repo, ref: primary, sha });
          continue;
        }
        if (name !== repo && upstream.get(b.name) === sha) continue;
        if (!represented.has(key(name, b.name, sha))) {
          lines.push({ kind: 'branch', repo: name, ref: b.name, sha });
        }
      }
    }
    // Branch listings have no subject or author. Give changed heads priority
    // and reuse only immutable summaries for still-public refs in this tab.
    const prior = new Map((previous?.lines || []).map(b => [key(b.repo, b.ref, b.sha), b]));
    const pending = [], changed = [];
    for (const line of lines) {
      const old = prior.get(key(line.repo, line.ref, line.sha));
      if (old?.title) Object.assign(line, old);
      else if (previous && !old) changed.push(line);
      else pending.push(line);
    }
    const details = [...changed, ...pending].slice(0, Math.min(3, budget - count));
    await Promise.all(details.map(async line => {
      try {
        const { data } = await get(path(line.repo) + '/commits?per_page=1&sha=' + line.sha);
        if (data[0]?.sha === line.sha) {
          const message = data[0].commit?.message;
          Object.assign(line, summary(data[0]), {
            hints: loomThreads.hints(message), sources: loomThreads.references(message, line.repo),
          });
        }
      } catch (error) {
        if (signal.aborted) throw error;
        gaps.add('Some commit details unavailable');
      }
    }));
    if (limitedUntil > Date.now()) gaps.add('GitHub is limiting requests');
    lines.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return { repo, primary, description: text(meta.description), projects,
      upstream: visible(meta.parent) ? meta.parent.full_name : '',
      forks: activeForks.map(f => f.full_name), commits, requests, issues, lines, gaps: [...gaps],
      interval: Math.max(10 * minute, count * perRequest) };
  }

  // One foreground subscription. Release it on navigation, including in-flight
  // reads. Catch up on return without repeatedly polling on tab switches.
  function watch(repo, discover, update) {
    const controller = new AbortController();
    const { signal } = controller;
    let timer, previous, busy = false, last = 0;
    async function refresh() {
      if (busy || signal.aborted || document.hidden) return;
      clearTimeout(timer);
      if (navigator.onLine === false) return update({ message: 'Offline. Reconnecting automatically.' });
      if (Date.now() < limitedUntil) {
        update({ message: 'GitHub is limiting requests. Retrying after ' + new Date(limitedUntil).toLocaleTimeString() + '.' });
        timer = setTimeout(refresh, limitedUntil - Date.now() + 1000);
        return;
      }
      busy = true;
      let interval = 5 * minute;
      update({ busy });
      try {
        const data = await scan(repo, signal, discover, previous);
        if (signal.aborted || navigator.onLine === false) return;
        previous = data;
        interval = Math.max(data.interval, limitedUntil - Date.now() + 1000);
        last = Date.now();
        update({ data, last });
      } catch (error) {
        if (signal.aborted) return;
        previous = null;
        const limited = limitedUntil > Date.now();
        if (limited) interval = limitedUntil - Date.now() + 1000;
        const message = limited ? 'GitHub is limiting requests.' :
          /404|No public/.test(error.message) ? 'No public repository found. Check the name and visibility.' :
            'Couldn’t check this project on GitHub.';
        update({ message: message + ' Retrying automatically.' });
      } finally {
        busy = false;
        if (!signal.aborted) timer = setTimeout(refresh, interval);
      }
    }
    function resume() {
      if (!document.hidden && Date.now() - last >= minute) refresh();
    }
    document.addEventListener('visibilitychange', resume, { signal });
    window.addEventListener('focus', resume, { signal });
    window.addEventListener('pageshow', resume, { signal });
    window.addEventListener('online', () => refresh(), { signal });
    window.addEventListener('offline', () => update({ message: 'Offline. Reconnecting automatically.' }), { signal });
    refresh();
    return { refresh, stop() { controller.abort(); clearTimeout(timer); } };
  }
  return { scan, changes, watch, search, pinHead, contributionHistory, feedbackThreads };
})();
