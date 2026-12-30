"""Run the hosted API against simulated OAuth, Copilot and GitHub. No account needed."""
from contextlib import contextmanager
import io
import json
import subprocess
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

from hosted import pilot
import publish
from tests.test_projects import GitHub

VERIFIER = 'v' * 43
OWNER = 8150602
NOTES = 'Neighbors need a garden shift on Saturday.'
REPLY = dict(proposal='Offer Saturday shifts.', action='Ask the garden.', question='Is that right?',
             gap='', quote1='Neighbors', quote2='Saturday')


def setUpModule():
    subprocess.run(['node', 'hosted/build.mjs'], cwd=publish.ROOT, check=True)


def record(branch=False):
    def event(name, **extra):
        return dict(id=name, stage='imagine', kind=name, at='2026-12-14T10:00:00Z',
                    changes={}, **extra)

    events = [event('create'), event('review', review=REPLY),
              event('complete', guide=dict(style='plain', lens='people', observed=False))]
    events[0]['changes']['notes'] = NOTES
    flow = (dict(kind='branch', repo='green/garden', revision='b'*40, change='add', visibility='public')
            if branch else dict(kind='seed', name='garden', visibility='private'))
    return dict(project='garden', id='new' if branch else 'garden', events=events, flow=flow,
                process=publish.MANIFEST['process'], protocol=publish.MANIFEST['protocol'],
                parents=[], extensions=[])


def call(app, path, data=None, key='', origin=pilot.SITE, method='POST', **options):
    raw = json.dumps(data or {}).encode()
    env = {'PATH_INFO': path, 'REQUEST_METHOD': method, 'HTTP_ORIGIN': origin,
           'HTTP_AUTHORIZATION': 'Bearer ' + key, 'CONTENT_LENGTH': str(len(raw)),
           'CONTENT_TYPE': 'application/json', 'wsgi.input': io.BytesIO(raw), **options}
    headers = []
    result = b''.join(app(env, lambda status, values: headers.extend([status, dict(values)])))
    return int(headers[0][:3]), json.loads(result) if result else None, headers[1]


class PilotTests(unittest.TestCase):
    def setUp(self):
        self.app = pilot.Pilot('client', 'secret', [OWNER])
        self.github = GitHub()
        self.login_id = OWNER
        self.personal = dict(id=82, account=dict(type='User', id=OWNER),
                             app_slug='branchloom-pilot', suspended_at=None)
        self.installations = [self.personal]

        def remote(url, method, body, token=None, missing=False):
            if url == pilot.TOKEN_URL:
                self.assertEqual(method, 'POST')
                self.assertEqual(body, dict(client_id='client', client_secret='secret',
                                            code_verifier=VERIFIER, code='demo', redirect_uri=pilot.SITE + '/'))
                return {'access_token': 'fake-credential'}
            self.assertTrue(url.startswith(pilot.GITHUB))
            self.assertEqual(token, 'fake-credential')
            if url == pilot.GITHUB + 'user':
                return {'id': self.login_id, 'login': self.github.user}
            if url.startswith(pilot.GITHUB + 'user/installations?per_page=100&page='):
                self.assertEqual(method, 'GET')
                start = (int(url.split('=')[-1]) - 1) * 100
                return dict(total_count=len(self.installations), installations=self.installations[start:start+100])
            return self.github(url[len(pilot.GITHUB):], method, body, missing)

        self.remote = patch.object(pilot, 'request_json', side_effect=remote)
        self.mock = self.remote.start()
        self.addCleanup(self.remote.stop)
        check = patch.object(pilot.copilot_guide, 'available', return_value='models')
        self.available = check.start()
        self.addCleanup(check.stop)
        self.key = self.login()

    def login(self):
        status, result, headers = call(self.app, '/auth/login', dict(code='demo', verifier=VERIFIER))
        self.assertEqual(status, 200)
        self.assertNotIn('fake-credential', json.dumps(result))
        self.assertEqual(headers['Cache-Control'], 'no-store')
        self.assertTrue(0 < result['ttl'] <= 3600)
        return result['session']

    def post(self, path, data=None, status=200):
        code, result, _ = call(self.app, path, data, self.key)
        self.assertEqual(code, status, result)
        self.assertIsNone(publish.transport.get())
        return result

    def test_public_access_checks_the_signed_in_user_before_issuing_a_session(self):
        self.login_id = 12345
        self.app = pilot.Pilot('client', 'secret', '*')
        self.assertEqual(call(self.app, '/health', method='GET')[1], {'ready': True, 'access': 'github'})
        login = dict(code='demo', verifier=VERIFIER, provider='copilot', userId=OWNER)
        self.available.return_value = False
        self.post('/auth/login', login, 403)
        self.available.assert_called_with('fake-credential', self.github.user)
        self.available.side_effect = RuntimeError('private details')
        self.assertNotIn('private details', self.post('/auth/login', login, 503)['error'])
        self.assertFalse(self.app.sessions)
        self.post('/github/list', status=401)
        self.post('/api/guide', status=401)
        self.available.side_effect = None
        self.available.return_value = 'models'
        self.key = self.login()
        account = self.post('/auth/session')
        self.assertEqual(account['userId'], self.login_id)
        self.assertEqual(account['provider'], 'copilot')
        self.assertFalse(account['autoOnly'])
        self.assertNotIn('session', account)
        self.assertFalse(self.github.writes)
        with patch.dict(pilot.os.environ, PILOT_GITHUB_IDS='*', PILOT_RENDER_PREVIEW='0'):
            self.assertTrue(pilot.create_app().public)
        with patch.dict(pilot.os.environ, PILOT_GITHUB_IDS='', PILOT_RENDER_PREVIEW='0'):
            self.assertFalse(pilot.create_app().configured)

    def test_personal_agent_does_not_spend_guide_allowance_or_bypass_confirmation(self):
        self.available.reset_mock()
        status, session, _ = call(self.app, '/auth/login', dict(code='demo', verifier=VERIFIER, mode='personal'))
        self.assertEqual(status, 200)
        self.assertEqual(session['provider'], 'github')
        self.key = session['session']
        self.available.assert_not_called()
        self.post('/github/plan', dict(record=record(), personal=True), 400)
        manual = record()
        manual['events'][1:] = [
            dict(id='goal', kind='edit', stage='define', at='2026-12-14T10:00:00Z',
                 changes=dict(intent=NOTES, notes='Show only available shifts', next='Build the app')),
            dict(id='done', kind='complete', stage='define', at='2026-12-14T10:01:00Z', changes={}),
        ]
        data = dict(record=manual, personal=True)
        data['plan'] = self.post('/github/plan', data)
        self.post('/github/publish', data, 400)
        self.post('/github/publish', dict(record=record(), plan=data['plan'], confirmed=True), 409)
        self.assertFalse(self.github.writes)
        self.available.assert_not_called()
        self.available.return_value = None
        self.post('/api/guide', {}, 403)
        self.available.assert_called_once()

    def test_deferred_connection_is_bound_to_personal_account_and_one_session(self):
        self.installations = []
        self.mock.reset_mock()
        self.post('/auth/session')
        self.mock.assert_not_called()
        self.assertEqual(self.post('/github/list', status=403)['code'], 'installation_required')
        self.assertEqual(self.post('/github/plan', dict(record=record()), 403)['code'], 'installation_required')
        grant = self.post('/github/connect')
        self.assertIsNone(grant['installation'])
        self.assertEqual(grant['app'], 'branchloom-pilot')
        data = dict(state=grant['state'], installation=82)
        other = self.login()
        self.assertEqual(call(self.app, '/github/return', data, other)[0], 409)
        self.installations = [dict(self.personal, account=dict(type='Organization', id=OWNER))] * 100 + [self.personal]
        self.assertTrue(self.post('/github/return', data)['connected'])
        self.post('/github/return', data, 409)
        self.assertFalse(self.github.writes)

    def test_all_repositories_app_identity_and_private_seed(self):
        row = dict(self.personal, repository_selection='all', app_slug='renamed')
        self.installations = [row]
        self.assertEqual(self.post('/github/plan', dict(record=record()), 403)['code'], 'installation_mismatch')
        row.update(app_slug=pilot.APP_SLUG, client_id='different')
        self.assertEqual(self.post('/github/list', status=403)['code'], 'installation_mismatch')
        row.update(app_slug='renamed', client_id='client')
        self.assertEqual(self.post('/github/connect')['installation'], 82)
        plan = self.post('/github/plan', dict(record=record()))
        self.assertFalse(self.github.writes)
        self.assertEqual(plan['create'], 'seed')
        self.post('/github/publish', dict(record=record(), plan=plan, confirmed=True))
        self.assertEqual(self.github.writes[0][0], 'user/repos')

    def test_review_shows_only_relevant_grants_and_rechecks_them(self):
        self.personal.update(repository_selection='all', permissions={
            'contents': 'write', 'metadata': 'read', 'administration': 'write', 'unrelated': 'read'})
        request = dict(record=record(), confirmed=True)
        plan = self.post('/github/plan', request)
        self.assertEqual(plan['access'], dict(slug='branchloom-pilot', selection='all',
                                              contents='write', metadata='read', administration='write'))
        plan['access']['contents'] = 'read'
        self.post('/github/publish', {**request, 'plan': plan}, 409)
        plan = self.post('/github/plan', request)
        self.personal['permissions']['contents'] = 'read'
        self.post('/github/publish', {**request, 'plan': plan}, 409)
        self.assertFalse(self.github.writes)

    def test_denied_update_mismatched_account_suspension_and_timeout(self):
        for installation in [dict(self.personal, account=dict(type='User', id=999)),
                             dict(self.personal, account=dict(type='Organization', id=OWNER)),
                             dict(self.personal, app_slug='other'),
                             dict(self.personal, suspended_at='today'), dict(self.personal, id=83)]:
            self.installations = []
            grant = self.post('/github/connect')
            self.installations = [installation]
            self.post('/github/return', dict(state=grant['state'], installation=82), 403)
        self.installations = [self.personal]
        for change in [dict(state='guess'), dict(installation=83), dict(installation=True)]:
            grant = self.post('/github/connect')
            self.assertEqual(grant['installation'], 82)
            data = dict(state=grant['state'], installation=82)
            self.post('/github/return', {**data, **change}, 409)
            self.post('/github/return', data, 409)
        grant = self.post('/github/connect')
        with patch.object(pilot.time, 'monotonic', return_value=pilot.time.monotonic() + 601):
            self.post('/github/return', dict(state=grant['state'], installation=82), 409)
        self.assertFalse(self.github.writes)

    def test_installation_changes_consume_approval_and_never_publish(self):
        data = dict(record=record(), confirmed=True)
        data['plan'] = self.post('/github/plan', data)
        grant = self.post('/github/connect')
        self.post('/github/return', dict(state=grant['state'], installation=82))
        self.post('/github/publish', data, 409)
        data['plan'] = self.post('/github/plan', data)
        self.installations = []
        self.post('/github/publish', data, 403)
        self.installations = [self.personal]
        self.post('/github/publish', data, 409)
        data['plan'] = self.post('/github/plan', data)
        self.installations = [dict(self.personal, id=83)]
        self.post('/github/publish', data, 409)
        self.assertFalse(self.github.writes)

    def test_copilot_outage_and_denial_never_create_a_session(self):
        cases = [(TimeoutError('private'), 503, 'too long'), (pilot.copilot_guide.Busy(), 429, 'too many requests'),
                 (pilot.copilot_guide.AccessDenied('No models available'), 403, 'No models')]
        for error, status, message in cases:
            self.available.side_effect = error
            result = self.post('/auth/login', dict(code='demo', verifier=VERIFIER), status)
            self.assertIn(message, result['error'])
            self.assertNotIn('private', str(result))
        self.assertEqual(len(self.app.sessions), 1)

    def test_per_account_turn_limit_survives_new_sessions_and_expires(self):
        app = pilot.Pilot('client', 'secret', '*')
        for _ in range(12):
            app.limit(12, OWNER)
        with self.assertRaises(pilot.Problem):
            app.limit(12, OWNER)
        app.limit(12, 987)
        with patch.object(pilot.time, 'monotonic', return_value=pilot.time.monotonic() + 61):
            call(app, '/auth/session')
        self.assertFalse(app.turns)

    def test_access_controls_before_any_github_call(self):
        self.mock.reset_mock()
        for route in pilot.ROUTES - {'/auth/logout', '/auth/login'}:
            self.assertEqual(call(self.app, route)[0], 401)
        self.assertEqual(call(self.app, '/auth/login', {'code': 'demo'})[0], 400)
        status, _, headers = call(self.app, '/github/publish', key=self.key, origin='https://other.test')
        self.assertEqual(status, 403)
        self.assertNotIn('Access-Control-Allow-Origin', headers)
        status, _, headers = call(self.app, '/api/guide', method='OPTIONS')
        self.assertEqual(status, 204)
        self.assertEqual(headers['Access-Control-Allow-Origin'], pilot.SITE)
        self.assertEqual(call(self.app, '/api/guide', key=self.key, CONTENT_LENGTH='120001')[0], 413)
        self.assertEqual(call(pilot.Pilot(None, None, [OWNER]), '/auth/login')[0], 503)
        self.mock.assert_not_called()
        self.available.reset_mock()
        self.login_id = 999
        self.post('/auth/login', dict(code='demo', verifier=VERIFIER), 403)
        self.assertEqual(len(self.app.sessions), 1)
        self.available.assert_not_called()

    def test_session_expiry_logout_and_review_scope(self):
        r = record()
        plan = self.post('/github/plan', dict(record=r))
        first = self.key
        self.key = self.login()
        self.post('/github/publish', dict(record=r, plan=plan, confirmed=True), 409)
        self.post('/auth/logout')
        self.post('/github/plan', dict(record=r), 401)
        self.app.sessions[first].expires = 0
        self.key = first
        self.post('/github/plan', dict(record=r), 401)
        self.assertFalse(self.github.writes)

    def test_only_confirmed_work_and_fresh_unchanged_review_can_publish(self):
        r = record()
        self.post('/github/plan', {'record': {**r, 'flow': {'kind': 'idea'}}}, 400)
        self.post('/github/plan', {'record': {**r, 'events': r['events'][:-1]}}, 400)
        plan = self.post('/github/plan', dict(record=r))
        data = dict(record=r, plan=plan, confirmed=True)
        self.post('/github/publish', {**data, 'confirmed': False}, 400)
        self.post('/github/publish', {**data, 'plan': {**plan, 'visibility': 'public'}}, 409)
        data['plan'] = self.post('/github/plan', dict(record=r))
        with patch.object(pilot.time, 'monotonic', return_value=pilot.time.monotonic() + 301):
            self.post('/github/publish', data, 409)
        data['plan'] = self.post('/github/plan', dict(record=r))
        r['events'][0]['changes']['notes'] += ' Extra text.'
        self.post('/github/publish', data, 400)
        self.assertFalse(self.github.writes)

    def test_new_seed_and_fork_including_replay_protection(self):
        for branch in [False, True]:
            self.github = GitHub('green/garden', 'public') if branch else GitHub()
            r = record(branch)
            if branch:
                self.post('/github/project', {'repo': 'green/garden'})
            plan = self.post('/github/plan', dict(record=r))
            self.assertFalse(self.github.writes)
            data = dict(record=r, plan=plan, confirmed=True)
            result = self.post('/github/publish', data)
            self.assertEqual(json.loads(self.github.files[publish.contribution_path(r)]), r)
            self.assertIn('github.com/ada/garden/tree/branchloom/', result['url'])
            self.assertEqual(self.github.writes[0][0], 'repos/green/garden/forks' if branch else 'user/repos')
            count = len(self.github.writes)
            self.post('/github/publish', data, 409)
            self.assertEqual(count, len(self.github.writes))

    def test_copilot_adapter_passes_the_user_token_and_disables_tools(self):
        sdk = MagicMock()
        client = sdk.CopilotClient.return_value.__aenter__.return_value
        session = MagicMock()
        client.create_session = AsyncMock(return_value=session)
        send = AsyncMock(return_value=SimpleNamespace(data=SimpleNamespace(content=json.dumps(REPLY))))
        session.__aenter__.return_value.send_and_wait = send
        prompt = {'messages': [{'content': 'guide rules'}, {'content': 'notes'}], 'schema': {'type': 'object'}}
        usage = SimpleNamespace(type=SimpleNamespace(value='assistant.usage'),
                                data=SimpleNamespace(model='demo', input_tokens=127.0, output_tokens=24))
        session.__aenter__.return_value.on = MagicMock(side_effect=lambda fn: fn(usage))
        with patch.dict(sys.modules, {'copilot': sdk}), self.app.sessions[self.key].ledger.measure('Guide'):
            self.assertEqual(pilot.copilot_guide.reply('user-token', prompt, NOTES), REPLY)
        totals = self.app.sessions[self.key].ledger.history()['entries'][0]
        self.assertEqual((totals['incoming'], totals['outgoing']), (127, 24))
        config = sdk.CopilotClient.call_args.kwargs
        self.assertEqual(config['mode'], 'empty')
        self.assertEqual(config['github'], {'token': 'user-token', 'use_logged_in_user': False})
        runtime = sdk.RuntimeConnection.for_spawned_stdio.call_args.kwargs
        self.assertEqual(set(runtime['env']), {'PATH', 'HOME', 'COPILOT_TELEMETRY_DISABLED'})
        self.assertEqual(client.create_session.call_args.kwargs['tools'], {'available_tools': []})
        send.assert_awaited_once_with('notes', response_schema=prompt['schema'])

    def test_copilot_turn_checks_prompt_and_reply(self):
        payload = dict(input=dict(notes=NOTES, context='{}', stage='imagine', operation='seed',
                                  style='plain', lens='people', lastQuestion=''))
        script = """import {guideContract as g} from './hosted/dist/contract.mjs';
        console.log(await g.digest(g.build(JSON.parse(process.argv[1]))));"""
        payload['digest'] = subprocess.check_output(
            ['node', '--input-type=module', '-e', script, json.dumps(payload['input'])],
            cwd=publish.ROOT, text=True).strip()
        with patch.object(pilot.copilot_guide, 'ask', return_value=json.dumps(REPLY)) as ask:
            self.post('/api/guide', {**payload, 'digest': 'wrong'}, 409)
            ask.assert_not_called()
            self.assertEqual(self.post('/api/guide', payload), REPLY)
            token, prompt = ask.call_args.args
            self.assertEqual(token, 'fake-credential')
            self.assertEqual(json.loads(prompt['messages'][1]['content'])['currentNotes'], NOTES)
            ask.return_value = json.dumps({**REPLY, 'execute': 'anything'})
            failure = self.post('/api/guide', payload, 502)
            self.assertNotIn('anything', json.dumps(failure))
            history = self.post('/api/usage')
            self.assertEqual([e['state'] for e in history['entries']], ['failed', 'complete'])
            self.assertEqual(history['entries'][0]['action'], 'Guide · imagine')
            self.assertNotIn(NOTES, json.dumps(history))
            self.assertFalse(self.github.writes)


@contextmanager
def copilot_account(login):
    """Simulate the SDK boundary so browser tests exercise the actual eligibility check."""
    sdk = MagicMock()
    sdk.JsonRpcError = type("RpcError", (Exception,), {})
    client = sdk.CopilotClient.return_value.__aenter__.return_value
    client.get_auth_status = AsyncMock(return_value=SimpleNamespace(login=login, is_authenticated=True))
    client.rpc.models.list = AsyncMock()
    client.list_models = AsyncMock(return_value=[])
    with patch.dict(sys.modules, {'copilot': sdk, 'copilot.rpc': sdk.rpc}):
        yield sdk, client


def auto_catalog(enabled):
    tier = SimpleNamespace(id='balance', type='auto', fusion_tier=None,
                           status=SimpleNamespace(enabled=enabled))
    auto = SimpleNamespace(default_tier=tier.id, tiers=[tier])
    return SimpleNamespace(models=[], auto=auto)


class CopilotAccessTests(unittest.TestCase):
    def test_auto_without_named_models_uses_the_provider_default(self):
        with copilot_account('Ada') as (sdk, client):
            client.rpc.models.list.return_value = auto_catalog(True)
            self.assertEqual(pilot.copilot_guide.available('token', 'ada'), 'auto')
            sdk.rpc.ModelsListRequest.assert_called_once_with()
            client.rpc.models.list.assert_awaited_once_with(sdk.rpc.ModelsListRequest.return_value)
            client.list_models.assert_not_called()
            client.create_session.assert_not_called()

    def test_auto_requires_an_enabled_executable_default(self):
        check = pilot.copilot_guide.guide_access
        for enabled in (False, None, 'true', 1):
            with self.subTest(enabled=enabled), self.assertRaises(pilot.copilot_guide.AccessDenied):
                check(auto_catalog(enabled))
        for default in ('', 'missing'):
            catalog = auto_catalog(True)
            catalog.auto.default_tier = default
            with self.assertRaises(pilot.copilot_guide.AccessDenied):
                check(catalog)
        catalog = auto_catalog(False)
        other = auto_catalog(True).auto.tiers[0]
        other.id = 'alternative'
        catalog.auto.tiers.append(other)
        with self.assertRaises(pilot.copilot_guide.AccessDenied):
            check(catalog)
        other.id = catalog.auto.default_tier
        with self.assertRaises(pilot.copilot_guide.AccessDenied):
            check(catalog)
        catalog.auto.tiers = [other]
        other.type = 'future'
        with self.assertRaises(pilot.copilot_guide.AccessDenied):
            check(catalog)
        other.type = 'fusion'
        other.fusion_tier = 'supported'
        self.assertEqual(check(catalog), 'auto')

    def test_check_uses_account_and_policy_without_starting_a_chat(self):
        allowed = SimpleNamespace(id='model', policy=None, utility=False)
        blocked = SimpleNamespace(id='auto', policy=SimpleNamespace(state=SimpleNamespace(value='disabled')),
                                  utility=False)
        with copilot_account('Ada') as (sdk, client):
            check = pilot.copilot_guide.available
            client.rpc.models.list.return_value = SimpleNamespace(models=[allowed], auto=None)
            self.assertEqual(check('token', 'ada'), 'models')
            self.assertEqual(sdk.CopilotClient.call_args.kwargs['github'],
                             {'token': 'token', 'use_logged_in_user': False})
            with self.assertRaisesRegex(pilot.copilot_guide.AccessDenied, 'different accounts'):
                check('token', 'ben')
            status = client.get_auth_status.return_value
            status.is_authenticated = False
            with self.assertRaisesRegex(pilot.copilot_guide.AccessDenied, 'did not accept'):
                check('token', 'ada')
            self.assertEqual(client.rpc.models.list.await_count, 1)
            status.is_authenticated = True
            for metadata in [None, auto_catalog(True).auto]:
                client.rpc.models.list.return_value = SimpleNamespace(models=[allowed, blocked], auto=metadata)
                with self.assertRaisesRegex(pilot.copilot_guide.AccessDenied, 'can’t use GitHub AI'):
                    check('token', 'ada')
            for models in ([], [SimpleNamespace(utility=True)]):
                client.rpc.models.list.return_value = SimpleNamespace(models=models, auto=None)
                with self.assertRaisesRegex(pilot.copilot_guide.AccessDenied, 'couldn’t confirm AI access'):
                    check('token', 'ada')
            client.create_session.assert_not_called()

    def test_copilot_http_errors_do_not_disclose_provider_diagnostics(self):
        class RpcError(Exception):
            def __init__(self, message, data=None):
                self.message, self.data = message, data

        with copilot_account('ada') as (sdk, client):
            sdk.JsonRpcError = RpcError
            for error, expected in [
                    (RpcError('models.list failed, {"kind":"http","status":403,"body":"sensitive"}'),
                     pilot.copilot_guide.AccessDenied),
                    (RpcError('sensitive', dict(kind='http', status=429)), pilot.copilot_guide.Busy),
                    (RpcError('sensitive 403'), RuntimeError), (RpcError('sensitive {'), RuntimeError)]:
                client.rpc.models.list.side_effect = error
                with self.assertRaises(expected) as caught:
                    pilot.copilot_guide.available('token', 'ada')
                self.assertNotIn('sensitive', str(caught.exception))
                client.create_session.assert_not_called()
