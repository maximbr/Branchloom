import base64
import json
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import publish


class Publishing(unittest.TestCase):
    def setUp(self):
        self.record = {
            'id': 'demo', 'project': 'branchloom', 'protocol': '2.0.0',
            'process': publish.MANIFEST['process'], 'parents': [], 'extensions': [],
            'events': [{'id': 'first'}]
        }

    def test_an_idea_cannot_publish_even_with_a_familiar_project_id(self):
        with patch.object(publish, 'api') as api:
            with self.assertRaisesRegex(ValueError, 'no destination'):
                publish.plan({**self.record, 'flow': {'kind': 'idea'}})
            api.assert_not_called()

    def test_reuse(self):
        with patch.object(publish, 'api', return_value={'parent': {'full_name': 'author/repo'},
                                                       'full_name': 'person/repo'}) as api:
            self.assertEqual(publish.workspace('author/repo', 'person'), 'person/repo')
            self.assertEqual(api.call_count, 1)

    def test_review_link_keeps_confirmed_outcome_and_observations_separate(self):
        current = dict(repo='my/garden', origin='my/garden', branch='branchloom/demo')

        def body():
            link = publish.result(self.record, current, 'main', '')['review']
            return parse_qs(urlsplit(link).query)['body'][0]

        events = self.record['events']
        events.extend([
            dict(stage='define', kind='edit', changes={'notes': 'A nearby garden.'}),
            dict(stage='define', kind='review', review=dict(
                proposal='Show an available shift.', action='Check it.', gap='', quote1='nearby', quote2='garden')),
            dict(stage='define', kind='complete', guide={'observed': False}),
            dict(stage='test', kind='edit', changes={'notes': 'Tuesday was missing.'}),
            dict(stage='test', kind='review', review=dict(
                proposal='A model suggestion.', action='Try again.', gap='', quote1='Tuesday', quote2='missing')),
        ])
        self.assertIn('Show an available shift.', body())
        self.assertNotIn('Tuesday was missing.', body())
        events.append(dict(stage='test', kind='complete', guide={'observed': True}))
        self.assertIn('Tuesday was missing.', body())
        self.assertNotIn('A model suggestion.', body())
        events.append(dict(stage='define', kind='edit', changes={'notes': 'Show all gardens.'}))
        self.assertNotIn('Tuesday was missing.', body())
        self.assertNotIn('Show an available shift.', body())

    def test_published_commit_is_independent_of_the_pr_link(self):
        current = dict(repo='my/garden', origin='my/garden', branch='branchloom/demo')
        pin = 'c' * 40
        self.assertEqual(publish.result(self.record, current, 'main', 'saved', pin)['commit'], pin)
        self.assertIsNone(publish.result(self.record, current, 'main', '')['commit'])

    def test_repeat_and_conflict(self):
        self.assertTrue(publish.unchanged_or_conflict(self.record, self.record))
        later = {**self.record, 'events': self.record['events'] + [{'id': 'second'}]}
        self.assertFalse(publish.unchanged_or_conflict(self.record, later))
        with self.assertRaises(ValueError):
            publish.unchanged_or_conflict(later, self.record)

    def test_publish_twice(self):
        owner = publish.MANIFEST['origin'].split('/')[0]
        writes = []
        def fake(path, method='GET', body=None, missing=False):
            if method != 'GET':
                writes.append(body)
                return {'sha': 'new'}
            if path == 'user':
                return {'login':owner}
            if '/git/ref/' in path:
                return {'object':{'sha':'new'}} if writes else None
            if '/contents/' in path:
                if not writes:
                    return None
                data = base64.b64encode(json.dumps(self.record).encode()).decode()
                return {'type':'file', 'content':data}
            if '/git/commits/' in path:
                return {'tree':{'sha':'base'}}
            if '/commits/' in path:
                return {'sha':'main'}
            return {'size':1,'default_branch':'main'}
        with patch.object(publish,'api',fake):
            self.assertEqual(publish.publish(self.record),publish.publish(self.record))
        self.assertEqual(len(writes),3)
        self.assertEqual(writes[-1]['ref'],'refs/heads/branchloom/demo')
        self.assertEqual(writes[0]['tree'][0]['path'],publish.contribution_path(self.record))

    def test_credit_preview_keeps_names_whole_and_links_the_published_commit(self):
        current = dict(repo='my/garden', origin='my/garden', branch='branchloom/demo')
        pin = 'd' * 40

        def body():
            link = publish.result(self.record, current, 'main', '', pin)['review']
            return parse_qs(urlsplit(link).query)['body'][0]

        self.record['parents'] = [dict(credit='Lee — full shift test')]
        self.assertIn('Add your name', body())
        self.assertIn('Lee — full shift test', body())
        names = ', '.join(f'Person {i}' for i in range(40))
        self.record['events'][0]['changes'] = dict(credit=names)
        self.assertIn(names + ', Lee — full shift test', body())
        self.record['events'][0]['changes']['credit'] = names * 8
        long_preview = body()
        self.assertIn('Copy credits', long_preview)
        self.assertIn(f'https://github.com/my/garden/blob/{pin}/{publish.contribution_path(self.record)}', long_preview)
        self.assertNotIn('Person 0', long_preview)

    def test_variation_title_and_inherited_tasks_match_browser_replay(self):
        record = dict(parents=[dict(id='parent')], events=[
            dict(kind='branch', stage='imagine', changes=dict(
                notes='A reusable component browser allowing users to compare many different public repositories.',
                next='Deploy the parent', source='Parent setup', context='Original context')),
            dict(kind='edit', stage='define', changes=dict(notes='Example signup form')),
        ])
        fields = publish.current_fields(record)
        self.assertNotIn('next', fields)
        self.assertNotIn('source', fields)
        self.assertEqual(publish.working_title(fields, 'Example signup form'), 'A reusable component browser')
        record['events'].append(dict(kind='edit', stage='define', changes=dict(title='Custom', next='Test')))
        revised = publish.current_fields(record)
        self.assertEqual(publish.working_title(revised, 'Example signup form'), 'Custom')
        self.assertEqual(revised['next'], 'Test')
