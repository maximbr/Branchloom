"""Run the hosted API against simulated OAuth, Copilot and GitHub. No account needed."""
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
            return self.github(url[len(pilot.GITHUB):], method, body, missing)

        self.remote = patch.object(pilot, 'request_json', side_effect=remote)
        self.mock = self.remote.start()
        self.addCleanup(self.remote.stop)
        self.key = self.login()

    def login(self):
        status, result, headers = call(self.app, '/auth/login', dict(code='demo', verifier=VERIFIER))
        self.assertEqual(status, 200)
        self.assertNotIn('fake-credential', json.dumps(result))
        self.assertEqual(headers['Cache-Control'], 'no-store')
        self.assertEqual(result['ttl'], 3600)
        return result['session']

    def post(self, path, data=None, status=200):
        code, result, _ = call(self.app, path, data, self.key)
        self.assertEqual(code, status, result)
        self.assertIsNone(publish.transport.get())
        return result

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
        self.login_id = 999
        self.post('/auth/login', dict(code='demo', verifier=VERIFIER), 403)
        self.assertEqual(len(self.app.sessions), 1)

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
            self.assertEqual(json.loads(self.github.files[publish.FILE]), r)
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
        with patch.dict(sys.modules, {'copilot': sdk}):
            self.assertEqual(pilot.copilot_guide.reply('user-token', prompt, NOTES), REPLY)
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
            self.assertFalse(self.github.writes)
