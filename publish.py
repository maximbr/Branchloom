"""Prepare or publish one reviewed Branchloom handoff using the contributor's GitHub CLI."""
import argparse
import base64
import hashlib
import json
from contextvars import ContextVar
from pathlib import Path
import re
import subprocess
import time
from urllib.parse import quote, urlencode

ROOT = Path(__file__).resolve().parent
LEGACY_FILE = '.branchloom/contribution.json'
MANIFEST_FILE = '.branchloom/manifest.js'
PROCESS_FILE = '.branchloom/process.js'
PROCESS = (ROOT / PROCESS_FILE).read_text(encoding='utf-8')
ID = r'[a-z0-9][a-z0-9_-]{0,79}'
SHA = r'[0-9a-f]{40}'
NAME = r'[A-Za-z0-9][A-Za-z0-9._-]{0,99}'


def definition(source, name):
    match = re.fullmatch(r'const ' + name + r'\s*=\s*(\{.*\});', source.strip(), re.DOTALL)
    if not match:
        raise ValueError('Unsupported Branchloom definition.')
    return json.loads(match[1])


MANIFEST = definition((ROOT / MANIFEST_FILE).read_text(encoding='utf-8'), 'project')
WORKFLOW = definition(PROCESS, 'workflow')


# The hosted service binds one transport to the current request only.
# Local CLI callers and unrelated threads never see the hosted user's token.
transport = ContextVar('github_transport', default=None)


def api(path, method='GET', body=None, missing=False):
    request = transport.get()
    if request is not None:
        return request(path, method, body, missing)
    args = ['gh', 'api', '--hostname', 'github.com', '--method', method, path]
    if body is not None:
        args.extend(['--input', '-'])
    try:
        result = subprocess.run(args, input=json.dumps(body) if body is not None else None,
                                capture_output=True, text=True, encoding='utf-8', timeout=60)
    except FileNotFoundError as error:
        raise ValueError('Install GitHub CLI and run gh auth login first.') from error
    if result.returncode:
        if missing and 'HTTP 404' in result.stderr:
            return None
        raise ValueError(result.stderr.strip() or 'Check your GitHub CLI sign-in and permissions.')
    return json.loads(result.stdout)


def check_repo(repo):
    if (not isinstance(repo, str) or
            not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_.-]{1,100}', repo) or
            repo.split('/')[1] in ('.', '..')):
        raise ValueError('Invalid GitHub repository.')
    return repo


def extensions_ok(extensions):
    return isinstance(extensions, list) and all(
        isinstance(x, dict) and isinstance(x.get('id'), str) and
        isinstance(x.get('version'), str) and x.get('required') is False for x in extensions)


def validate(record):
    if (not isinstance(record, dict) or not re.fullmatch(ID, record.get('project', '')) or
            record.get('protocol') != MANIFEST['protocol'] or record.get('process') != MANIFEST['process'] or
            not re.fullmatch(ID, record.get('id', '')) or not isinstance(record.get('events'), list) or
            not record['events'] or not isinstance(record.get('parents'), list) or
            not extensions_ok(record.get('extensions'))):
        raise ValueError('Use a compatible Branchloom handoff.')
    ids = [entry['id'] for entry in record['events']]
    if any(not re.fullmatch(ID, key) for key in ids) or len(ids) != len(set(ids)):
        raise ValueError('Invalid or repeated checkpoint.')
    flow = record.get('flow', {})
    if 'flow' not in record and record['project'] == MANIFEST['id']:
        pass  # Existing Branchloom handoffs retain their original destination.
    elif flow.get('kind') == 'idea':
        raise ValueError('This idea has no destination. Open it in Branchloom and choose a Seed or Fork.')
    elif flow.get('kind') == 'seed':
        if (not re.fullmatch(NAME, flow.get('name', '')) or
                flow.get('visibility') not in ('private', 'public')):
            raise ValueError('Invalid seed name or visibility.')
    elif flow.get('kind') == 'branch':
        check_repo(flow['repo'])
        if (not re.fullmatch(SHA, flow['revision']) or
                flow.get('visibility') not in ('private', 'public', 'internal') or
                flow.get('change') not in ('add', 'change', 'remove')):
            raise ValueError('Invalid branch destination or operation.')
    else:
        raise ValueError('This handoff has no supported destination.')
    if len(serialize(record).encode()) >= 1000000:
        raise ValueError('Handoff exceeds the GitHub reader limit.')


def serialize(value):
    return json.dumps(value, ensure_ascii=False, indent=2) + '\n'


def file_at(repo, path, sha, missing=False):
    entry = api(f'repos/{repo}/contents/{path}?ref={sha}', missing=missing)
    if missing and entry is None:
        return None
    if not isinstance(entry, dict) or entry.get('type') != 'file' or not entry.get('content'):
        raise ValueError('Expected a readable file at ' + path)
    return base64.b64decode(entry['content']).decode('utf-8')


# Bounded pilot support for projects without a Branchloom installation. This is a
# license *signal* at the selected version. People must still check terms and assets.
OPEN_LICENSES = frozenset({
    'MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'MPL-2.0', 'Unlicense',
    'AGPL-3.0', 'GPL-2.0', 'GPL-3.0', 'LGPL-2.1', 'LGPL-3.0',
})


def open_source(info, revision):
    repo = info['full_name']
    if (info['visibility'] != 'public' or type(info.get('id')) is not int or info['id'] <= 0
            or file_at(repo, PROCESS_FILE, revision, missing=True) is not None):
        raise ValueError('Select a public source without a conflicting process.')
    license_file = api(f'repos/{repo}/license?ref={revision}', missing=True) or {}
    spdx = (license_file.get('license') or {}).get('spdx_id')
    blob = license_file.get('sha', '')
    if spdx not in OPEN_LICENSES or not re.fullmatch(SHA, blob):
        raise ValueError('No supported license at this revision.')
    return dict(project='github-' + str(info['id']), visibility='public', revision=revision,
                external={'spdx': spdx, 'blob': blob})


def read_project(repo, revision=None, *, allow_external=False):
    check_repo(repo)
    info = api('repos/' + repo)
    if info['full_name'].lower() != repo.lower():
        raise ValueError('Repository moved. Select its current name.')
    if revision is None:
        revision = api('repos/' + repo + '/commits/HEAD')['sha']
    if not re.fullmatch(SHA, revision):
        raise ValueError('Invalid Git revision.')
    manifest = file_at(repo, MANIFEST_FILE, revision, missing=allow_external)
    if manifest is None and allow_external:
        return open_source(info, revision)
    process = file_at(repo, PROCESS_FILE, revision)
    meta = definition(manifest, 'project')
    if (not re.fullmatch(ID, meta['id']) or not meta['intent'].strip() or
            meta['protocol'] != MANIFEST['protocol'] or meta['process'] != MANIFEST['process'] or
            not extensions_ok(meta.get('extensions')) or definition(process, 'workflow') != WORKFLOW):
        raise ValueError('Unsupported project, process or required extension.')
    return {'manifest': manifest, 'process': process, 'revision': revision,
            'visibility': info['visibility'], 'project': meta['id']}


# Request only names, visibility and the manifest. Pin and verify both files on selection.
QUERY = """
query Branchloom($cursor: String) {
  viewer {
    repositories(first: 25, after: $cursor, ownerAffiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]) {
      pageInfo { hasNextPage endCursor }
      nodes {
        nameWithOwner visibility
        manifest: object(expression: "HEAD:.branchloom/manifest.js") {
          ... on Blob { text isTruncated }
        }
      }
    }
  }
}
"""


def list_projects(cursor):
    if cursor is not None and (not isinstance(cursor, str) or len(cursor) > 1024):
        raise ValueError('Invalid GitHub cursor.')
    response = api('graphql', 'POST', {'query': QUERY, 'variables': {'cursor': cursor}})
    if response.get('errors'):
        raise ValueError('GitHub could not list every project. Check permissions or enter a repository.')
    page = response['data']['viewer']['repositories']
    rows = []
    gaps = 0
    for node in page['nodes']:
        blob = node.get('manifest')
        if blob is None:
            continue
        if not blob.get('text') or blob.get('isTruncated'):
            gaps += 1
            continue
        rows.append({'repo': node['nameWithOwner'], 'manifest': blob['text'],
                     'visibility': node['visibility'].lower()})
    info = page['pageInfo']
    return {'rows': rows, 'checked': len(page['nodes']), 'gaps': gaps,
            'next': info['endCursor'] if info['hasNextPage'] else None}


def find_fork(origin, user):
    if origin.split('/')[0].lower() == user.lower():
        return origin
    candidate = user + '/' + origin.split('/')[1]
    repo = api('repos/' + candidate, missing=True)
    if repo and repo.get('parent', {}).get('full_name', '').lower() == origin.lower():
        return repo['full_name']
    # A renamed fork or a fork of a fork can share the same network.
    upstream = api('repos/' + origin)
    root = upstream.get('source', upstream)['full_name'].lower()
    if root.split('/')[0] == user.lower():
        return root
    page = 1
    while True:
        repos = api(f'user/repos?affiliation=owner&per_page=100&page={page}')
        for item in repos:
            if item.get('fork'):
                fork = api('repos/' + item['full_name'])
                if fork.get('source', {}).get('full_name', '').lower() == root:
                    return fork['full_name']
        if len(repos) < 100:
            break
        page += 1
    if repo:
        raise ValueError('A different repository already uses that name. Create a renamed fork first.')
    return None


def workspace(origin, user):
    found = find_fork(origin, user)
    if found:
        return found
    fork = api(f'repos/{origin}/forks', 'POST', {'default_branch_only': True})
    if fork['owner']['login'].lower() != user.lower():
        raise ValueError('Unexpected fork owner.')
    return fork['full_name']


def unchanged_or_conflict(previous, record):
    if previous == record:
        return True
    prior = previous['events']
    if (prior != record['events'][:len(prior)] or
            {k: v for k, v in previous.items() if k != 'events'} !=
            {k: v for k, v in record.items() if k != 'events'}):
        raise ValueError('Different work exists on this branch. Open its latest handoff or branch locally.')
    return False


def current_fields(record):
    """Replay the same edits, confirmations and reopenings as stateOf in app/core.js."""
    fields, reviews = {}, {}
    stages = [step['id'] for step in WORKFLOW['stages']]
    for event in record['events']:
        stage, kind = event.get('stage'), event.get('kind')
        changes = event.get('changes', {})
        inherited = (event is record['events'][0] and kind == 'branch' and changes.get('context') and
                     any(not parent.get('repository') for parent in record.get('parents', [])))
        for field, value in changes.items():
            if inherited and field in ('next', 'source'):
                continue
            key = (stage, field) if field in ('notes', 'result') else field
            fields[key] = value

        if kind == 'reopen' or set(changes) - {'title', 'credit', 'next'}:
            global_edit = set(changes) & {'intent', 'context', 'source', 'proposal', 'difference'}
            start = 0 if global_edit or stage not in stages else stages.index(stage)
            for affected in stages[start:]:
                fields.pop((affected, 'confirmed'), None)
                reviews.pop(affected, None)

        if kind == 'review':
            reviews[stage] = event.get('review')
        if kind != 'complete':
            continue
        guide, review = event.get('guide'), reviews.get(stage)
        if not isinstance(guide, dict) or not isinstance(review, dict):
            continue
        if stage in ('build', 'test') and guide.get('observed') is not True:
            continue
        notes = fields.get((stage, 'notes'), '')
        keys = ('proposal', 'gap', 'action', 'quote1', 'quote2')
        if (all(isinstance(review.get(key), str) for key in keys) and
                review['proposal'].strip() and review['action'].strip() and not review['gap'].strip() and
                all(review[q].strip() and review[q].strip() in notes for q in ('quote1', 'quote2'))):
            fields[(stage, 'confirmed')] = review['proposal']
    return fields


def outcome(record, fields=None):
    if fields is None:
        fields = current_fields(record)
    notes = [key for key in fields if isinstance(key, tuple) and key[1] == 'notes']
    for key in ('intent', ('define', 'confirmed'), ('define', 'notes'), ('imagine', 'notes'), *notes, 'title'):
        if fields.get(key, '').strip():
            return fields[key].strip()
    return record['id']


def working_title(fields, intent):
    """Match titleOf in app/core.js, keeping the original goal ahead of a later example."""
    if fields.get('title', '').strip():
        return fields['title'].strip().splitlines()[0][:90]
    goal = fields.get('intent') or fields.get(('imagine', 'notes')) or intent
    line = re.split(r'\n|[.!?](?:\s|$)', goal.strip())[0].strip()
    if len(line) <= 72:
        return line or 'Untitled thought'
    subject = re.split(r'\s+(?:allowing|that lets|that allows|so that)\s+', line, flags=re.I)[0]
    if 12 <= len(subject) <= 72:
        return subject
    return (re.sub(r'\s+\S*$', '', line[:72]) or line[:72]) + '…'


def head(repo, branch):
    return api('repos/' + repo + '/commits/' + quote(branch, safe=''))['sha']


def contribution_path(record):
    if not re.fullmatch(ID, record['id']):
        raise ValueError('Invalid contribution ID.')
    return f".branchloom/contributions/{record['id']}.json"


def feedback_base(record, repo, branch, create):
    """Count only the exact handoff prefix at the pinned base or an existing branch tip."""
    ref = None if create else api(f'repos/{repo}/git/ref/heads/{branch}', missing=True)
    tip = ref['object']['sha'] if ref else None
    if ref and not re.fullmatch(SHA, tip or ''):
        raise ValueError('Check the feedback branch revision.')
    source = repo if ref else record['flow']['repo']
    revision = tip or record['flow']['revision']
    entry = file_at(source, contribution_path(record), revision, missing=True)
    if entry is None and ref:
        entry = file_at(source, LEGACY_FILE, revision, missing=True)
        if not entry or json.loads(entry).get('id') != record['id']:
            raise ValueError('Existing branch has no matching handoff. Choose a fresh branch.')
    count = 0
    if entry is not None:
        previous = json.loads(entry)
        validate(previous)
        unchanged_or_conflict(previous, record)
        count = len(previous['events'])
    return {'tip': tip, 'count': count}


def plan(record):
    """Read-only preview. Never trust an origin, owner or command inside a remote manifest."""
    validate(record)
    user = api('user')['login']
    flow = record.get('flow', {})
    visibility = flow.get('visibility', 'public')
    seed = flow.get('kind') == 'seed'
    if seed:
        repo = check_repo(user + '/' + flow['name'])
        origin = repo
        existing = api('repos/' + repo, missing=True)
        if existing:
            if (existing['full_name'].lower() != repo.lower() or
                    existing['visibility'] != visibility):
                raise ValueError('Repository name or visibility conflicts with the seed.')
            try:
                identity = read_project(repo)
            except (ValueError, KeyError) as error:
                raise ValueError('That name is already in use. No existing files were changed.') from error
            if identity['project'] != record['project']:
                raise ValueError('This name is taken by a different project.')
        elif record['project'] != record['id']:
            raise ValueError('Create the original seed first, then branch from its repository.')
        create = 'seed' if not existing else None
    else:
        origin = flow.get('repo', MANIFEST['origin'])
        if flow:
            external = 'external' in flow
            identity = read_project(origin, flow['revision'], allow_external=external)
            if external and (not identity.get('external') or identity['external'] != flow['external']):
                raise ValueError('Check the open-source project and license again.')
            if identity['project'] != record['project'] or identity['visibility'] != visibility:
                raise ValueError('Repository identity or visibility changed. Select it again.')
        found = find_fork(origin, user)
        repo = check_repo(found or user + '/' + origin.split('/')[1])
        create = None if found else 'fork'
    branch = 'branchloom/' + record['id']
    action = {'seed': 'Create repository and branch', 'fork': 'Create fork and branch',
              None: 'Save contribution branch'}[create]
    files = (f'README.md, {MANIFEST_FILE}, {PROCESS_FILE} on the default branch.\n'
             if create == 'seed' else '')
    source = '' if seed else f"Source · {origin} @ {flow.get('revision', 'default branch')}\n"
    if flow.get('external') and not seed:
        source += f"Detected license · {flow['external']['spdx']} · Check terms and keep attribution.\n"
    summary = (f'{action} as @{user} · {visibility}\n{source}Destination · {repo}\n'
               f'{files}{contribution_path(record)} on {branch} · History length {len(record["events"])}.')
    preview = dict(user=user, repo=repo, origin=origin, create=create, visibility=visibility,
                   branch=branch, summary=summary, action=action,
                   digest=hashlib.sha256(json.dumps(record, sort_keys=True).encode()).hexdigest())
    if (origin == MANIFEST['origin'] and flow.get('kind') == 'branch' and visibility == 'public' and
            re.fullmatch(r'feedback-[a-f0-9]{32}', record['id'])):
        preview['feedbackBase'] = feedback_base(record, repo, branch, create)
    return preview


def write_files(repo, parent, files, branch, message, new_branch=False):
    base = 'repos/' + repo
    commit = api(base + '/git/commits/' + parent)
    entries = [{'path': path, 'type': 'blob', 'mode': '100644', 'content': content}
               for path, content in files.items()]
    tree = api(base + '/git/trees', 'POST', {'base_tree': commit['tree']['sha'], 'tree': entries})
    new = api(base + '/git/commits', 'POST', {
        'message': message, 'tree': tree['sha'], 'parents': [parent]})
    if new_branch:
        api(base + '/git/refs', 'POST', {'ref': 'refs/heads/' + branch, 'sha': new['sha']})
    else:
        api(base + '/git/refs/heads/' + branch, 'PATCH', {'sha': new['sha'], 'force': False})
    return new['sha']


def seed_files(record, repo):
    name = record['flow']['name']
    intent = outcome(record)
    meta = {**MANIFEST, 'id': record['project'], 'name': name, 'origin': repo,
            'intent': intent, 'registered': [], 'extensions': record['extensions']}
    invitation = (f'Open [Branchloom](https://pilot.branchloom.org/#fork/{repo}) and choose Find.'
                  if record['flow']['visibility'] == 'public' else
                  f'In [Branchloom](https://github.com/maximbr/Branchloom#choose-how-to-work) with GitHub connected, '
                  f'choose Fork and enter `{repo}`.')
    readme = (f'# {name}\n\n{intent}\n\n## Contribute\n\n{invitation} '
              'Describe what to add, change or remove. Record your evidence and credits. '
              'Push each confirmed stage to your contribution branch under your GitHub account.\n')
    if record['flow']['visibility'] == 'public':
        readme += (f'\n[See public work in the Living Loom](https://pilot.branchloom.org/#living/{repo}). '
                   'Push to a public branch or fork from any editor to share your progress.\n')
    return {'README.md': readme, MANIFEST_FILE: 'const project = ' + serialize(meta).strip() + ';\n',
            PROCESS_FILE: PROCESS}


def execute(record, approved):
    current = plan(record)
    if current != approved:
        raise ValueError('The GitHub plan changed. Review the destination again.')
    repo, origin, branch = (current[k] for k in ('repo', 'origin', 'branch'))
    create = current['create']
    flow = record.get('flow', {})
    if create == 'seed':
        created = api('user/repos', 'POST', {'name': flow['name'], 'auto_init': True,
                                              'private': current['visibility'] == 'private'})
        if created['full_name'].lower() != repo.lower():
            raise ValueError('Unexpected repository owner or name.')
    elif create == 'fork':
        if workspace(origin, current['user']).lower() != repo.lower():
            raise ValueError('The fork destination changed. Check it again.')
    base = 'repos/' + repo
    for attempt in range(6):
        info = api(base, missing=True)
        if info:
            # GitHub size can remain zero after initialization. Test the default ref itself.
            if not create or api(base + '/git/ref/heads/' + info['default_branch'], missing=True):
                break
        if attempt == 5:
            raise ValueError('Repository is still being prepared. Check GitHub and retry.')
        time.sleep(2)
    visibility = info.get('visibility', 'private' if info.get('private') else 'public')
    if visibility != current['visibility'] or info.get('full_name', repo).lower() != repo.lower():
        raise ValueError('Unexpected repository or visibility. No contribution was written.')
    default = info['default_branch']
    if create == 'seed':
        parent = head(repo, default)
        # Never overwrite a user's work if another process initialized the repo meanwhile.
        root = api(base + '/git/commits/' + parent)
        entries = api(base + '/git/trees/' + root['tree']['sha'])['tree']
        if root['parents'] or [item['path'] for item in entries] != ['README.md']:
            raise ValueError('New repository contains unexpected work. Inspect it before continuing.')
        parent = write_files(repo, parent, seed_files(record, repo), default, 'Seed ' + flow['name'])
    ref = api(base + '/git/ref/heads/' + branch, missing=True)
    if 'feedbackBase' in current and current['feedbackBase']['tip'] != (ref['object']['sha'] if ref else None):
        raise ValueError('The feedback branch changed. Review it again.')
    if ref:
        parent = ref['object']['sha']
    elif create != 'seed':
        parent = flow.get('revision') or head(repo, default)
    path = contribution_path(record)
    entry = file_at(repo, path, parent, missing=True)
    if entry is not None:
        if unchanged_or_conflict(json.loads(entry), record) and ref:
            return result(record, current, default, 'Already up to date.', parent)
    else:
        # Old tips may carry this line in the shared file. Leave that file intact.
        legacy = file_at(repo, LEGACY_FILE, parent, missing=True)
        prior = json.loads(legacy) if legacy else None
        if prior and prior.get('id') == record['id']:
            unchanged_or_conflict(prior, record)
        elif ref:
            raise ValueError('Existing branch has no matching handoff. Choose a fresh branch.')
    subject = 'Record ' + branch
    if (origin == MANIFEST['origin'] and flow.get('kind') == 'branch' and
            re.fullmatch(r'feedback-[a-f0-9]{32}', record['id'])):
        fields = current_fields(record)
        subject = 'Feedback · ' + working_title(fields, outcome(record, fields))
    commit = write_files(repo, parent, {path: serialize(record)}, branch, subject, not ref)
    return result(record, current, default, 'Saved on ' + repo + ' · ' + branch, commit)


def result(record, current, default, message, commit=None):
    repo, origin, branch = (current[k] for k in ('repo', 'origin', 'branch'))
    if repo.lower() != origin.lower():
        default = api('repos/' + origin)['default_branch']
    flow = record.get('flow', {})
    fields = current_fields(record)
    intent = outcome(record, fields)
    title = flow.get('change', 'Contribution').capitalize() + ' · ' + working_title(fields, intent)
    source = f"Seed · {repo}" if flow.get('kind') == 'seed' else f"Fork · {origin}"
    if flow.get('revision'):
        source += f" @ {flow['revision']} · {flow['change']}"
    credits = [fields.get('credit'), *(p.get('credit') for p in record['parents'] if isinstance(p, dict))]
    byline = ', '.join(dict.fromkeys(c.strip() for c in credits if isinstance(c, str) and c.strip()))
    handoff = f'https://github.com/{repo}/blob/{commit or branch}/{contribution_path(record)}'
    # A long list can exceed the compare URL budget. Never cut off a contributor's name.
    if len(quote(byline)) > 1500:
        byline = 'Use Share → Creative credits → Copy credits to add the full list before submitting.'
    elif not isinstance(credits[0], str) or not credits[0].strip():
        byline = 'Add your name and contribution before submitting.\n\n' + byline

    def observed(stage):
        return (fields.get((stage, 'result')) or
                (fields.get((stage, 'notes')) if fields.get((stage, 'confirmed')) else ''))

    sections = [
        ('Starting point', source),
        ('Intended outcome', intent[:400]),
        ('How to try it', (observed('build') or fields.get('source') or 'Add the steps to try this change.')[:300]),
        ('Evidence', (observed('test') or 'Describe what you tried and observed.')[:400]),
        ('Next step', fields.get('next', '')[:200]),
        ('Credits', byline.strip() + f'\n\n[Full handoff and source credits]({handoff})'),
    ]
    body = '\n\n'.join(f'## {heading}\n\n{text}' for heading, text in sections)
    query = urlencode({'quick_pull': '1', 'title': title, 'body': body})
    compare = branch if repo.lower() == origin.lower() else current['user'] + ':' + branch
    review = f'https://github.com/{origin}/compare/{quote(default, safe="")}...{compare}?{query}'
    return {'url': f'https://github.com/{repo}/tree/{branch}', 'repository': 'https://github.com/' + repo,
            'review': review, 'message': message, 'commit': commit}


def publish(record):
    return execute(record, plan(record))['url']


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('handoff', type=Path)
    args = parser.parse_args()
    try:
        handoff = json.loads(args.handoff.read_text(encoding='utf-8'))
        preview = plan(handoff)
        print(preview['summary'])
        if input('Publish the entire history, including earlier edits? [y/N] ').strip().lower() == 'y':
            saved = execute(handoff, preview)
            print(saved['url'])
            print('Review on GitHub:', saved['review'])
    except (ValueError, TypeError, KeyError, AttributeError, OSError, subprocess.TimeoutExpired) as error:
        parser.exit(1, str(error) + '\n')
