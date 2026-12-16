"""Inspect PR metadata and Git objects as data. Never run the contribution here."""
import json
import os
from pathlib import Path
import re
import subprocess


def git(*args):
    return subprocess.check_output(['git', *args])


def risk(changes):
    """Only small edits of existing prose files are candidates for opt-in merging."""
    if not changes:
        raise ValueError('No changed files found.')
    level = 'low'
    for status, path in changes:
        if status != 'M':
            return 'high'
        if path in ('README.md', 'DESIGN.md') or re.fullmatch(r'docs/[\w/-]+\.md', path):
            continue
        if path.startswith('app/') and path.endswith(('.css', '.webp')):
            level = 'medium'
        else:
            return 'high'
    return level


def sections(text):
    result = {}
    parts = re.split(r'^##[ \t]+([^\n]+)$', text.replace('\r', ''), flags=re.M)
    for title, value in zip(parts[1::2], parts[2::2]):
        key = title.strip().lower()
        if key in result:
            raise ValueError('Use one heading per PR section.')
        result[key] = value.strip()
    return result


def check_body(body, template):
    fields = sections(re.sub(r'<!--.*?-->', '', body or '', flags=re.S))
    for name, prompt in sections(template).items():
        value = fields.get(name, '')
        if not value or prompt in value or value in (
                'Add the steps to try this change.', 'Describe what you tried and observed.'):
            raise ValueError(f'Complete the {name} section in the PR description.')
    credits = fields['credits']
    if 'before submitting.' in credits:
        raise ValueError('Replace the generated credit reminder.')
    # Accept names or handles and a description, with a shared handoff or per-person sources.
    source = r'https://github\.com/[\w.-]+/[\w.-]+/(?:commit|tree|blob|issues|pull)/[^\s)]+'
    if not re.search(source, credits):
        raise ValueError('Link the source branch, commit, issue, pull request or handoff in Credits.')
    byline = re.sub(r'\[([^\]]*)\]\([^)]+\)|https?://\S+', '', credits)
    if len(re.findall(r'\w+', byline)) < 3:
        raise ValueError('Include a contributor name and what they did in Credits.')
    return credits


def check_handoff(before, after, credits):
    if not after:
        raise ValueError('Preserve the handoff and its credits.')
    parents = after.get('parents', [])
    if before and before.get('id') == after.get('id'):
        for old in before.get('parents', []):
            if old.get('credit') and old not in parents:
                raise ValueError('A previously credited source was removed or rewritten.')
    for parent in parents:
        credit = (parent.get('credit') or '').strip()
        if not credit or not parent.get('revision') or not parent.get('id'):
            raise ValueError('Each source needs a credit, identity and checkpoint.')
        if ' '.join(credit.split()) not in ' '.join(credits.split()):
            raise ValueError('Include each source credit from the changed handoff in Credits.')


def check_record_path(path, before, after, credits):
    if path == '.branchloom/contribution.json':
        raise ValueError('Keep the legacy handoff unchanged. Use .branchloom/contributions/<id>.json.')
    if path.startswith('.branchloom/contributions/'):
        match = re.fullmatch(r'\.branchloom/contributions/([a-z0-9][a-z0-9_-]{0,79})\.json', path)
        if not match or not after or match[1] != after.get('id') or not after.get('events'):
            raise ValueError('Preserve the contribution at its ID-specific path.')
        if before:
            metadata = lambda record: {k: v for k, v in record.items() if k != 'events'}
            if (metadata(before) != metadata(after) or
                    before['events'] != after['events'][:len(before['events'])]):
                raise ValueError('Keep existing contribution metadata and checkpoints intact.')
    check_handoff(before, after, credits)


def main():
    pr = json.loads(Path(os.environ['GITHUB_EVENT_PATH']).read_text())['pull_request']
    base, head = pr['base']['sha'], pr['head']['sha']
    if not all(re.fullmatch('[0-9a-f]{40}', x) for x in (base, head)):
        raise ValueError('Invalid revision.')
    start = git('merge-base', base, head).decode().strip()
    raw = git('diff', '--name-status', '--no-renames', '-z', start, head).decode().split('\0')
    changes = list(zip(raw[::2], raw[1::2]))
    level = risk(changes)
    if level == 'low':
        stat = git('diff', '--numstat', start, head).splitlines()
        if (len(stat) > 3 or git('diff', '--summary', start, head)
                or any(line.startswith(b'-') for line in stat)
                or sum(sum(map(int, line.split(b'\t')[:2])) for line in stat) > 60):
            level = 'high'
    decision = 'Eligible for maintainer opt-in' if level == 'low' else 'Manual review required'
    message = f'Risk **{level}** · {len(changes)} changed files · {decision}'
    print(message)
    with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as summary:
        print(message, file=summary)
    credits = check_body(pr['body'], git('show', base + ':.github/pull_request_template.md').decode())
    for status, path in changes:
        if path == '.branchloom/contribution.json' or path.startswith('.branchloom/contributions/') or (
                path.startswith('contributions/') and path.endswith('.json')):
            before = None if status == 'A' else json.loads(git('show', start + ':' + path))
            after = None if status == 'D' else json.loads(git('show', head + ':' + path))
            check_record_path(path, before, after, credits)
    print('PR sections and credit structure passed. Review attribution against the source.')


if __name__ == '__main__':
    main()
