"""Authenticated return checks. No repository HTML is executed by the publisher."""
import base64
import io
import json
import time
import unittest
from unittest.mock import patch

from hosted import pilot, returns
import publish
from tests.test_pilot import record
from tests.test_projects import GitHub


class Results(unittest.TestCase):
    def setUp(self):
        self.api = pilot.Pilot('client', 'secret', '*')
        self.user = pilot.Session('token', 42, 'ada', time.monotonic() + 600)
        self.api.sessions['key'] = self.user
        self.saved = dict(repository='ada/garden', contribution='garden', branch='branchloom/garden',
                          visibility='private', commit='a' * 40)
        self.head = 'b' * 40
        self.preview = '<!doctype html><button>Try it</button>'.encode()
        self.before = None
        self.base = record()
        self.current = self.base
        self.ahead = True
        self.direct = False
        self.calls = []

    def github(self, path, method='GET', body=None, missing=False):
        self.assertEqual(method, 'GET')
        self.calls.append(path)
        if path == 'repos/ada/garden':
            return dict(full_name='ada/garden', visibility='private', default_branch='main')
        if '/git/ref/heads/' in path:
            return {'object': {'sha': self.head}}
        if '/compare/' in path:
            return dict(status='ahead' if self.ahead else 'diverged', behind_by=0,
                        merge_base_commit={'sha': self.saved['commit']})
        if '/contents/' in path:
            original = path.endswith('ref=' + self.saved['commit'])
            if 'garden.json' in path:
                contents = json.dumps(self.base if original else self.current).encode()
            elif ('index.html' in path) == self.direct:
                contents = self.before if original else self.preview
            else:
                contents = None
            if contents is None:
                self.assertTrue(missing)
                return None
            return dict(type='file', size=len(contents), encoding='base64',
                        content=base64.b64encode(contents).decode())
        self.fail(path)

    def check(self, **options):
        with patch.object(publish, 'api', side_effect=self.github):
            return returns.inspect({'saved': self.saved, **options}, 'ada')

    def test_wrong_owner_visibility_path_or_ref_is_rejected(self):
        for changes in [dict(repository='bob/garden'), dict(visibility='public'), dict(commit='main'),
                        dict(contribution='../../config'), dict(branch='branchloom/other')]:
            with self.assertRaises(ValueError):
                self.check(saved={**self.saved, **changes})
        for ref in ['../dev', 'x?ref=dev', 'main~1', 'main//a', 'a..b', 'https://other.org/', '@{2}']:
            with self.assertRaises(ValueError):
                self.check(ref=ref)
        self.assertFalse(any('/git/' in path for path in self.calls))

    def test_lineage_and_unchanged_history_before_reading_code(self):
        self.ahead = False
        self.assertEqual(self.check()[1], None)
        self.ahead = True
        self.current = record()
        self.current['events'][0]['changes']['notes'] = 'Rewritten'
        self.assertFalse(self.check()[0]['preservesRecord'])
        self.assertFalse(any('/previews/' in path for path in self.calls))
        self.current = record()
        self.current['events'].append(dict(id='new', kind='edit', stage='build', changes={}))
        result, html = self.check(ref=self.head)
        self.assertTrue(result['preservesRecord'])
        self.assertEqual(html, self.preview)

    def test_no_stale_oversized_binary_or_inherited_preview(self):
        self.direct = True
        self.assertEqual(self.check()[0]['previewPath'], 'index.html')
        self.before = self.preview
        for content in [self.before, b'<html>\xff', b'<html>\x00', b'not a document',
                        b'<html>' + b'x' * returns.MAX_HTML]:
            self.preview = content
            result, html = self.check()
            self.assertEqual(result['preview'], 'failed')
            self.assertIsNone(html)
        self.base = self.current = record(True)
        self.base['id'] = 'garden'
        self.assertIsNone(self.check()[1])

    def test_stale_open_must_not_issue_a_ticket(self):
        with patch.object(publish, 'api', side_effect=self.github), patch.object(pilot, 'personal_installation'):
            with self.assertRaises(pilot.Problem) as problem:
                self.api.repository('/github/check', dict(saved=self.saved, open=True, expected='e'*40), self.user)
        self.assertEqual(problem.exception.status, 409)
        self.assertIsNone(self.user.preview)

    def test_post_only_opaque_sandbox_expiry_logout_and_single_use(self):
        def frame(secret, **changes):
            data = ('ticket=' + secret).encode()
            env = dict(PATH_INFO='/preview', REQUEST_METHOD='POST', HTTP_ORIGIN=pilot.SITE,
                       HTTP_SEC_FETCH_DEST='iframe', CONTENT_TYPE='application/x-www-form-urlencoded',
                       CONTENT_LENGTH=str(len(data)))
            env.update(changes)
            env['wsgi.input'] = io.BytesIO(data)
            info = []
            body = b''.join(self.api(env, lambda status, headers: info.extend([status, dict(headers)])))
            self.assertEqual(info[1]['Cache-Control'], 'no-store')
            policy = info[1]['Content-Security-Policy']
            for rule in ["sandbox allow-scripts;", "default-src 'none'", "form-action 'none'", "frame-ancestors 'self'"]:
                self.assertIn(rule, policy)
            self.assertNotIn('allow-same-origin', policy)
            if info[0].startswith('200'):
                self.assertEqual(body, self.preview)
            else:
                self.assertNotIn(self.preview, body)
            return int(info[0][:3])

        key = returns.reserve(self.user, self.preview)
        for change in [dict(REQUEST_METHOD='GET'), dict(HTTP_ORIGIN='null'), dict(HTTP_SEC_FETCH_DEST='document')]:
            self.assertEqual(frame(key, **change), 403)
        self.assertEqual(frame(key), 200)
        self.assertEqual(frame(key), 403)
        key = returns.reserve(self.user, self.preview)
        with patch.object(time, 'monotonic', return_value=time.monotonic() + returns.TTL + 1):
            self.assertEqual(frame(key), 403)
        key = returns.reserve(self.user, self.preview)
        self.api.sessions.clear()
        self.assertEqual(frame(key), 403)


class ExternalSource(unittest.TestCase):
    def test_public_fork_rechecks_license_at_the_original_commit(self):
        gh = GitHub('green/garden', 'public')
        gh.files = {}
        license_id = 'MIT'

        def github(path, method='GET', body=None, missing=False):
            if '/license?' in path:
                self.assertTrue(path.endswith('/license?ref=' + gh.default))
                return dict(license=dict(spdx_id=license_id), sha='c' * 40)
            data = gh(path, method, body, missing)
            if path == 'repos/green/garden':
                data['id'] = 345
            return data

        with patch.object(publish, 'api', side_effect=github):
            source = publish.read_project('green/garden', allow_external=True)
            fork = record(True)
            fork.update(project=source['project'])
            fork['flow'].update(revision=source['revision'], external=source['external'])
            plan = publish.plan(fork)
            self.assertIn('MIT', plan['summary'])
            for license_id in [None, 'NOASSERTION', 'Apache-2.0']:
                with self.assertRaises(ValueError):
                    publish.execute(fork, plan)
            license_id = 'MIT'
            gh.files[publish.MANIFEST_FILE] = 'not a valid manifest'
            gh.files[publish.PROCESS_FILE] = publish.PROCESS
            with self.assertRaises(ValueError):
                publish.plan(fork)
            gh.files.clear()
            self.assertFalse(gh.writes)
            publish.execute(fork, plan)
            self.assertEqual(gh.writes[2][2]['parents'], [gh.default])
            self.assertEqual(list(gh.files), [publish.contribution_path(fork)])
