'use strict';

// A read-only projection of the public activity window. Membership, references
// and lexical similarity are separate signals. Only membership lights a stitch.
const loomThreads = (() => {
  const github = (repo) => 'https://github.com/' + repo;
  const first = (value) => (typeof value === 'string' ? value.split(/[\r\n]/, 1)[0].slice(0, 180) : '');
  const time = (item) => Date.parse(item.date) || 0;

  // Treat optional commit trailers as claims. Never execute them or let
  // them establish ancestry, author identity or test results.
  function hints(value) {
    if (typeof value !== 'string' || value.length > 64000) return [];
    const block = value.trimEnd().split(/\r?\n[ \t]*\r?\n/).at(-1);
    const fields = [];
    for (const line of block.split(/\r?\n/)) {
      const match = /^(Thread|Intent|Outcome|Check|Remaining):[ \t]+(.{1,180})$/i.exec(line);
      if (!match || !match[2].trim()) continue;
      const key = match[1].toLowerCase();
      if (key === 'thread' && !/^[\p{L}\p{N}][\p{L}\p{N}_. -]{0,39}$/u.test(match[2])) continue;
      fields.push({key, value: match[2].trim()});
      if (fields.length === 8) break;
    }
    return fields;
  }

  // Keep bounded, explicit references, never the PR body. Only construct
  // GitHub URLs from validated identifiers. A reference is not adoption.
  function references(value, repo) {
    const text = typeof value === 'string' ? value.slice(0, 64000) : '';
    const result = new Map();
    function add(kind, name, url, revision = '') {
      if (result.size < 24 && !result.has(url)) result.set(url, { kind, name, url, revision });
    }
    for (const match of text.matchAll(
      /https:\/\/github\.com\/([\w.-]+\/[\w.-]+)(?:\/(issues|pull|commit|tree|blob)\/([\w-]+))?/gi,
    )) {
      const [, owner, type, id] = match;
      if (!validRepo(owner) || /^(?:user-attachments|features|marketplace|orgs|settings|topics)\//i.test(owner))
        continue;
      const local = owner.toLowerCase() === repo.toLowerCase();
      if (type === 'issues' && /^[1-9]\d{0,11}$/.test(id)) {
        add('idea', (local ? 'Issue' : owner) + ' #' + id, github(local ? repo : owner) + '/issues/' + id);
      } else if (type === 'pull' && /^[1-9]\d{0,11}$/.test(id)) {
        add(
          local ? 'reference' : 'external',
          (local ? 'PR' : owner) + ' #' + id,
          github(local ? repo : owner) + '/pull/' + id,
        );
      } else if (validSha(id)) {
        const before = text.slice(Math.max(0, match.index - 110), match.index);
        const title = before.match(/\[([^\]\n]{2,65})\]\($/)?.[1];
        const role = /\b(idea|request|propos\w*|suggest\w*|interaction|feedback|inspir\w*)\b/i.test(
          title || before.split(/[.\n]/).at(-1),
        );
        const kind = !local ? 'external' : role ? 'idea' : 'reference';
        add(kind, title || (local ? id.slice(0, 8) : owner), github(owner) + '/commit/' + id, id);
      } else if (!local) add('external', owner, github(owner));
    }
    for (const m of text.matchAll(
      /\b(?:fix(?:e[sd])?|clos(?:e[sd]?|ing)|resolv(?:e[sd]?|ing)|issue)\s+#([1-9]\d{0,11})\b/gi,
    ))
      add('idea', 'Issue #' + m[1], github(repo) + '/issues/' + m[1]);
    for (const m of text.matchAll(
      /https:\/\/(?:www\.)?(npmjs\.com\/package|pypi\.org\/project|crates\.io\/crates)\/((?:@[\w.-]+\/)?[\w.-]+)/gi,
    )) {
      if (!m[2].split('/').some((s) => s === '.' || s === '..'))
        add('external', m[2], 'https://' + m[1] + '/' + m[2]);
    }
    return [...result.values()];
  }

  // Prefer repeated scopes and labels. Fill remaining lanes from recurring
  // words or phrases, discounting boilerplate and the repository's own name.
  const noise = new Set(
    'add adds added adding allow avoid better ci chore feat group https http com www githubcom pr full replace run try via at as be by do if in is it no of on or so to up we go an off us our was are not also you from per out about after again all also and any are before between both bring build bump can change changes check clean commit create default does done each enable ensure existing files first fix fixes for from get give has have how improve include into issue its keep latest let main make merge merged more move new now only open other out over pull remove rename repo repository request requests same set should show small some start support test tests than that the their then these this through update updates use using version when which while will with work your'.split(
      ' ',
    ),
  );
  function terms(item, repo, hints) {
    const tokens = new Map();
    const put = (name, weight) => {
      const key = name.toLowerCase();
      if (!tokens.has(key) || tokens.get(key).weight < weight) tokens.set(key, { key, name, weight });
    };
    for (const hint of hints) if (hint.key === 'thread') put(hint.value, 4);
    const title = first(item.title || item.ref)
      .replace(/^merge (pull request|branch) .*/i, '')
      .replace(/https?:\/\/\S+/g, '');
    // Bot PRs often repeat tool names or versions dozens of times.
    if (/^bump .+ from .+ to /i.test(first(item.title)) || item.labels?.includes('dependencies')) {
      put('Dependencies', 1.75);
      return tokens;
    }
    for (const label of item.labels || [])
      if (label.length <= 26 && !/\b(spam|automation|do not merge|invalid|duplicate|wontfix)\b/i.test(label))
        put(label, 1.75);
    const scope = title.match(/^\w+\(([\w.-]{2,24})\)!?:/);
    if (scope) put(scope[1], 2);
    const [owner, name] = repo.toLowerCase().split('/');
    let last = '';
    for (const word of title.match(/[\p{L}][\p{L}\p{N}]+/gu) || []) {
      const key = word.toLowerCase();
      if (key === owner || key === name || noise.has(key) || word.length > 25 || /^[a-f0-9]{7,}$/i.test(word)) {
        last = '';
        continue;
      }
      put(word, 1);
      if (last && last.length + word.length < 26) put(last + ' ' + word, 1.45);
      last = word;
    }
    return tokens;
  }

  function classify(events, repo) {
    const remaining = new Set(events),
      groups = [];
    const words = new Map(events.map((e) => [e, terms(e.item, repo, e.hints)]));
    const minimum = Math.max(2, Math.ceil(events.length * 0.032));
    while (remaining.size && groups.length < 4) {
      const votes = new Map();
      for (const event of remaining) {
        for (const token of words.get(event).values()) {
          if (!votes.has(token.key)) votes.set(token.key, { ...token, score: 0, hits: [] });
          const vote = votes.get(token.key);
          vote.hits.push(event);
          vote.score += token.weight;
        }
      }
      const best = [...votes.values()]
        .filter((v) => v.hits.length >= minimum)
        .sort((a, b) => b.score - a.score || a.key.localeCompare(b.key))[0];
      if (!best) break;
      for (const event of best.hits) {
        event.t = groups.length;
        remaining.delete(event);
      }
      groups.push(best.name[0].toUpperCase() + best.name.slice(1));
    }
    if (remaining.size) {
      for (const event of remaining) event.t = groups.length;
      groups.push(groups.length ? 'Other work' : repo.split('/')[1]);
    }
    return groups;
  }

  // Fold a PR's first-parent sequence only when both ends meet in the
  // observed graph. Never guess ancestry from dates, titles or branch names.
  function mergeMembers(commit, commits) {
    if (commit?.parents?.length !== 2) return [];
    const [base, tip] = commit.parents;
    const ancestors = new Set([base]);
    let sha = base;
    while ((sha = commits.get(sha)?.parents?.[0]) && !ancestors.has(sha)) ancestors.add(sha);
    const result = [];
    let cursor = commits.get(tip);
    while (
      cursor &&
      !ancestors.has(cursor.sha) &&
      cursor.parents?.length === 1 &&
      result.length < commits.size
    ) {
      result.unshift(cursor);
      cursor = commits.get(cursor.parents[0]);
    }
    return cursor && ancestors.has(cursor.sha) ? result : [];
  }

  function project(data) {
    const { primary, repo, issues, commits, lines, requests } = data;
    const history = new Map(commits.map((item) => [item.sha, item]));
    const folded = new Set(),
      events = [],
      seen = new Set();
    function append(item, sha, status, members = []) {
      const id =
        item.kind === 'request'
          ? 'pr-' + item.number
          : item.kind === 'issue'
            ? 'issue-' + item.number
            : item.kind + '-' + item.repo + '-' + sha;
      if (seen.has(id)) return;
      seen.add(id);
      const isPR = item.kind === 'request',
        idea = item.kind === 'issue';
      const lit = !idea && (item.kind === 'commit' || (isPR && status === 'Merged' && history.has(sha)));
      const when = isPR && status === 'Merged' ? item.mergedAt || item.date : item.date;
      const title = first(item.title || item.ref) || (sha || '').slice(0, 8);
      const url = idea
        ? github(repo) + '/issues/' + item.number
        : isPR
          ? github(repo) + '/pull/' + item.number
          : github(item.repo) + '/commit/' + sha;
      events.push({
        id,
        item,
        sha,
        status,
        title,
        url,
        lit,
        idea,
        members,
        hints: [...new Set([item, history.get(sha), ...members])].flatMap((record) =>
          (record?.hints || []).map((hint) => ({ ...hint, sha: record.sha }))).slice(0, 24),
        date: when || '',
        label: item.number ? '#' + item.number + ' ' + title : title,
        open: status === 'Open' || status === 'Draft',
        side: !lit && !idea,
        repo: lit ? repo : item.repo,
        kind: 'p',
        fs: [],
        cs: [],
        links: [],
      });
    }
    for (const pr of requests) {
      const merged = pr.state === 'Merged' && primary && pr.target === primary;
      const commit = merged && history.get(pr.merge);
      const members = mergeMembers(commit, history);
      if (commit) {
        folded.add(commit.sha);
        for (const member of members) folded.add(member.sha);
      }
      append(
        pr,
        merged ? pr.merge : pr.sha,
        merged ? 'Merged' : pr.state === 'Merged' ? 'Merged into ' + pr.target : pr.state,
        members,
      );
    }
    for (const item of commits) if (!folded.has(item.sha)) append(item, item.sha, 'On ' + primary);
    for (const item of lines)
      if (!history.has(item.sha)) append(item, item.sha, item.repo === repo ? 'Branch' : 'Fork');
    for (const item of issues) append(item, '', 'Open issue');

    // Reserve room for each class so a busy fork network cannot bury the
    // default branch or the people who reported a need.
    const newest = events.sort((a, b) => time(b) - time(a) || a.id.localeCompare(b.id));
    const main = newest.filter((e) => e.lit);
    const head = main.find((e) => e.sha === commits[0]?.sha);
    const recent = main.slice(0, 65);
    if (head && !recent.includes(head)) recent[64] = head;
    const pool = [
      ...recent,
      ...newest.filter((e) => e.idea).slice(0, 20),
      ...newest.filter((e) => e.open && !e.idea).slice(0, 20),
      ...newest.filter((e) => e.item.kind === 'branch').slice(0, 12),
      ...newest.filter((e) => !e.lit && !e.open && !e.idea && e.item.kind === 'request').slice(0, 12),
    ];
    pool.sort((a, b) => time(a) - time(b) || a.id.localeCompare(b.id));
    const goals = classify(pool, repo);
    pool.forEach((e, n) => {
      e.n = n;
      e.x = (n + 0.5) / pool.length;
      e.w = 1 / pool.length;
    });
    const sources = new Map();
    for (const event of pool) {
      const item = event.item;
      const links = [item, history.get(event.sha), ...event.members].flatMap((v) => v?.sources || []);
      if (event.idea) links.unshift({ kind: 'idea', name: event.title, url: event.url });
      if (item.repo && item.repo !== repo && validSha(item.sha))
        links.push({
          kind: 'external',
          name: item.repo,
          url: github(item.repo) + '/commit/' + item.sha,
          revision: item.sha,
        });
      for (const ref of links) {
        if (!ref.url || (!event.idea && ref.url === event.url) || (ref.revision && ref.revision === event.sha))
          continue;
        if (!sources.has(ref.url)) {
          const issue = pool.find((e) => e.idea && e.url === ref.url);
          sources.set(ref.url, {
            ...ref,
            id: ref.url,
            items: [],
            issue,
            name: issue?.title || ref.name,
            x: event.x,
            t: event.t,
          });
        }
        const source = sources.get(ref.url);
        if (!source.items.includes(event.n)) source.items.push(event.n);
        if (ref.kind === 'idea') source.kind = 'idea';
      }
    }
    const inputs = [...sources.values()];
    for (const a of inputs) {
      a.label = a.name;
      a.abbr = a.name.length > 21 ? a.name.slice(0, 20) + '…' : a.name;
      if (a.kind === 'external' && a.revision) a.abbr += ' · ' + a.revision.slice(0, 7);
      for (const n of a.items) pool[n].links.push(a);
    }
    return { events: pool, goals, inputs, history, total: events.length };
  }
  // Match immutable commits (including PR members) or exact issue and
  // request URLs. A fork listing or a similar title never implies a match.
  function anchors(event) {
    const urls = [event.url];
    if (event.lit) {
      for (const sha of [event.sha, ...event.members.map(m => m.sha)])
        urls.push(github(event.repo) + '/commit/' + sha);
    }
    return [...new Set(urls)];
  }
  return { project, references, hints, anchors };
})();
