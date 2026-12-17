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

async function scanNetwork(progress, root = project.origin, rootOnly = false) {
  const queue = new Map();
  function add(repo, defaultBranch) {
    if (validRepo(repo) && !queue.has(repo.toLowerCase()))
      queue.set(repo.toLowerCase(), { repo, defaultBranch });
  }
  if (!validRepo(root)) throw Error('Enter a public repository as owner/repo.');
  add(root);
  if (!rootOnly && root === project.origin) for (const repo of project.registered) add(repo);
  const result = { time: now(), rootOnly, repos: [], items: [], errors: [] };
  for (const { repo, defaultBranch } of queue.values()) {
    progress(repo);
    const summary = { repo, branches: 0, status: 'Unknown' };
    result.repos.push(summary);
    // A merged handoff may outlive its contribution branch. Fork listings already
    // supply the default branch name. Resolve it for roots instead of assuming main.
    let primary = defaultBranch;
    try {
      primary ||= (await github(repo)).default_branch;
    } catch (error) {
      result.errors.push(repo + ' default branch · ' + error.message);
    }
    try {
      const meta = projectManifest(await rawFile(repo, primary || 'HEAD', 'manifest.js'));
      summary.status = meta.extensions.length ? 'Extended' : 'Compatible';
      summary.intent = meta.intent;
      summary.version = meta.protocol + ' · ' + meta.process;
    } catch (error) {
      result.errors.push(repo + ' manifest · ' + error.message);
    }
    try {
      await pagesOf(repo, 'branches', async (branch) => {
        const onDefault = branch.name === primary;
        if (!onDefault && !branch.name.startsWith('branchloom/')) return;
        const sha = branch.commit.sha;
        const report = (error) => result.errors.push(repo + ' ' + branch.name + ' · ' + error.message);
        if (!validSha(sha)) return report(Error('Missing branch commit.'));
        const loaded = new Set();
        async function read(id) {
          const file = id ? 'contributions/' + id + '.json' : 'contribution.json';
          try {
            const raw = JSON.parse(await rawFile(repo, sha, file));
            const legacy = compatibility(raw) === 'Legacy';
            const record = legacy ? await migrate(raw) : validate(raw);
            if (id && record.id !== id) throw Error('Contribution ID mismatch');
            if (!loaded.has(record.id)) {
              loaded.add(record.id);
              result.items.push({ record, repo, branch: branch.name, onDefault, legacy,
                location: 'https://github.com/' + repo + '/tree/' + sha });
            }
          } catch (error) {
            if (error.message === 'File 404' && (!id || !onDefault)) return;
            report(Error(file + ' · ' + error.message));
          }
        }
        if (onDefault) {
          try {
            const files = await github(repo + '/contents/.branchloom/contributions?ref=' + sha);
            if (!Array.isArray(files)) throw Error('Invalid contributions directory');
            if (files.length >= 1000) report(Error('GitHub directory limit reached. Results may be partial.'));
            const ids = files.filter(f => f?.type === 'file' && typeof f.name === 'string' &&
              f.name.endsWith('.json')).map(f => f.name.slice(0, -5)).filter(validId);
            for (let i = 0; i < ids.length; i += 6)
              await Promise.all(ids.slice(i, i + 6).map(read));
          } catch (error) {
            if (error.message !== 'GitHub 404') report(error);
          }
          await read();
        } else {
          const id = branch.name.slice('branchloom/'.length);
          if (validId(id)) await read(id);
          if (!loaded.size) await read();
        }
        if (loaded.size) summary.branches++;
      });
      if (!rootOnly) await pagesOf(repo, 'forks', (fork) => add(fork.full_name, fork.default_branch));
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
    const key = canonical(item.record);
    const existing = found.get(key);
    if (!existing) found.set(key, { ...item, locations: item.location ? [item.location] : [] });
    else if (item.location && !existing.locations.includes(item.location)) {
      // Prefer the merged copy in the same project. A fork cannot redirect the root.
      if (!existing.location || (item.onDefault && !existing.onDefault && existing.repo === item.repo)) {
        existing.locations.unshift(item.location);
        Object.assign(existing, { repo: item.repo, branch: item.branch,
          onDefault: item.onDefault, location: item.location });
      } else existing.locations.push(item.location);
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

// A repository can have its own project ID. Check the process independently of that ID.
function projectManifest(source) {
  const meta = parseManifest(source);
  if (!validId(meta.id) || !meta.intent.trim() || (meta.name !== undefined && !isText(meta.name)) ||
      meta.protocol !== project.protocol || meta.process !== processId ||
      !Array.isArray(meta.extensions) ||
      !meta.extensions.every((x) => x && isText(x.id) && isText(x.version) && x.required === false))
    throw Error('This project requires a different Branchloom version or extension.');
  return meta;
}

function parseAddress(raw) {
  const value = raw.trim().replace(/^https:\/\/github\.com\//i, '').replace(/\/$/, '').replace(/\.git$/, '');
  if (!validRepo(value) && !validOwner(value)) throw Error('Enter a GitHub username or owner/repository.');
  return value;
}

async function publicProject(repo, pinned) {
  if (!validRepo(repo)) throw Error('Check the repository name.');
  const revision = pinned ?? (await github(repo + '/commits/HEAD')).sha;
  if (!validSha(revision)) throw Error('Could not identify the current commit.');
  const manifest = await rawFile(repo, revision, 'manifest.js');
  const meta = projectManifest(manifest);
  const process = await rawFile(repo, revision, 'process.js');
  verifyProcess(process);
  return { repo, revision, visibility: 'public', meta };
}

function verifyProcess(source) {
  const match = source.trim().match(/^const workflow\s*=\s*(\{[\s\S]*\});$/);
  if (!match || canonical(JSON.parse(match[1])) !== canonical(workflow))
    throw Error('This project uses a different process.');
}

// Only public repositories are checked on Pages. Re-read and pin the chosen one before use.
async function publicPage(owner, page) {
  if (!validOwner(owner)) throw Error('Check the GitHub account name.');
  const response = await fetch('https://api.github.com/users/' + owner +
    '/repos?type=owner&sort=pushed&per_page=100&page=' + page,
    { cache: 'no-store', signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw Error('GitHub ' + response.status);
  const repos = await response.json();
  const rows = [];
  let gaps = 0;
  for (let i = 0; i < repos.length; i += 4) {
    const batch = await Promise.all(repos.slice(i, i + 4).map(async ({ full_name: repo }) => {
      if (!validRepo(repo)) return;
      try {
        const manifest = await rawFile(repo, 'HEAD', 'manifest.js');
        return { repo, manifest, visibility: 'public' };
      } catch (error) {
        if (/403|429/.test(error.message)) throw error;
        if (error.message !== 'File 404') gaps++;
      }
    }));
    rows.push(...batch.filter(Boolean));
  }
  return { rows, checked: repos.length, gaps, next: repos.length === 100 ? page + 1 : null };
}
