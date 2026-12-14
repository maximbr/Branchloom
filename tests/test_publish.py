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
        self.assertEqual(writes[0]['tree'][0]['path'],publish.FILE)
