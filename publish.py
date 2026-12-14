"""Publish one reviewed handoff using the contributor's GitHub CLI session."""
import argparse
import base64
import json
from pathlib import Path
import re
import subprocess
import time

ROOT = Path(__file__).resolve().parent
MANIFEST = json.loads((ROOT / '.branchloom/manifest.js').read_text(encoding='utf-8')
                      .removeprefix('const project = ').strip().removesuffix(';'))
FILE = '.branchloom/contribution.json'


def api(path, method='GET', body=None, missing=False):
    args = ['gh', 'api', '--hostname', 'github.com', '--method', method, path]
    if body is not None:
        args.extend(['--input', '-'])
    result = subprocess.run(args, input=json.dumps(body) if body is not None else None,
                            capture_output=True, text=True, timeout=60)
    if result.returncode:
        if missing and 'HTTP 404' in result.stderr:
            return None
        raise ValueError(result.stderr.strip() or 'GitHub request failed')
    return json.loads(result.stdout)


def workspace(origin, user):
    if origin.split('/')[0].lower() == user.lower():
        return origin
    candidate = user + '/' + origin.split('/')[1]
    repo = api('repos/' + candidate, missing=True)
    if repo and repo.get('parent', {}).get('full_name', '').lower() == origin.lower():
        return repo['full_name']
    # A renamed fork can have a different repository name.
    page = 1
    while True:
        repos = api(f'user/repos?affiliation=owner&visibility=public&per_page=100&page={page}')
        for item in repos:
            if item.get('fork'):
                candidate = api('repos/' + item['full_name'])
                if candidate.get('source', {}).get('full_name', '').lower() == origin.lower():
                    return candidate['full_name']
        if len(repos) < 100:
            break
        page += 1
    fork = api(f'repos/{origin}/forks', 'POST', {'default_branch_only': True})
    if fork['owner']['login'].lower() != user.lower():
        raise ValueError('Unexpected fork owner.')
    return fork['full_name']


def validate(record):
    if (not isinstance(record, dict) or record.get('project') != MANIFEST['id'] or
            record.get('protocol') != MANIFEST['protocol'] or record.get('process') != MANIFEST['process'] or
            not re.fullmatch('[a-z0-9][a-z0-9_-]{0,79}', record.get('id', '')) or
            not record.get('events') or not isinstance(record.get('parents'), list) or
            any(x.get('required') for x in record['extensions'])):
        raise ValueError('Use a compatible Branchloom handoff.')
    ids = [entry['id'] for entry in record['events']]
    if len(ids) != len(set(ids)):
        raise ValueError('Repeated checkpoint.')
    if len(json.dumps(record, ensure_ascii=False, indent=2).encode()) >= 1000000:
        raise ValueError('Handoff exceeds the GitHub reader limit.')


def unchanged_or_conflict(previous, record):
    if previous == record:
        return True
    prior = previous['events']
    if (prior != record['events'][:len(prior)] or
            {k:v for k,v in previous.items() if k!='events'} !=
            {k:v for k,v in record.items() if k!='events'}):
        raise ValueError('The published branch has different work. Open the latest handoff or branch locally.')
    return False


def publish(record):
    validate(record)
    origin = MANIFEST['origin']
    user = api('user')['login']
    repo = workspace(origin, user)
    base = 'repos/' + repo
    branch = 'branchloom/' + record['id']
    url = f'https://github.com/{repo}/tree/{branch}'
    for attempt in range(6):
        info = api(base, missing=True)
        if info and info.get('size', 0) and not info.get('private'):
            break
        if attempt == 5:
            raise ValueError('Public fork is not ready. Retry later.')
        time.sleep(2)
    ref = api(base + '/git/ref/heads/' + branch, missing=True)
    if ref:
        parent = ref['object']['sha']
        entry = api(f'{base}/contents/{FILE}?ref={parent}', missing=True)
        if not entry or entry.get('type') != 'file':
            raise ValueError('Existing branch has no contribution record. Choose a fresh branch.')
        previous = json.loads(base64.b64decode(entry['content']))
        if unchanged_or_conflict(previous, record):
            return url
    else:
        parent = api(base + '/commits/' + info['default_branch'])['sha']
    commit = api(base + '/git/commits/' + parent)
    content = json.dumps(record, ensure_ascii=False, indent=2) + '\n'
    tree = api(base + '/git/trees', 'POST', {
        'base_tree':commit['tree']['sha'],
        'tree':[{'path':FILE,'type':'blob','mode':'100644','content':content}]})
    new = api(base + '/git/commits', 'POST', {
        'message':'Record ' + branch, 'tree':tree['sha'], 'parents':[parent]})
    if ref:
        api(base + '/git/refs/heads/' + branch, 'PATCH', {'sha':new['sha'], 'force':False})
    else:
        api(base + '/git/refs', 'POST', {'ref':'refs/heads/' + branch, 'sha':new['sha']})
    return url


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('handoff', type=Path)
    args = parser.parse_args()
    try:
        handoff = json.loads(args.handoff.read_text(encoding='utf-8'))
        validate(handoff)
        print(f"Public branch for {MANIFEST['origin']} · {handoff['id']} · {len(handoff['events'])} checkpoints")
        if input('Publish the entire history, including earlier edits? [y/N] ').strip().lower() == 'y':
            print(publish(handoff))
    except (ValueError, TypeError, KeyError, AttributeError, OSError, subprocess.TimeoutExpired) as error:
        parser.exit(1, str(error)+'\n')
