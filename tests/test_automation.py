import unittest
from unittest.mock import patch

from automation import review, smoke
from hosted import preview
from tests.test_preview import get, SITE
from hosted.pilot import Pilot
from publish import ROOT

SHA = 'a' * 40
TEMPLATE = (ROOT / '.github/pull_request_template.md').read_text()
BODY = '\n'.join('## ' + key + '\nAn observed change.' for key in review.sections(TEMPLATE))
BODY += '\nAda tested navigation https://github.com/ada/demo/pull/4'


class ReviewTests(unittest.TestCase):
    def test_id_specific_handoff_is_append_only(self):
        path = '.branchloom/contributions/one.json'
        before = dict(id='one', parents=[], events=[dict(id='initial')])
        after = dict(before, events=before['events'] + [dict(id='new')])
        review.check_record_path(path, before, after, '')
        for invalid in [None, dict(after, id='two'), dict(after, events=[dict(id='new')]),
                        dict(after, project='other')]:
            with self.assertRaises(ValueError):
                review.check_record_path(path, before, invalid, '')
        with self.assertRaises(ValueError):
            review.check_record_path('.branchloom/contribution.json', before, after, '')

    def test_classification(self):
        for status, path, level in [
                ('M', 'README.md', 'low'), ('M', 'app/theme.css', 'medium'),
                ('D', 'DESIGN.md', 'high'), ('A', 'docs/guide.md', 'high'),
                ('M', 'app/pilot.js', 'high'), ('M', '.github/workflows/ci.yml', 'high'),
                ('M', 'render.yaml', 'high'), ('M', 'unclassified', 'high')]:
            self.assertEqual(review.risk([('M', 'README.md'), (status, path)]), level)

    def test_incomplete_and_placeholder_bodies(self):
        self.assertIn('Ada', review.check_body(BODY, TEMPLATE))
        for body in (None, TEMPLATE, BODY.split('https:')[0], BODY.replace('## credits', '## other'),
                     BODY.split('## credits')[0] + '## credits\n<!-- Ada tested https://github.com/a/b/pull/1 -->'):
            with self.assertRaises(ValueError):
                review.check_body(body, TEMPLATE)

    def test_source_credits(self):
        old = dict(id='fork', parents=[dict(id='source', revision=SHA, credit='Ada tested navigation')])
        review.check_handoff(old, old, BODY)
        for after, byline in [(old, 'Ben'), (None, BODY), (dict(id='fork', parents=[]), BODY)]:
            with self.assertRaises(ValueError):
                review.check_handoff(old, after, byline)


class SmokeTests(unittest.TestCase):
    def setUp(self):
        import subprocess
        subprocess.run(["node", "hosted/build.mjs"], cwd=ROOT, check=True)
        self.read = lambda path: (ROOT / path).read_bytes()
        self.site = preview.Preview(Pilot('public-id', 'secret', '*', SITE))
        self.responses = {}
        with patch.dict('os.environ', RENDER_GIT_COMMIT=SHA):
            for path in ('/live', '/health', '/', '/app/style.css', '/app/explorer.js', '/app/pilot.js', '/app/github-actions.js',
                         '/app/paths.js', '/app/core.js', '/app/guide.js', '/app/guide-contract.js', '/app/field-guide.js',
                         '/app/projects.js', '/app/workspace.js', '/app/field-guide.css',
                         '/app/theme.css', '/app/studio.css', '/app/studio.js', '/app/design.js', '/app/designs.js',
                         '/app/examples.js', '/app/discovery.js', '/app/threads.js', '/app/activity.js', '/app/tapestry.js', '/app/tapestry.css', '/app/living.js', '/app/learn.js',
                         '/branchloom.svg', '/app/sprout.webp', '/app/guide-modes.webp', '/app/woven-tree-header.webp', '/app/field-guide.webp',
                         '/app/shore.webp', '/app/examples.webp',
                         '/app/continuation.js',
                         '/app/journey.css',
                         '/app/kitchen.js',
                         '/app/returns.js',
                         '/app/welcome-status.js', '/app/try-here.js',
                         '/app/journey.js',
                         '/app/paper.webp',
                         '/app/loom-end.webp',
                         '/app/tree-of-work.webp',
                         '/app/weave.webp',
                         '/app/shore-loom.webp',
                         '/app/watercolor.css',
                         '/app/controls.css',
                         '/app/welcome-film.js', '/app/welcome-help.js'):
                status, headers, data = get(self.site, path)
                self.assertEqual(status, 200)
                self.responses[smoke.PILOT + path] = data.replace(SITE.encode(), smoke.PILOT.encode()), headers
                if path not in ('/live', '/health'):
                    self.responses[smoke.RECOVERY + path] = self.responses[smoke.PILOT + path]
                    self.responses[smoke.PAGES + path] = self.read(path[1:] or 'index.html'), {}
        for path in ('robots.txt', 'sitemap.xml', smoke.SHARE_IMAGE):
            headers = {'Content-Type': 'image/jpeg'} if path.endswith('.jpg') else {}
            self.responses[smoke.PAGES + '/' + path] = self.read(path), headers

    def test_welcome_starts_muted_only_after_routing(self):
        html = self.read('index.html')
        self.assertIn(b'app/loom-end.webp', html)
        self.assertIn(b'<video playsinline muted loop preload="none"', html)
        self.assertNotIn(b'<video src=', html)
        self.assertIn(b'app/welcome.mp4', self.read('app/assets.json'))

    def run_check(self):
        smoke.check(SHA, self.read, lambda url, rev: self.responses[url])

    def test_both_hosts_require_exact_release(self):
        self.run_check()
        for revision in (None, 'b' * 40):
            headers = {} if not revision else {'X-Branchloom-Revision': revision}
            with patch.dict(self.responses, {smoke.PILOT + '/live': (b'{"live":true}', headers)}):
                with self.assertRaisesRegex(ValueError, 'revision'):
                    self.run_check()

    def test_access_policy_after_release(self):
        for data in (b'{"ready":true}', b'{"ready":true,"access":"invited"}'):
            with patch.dict(self.responses, {smoke.PILOT + '/health': (data, {})}):
                with self.assertRaisesRegex(ValueError, 'Copilot access'):
                    self.run_check()

    def test_welcome_must_be_indexable_and_serve_the_preview(self):
        for path, headers, reason in [
                ('', {'X-Robots-Tag': 'noindex'}, 'blocks indexing'),
                (smoke.SHARE_IMAGE, {'Content-Type': 'text/html'}, 'image/jpeg')]:
            response = self.read(path or 'index.html'), headers
            with patch.dict(self.responses, {smoke.PAGES + '/' + path: response}):
                with self.assertRaisesRegex(ValueError, reason):
                    self.run_check()
        for path in ('robots.txt', 'sitemap.xml', smoke.SHARE_IMAGE):
            with patch.dict(self.responses, {smoke.PAGES + '/' + path: (b'stale', {})}):
                with self.assertRaisesRegex(ValueError, 'Pages asset ' + path):
                    self.run_check()

    def test_failures(self):
        for url, data in [
                (smoke.PILOT + '/health', b'{"ready":false}'),
                (smoke.PAGES + '/', self.responses[smoke.PILOT + '/'][0]),
                (smoke.PILOT + '/', self.read('index.html'))]:
            with patch.dict(self.responses, {url: (data, {})}), self.assertRaises(ValueError):
                self.run_check()
        for name, site in [('Pages', smoke.PAGES), ('Render', smoke.PILOT), ('Recovery', smoke.RECOVERY)]:
            with patch.dict(self.responses, {site + '/app/explorer.js': (b'old', {})}):
                with self.assertRaisesRegex(ValueError, f'{name} asset app/explorer.js differs from {SHA[:12]}'):
                    self.run_check()
        with patch.dict('os.environ', RENDER_GIT_COMMIT='invalid'):
            self.assertNotIn('X-Branchloom-Revision', get(self.site, '/live')[1])


if __name__ == '__main__':
    unittest.main()
