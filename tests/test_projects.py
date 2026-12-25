import base64
from copy import deepcopy
import json
import unittest
from unittest.mock import patch

import publish


class GitHub:
    """In-memory GitHub API fixture. Fails on unplanned requests."""

    def __init__(self, source=None, visibility='private'):
        self.source = source
        self.visibility = visibility
        self.user = 'ada'
        self.target = 'ada/garden'
        self.created = False
        self.writes = []
        self.files = {}
        self.ref = None
        self.default = 'a' * 40
        self.tree = []
        if source:
            self.files[publish.MANIFEST_FILE] = 'const project = ' + json.dumps({
                **publish.MANIFEST, 'id': 'garden', 'origin': 'malicious/redirect'}) + ';'
            self.files[publish.PROCESS_FILE] = publish.PROCESS

    def __call__(self, path, method='GET', body=None, missing=False):
        if method != 'GET':
            self.writes.append((path, method, body))
            if path == 'user/repos':
                self.created = True
                return {'full_name': self.target}
            if path == 'repos/' + str(self.source) + '/forks':
                self.created = True
                return {'full_name': self.target, 'owner': {'login': self.user}}
            if not path.startswith('repos/' + self.target + '/git/'):
                raise AssertionError(path)
            if path.endswith('/trees'):
                self.tree = body['tree']
            elif '/git/refs' in path:
                self.files.update({e['path']: e['content'] for e in self.tree})
                if path.endswith('/heads/main'):
                    self.default = body['sha']
                else:
                    self.ref = body['sha']
            elif not path.endswith('/commits'):
                raise AssertionError(path)
            return {'sha': f'{len(self.writes):040x}'}
        if path == 'user':
            return {'login': self.user}
        if path.startswith('user/repos?'):
            return []
        if path == 'repos/' + self.target and not self.created:
            return None
        if path in ('repos/' + self.target, 'repos/' + str(self.source)):
            return {'full_name': path[6:], 'visibility': self.visibility, 'default_branch': 'main',
                    'parent': {'full_name': self.source or ''}, 'size': 0}
        if '/contents/' in path:
            name = path.split('/contents/')[1].split('?')[0]
            if missing and name not in self.files:
                return None
            data = base64.b64encode(self.files[name].encode()).decode()
            return {'type': 'file', 'content': data}
        if '/git/ref/heads/branchloom/' in path:
            return {'object': {'sha': self.ref}} if self.ref else None
        if '/git/ref/heads/main' in path:
            return {'object': {'sha': self.default}}
        if '/git/commits/' in path:
            return {'tree': {'sha': 'root'}, 'parents': []}
        if '/git/trees/root' in path:
            return {'tree': [{'path': 'README.md'}]}
        if '/commits/' in path:
            return {'sha': self.default}
        raise AssertionError(path)


class ProjectTests(unittest.TestCase):
    def setUp(self):
        self.seed = {
            'id': 'garden', 'project': 'garden', 'protocol': publish.MANIFEST['protocol'],
            'process': publish.MANIFEST['process'], 'parents': [], 'extensions': [],
            'flow': {'kind': 'seed', 'name': 'garden', 'visibility': 'private'},
            'events': [{'id': 'one', 'stage': 'imagine', 'changes': {'notes': 'Find open gardens.'}}]
        }
        self.branch = {**self.seed, 'id': 'new',
                       'flow': {'kind': 'branch', 'repo': 'green/garden', 'revision': 'b' * 40,
                                'visibility': 'public', 'change': 'remove'}}

    def test_living_loom_link_only_for_public_seeds(self):
        def readme():
            return publish.seed_files(self.seed, 'ada/garden')['README.md']

        self.assertNotIn('#living', readme())
        self.seed['flow']['visibility'] = 'public'
        self.assertIn('https://pilot.branchloom.org/#living/ada/garden', readme())
        self.assertIn('https://pilot.branchloom.org/#fork/ada/garden', readme())

    def test_seed_review_create_repeat_and_update(self):
        gh = GitHub()
        with patch.object(publish, 'api', gh):
            preview = publish.plan(self.seed)
            self.assertFalse(gh.writes)
            saved = publish.execute(self.seed, preview)
            self.assertEqual(gh.writes[0][2], {'name': 'garden', 'private': True, 'auto_init': True})
            self.assertEqual(set(gh.files), {publish.MANIFEST_FILE, publish.PROCESS_FILE,
                                            publish.contribution_path(self.seed), 'README.md'})
            self.assertEqual(publish.read_project(gh.target)['project'], 'garden')
            self.assertEqual(saved['url'], 'https://github.com/ada/garden/tree/branchloom/garden')
            initial = len(gh.writes)
            publish.publish(self.seed)
            self.assertEqual(len(gh.writes), initial)
            later = deepcopy(self.seed)
            later['events'].append({'id': 'two', 'stage': 'test', 'changes': {'result': 'Verified'}})
            publish.publish(later)
            self.assertEqual(len(gh.writes), initial + 3)
            self.assertFalse(gh.writes[-1][2]['force'])
            with self.assertRaisesRegex(ValueError, 'Different work'):
                publish.publish(self.seed)

    def test_branch_forks_once_at_exact_commit_and_offers_pr_without_submitting(self):
        gh = GitHub('green/garden', 'public')
        with patch.object(publish, 'api', gh):
            preview = publish.plan(self.branch)
            self.assertEqual(preview['create'], 'fork')
            self.assertFalse(gh.writes)
            completed = publish.execute(self.branch, preview)
            publish.publish(self.branch)
        self.assertEqual(gh.writes[0][0], 'repos/green/garden/forks')
        self.assertEqual(gh.writes[2][2]['parents'], ['b' * 40])
        self.assertEqual(len(gh.writes), 4)
        self.assertIn('green/garden/compare/main...ada:branchloom/new?', completed['review'])
        self.assertEqual(json.loads(gh.files[publish.contribution_path(self.branch)]), self.branch)

    def test_feedback_review_counts_only_new_checkpoints_and_binds_tip(self):
        gh = GitHub(publish.MANIFEST['origin'], 'public')
        gh.target = 'ada/Branchloom'
        gh.files[publish.MANIFEST_FILE] = 'const project = ' + json.dumps(publish.MANIFEST) + ';'
        record = {**self.branch, 'project': publish.MANIFEST['id'], 'id': 'feedback-' + 'd' * 32,
                  'flow': {**self.branch['flow'], 'repo': gh.source, 'revision': gh.default}}
        with patch.object(publish, 'api', gh):
            plan = publish.plan(record)
            self.assertEqual(plan['feedbackBase'], {'count': 0, 'tip': None})
            self.assertFalse(gh.writes)
            publish.execute(record, plan)
            before = len(gh.writes)
            self.assertEqual(publish.plan(record)['feedbackBase'], {'count': 1, 'tip': gh.ref})
            later = deepcopy(record)
            later['events'].append({'id': 'two', 'stage': 'define', 'changes': {'notes': 'Only open shifts.'}})
            update = publish.plan(later)
            self.assertEqual(update['feedbackBase'], {'count': 1, 'tip': gh.ref})
            gh.ref = 'c' * 40
            with self.assertRaisesRegex(ValueError, 'plan changed'):
                publish.execute(later, update)
            self.assertEqual(len(gh.writes), before)
            publish.execute(later, publish.plan(later))
            self.assertEqual(publish.plan(later)['feedbackBase']['count'], 2)
            with self.assertRaisesRegex(ValueError, 'Different work'):
                publish.plan(record)

    def test_legacy_tip_migrates_once_and_cannot_lose_history(self):
        gh = GitHub('green/garden', 'public')
        gh.created = True
        gh.ref = 'c' * 40
        before = json.dumps(self.branch)
        gh.files[publish.LEGACY_FILE] = before
        with patch.object(publish, 'api', gh):
            with self.assertRaisesRegex(ValueError, 'Different work'):
                publish.publish({**self.branch, 'parents': [{'credit': 'Replaced'}]})
            self.assertFalse(gh.writes)
            publish.publish(self.branch)
            count = len(gh.writes)
            publish.publish(self.branch)
            self.assertEqual(len(gh.writes), count)
        self.assertEqual(gh.files[publish.LEGACY_FILE], before)
        self.assertEqual(json.loads(gh.files['.branchloom/contributions/new.json']), self.branch)

    def test_other_ideas_survive_fork_and_publication(self):
        gh = GitHub('green/garden', 'public')
        prior = {publish.LEGACY_FILE: json.dumps(self.seed),
                 publish.contribution_path(self.seed): json.dumps(self.seed)}
        gh.files.update(prior)
        with patch.object(publish, 'api', gh):
            publish.publish(self.branch)
        self.assertEqual({path: gh.files[path] for path in prior}, prior)
        self.assertEqual(json.loads(gh.files['.branchloom/contributions/new.json']), self.branch)

    def test_changed_account_content_or_visibility_blocks_writes(self):
        gh = GitHub()
        with patch.object(publish, 'api', gh):
            plan = publish.plan(self.seed)
            self.seed['events'][0]['changes']['notes'] = 'Different'
            with self.assertRaisesRegex(ValueError, 'plan changed'):
                publish.execute(self.seed, plan)
            gh.user = 'other'
            gh.target = 'other/garden'
            with self.assertRaisesRegex(ValueError, 'plan changed'):
                publish.execute(self.seed, plan)
        gh = GitHub('green/garden', 'private')
        with patch.object(publish, 'api', gh):
            with self.assertRaisesRegex(ValueError, 'visibility'):
                publish.plan(self.branch)
        self.assertFalse(gh.writes)

    def test_name_collision_and_mismatched_process_are_read_only(self):
        gh = GitHub('green/garden', 'private')
        gh.created = True
        with patch.object(publish, 'api', gh):
            with self.assertRaisesRegex(ValueError, 'different project'):
                publish.plan({**self.seed, 'id': 'another', 'project': 'another'})
            gh.files[publish.PROCESS_FILE] = 'const workflow = run();'
            with self.assertRaises(ValueError):
                publish.plan(self.branch)
        self.assertFalse(gh.writes)

    def test_renamed_fork_and_own_repository(self):
        def fake(path, missing=False):
            if path == 'repos/ada/garden':
                return None
            if path.startswith('user/repos?'):
                return [{'fork': True, 'full_name': 'ada/plots'}]
            return {'full_name': path[6:], 'source': {'full_name': 'green/garden'}}
        with patch.object(publish, 'api', fake):
            self.assertEqual(publish.find_fork('green/garden', 'ada'), 'ada/plots')
            self.assertEqual(publish.find_fork('ada/own', 'ada'), 'ada/own')

    def test_list_paginates_without_returning_unmarked_repositories(self):
        data = {'data': {'viewer': {'repositories': {
            'pageInfo': {'hasNextPage': True, 'endCursor': 'next'},
            'nodes': [{'manifest': None}, {'manifest': {'isTruncated': True}},
                      {'manifest': {'text': 'file'}, 'nameWithOwner': 'ada/project', 'visibility': 'PRIVATE'}]
        }}}}
        with patch.object(publish, 'api', return_value=data) as api:
            page = publish.list_projects('last')
        self.assertEqual(api.call_args.args[2]['variables']['cursor'], 'last')
        self.assertEqual(page['next'], 'next')
        self.assertEqual(page['checked'], 3)
        self.assertEqual(page['gaps'], 1)
        self.assertEqual(page['rows'], [{'repo': 'ada/project', 'manifest': 'file', 'visibility': 'private'}])

    def test_malformed_target_never_reaches_github(self):
        with patch.object(publish, 'api') as api:
            for change in [{'repo': 'green/..'}, {'revision': 'HEAD'}, {'change': 'delete'}]:
                with self.assertRaises(ValueError):
                    publish.plan({**self.branch, 'flow': {**self.branch['flow'], **change}})
            api.assert_not_called()
