"""Prepare or publish one reviewed Branchloom handoff using the contributor's GitHub CLI."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import subprocess
import time
from urllib.parse import quote, urlencode

ROOT = Path(__file__).resolve().parent
FILE = '.branchloom/contribution.json'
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


def api(path, method='GET', body=None, missing=False):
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


def read_project(repo, revision=None):
    check_repo(repo)
    info = api('repos/' + repo)
    if info['full_name'].lower() != repo.lower():
        raise ValueError('Repository moved. Select its current name.')
    if revision is None:
        revision = api('repos/' + repo + '/commits/HEAD')['sha']
    if not re.fullmatch(SHA, revision):
        raise ValueError('Invalid Git revision.')
    manifest = file_at(repo, MANIFEST_FILE, revision)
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
    fields = {}
    for event in record['events']:
        for field, value in event.get('changes', {}).items():
            key = (event['stage'], field) if field in ('notes', 'result') else field
            fields[key] = value
    return fields


def confirmed_review(record, stage):
    """Find the current guided proposal without reviving a superseded review."""
    stages = [item['id'] for item in WORKFLOW['stages']]
    earlier = stages[:stages.index(stage) + 1]
    confirmed = False
    for event in reversed(record['events']):
        changes = event.get('changes', {})
        current = event.get('stage')
        kind = event.get('kind')
        if any(key in changes for key in ('intent', 'context', 'source', 'proposal', 'difference')):
            break
        if current in earlier and (kind == 'reopen' or 'notes' in changes or 'result' in changes):
            break
        if current != stage:
            continue
        if kind == 'complete':
            guide = event.get('guide')
            if not isinstance(guide, dict) or (stage == 'test' and guide.get('observed') is not True):
                break
            confirmed = True
        if kind == 'review':
            review = event.get('review')
            proposal = review.get('proposal') if isinstance(review, dict) else None
            return proposal if confirmed and isinstance(proposal, str) else ''
    return ''


def outcome(record):
    fields = current_fields(record)
    if not fields.get('intent', '').strip():
        confirmed = confirmed_review(record, 'define')
        if confirmed:
            return confirmed
    for key in ('intent', ('define', 'notes'), ('imagine', 'notes'), 'title'):
        if fields.get(key, '').strip():
            return fields[key].strip()
    return record['id']


def head(repo, branch):
    return api('repos/' + repo + '/commits/' + quote(branch, safe=''))['sha']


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
            identity = read_project(origin, flow['revision'])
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
    summary = (f'{action} as @{user} · {visibility}\n{source}Destination · {repo}\n'
               f'{files}{FILE} on {branch} · History length {len(record["events"])}.')
    return dict(user=user, repo=repo, origin=origin, create=create, visibility=visibility,
                branch=branch, summary=summary, action=action,
                digest=hashlib.sha256(json.dumps(record, sort_keys=True).encode()).hexdigest())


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
    invitation = (f'Open [Branchloom](https://www.branchloom.org/#branch/{repo}) and choose Find.'
                  if record['flow']['visibility'] == 'public' else
                  f'In the [local Branchloom app](https://github.com/maximbr/Branchloom#choose-how-to-work), '
                  f'choose Branch and enter `{repo}`.')
    readme = (f'# {name}\n\n{intent}\n\n## Contribute\n\n{invitation} '
              'Describe what to add, change or remove. Include a test and what you observed.\n')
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
    if ref:
        parent = ref['object']['sha']
        entry = file_at(repo, FILE, parent, missing=True)
        if not entry:
            raise ValueError('Existing branch has no handoff. Choose a fresh branch.')
        if unchanged_or_conflict(json.loads(entry), record):
            return result(record, current, default, 'Already up to date.')
    elif create != 'seed':
        parent = flow.get('revision') or head(repo, default)
    write_files(repo, parent, {FILE: serialize(record)}, branch, 'Record ' + branch, not ref)
    return result(record, current, default, 'Saved on ' + repo + ' · ' + branch)


def result(record, current, default, message):
    repo, origin, branch = (current[k] for k in ('repo', 'origin', 'branch'))
    if repo.lower() != origin.lower():
        default = api('repos/' + origin)['default_branch']
    flow = record.get('flow', {})
    title = flow.get('change', 'Contribution').capitalize() + ' · ' + outcome(record).split('\n')[0][:80]
    fields = current_fields(record)
    evidence = fields.get(('test', 'result'))
    if not evidence and confirmed_review(record, 'test'):
        evidence = fields.get(('test', 'notes'))
    evidence = evidence or 'Describe what you tried and observed.'
    body = ('## Intended outcome\n' + outcome(record)[:400] +
            '\n\n## Evidence\n' + evidence[:400] +
            '\n\n## Next step\n' + fields.get('next', '')[:200] +
            '\n\n## Credits\n' + fields.get('credit', '')[:200])
    query = urlencode({'quick_pull': '1', 'title': title, 'body': body})
    compare = branch if repo.lower() == origin.lower() else current['user'] + ':' + branch
    review = f'https://github.com/{origin}/compare/{quote(default, safe="")}...{compare}?{query}'
    return {'url': f'https://github.com/{repo}/tree/{branch}', 'repository': 'https://github.com/' + repo,
            'review': review, 'message': message}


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
