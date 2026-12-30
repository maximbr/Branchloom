"""Single-process WSGI service for the GitHub and Copilot workspace."""
from collections import deque
from dataclasses import dataclass, field
from http import HTTPStatus
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.request import build_opener, HTTPRedirectHandler, Request

import publish
from . import copilot_guide, returns, focus
from .preview import Preview, RENDER_ORIGIN, WORKSPACE_ORIGIN

SITE = 'https://www.branchloom.org'
APP_SLUG = os.getenv('GITHUB_APP_SLUG', 'branchloom-pilot').strip().lower()
GITHUB = 'https://api.github.com/'
TOKEN_URL = 'https://github.com/login/oauth/access_token'
ROUTES = {'/api/usage', '/api/focus/read', '/api/focus/generate', '/auth/login', '/auth/logout', '/auth/session', '/api/guide', '/github/list', '/github/project',
          '/github/plan', '/github/publish', '/github/check', '/github/connect', '/github/return'}


class Problem(Exception):
    def __init__(self, status, message, code=None):
        self.code = code
        super().__init__(message)
        self.status = status


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def request_json(url, method, body, token=None, missing=False):
    headers = {'User-Agent': 'Branchloom', 'Accept': 'application/json', 'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    data = json.dumps(body).encode() if body is not None else None
    request = Request(url, data=data, headers=headers, method=method)
    try:
        with build_opener(NoRedirect).open(request, timeout=15) as response:
            return json.load(response)
    except HTTPError as exc:
        if missing and exc.code == 404:
            return None
        if exc.code == 401:
            raise Problem(401, 'Sign in again with GitHub.') from None
        if exc.code == 429 or (exc.code == 403 and (exc.headers.get('Retry-After') or
                                                   exc.headers.get('X-RateLimit-Remaining') == '0')):
            raise Problem(429, 'GitHub limited this request. Wait a few minutes and try again.') from None
        if exc.code in (403, 404):
            raise Problem(exc.code, 'GitHub could not access this project. Check the repository name or choose which repositories to share.',
                          'repository_access') from None
        if exc.code == 422:
            raise Problem(422, 'GitHub rejected the change. Check the destination and any existing work before retrying.') from None
        raise Problem(502, 'GitHub could not complete the request. Inspect the destination before retrying.') from None
    except (URLError, TimeoutError, OSError, ValueError):
        raise Problem(502, 'GitHub did not respond as expected. Check GitHub before retrying.') from None


def github(token):
    # Every path comes from the fixed publisher operations, never a client-supplied URL.
    def send(path, method='GET', body=None, missing=False):
        return request_json(GITHUB + path, method, body, token, missing)
    return send


@dataclass
class Session:
    token: str = field(repr=False)
    user_id: int
    login: str
    expires: float
    auto_only: bool = False
    personal: bool = False
    ledger: focus.Ledger = field(default_factory=focus.Ledger, repr=False)
    scan: tuple | None = field(default=None, repr=False)
    preview: tuple | None = field(default=None, repr=False)
    review: tuple | None = None
    pending: tuple | None = field(default=None, repr=False)
    app_client: str | None = None


def personal_installation(session, required=False, *, details=False):
    """Ask GitHub with the signed-in user's token. Ignore organization grants."""
    send = github(session.token)
    mismatch = False
    for page in range(1, 11):
        result = send(f'user/installations?per_page=100&page={page}')
        for row in result['installations']:
            account = row.get('account') or {}
            if account.get('type') != 'User' or account.get('id') != session.user_id:
                continue
            # Compare GitHub's stable client ID with the server's OAuth client
            # when available. Older responses identify the app by slug only.
            client = row.get('client_id')
            matches = (bool(session.app_client) and client == session.app_client
                       if client is not None else bool(APP_SLUG) and row.get('app_slug') == APP_SLUG)
            if not matches:
                mismatch = True
                continue
            if row.get('suspended_at'):
                raise Problem(403, 'GitHub has suspended this installation. Your draft is safe. Contact the app owner or run locally.')
            if type(row['id']) is not int or row['id'] <= 0:
                raise Problem(502, 'GitHub did not confirm repository access. Try again.')
            if details:
                # Allowlist only the fields displayed in the review. Never forward
                # a raw installation object or an authentication credential.
                permissions = row.get('permissions') or {}
                access = {'slug': row.get('app_slug'), 'selection': row.get('repository_selection')}
                for key in ('contents', 'administration', 'repository_creation', 'metadata'):
                    if permissions.get(key) in ('read', 'write', 'admin', 'none'):
                        access[key] = permissions[key]
                return row['id'], access
            return row['id']
        if page * 100 >= result['total_count']:
            break
    else:
        raise Problem(502, 'Could not verify all GitHub installations. Try again or run locally.')
    if mismatch:
        raise Problem(403, 'GitHub found a personal installation, but the app identity does not match. '
                      'Ask the pilot owner to check GITHUB_APP_SLUG and GITHUB_CLIENT_ID for the same GitHub App.',
                      'installation_mismatch')
    if required:
        raise Problem(403, f'GitHub did not return a personal installation of {APP_SLUG} for @{session.login}. '
                      'Check the app and account. If already installed, sign out and back in.',
                      'installation_required')
    return None


class Pilot:
    def __init__(self, client, secret, invited, site=SITE):
        self.site = site
        self.cache_key = hmac.digest((secret or '').encode(), b'Branchloom focus cache v1', 'sha256')
        self.client = client
        self.secret = secret
        self.public = invited == '*'
        self.invited = frozenset() if self.public else frozenset(invited)
        self.sessions = {}
        self.lock = threading.Lock()
        self.guide = threading.BoundedSemaphore(1)
        self.logins = deque()
        self.turns = {}

    @property
    def configured(self):
        return bool(self.client and self.secret and (self.public or self.invited))

    @staticmethod
    def identity(session):
        return {'login': session.login, 'userId': session.user_id, 'provider': 'github' if session.personal else 'copilot',
                'autoOnly': session.auto_only,
                'ttl': max(0, int(session.expires - time.monotonic()))}

    def limit(self, maximum, user_id=None):
        with self.lock:
            now = time.monotonic()
            queue = self.logins if user_id is None else self.turns.setdefault(user_id, deque())
            while queue and queue[0] < now - 60:
                queue.popleft()
            if len(queue) >= maximum:
                raise Problem(429, 'The guide is busy. Try again in a minute.')
            queue.append(now)

    def authenticate(self, data, origin):
        if not self.configured:
            raise Problem(503, 'GitHub sign-in has not been configured.')
        code, verifier = data.get('code'), data.get('verifier')
        if not (isinstance(code, str) and re.fullmatch(r'[A-Za-z0-9_-]{1,256}', code)
                and isinstance(verifier, str) and re.fullmatch(r'[A-Za-z0-9_-]{43}', verifier)):
            raise Problem(400, 'Sign in again with GitHub.')
        self.limit(30)
        result = request_json(TOKEN_URL, 'POST', {
            'client_id': self.client, 'client_secret': self.secret,
            'code': code, 'code_verifier': verifier, 'redirect_uri': origin + '/'})
        token = result.get('access_token')
        if not token:
            raise Problem(401, 'GitHub did not accept the sign-in. Try again.')
        token_deadline = time.monotonic() + int(result.get('expires_in', 3600))
        user = github(token)('user')
        if not self.public and user['id'] not in self.invited:
            raise Problem(403, 'This deployment restricts access to invited GitHub accounts.')
        return user, token, token_deadline

    def check_guide(self, token, login):
        if not self.guide.acquire(blocking=False):
            raise Problem(429, 'The guide is busy. Please try signing in again shortly.')
        try:
            try:
                access = copilot_guide.available(token, login)
            except copilot_guide.AccessDenied as exc:
                raise Problem(403, str(exc)) from None
            except copilot_guide.Busy:
                raise Problem(429, 'GitHub AI has received too many requests. Wait a few minutes and sign in again.') from None
            except TimeoutError:
                raise Problem(503, 'GitHub AI took too long to respond. Try signing in again shortly.') from None
            except Exception:
                # SDK errors can include private account details.
                raise Problem(503, 'Could not verify GitHub AI access. Try again later or work offline.') from None
            if access not in ('models', 'auto'):
                raise Problem(403, 'The guide needs GitHub AI access. Check your account or work offline.')
        finally:
            self.guide.release()
        return access

    def login(self, data):
        user, token, token_deadline = self.authenticate(data, self.site)
        personal = data.get('mode') == 'personal'
        access = None if personal else self.check_guide(token, user['login'])
        key = secrets.token_urlsafe(32)
        ttl = min(3600, int(token_deadline - time.monotonic()))
        if ttl <= 0:
            raise Problem(401, 'Sign in again with GitHub.')
        session = Session(token, user['id'], user['login'], time.monotonic() + ttl,
                          auto_only=access == 'auto', personal=personal, app_client=self.client)
        with self.lock:
            self.sessions[key] = session
        return {**self.identity(session), 'session': key, 'ttl': ttl}

    def ask(self, session, data):
        if session.personal:
            session.auto_only = self.check_guide(session.token, session.login) == 'auto'
            session.personal = False
        if not self.guide.acquire(blocking=False):
            raise Problem(429, 'The guide is answering another question. Try again shortly.')
        try:
            self.limit(12, session.user_id)
            prompt = copilot_guide.verify('prompt', data)
            if prompt.get('stale'):
                raise Problem(409, 'The guide was updated. Reload to see the current prompt.')
            try:
                action = 'Guide · ' + data['input']['stage']
                with session.ledger.measure(action):
                    return copilot_guide.reply(session.token, prompt, data['input']['notes'])
            except Exception:
                # SDK errors and provider responses may contain project or account details.
                raise Problem(502, 'GitHub AI couldn’t answer. Check your AI access and remaining allowance, then try again.') from None
        finally:
            self.guide.release()

    def read_focus(self, session, data):
        uid = session.user_id
        self.limit(12, uid)
        repo = focus.repository(data.get('repo'))
        with self.lock:
            session.scan = None
        try:
            snapshot = focus.collect(repo, github(session.token), github(None))
        except ValueError:
            raise Problem(422, 'Choose a public repository with readable commits. Check GitHub limits and retry.') from None
        if data.get('head') is not None and data['head'] != snapshot['head']:
            raise Problem(409, 'The project moved. Use Check now before asking the Guide.')
        try:
            snapshot = focus.discovery(snapshot, data.get('question', 'connections'), data.get('scope', []))
        except ValueError:
            raise Problem(422, 'No matching evidence in the recent sample. Select All threads and try again.') from None
        key = snapshot['fingerprint']
        previous = focus.restore(self.cache_key, uid, repo, data.get('cache'))
        if previous and previous.get('context') != snapshot['context']:
            previous = None
        if previous and previous['fingerprint'] == key:
            with session.ledger.measure('Loom · ' + snapshot['question'], repo, cached=True):
                return dict(**snapshot, themes=previous['themes'], cached=True)
        plan = focus.plan(snapshot, previous)
        ticket = secrets.token_urlsafe(24)
        with self.lock:
            session.scan = (time.monotonic()+600, ticket, snapshot, plan)
        return dict(**snapshot, ticket=ticket, reuse=len(plan['previous']), preview=plan)

    def generate_focus(self, session, data):
        with self.lock:
            scan = session.scan
            if not scan or scan[0] <= time.monotonic() or scan[1] != data.get('ticket') or data.get('confirm') is not True:
                raise Problem(409, 'Read the repository again and confirm the current evidence.')
            session.scan = None
        _, _, snapshot, plan = scan
        uid, repo, key = session.user_id, snapshot['repo'], snapshot['fingerprint']
        if session.personal:
            session.auto_only = self.check_guide(session.token, session.login) == 'auto'
            session.personal = False
        if not self.guide.acquire(blocking=False):
            raise Problem(429, 'GitHub AI is busy. Read the repository again shortly.')
        try:
            self.limit(12, uid)
            try:
                with session.ledger.measure('Loom · ' + plan['question'], repo):
                    raw = copilot_guide.complete(session.token, focus.prompt(plan))
                    result = focus.validate(raw, snapshot, plan)
                    result['fingerprint'] = key
                    tag = focus.receipt(self.cache_key, uid, repo, result)
                return dict(themes=result['themes'], cached=False, cache=dict(result=result, tag=tag))
            except Exception:
                raise Problem(502, 'No verified themes returned. Check usage before trying again.') from None
        finally:
            self.guide.release()

    def connect(self, session):
        installation = personal_installation(session)
        state = secrets.token_urlsafe(32)
        with self.lock:
            session.review = None
            session.pending = (time.monotonic() + 600, state, installation)
        return {'state': state, 'installation': installation, 'app': APP_SLUG}

    def returned(self, data, session):
        # The redirect is a notification, never a grant. Even update redirects
        # without state need the same tab's nonce and the original installation.
        with self.lock:
            pending, session.pending = session.pending, None
            session.review = None
        state, installation = data.get('state'), data.get('installation')
        if (not pending or pending[0] <= time.monotonic() or not isinstance(state, str)
                or not state.isascii() or not secrets.compare_digest(pending[1], state)
                or type(installation) is not int or installation <= 0
                or (pending[2] is not None and pending[2] != installation)):
            raise Problem(409, 'This connection expired or changed. Choose repositories again.')
        if personal_installation(session, required=True) != installation:
            raise Problem(403, 'Choose your own GitHub account when connecting repositories.')
        return {'connected': True}

    def repository(self, path, data, session):
        if path == '/github/connect':
            return self.connect(session)
        if path == '/github/return':
            return self.returned(data, session)
        if path == '/github/list':
            personal_installation(session, required=True)
            return publish.list_projects(data.get('cursor'))
        if path == '/github/project':
            if data.get('openSource') is True:
                try:
                    return publish.read_project(data['repo'], allow_external=True)
                except ValueError:
                    raise Problem(400, 'Could not verify a compatible project or a supported open-source license. '
                                  'Review the source or start independently.') from None
            return publish.read_project(data['repo'])

        if path == '/github/check':
            self.limit(24, session.user_id)
            personal_installation(session, required=True)
            result, source = returns.inspect(data, session.login)
            if data.get('open') is True:
                if not source or data.get('expected') != result['head']:
                    raise Problem(409, 'The result changed. Check the latest version before opening it.')
                with self.lock:
                    now = time.monotonic()
                    for other in self.sessions.values():
                        if other.preview and other.preview[0] <= now:
                            other.preview = None
                    if sum(bool(s.preview) for s in self.sessions.values()) >= 32:
                        raise Problem(429, 'Try opening this preview again in a minute.')
                    result['ticket'] = returns.reserve(session, source)
            return result

        record = data['record']
        personal = data.get('personal') is True
        if not copilot_guide.verify('personal' if personal else 'record', record):
            raise Problem(400, 'Confirm your goal and checks first.' if personal else
                          'Confirm the current outcome with the guide first.')
        if path == '/github/plan':
            installation = personal_installation(session, required=True, details=True)
            plan = publish.plan(record)
            if plan['user'].lower() != session.login.lower():
                raise Problem(401, 'GitHub account changed. Sign in again.')
            ticket = secrets.token_urlsafe(24)
            with self.lock:
                session.review = (time.monotonic() + 300, ticket, plan, installation, personal)
                session.pending = None
            return {**plan, 'ticket': ticket, 'access': installation[1]}
        if path != '/github/publish' or data.get('confirmed') is not True:
            raise Problem(400, 'Review and confirm the GitHub change.')
        with self.lock:
            review, session.review = session.review, None
        if (not review or review[4] != personal or review[0] <= time.monotonic() or
                data.get('plan') != {**review[2], 'ticket': review[1], 'access': review[3][1]}):
            raise Problem(409, 'Check the destination again, then confirm the new review.')
        if personal_installation(session, required=True, details=True) != review[3]:
            raise Problem(409, 'GitHub access changed. Review the destination again.')
        # execute recalculates the plan, including author, destination, visibility and record digest.
        return publish.execute(record, review[2])

    def post(self, path, auth, data):
        if not self.configured:
            raise Problem(503, 'The guide has not been configured.')
        with self.lock:
            now = time.monotonic()
            self.sessions = {k: v for k, v in self.sessions.items() if v.expires > now}
            self.turns = {uid: q for uid, q in self.turns.items() if q and q[-1] > now - 60}
            key = auth[7:] if auth.startswith('Bearer ') else ''
            session = self.sessions.get(key)
            if path == '/auth/logout':
                self.sessions.pop(key, None)
                return {}
        if path == '/auth/login':
            return self.login(data)
        if not session:
            raise Problem(401, 'Sign in again with GitHub.')
        if path == '/auth/session':
            return self.identity(session)
        if path == '/api/usage':
            return session.ledger.history(data.get('before'))
        if path == '/api/focus/read':
            return self.read_focus(session, data)
        if path == '/api/focus/generate':
            return self.generate_focus(session, data)
        if path == '/api/guide':
            return self.ask(session, data)
        binding = publish.transport.set(github(session.token))
        try:
            return self.repository(path, data, session)
        finally:
            publish.transport.reset(binding)

    def handle(self, env):
        path, method = env['PATH_INFO'], env['REQUEST_METHOD']
        if path == '/health' and method == 'GET':
            return (200, {'ready': True, 'access': 'github' if self.public else 'invited'}) if self.configured else (503, {'ready': False})
        recovery = path == '/auth/recover' and self.site == WORKSPACE_ORIGIN
        if path not in ROUTES and not recovery:
            raise Problem(404, 'Unknown endpoint.')
        expected = RENDER_ORIGIN if recovery else self.site
        if env.get('HTTP_ORIGIN') != expected:
            raise Problem(403, 'Open Branchloom to continue.')
        if method == 'OPTIONS':
            return 204, None
        if method != 'POST':
            raise Problem(405, 'Use POST.')
        if env.get('CONTENT_TYPE', '').split(';')[0] != 'application/json':
            raise Problem(415, 'Use JSON.')
        limit = 1100000 if path in ('/github/plan', '/github/publish') else 120000
        size = int(env.get('CONTENT_LENGTH') or 0)
        if not 0 < size <= limit:
            raise Problem(413, 'Check the size of this request.')
        data = json.loads(env['wsgi.input'].read(size))
        if not isinstance(data, dict):
            raise Problem(400, 'Check the request.')
        if recovery:
            # Only identify the owner of browser-local drafts. No session or
            # provider check, and no access to the workspace APIs on this origin.
            user, _, _ = self.authenticate(data, RENDER_ORIGIN)
            return 200, {'login': user['login'], 'userId': user['id']}
        return 200, self.post(path, env.get('HTTP_AUTHORIZATION', ''), data)

    def __call__(self, env, start_response):
        if env.get('PATH_INFO') == '/preview':
            return returns.frame(self, env, start_response)
        headers = [('Cache-Control', 'no-store'), ('Content-Type', 'application/json'),
                   ('X-Content-Type-Options', 'nosniff'), ('Vary', 'Origin')]
        if env.get('HTTP_ORIGIN') == self.site:
            headers.extend([('Access-Control-Allow-Origin', self.site), ('Access-Control-Allow-Methods', 'POST'),
                            ('Access-Control-Allow-Headers', 'Authorization, Content-Type')])
        try:
            status, result = self.handle(env)
        except Problem as exc:
            status, result = exc.status, {'error': str(exc)}
            if exc.code:
                result['code'] = exc.code
        except (TypeError, ValueError, AttributeError, KeyError, RecursionError):
            status, result = 400, {'error': 'Check the project, contribution and destination. Review again if anything changed.'}
        except Exception:
            status, result = 500, {'error': 'The guide is unavailable. Check GitHub before retrying a publish.'}
        start_response(f'{status} {HTTPStatus(status).phrase}', headers)
        return [b'' if status == 204 else json.dumps(result).encode()]


def create_app():
    # Only an explicit wildcard opens a deployment. An empty list disables sign-in.
    setting = os.getenv('PILOT_GITHUB_IDS', '8150602').strip()
    invited = '*' if setting == '*' else [int(value) for value in setting.split(',') if value.strip()]
    client = os.getenv('GITHUB_CLIENT_ID', '').strip()
    if os.getenv('PILOT_RENDER_PREVIEW') == '1':
        # Use a mounted Render secret file so the secret isn't a Docker build argument.
        path = Path('/etc/secrets/GITHUB_CLIENT_SECRET')
        secret = path.read_text(encoding='utf-8').strip() if path.is_file() else ''
        render = os.environ['RENDER_EXTERNAL_URL']
        site = WORKSPACE_ORIGIN if render == RENDER_ORIGIN else render
        return Preview(Pilot(client, secret, invited, site))
    return Pilot(client, os.getenv('GITHUB_CLIENT_SECRET'), invited)


app = create_app()
