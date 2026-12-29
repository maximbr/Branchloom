"""Signed-in focus, evidence and accounting. No network, credentials or model required."""
import asyncio
import json
import time
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, patch

from hosted import focus, pilot
from tests.test_pilot import call

READ = '/api/focus/read'
GENERATE = '/api/focus/generate'
USAGE = '/api/usage'
REPO = 'alice/player'
STAMP = '2026-12-23T13:00:00Z'


def meter(incoming, outgoing):
    data = SimpleNamespace(model='example', input_tokens=incoming, output_tokens=outgoing)
    focus.subscribe(SimpleNamespace(on=lambda fn: fn(SimpleNamespace(type='assistant.usage', data=data))))


class FocusTests(unittest.TestCase):
    def setUp(self):
        self.app = pilot.Pilot('id', 'secret', '*')
        for uid, key in enumerate(('alice', 'bob'), 1):
            self.app.sessions[key] = pilot.Session('never-log', uid, key, time.monotonic()+600)
        self.comments = 5
        self.pulls = []
        self.private = False
        self.limit = False
        self.forged = False
        network = patch.object(pilot, 'request_json', side_effect=self.remote)
        self.remote_calls = network.start()
        self.addCleanup(network.stop)
        model = patch.object(pilot.copilot_guide, 'complete', side_effect=self.answer)
        self.ai = model.start()
        self.addCleanup(model.stop)

    def post(self, path, key='alice', status=200, **payload):
        code, body, headers = call(self.app, path, payload, key=key)
        self.assertEqual(code, status, body)
        self.assertEqual(headers['Cache-Control'], 'no-store')
        self.assertNotIn('never-log', json.dumps(body))
        return body

    def remote(self, url, method, body, token, missing):
        if url == pilot.GITHUB+'graphql':
            self.assertEqual((method, token), ('POST', 'never-log'))
            self.assertEqual(body['variables'], dict(owner='alice', name='player'))
            node = dict(number=8, title='Audio timing', updatedAt=STAMP, comments=dict(totalCount=4))
            return dict(data=dict(repository=dict(visibility='PUBLIC', discussions=dict(nodes=[node]))))
        self.assertIsNone(token)
        self.assertEqual(method, 'GET')
        path = url.split('?')[0]
        if path.endswith('/commits'):
            return [dict(sha='a'*40, commit=dict(message='Audio sync\nno raw body', committer=dict(date=STAMP)))]
        if path.endswith('/pulls'):
            return self.pulls
        if path.endswith('/issues'):
            return [dict(pull_request={}), dict(title='Audio drift', number=9, updated_at=STAMP, state='open',
                                                comments=self.comments, user=dict(login='max'), body='no raw body')]
        if path.endswith('/forks'):
            if self.limit:
                raise pilot.Problem(429, 'limited')
            return [dict(private=True, fork=True, full_name='secret/player'),
                    dict(private=False, fork=True, full_name='bob/player', pushed_at=STAMP)]
        self.assertEqual(url, pilot.GITHUB+'repos/'+REPO)
        return dict(full_name=REPO, visibility='public', private=self.private, has_issues=True, has_discussions=True)

    def answer(self, token, prompt):
        self.assertEqual(token, 'never-log')
        data = json.loads(prompt['messages'][1]['content'])
        self.assertNotIn('no raw body', str(data))
        self.assertNotIn('@max', str(data))
        meter(21, 4)
        meter(10, 5)
        refs = [e['id'] for e in data['evidence']]
        if self.forged:
            refs.append('c-invented')
        theme = dict(name='Audio', finding='Investigate timing', direction='Check sync', test='Replay', refs=refs)
        return json.dumps(dict(themes=[theme]))

    def test_review_is_public_only_and_requires_a_fresh_explicit_choice(self):
        for path in (READ, USAGE, GENERATE):
            self.post(path, key='', status=401)
        for repo in ('a/..','https://bad.example/','x/y?foo'):
            self.post(READ, repo=repo, status=400)
        self.remote_calls.assert_not_called()
        self.private = True
        self.post(READ, repo=REPO, status=422)
        self.private = False
        self.limit = True
        review = self.post(READ, repo=REPO)
        self.assertEqual(review['sources']['fork'], 'unavailable')
        ticket = review['ticket']
        self.post(GENERATE, ticket=ticket, status=409)
        self.post(GENERATE, ticket=ticket, confirm=True, key='bob', status=409)
        session = self.app.sessions['alice']
        session.scan = (0, *session.scan[1:])
        self.post(GENERATE, ticket=ticket, confirm=True, status=409)
        self.ai.assert_not_called()
        self.assertFalse(self.post(USAGE)['entries'])

    def test_cache_is_bound_to_account_and_all_sources_even_when_head_is_unchanged(self):
        first = self.post(READ, repo=REPO.upper())
        self.assertEqual([x['kind'] for x in first['evidence']], ['commit','issue','discussion','fork'])
        self.assertNotIn('secret/player', str(first))
        self.assertTrue(first['evidence'][3]['inMainSample'])
        self.assertTrue(first['evidence'][3]['url'].endswith('/bob/player/commit/'+'a'*40))
        self.assertEqual(first['evidence'][1]['credit'], '@max')
        self.ai.assert_not_called()
        result = self.post(GENERATE, ticket=first['ticket'], confirm=True)
        self.assertEqual(json.loads(self.ai.call_args.args[1]['messages'][1]['content']), first['preview'])
        self.post(GENERATE, ticket=first['ticket'], confirm=True, status=409)
        hit = self.post(READ, repo=REPO, cache=result['cache'])
        self.assertTrue(hit['cached'])
        self.assertEqual(hit['themes'], result['themes'])
        self.assertNotIn('ticket', hit)
        self.assertIn('ticket', self.post(READ, repo=REPO, key='bob', cache=result['cache']))
        self.assertFalse(self.post(USAGE, key='bob')['entries'])
        self.comments += 1
        changed = self.post(READ, repo=REPO, cache=result['cache'])
        self.assertEqual(changed['head'], hit['head'])
        self.assertNotEqual(changed['fingerprint'], hit['fingerprint'])
        self.assertIn('ticket', changed)
        self.assertEqual(changed['reuse'], 0)
        self.ai.assert_called_once()
        history = self.post(USAGE)
        self.assertEqual((history['entries'][1]['incoming'],history['entries'][1]['outgoing']), (31,9))
        self.assertEqual([e['state'] for e in history['entries']], ['cached','complete'])
        self.assertEqual(history['entries'][1]['calls'], 2)
        self.assertNotIn('Audio', str(history))

    def test_incremental_plan_keeps_only_supported_themes(self):
        snapshot = self.post(READ, repo=REPO)
        commit = snapshot['evidence'][0]['id']
        raw = dict(name='Sound', direction='Test sound', test='Replay', finding='Timing', refs=[commit])
        old = focus.validate(json.dumps(dict(themes=[raw])), snapshot)
        self.comments += 1
        updated = self.post(READ, repo=REPO)
        plan = focus.plan(updated, old)
        self.assertEqual(plan['previous'], [raw])
        self.assertNotIn(commit, [row['id'] for row in plan['evidence']])
        self.assertEqual(plan['evidence'][0]['count'], self.comments)
        for refs in ([], [commit,commit], [snapshot['evidence'][1]['id']]):
            with self.assertRaises(ValueError):
                focus.validate(json.dumps(dict(themes=[dict(raw,refs=refs)])), snapshot)

    def test_one_loom_binds_review_to_head_question_and_matching_thread(self):
        self.pulls = [dict(number=12, title='Correct video sync', state='open', updated_at=STAMP,
                           head=dict(sha='b'*40), user=dict(login='bruno'))]
        self.post(READ, repo=REPO, head='b'*40, status=409)
        for scope in (['pull/90'], ['../another-repo'], ['issues/9']*101):
            self.post(READ, repo=REPO, scope=scope, status=422)
        self.post(READ, repo=REPO, question='free text', status=422)
        review = self.post(READ, repo=REPO, head='a'*40, question='gaps', scope=['pull/12'])
        self.ai.assert_not_called()
        pr = review['evidence'][-1]
        self.assertEqual((pr['kind'], pr['url'], pr['credit']), ('pull','https://github.com/alice/player/pull/12','@bruno'))
        self.assertIsNone(pr['count'])
        self.assertEqual(review['preview']['anchors'], [pr['id']])
        self.assertIn(focus.QUESTIONS['gaps'], focus.prompt(review['preview'])['messages'][0]['content'])
        generated = self.post(GENERATE, ticket=review['ticket'], confirm=True)
        cache = generated['cache']
        self.assertTrue(self.post(READ, repo=REPO, question='gaps', scope=['pull/12'], cache=cache)['cached'])
        for question, scope in [('connections',['pull/12']), ('gaps',['issues/9']), ('gaps',[])]:
            other = self.post(READ, repo=REPO, question=question, scope=scope, cache=cache)
            self.assertNotIn('cached', other)
            self.assertEqual(other['reuse'], 0)
        self.ai.assert_called_once()

    def test_hints_and_selected_sources_are_bounded_and_unverified(self):
        source = 'https://github.com/alice/player/commit/' + 'b'*40
        message = ('Summary\nIntent: earlier paragraph\n\nThread: Playback\nIntent: Sync video\n'
                   'Check: Try a slow clip\nRemaining: Captions\nSource: ' + source + '\nPrivate: skip')
        self.assertEqual(focus.commit_hints(message), dict(thread='Playback', intent='Sync video',
                         check='Try a slow clip', remaining='Captions', source=REPO+'@'+'b'*40))
        self.assertFalse(focus.commit_hints('Source: https://example.com/anything\nThread: <span>\nOutcome: '+'x'*181))
        def remote(path):
            if path.endswith(REPO):
                return dict(full_name=REPO, visibility='public', private=False)
            if '/commits?' in path:
                return [dict(sha=c*40, commit=dict(message=message if c=='a' else 'Unrelated', committer=dict(date=STAMP)))
                        for c in 'acdefb']
            return []
        snapshot = focus.discovery(focus.collect(REPO, None, remote), 'reuse', ['commit/'+'a'*40])
        plan = focus.plan(snapshot, None)
        first, *others, last = plan['evidence']
        self.assertEqual(len(others), 3)
        self.assertEqual(first['sourceRef'], last['id'])
        self.assertNotIn('earlier paragraph', str(plan))
        self.assertNotIn('Private', str(plan))
        def cite(*refs):
            row = dict(name='Sync', finding='Check', direction='Try', test='Replay', refs=list(refs))
            focus.validate(json.dumps(dict(themes=[row])), snapshot, plan)
        cite(first['id'], last['id'])
        with self.assertRaises(ValueError):
            cite(last['id'])  # No anchor on the chosen thread.
        with self.assertRaises(ValueError):
            cite(first['id'], snapshot['evidence'][4]['id'])  # Real but outside reviewed sources.

    def test_rolling_window_resends_changes_and_three_neighbors(self):
        def window(start):
            return dict(repo=REPO, sources={'commit':'read'},
                        evidence=[dict(id='c'+str(i), kind='commit', title=str(i)) for i in range(start, start+30)])
        themes = [dict(name='Sound', finding='Check', direction='Try', test='Replay',
                       refs=['c'+str(i) for i in range(n,n+3)]) for n in (3,6,9,12)]
        previous = focus.validate(json.dumps(dict(themes=themes)), window(1))
        latest = window(0)
        plan = focus.plan(latest, previous)
        self.assertEqual(plan['previous'], themes)
        self.assertEqual([row['id'] for row in plan['evidence']], ['c0','c1','c2','c15'])
        latest['evidence'][4]['title'] = 'Changed'
        updated = focus.plan(latest, previous)
        self.assertEqual(updated['previous'], themes[1:])
        self.assertTrue({'c0','c3','c4','c5'}.issubset({r['id'] for r in updated['evidence']}))

    def test_failed_validation_preserves_usage_and_never_caches(self):
        self.forged = True
        first = self.post(READ, repo=REPO)
        self.post(GENERATE, ticket=first['ticket'], confirm=True, status=502)
        self.assertIn('ticket', self.post(READ, repo=REPO))
        history = self.post(USAGE)
        self.assertEqual(history['entries'][0]['state'], 'failed')
        self.assertEqual(history['entries'][0]['incoming'], 31)

    def test_device_cache_after_restart_and_forged_data(self):
        first = self.post(READ, repo=REPO)
        cache = self.post(GENERATE, ticket=first['ticket'], confirm=True)['cache']
        self.app = pilot.Pilot('id', 'secret', '*')
        self.app.sessions['alice'] = pilot.Session('never-log', 1, 'alice', time.monotonic()+600)
        self.assertFalse(self.post(USAGE)['entries'])
        self.assertTrue(self.post(READ, repo=REPO, cache=cache)['cached'])
        self.assertEqual(self.post(USAGE)['entries'][0]['incoming'], 0)
        cache['result']['themes'][0]['name'] = 'Forged'
        self.assertIn('ticket', self.post(READ, repo=REPO, cache=cache))
        self.ai.assert_called_once()

    def test_session_pages_and_receipt_ids(self):
        ledger = focus.Ledger()
        for _ in range(50):
            with ledger.measure('Guide'):
                meter(3, None)
        with ledger.measure('Guide'):
            pass
        page = ledger.history()
        self.assertEqual(len(page['entries']), 50)
        self.assertIsNone(page['entries'][0]['incoming'])
        self.assertEqual(page['entries'][1]['incoming'], 3)
        self.assertIsNone(page['entries'][1]['outgoing'])
        rest = ledger.history(page['before'])
        self.assertEqual(len(rest['entries']), 1)
        self.assertEqual(len({r['id'] for r in page['entries']+rest['entries']}), 51)

    def test_poll_missing_github_usage_and_never_double_count(self):
        ledger = focus.Ledger()
        metrics = SimpleNamespace(model_metrics={'demo': SimpleNamespace(
            usage=SimpleNamespace(input_tokens=60, output_tokens=35))})
        poll = AsyncMock(return_value=metrics)
        session = SimpleNamespace(rpc=SimpleNamespace(usage=SimpleNamespace(get_metrics=poll)))
        with ledger.measure('Guide'):
            meter(10, 4)
            asyncio.run(focus.recover_usage(session))
        poll.assert_not_called()
        with ledger.measure('Focus'):
            meter(25, 13)
            meter(35, None)
            asyncio.run(focus.recover_usage(session))
        with ledger.measure('Guide'):
            asyncio.run(focus.recover_usage(session))
        poll.side_effect = TimeoutError()
        with ledger.measure('Guide'):
            asyncio.run(focus.recover_usage(session))
        self.assertEqual([(e['incoming'], e['outgoing'], e['calls']) for e in ledger.history()['entries']],
                         [(None, None, 0), (60, 35, None), (60, 35, 2), (10, 4, 1)])
