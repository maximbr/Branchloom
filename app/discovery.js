'use strict';

// Remote manifests are data. Never load scripts from forks.
function parseManifest(source) {
  const match = source.trim().match(/^const project\s*=\s*(\{[\s\S]*\});$/);
  if (!match) throw Error('Unreadable manifest');
  const meta = JSON.parse(match[1]);
  if (![meta.id, meta.protocol, meta.process, meta.intent].every(isText))
    throw Error('Incomplete manifest');
  return meta;
}

async function github(path) {
  const response = await fetch('https://api.github.com/repos/' + path, {
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error('GitHub ' + response.status);
  return response.json();
}

async function pagesOf(repo, endpoint, consume) {
  for (let page = 1; ; page++) {
    const batch = await github(repo + '/' + endpoint + '?per_page=100&page=' + page);
    for (const row of batch) await consume(row);
    if (batch.length < 100) break;
  }
}

async function rawFile(repo, ref, file) {
  const response = await fetch(
    'https://raw.githubusercontent.com/' + repo + '/' + encodeURIComponent(ref) + '/.branchloom/' + file,
    { cache: 'no-store', signal: AbortSignal.timeout(12000) },
  );
  if (!response.ok) throw Error('File ' + response.status);
  const value = await response.text();
  if (value.length > 2000000) throw Error('Record over 2 MB');
  return value;
}

async function scanNetwork(progress) {
  const queue = new Map();
  function add(repo, ref = 'HEAD') {
    if (/^[\w-]+\/[\w.-]+$/.test(repo) && !queue.has(repo.toLowerCase()))
      queue.set(repo.toLowerCase(), { repo, ref });
  }
  add(project.origin);
  for (const repo of project.registered) add(repo);
  const result = { time: now(), repos: [], items: [], errors: [] };
  for (const { repo, ref } of queue.values()) {
    progress(repo);
    const summary = { repo, branches: 0, status: 'Unknown' };
    result.repos.push(summary);
    try {
      const meta = parseManifest(await rawFile(repo, ref, 'manifest.js'));
      summary.status = compatibility({ ...meta, project: meta.id, events: [] });
      summary.intent = meta.intent;
      summary.version = meta.protocol + ' · ' + meta.process;
    } catch (error) {
      result.errors.push(repo + ' manifest · ' + error.message);
    }
    try {
      await pagesOf(repo, 'branches', async (branch) => {
        if (!branch.name.startsWith('branchloom/')) return;
        summary.branches++;
        try {
          const sha = branch.commit.sha;
          const raw = JSON.parse(await rawFile(repo, sha, 'contribution.json'));
          const legacy = compatibility(raw) === 'Legacy';
          const record = legacy ? await migrate(raw) : validate(raw);
          result.items.push({
            record,
            repo,
            branch: branch.name,
            location: 'https://github.com/' + repo + '/tree/' + sha,
            legacy,
          });
        } catch (error) {
          result.errors.push(repo + ' ' + branch.name + ' · ' + error.message);
        }
      });
      await pagesOf(repo, 'forks', (fork) => add(fork.full_name, fork.default_branch));
    } catch (error) {
      result.errors.push(repo + ' · ' + error.message);
      if (/403|429/.test(error.message)) break;
    }
  }
  return result;
}

// Only collapse identical checkpoints. Distinct tips on the same line remain visible.
function uniqueItems(items) {
  const found = new Map();
  for (const item of items) {
    const key = item.record.id + '@' + latest(item.record).id;
    const existing = found.get(key);
    if (!existing) found.set(key, { ...item, locations: item.location ? [item.location] : [] });
    else if (item.location && !existing.locations.includes(item.location)) {
      existing.locations.push(item.location);
      existing.location ||= item.location;
      existing.repo ||= item.repo;
    }
  }
  return [...found.values()];
}

function compareIntents(items) {
  const stop = new Set([
    'that',
    'this',
    'from',
    'with',
    'have',
    'what',
    'when',
    'could',
    'would',
    'their',
    'they',
    'someone',
    'should',
    'branchloom',
  ]);
  const groups = items.map(
    (item) =>
      new Set(
        (
          aim(stateOf(item.record))
            .toLowerCase()
            .match(/[\p{L}\p{N}]{4,}/gu) || []
        ).filter((w) => !stop.has(w)),
      ),
  );
  return [...groups[0]].filter((word) => groups.every((group) => group.has(word))).slice(0, 6);
}
