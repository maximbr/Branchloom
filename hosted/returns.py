"""Read a saved handoff and a descendant. Never run the repository on the server."""
import base64
import binascii
import json
import re
import secrets
import time
from urllib.parse import parse_qs, quote

import publish

MAX_HTML = 800_000
TTL = 60
# This document has an opaque origin even if the embedding page drops its iframe sandbox.
POLICY = ("sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; "
          "style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:; "
          "form-action 'none'; base-uri 'none'; frame-ancestors 'self'; object-src 'none'")


def receipt(data, login):
    repo = publish.check_repo(data['repository'])
    key, base = data['contribution'], data['commit']
    if (repo.split('/')[0].lower() != login.lower() or not re.fullmatch(publish.ID, key)
            or not re.fullmatch(publish.SHA, base) or data['branch'] != 'branchloom/' + key):
        raise ValueError('Check the owner and saved commit.')
    return repo, key, base


def ref_name(value):
    # Only branch names, never ref expressions, URLs, query strings or arbitrary API paths.
    if (not isinstance(value, str) or len(value) > 200 or '..' in value or
            not all(re.fullmatch(r'[\w-][\w.@+-]*', part) and not part.endswith(('.', '.lock'))
                    for part in value.split('/'))):
        raise ValueError('Invalid result branch.')
    return quote(value, safe='/')


def artifact(path, ref, repo):
    entry = publish.api(f'repos/{repo}/contents/{path}?ref={ref}', missing=True)
    if entry is None:
        return None
    if (not isinstance(entry, dict) or entry.get('type') != 'file' or
            entry.get('encoding') != 'base64' or entry.get('size', 0) > MAX_HTML):
        return False
    try:
        raw = base64.b64decode(entry.get('content', ''), validate=False)
        text = raw.decode('utf-8-sig')
    except (UnicodeError, binascii.Error):
        return False
    if (len(raw) > MAX_HTML or '\x00' in text or
            not re.search(r'<(?:!doctype\s+html|html)(?:\s|>)', text, re.I)):
        return False
    return raw


def inspect(data, login):
    saved = data['saved']
    repo, key, base = receipt(saved, login)
    root = 'repos/' + repo
    info = publish.api(root)
    if (info['full_name'].lower() != repo.lower() or info['visibility'] != saved['visibility']):
        raise ValueError('This project moved or changed visibility.')
    path = f'.branchloom/contributions/{key}.json'
    original = json.loads(publish.file_at(repo, path, base))
    publish.validate(original)
    if original['id'] != key:
        raise ValueError('The saved contribution does not match.')
    ref = data.get('ref') or saved['branch']
    # A commit permalink also works when a branch has been deleted.
    if re.fullmatch(publish.SHA, ref):
        head = ref
    else:
        branch = publish.api(root + '/git/ref/heads/' + ref_name(ref), missing=True)
        head = branch['object']['sha'] if branch else None
    if head is not None and not re.fullmatch(publish.SHA, head):
        raise ValueError('Invalid result revision.')
    # Show the goal and check from the pinned contribution even on another device.
    fields = publish.current_fields(original)
    title = publish.working_title(fields, publish.outcome(original, fields))
    test = fields.get(('define', 'notes'), '')
    result = {'ref': ref, 'repository': repo, 'base': base, 'head': head,
              'title': title, 'test': test[:1200] if isinstance(test, str) else '',
              'descendant': False, 'preservesRecord': False}
    if data.get('list') is True:
        rows = publish.api(root + '/branches?per_page=100')
        result['choices'] = [item['name'] for item in rows
                             if item['name'] not in (saved['branch'], info['default_branch'])
                             and item['commit']['sha'] != base][:100]
    if not head or head == base:
        return result, None
    compare = publish.api(f'{root}/compare/{base}...{head}?per_page=1')
    if (compare.get('status') != 'ahead' or compare['merge_base_commit']['sha'] != base
            or compare.get('behind_by') != 0):
        return result, None
    result['descendant'] = True
    new = publish.file_at(repo, path, head, missing=True)
    if not new:
        return result, None
    try:
        updated = json.loads(new)
        publish.validate(updated)
        publish.unchanged_or_conflict(original, updated)
    except (ValueError, KeyError, TypeError):
        return result, None
    result['preservesRecord'] = True
    preview_path = f'.branchloom/previews/{key}.html'
    source = artifact(preview_path, head, repo)
    if source is None and original.get('flow', {}).get('kind') == 'seed':
        preview_path = 'index.html'
        source = artifact(preview_path, head, repo)
    if source is None:
        return result, None
    result['previewPath'] = preview_path
    # A documentation-only change must not silently inherit a previously approved preview.
    if not source or source == artifact(preview_path, base, repo):
        result['preview'] = 'failed'
        return result, None
    result['preview'] = 'ready'
    return result, source


def reserve(session, source):
    # One active receipt per session. Only the short-lived random ticket goes into the form.
    ticket = secrets.token_urlsafe(32)
    session.preview = (time.monotonic() + TTL, ticket, source)
    return ticket


def frame(api, env, start_response):
    """POST from a same-origin form into a sandboxed iframe. Never serve a public URL."""
    headers = [('Cache-Control', 'no-store'), ('Referrer-Policy', 'no-referrer'),
               ('X-Content-Type-Options', 'nosniff'), ('Content-Security-Policy', POLICY),
               ('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()')]
    if (env.get('REQUEST_METHOD') == 'POST' and env.get('HTTP_ORIGIN') == api.site
            and env.get('HTTP_SEC_FETCH_DEST', 'iframe') == 'iframe'
            and env.get('CONTENT_TYPE', '').split(';')[0] == 'application/x-www-form-urlencoded'
            and re.fullmatch(r'\d{1,3}', env.get('CONTENT_LENGTH') or '')):
        raw = env['wsgi.input'].read(int(env['CONTENT_LENGTH']))
        ticket = parse_qs(raw.decode('ascii', errors='replace')).get('ticket', [''])[0]
        if re.fullmatch(r'[a-zA-Z0-9_-]{43}', ticket):
            now = time.monotonic()
            with api.lock:
                for session in api.sessions.values():
                    item = session.preview
                    if not item:
                        continue
                    if min(session.expires, item[0]) <= now:
                        session.preview = None
                    elif secrets.compare_digest(item[1], ticket):
                        session.preview = None
                        start_response('200 OK', headers + [('Content-Type', 'text/html; charset=utf-8')])
                        return [item[2]]
    start_response('403 Forbidden', headers + [('Content-Type', 'text/plain; charset=utf-8')])
    return [b'Preview expired. Return to My work and try this version again.']
