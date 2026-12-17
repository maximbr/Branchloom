import json
import subprocess
import sys
import threading
import unittest
from unittest.mock import patch

import local


class Reviews(unittest.TestCase):
    def setUp(self):
        self.record = {'current': {'name': 'Test', 'notes': 'Expected green, saw red.',
                                   'result': 'Offline failed. Other platforms unknown.'}}
        self.answer = dict(quote1='Expected green, saw red.', quote2='Offline failed. Other platforms unknown.',
                           gap='', action='Investigate offline handling.')

    def test_local_model_contract(self):
        with patch.object(local, 'ollama', return_value={'message': {'content': json.dumps(self.answer)}}):
            self.assertTrue(local.review('Test', self.record, 'example')['ready'])
        self.answer['quote1'] = 'invented evidence'
        self.assertFalse(local.assess('Test', self.record, self.answer)['ready'])

    def test_expiry(self):
        job = local.exchange('/prepare', {'mode': 'review', 'record': self.record})
        local.jobs[job['token']]['expires'] = 0
        with self.assertRaises(ValueError):
            local.exchange('/read', job)

    def test_stdio(self):
        server = local.ThreadingHTTPServer(local.ADDRESS, local.Handler)
        self.addCleanup(server.server_close)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.shutdown)
        for mode in ['draft', 'review']:
            token = local.exchange('/prepare', {'mode': mode, 'record': self.record, 'prompt': 'Example'})
            answer = self.answer if mode == 'review' else {'text': 'Try again'}
            calls = [('initialize', {}), ('tools/list', {}),
                     ('tools/call', {'name': 'read_stage', 'arguments': token}),
                     ('tools/call', {'name': 'return_' + mode, 'arguments': {**token, **answer}})]
            lines = [json.dumps(dict(jsonrpc='2.0', id=i, method=m, params=p))
                     for i, (m, p) in enumerate(calls)]
            output = subprocess.check_output([sys.executable, str(local.ROOT / 'relay_mcp.py')],
                                             input='\n'.join(lines)+'\n', text=True, timeout=15)
            replies = [json.loads(line)['result'] for line in output.splitlines()]
            self.assertEqual(len(replies[1]['tools']), 3)
            self.assertEqual(json.loads(replies[2]['content'][0]['text'])['record'], self.record)
            self.assertFalse(replies[3]['isError'])
            result = local.exchange('/collect', token)
            self.assertTrue(result.get('ready') or result.get('text') == 'Try again')
            local.exchange('/cancel', token)
            with self.assertRaises(ValueError):
                local.exchange('/read', token)


class LocalWorkspace(unittest.TestCase):
    def setUp(self):
        from http.client import HTTPConnection
        server = local.ThreadingHTTPServer(('127.0.0.1', 0), local.Handler)
        self.addCleanup(server.server_close)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.shutdown)
        self.client = HTTPConnection(*server.server_address, timeout=5)
        self.addCleanup(self.client.close)

    def test_guide_uses_only_the_selected_installed_model_and_preview(self):
        def post(data, origin='http://' + local.HOST):
            self.client.request('POST', '/guide', json.dumps(data),
                                {'Host': local.HOST, 'Content-Type': 'application/json', 'Origin': origin})
            reply = self.client.getresponse()
            return reply.status, json.loads(reply.read())

        messages = [{'role': 'system', 'content': 'Fixed guide'}, {'role': 'user', 'content': 'A garden'}]
        payload = dict(model='installed', messages=messages, schema={'type': 'object'})
        response = dict(proposal='One shift', question='When?', quote1='garden', quote2='',
                        gap='Time', action='Choose a shift.')
        with patch.object(local, 'models', return_value=['installed']), \
                patch.object(local, 'ollama', return_value={'message': {'content': json.dumps(response)}}) as run:
            self.assertEqual(post(payload, 'https://example.org')[0], 403)
            self.assertEqual(post({**payload, 'model': 'unknown'})[0], 400)
            self.assertEqual(post({**payload, 'messages': messages[::-1]})[0], 400)
            run.assert_not_called()
            self.assertEqual(post(payload), (200, response))
            run.assert_called_once_with('chat', dict(model='installed', stream=False, messages=messages,
                                                    format=payload['schema'],
                                                    options={'temperature': 0.2, 'num_predict': 1200}))

    def test_workspace_serves_all_local_dependencies(self):
        import re
        self.client.request('GET', '/', headers={'Host': local.HOST})
        page = self.client.getresponse().read().decode()
        assets = set(re.findall(r'(?:src|href)="([^"#]+)"', page))
        for path in assets:
            if '://' in path:
                continue
            self.client.request('GET', '/' + path, headers={'Host': local.HOST})
            response = self.client.getresponse()
            self.assertEqual(response.status, 200, path)
            self.assertEqual(response.read(), (local.ROOT / path).read_bytes())
        self.assertIn('.branchloom/process.js', assets)
        self.assertIn('.branchloom/manifest.js', assets)
        self.assertIn('app/woven-tree-header.webp', assets)
        self.assertIn('app/field-guide.webp', assets)

    def test_github_routes_are_same_origin_only_and_independent_of_ollama(self):
        def post(path, origin, body):
            self.client.request('POST', '/github/' + path, json.dumps(body),
                                {'Host': local.HOST, 'Content-Type': 'application/json', 'Origin': origin})
            reply = self.client.getresponse()
            return reply.status, json.loads(reply.read())
        with patch.object(local.publish, 'plan', return_value={'repo': 'ada/demo'}) as plan, \
                patch.object(local.publish, 'execute', return_value={'url': 'link'}) as execute, \
                patch.object(local, 'models') as models:
            same = 'http://' + local.HOST
            self.assertEqual(post('publish', 'https://example.org', {})[0], 403)
            execute.assert_not_called()
            self.assertEqual(post('plan', same, {'record': {}}), (200, {'repo': 'ada/demo'}))
            plan.assert_called_once_with({})
            self.assertEqual(post('publish', same, {'record': {}, 'plan': {'repo': 'ada/demo'}}),
                             (200, {'url': 'link'}))
            execute.assert_called_once_with({}, {'repo': 'ada/demo'})
            models.assert_not_called()


if __name__ == '__main__':
    unittest.main()
