"""Check the one-service Render deployment without credentials or external requests."""
from html import unescape
import json
import re
import subprocess
import unittest
from urllib.parse import parse_qs, urlsplit
from unittest.mock import patch

from hosted import pilot, preview
import publish
from tests.test_pilot import OWNER, VERIFIER, call

SITE = 'https://branchloom-pilot-test.onrender.com'


def setUpModule():
    subprocess.run(['node', 'hosted/build.mjs'], cwd=publish.ROOT, check=True)


def get(app, path, method='GET'):
    headers = []
    env = {'PATH_INFO': path, 'REQUEST_METHOD': method, 'HTTP_HOST': 'wrong.invalid'}
    body = b''.join(app(env, lambda status, values: headers.extend([status, dict(values)])))
    return int(headers[0][:3]), headers[1], body


class PreviewTests(unittest.TestCase):
    def test_cold_start_only_serves_setup_until_secret_is_mounted(self):
        with patch.dict(pilot.os.environ, {'PILOT_RENDER_PREVIEW': '1', 'RENDER_EXTERNAL_URL': SITE,
                                            'GITHUB_CLIENT_ID': 'public-id', 'GITHUB_CLIENT_SECRET': 'ignored'}):
            with patch.object(pilot, 'Path') as path:
                path.return_value.is_file.return_value = False
                app = pilot.create_app()
                path.assert_called_once_with('/etc/secrets/GITHUB_CLIENT_SECRET')
                self.assertEqual(get(app, '/live')[0], 200)
                self.assertEqual(get(app, '/health')[0], 503)
                self.assertEqual(call(app, '/auth/login', origin=SITE)[0], 503)
                html = get(app, '/')[2].decode()
                url = unescape(re.search(r'href="(https://github.com/settings/apps/new[^"]+)"', html)[1])
                params = parse_qs(urlsplit(url).query)
                self.assertEqual(params['callback_urls[]'], [SITE + '/'])
                self.assertEqual(params['setup_url'], [SITE + '/'])
                self.assertEqual(params['setup_on_update'], ['true'])
                self.assertEqual(params['request_oauth_on_install'], ['false'])
                self.assertIn('GitHub AI allowance', params['description'][0])
                self.assertNotIn('wrong.invalid', html)
                self.assertNotIn('ignored', html)
                path.return_value.is_file.return_value = True
                path.return_value.read_text.return_value = 'mounted-secret\n'
                ready = pilot.create_app()
                self.assertEqual(ready.api.secret, 'mounted-secret')
                self.assertEqual(get(ready, '/health')[0], 200)
                self.assertNotIn(b'mounted-secret', get(ready, '/')[2])

    def test_only_status_can_be_framed_by_welcome(self):
        api = pilot.Pilot('public-id', 'secret', [OWNER], preview.WORKSPACE_ORIGIN)
        app = preview.Preview(api)
        status, headers, body = get(app, '/welcome-status')
        self.assertEqual(status, 200)
        self.assertIn("frame-ancestors https://www.branchloom.org", headers['Content-Security-Policy'])
        self.assertIn("connect-src 'self'", headers['Content-Security-Policy'])
        self.assertEqual(headers['Cache-Control'], 'no-store')
        self.assertNotIn('Access-Control-Allow-Origin', headers)
        self.assertIn(b'/app/welcome-status.js', body)
        self.assertNotIn(b'/app/pilot.js', body)
        self.assertNotIn(b'public-id', body)
        for path in ('/', '/index.html', '/app/welcome-status.js'):
            self.assertIn("frame-ancestors 'none'", get(app, path)[1]['Content-Security-Policy'])
        for service, secret in [(SITE, 'secret'), (preview.WORKSPACE_ORIGIN, '')]:
            other = preview.Preview(pilot.Pilot('public-id', secret, [OWNER], service))
            self.assertEqual(get(other, '/welcome-status')[0], 404)

    def test_only_the_generated_site_is_public(self):
        app = preview.Preview(pilot.Pilot('public-id', 'service-secret', [OWNER], SITE))
        status, headers, body = get(app, '/')
        self.assertEqual(status, 200)
        self.assertEqual(headers['Referrer-Policy'], 'strict-origin')
        self.assertIn("frame-ancestors 'none'", headers['Content-Security-Policy'])
        self.assertEqual(headers['Cache-Control'], 'no-store')
        self.assertEqual(get(app, '/index.html')[2], body)
        self.assertEqual(get(app, '/', 'HEAD')[2], b'')
        html = body.decode()
        self.assertIn('data-guide="pilot"', html)
        self.assertIn('Branchloom Explorer', html)
        self.assertIn('id="pilot-login"', html)
        self.assertIn('id="depth"', html)
        for path in ('/app/explorer.js', '/app/learn.js', '/app/snapshots.js', '/app/pilot.js'):
            self.assertIn(path, app.assets)
        self.assertIn('name="referrer" content="strict-origin"', html)
        self.assertIn(f'data-copilot-api="{SITE}"', html)
        self.assertIn('data-github-client="public-id"', html)
        self.assertNotIn('service-secret', html)
        paths = json.loads((publish.ROOT / 'app/assets.json').read_text())
        self.assertEqual(set(app.assets), {'/' + p.replace('.branchloom/', 'definitions/') for p in paths})
        for path in app.assets:
            status, headers, raw = get(app, path)
            self.assertEqual(status, 200)
            self.assertTrue(raw)
            if path.endswith('.js'):
                self.assertIn('javascript', headers['Content-Type'])
        for path in ['/hosted/pilot.py', '/.git/config', '/etc/secrets/GITHUB_CLIENT_SECRET',
                     '/app/../../publish.py', '/checks.mjs', '/dist/site/index.html']:
            self.assertEqual(get(app, path)[0], 404)
        for site in ['http://foo.onrender.com', SITE + '.example', SITE + '/foo', 'https://test@foo.onrender.com']:
            with self.assertRaises(ValueError):
                preview.Preview(pilot.Pilot('id', 'secret', [OWNER], site))

    @patch.object(pilot.copilot_guide, 'available', return_value='auto')
    def test_origin_bound_login_and_restart(self, available):
        app = preview.Preview(pilot.Pilot('public-id', 'secret', [OWNER], SITE))
        data = {'code': 'demo', 'verifier': VERIFIER}
        with patch.object(pilot, 'request_json', side_effect=[
                {'access_token': 'private-token'}, {'id': OWNER, 'login': 'maximbr'}]) as remote:
            for origin in [pilot.SITE, SITE + '.example', 'null']:
                status, _, headers = call(app, '/auth/login', data, origin=origin)
                self.assertEqual(status, 403)
                self.assertNotIn('Access-Control-Allow-Origin', headers)
            remote.assert_not_called()
            status, result, _ = call(app, '/auth/login', data, origin=SITE)
            self.assertEqual(status, 200)
            self.assertEqual(remote.call_args_list[0].args[2]['redirect_uri'], SITE + '/')
            self.assertNotIn('private-token', json.dumps(result))
            session = result['session']
            available.assert_called_once_with('private-token', 'maximbr')
            status, resumed, _ = call(app, '/auth/session', key=session, origin=SITE)
            self.assertEqual(status, 200)
            self.assertTrue(0 < resumed.pop('ttl') <= 3600)
            self.assertEqual(resumed, {'login': 'maximbr', 'userId': OWNER, 'provider': 'copilot', 'autoOnly': True})
            self.assertEqual(remote.call_count, 2)
            app.api.sessions.clear()
            self.assertEqual(call(app, '/auth/session', key=session, origin=SITE)[0], 401)

    def test_canonical_pilot_only_on_the_production_render_service(self):
        with patch.dict(pilot.os.environ, {'PILOT_RENDER_PREVIEW': '1', 'GITHUB_CLIENT_ID': 'public-id',
                                           'RENDER_EXTERNAL_URL': preview.RENDER_ORIGIN}):
            with patch.object(pilot, 'Path') as path:
                path.return_value.is_file.return_value = True
                path.return_value.read_text.return_value = 'test-secret'
                app = pilot.create_app()
        self.assertEqual(app.api.site, 'https://pilot.branchloom.org')
        self.assertIn(b'data-copilot-api="https://pilot.branchloom.org"', get(app, '/')[2])
        for invalid in ['https://pilot.branchloom.org.evil.test', 'https://x.branchloom.org',
                        'http://pilot.branchloom.org', 'https://pilot.branchloom.org/']:
            with self.assertRaises(ValueError):
                preview.Preview(pilot.Pilot('id', 'secret', '*', invalid))

    @patch.object(pilot.copilot_guide, 'available', return_value='models')
    def test_recovery_never_grants_workspace_access_or_forwards_credentials(self, available):
        old, new = preview.RENDER_ORIGIN, preview.WORKSPACE_ORIGIN
        app = preview.Preview(pilot.Pilot('client', 'secret', [OWNER], new))
        data = {'code': 'demo', 'verifier': VERIFIER}
        with patch.object(pilot, 'request_json', side_effect=[
                {'access_token': 'private-token'}, {'id': OWNER, 'login': 'test'},
                {'access_token': 'second-token'}, {'id': OWNER, 'login': 'test'}]) as remote:
            for origin in [new, pilot.SITE, old + '.example']:
                self.assertEqual(call(app, '/auth/recover', data, origin=origin)[0], 403)
            for route in pilot.ROUTES:
                self.assertEqual(call(app, route, data, origin=old)[0], 403)
            remote.assert_not_called()
            status, response, headers = call(app, '/auth/recover', data, origin=old)
            self.assertEqual(status, 200)
            self.assertEqual(response, {'userId': OWNER, 'login': 'test'})
            self.assertEqual(remote.call_args_list[0].args[2]['redirect_uri'], old + '/')
            self.assertNotIn('Access-Control-Allow-Origin', headers)
            self.assertFalse(app.api.sessions)
            available.assert_not_called()
            status, online, _ = call(app, '/auth/login', data, origin=new, HTTP_HOST='other.test')
            self.assertEqual(status, 200)
            self.assertEqual(remote.call_args_list[2].args[2]['redirect_uri'], new + '/')
            available.assert_called_once_with('second-token', 'test')
            self.assertEqual(call(app, '/auth/session', key=online['session'], origin=old)[0], 403)
            self.assertEqual(call(app, '/auth/session', key=online['session'], origin=new)[0], 200)
