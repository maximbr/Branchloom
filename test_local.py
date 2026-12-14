import json
import subprocess
import sys
import threading
import unittest
from pathlib import Path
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
            output = subprocess.check_output([sys.executable, str(Path(__file__).with_name('relay_mcp.py'))],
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


if __name__ == '__main__':
    unittest.main()
