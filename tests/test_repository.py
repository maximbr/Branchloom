"""Check references shared by the website, local app, documentation and publisher."""
import re
import unittest
from urllib.parse import parse_qs, urlsplit

import local
import publish


ROOT = publish.ROOT


def headings(markdown):
    return re.findall(r'^#+ (.+)$', markdown, re.MULTILINE)


class RepositoryTests(unittest.TestCase):
    def test_document_links_and_headings(self):
        docs = [*ROOT.glob('*.md'), *ROOT.glob('.github/**/*.md'), *ROOT.glob('hosted/*.md')]
        for doc in docs:
            content = doc.read_text(encoding='utf-8')
            targets = re.findall(r'\]\(([^)]+)\)|<img[^>]+src="([^"]+)"', content)
            for link, image in targets:
                url = urlsplit(link or image)
                if url.scheme:
                    continue
                with self.subTest(doc=doc.name, link=link or image):
                    path = (doc.parent / url.path).resolve() if url.path else doc
                    self.assertTrue(path.is_relative_to(ROOT) and path.exists(), path)
                    if url.fragment:
                        titles = headings(path.read_text(encoding='utf-8'))
                        self.assertIn(url.fragment, [t.lower().replace(' ', '-') for t in titles])

    def test_entry_point_and_assets(self):
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        ids = re.findall(r'\bid="([^"]+)"', html)
        self.assertEqual(len(ids), len(set(ids)))
        self.assertTrue(set(re.findall(r'\bfor="([^"]+)"', html)).issubset(ids))
        refs = re.findall(r'(?:src|href)="([^"#]+)"', html)
        self.assertEqual(local.ASSETS, {'/index.html'} | {'/' + path for path in refs if '://' not in path})
        self.assertIn('data-guide="browser"', html)
        self.assertTrue((ROOT / '.nojekyll').exists())
        domain = (ROOT / 'CNAME').read_text().strip()
        self.assertIn('https://' + domain + '/', (ROOT / 'README.md').read_text(encoding='utf-8'))
        for script in (ROOT / 'app').glob('*.js'):
            used = set(re.findall(r"\$\('([^']+)'\)", script.read_text(encoding='utf-8')))
            self.assertFalse(used - set(ids), (script.name, used - set(ids)))

    def test_publisher_matches_pull_request_template(self):
        current = dict(repo='ada/garden', origin='ada/garden', branch='branchloom/demo')
        record = dict(id='demo', events=[], parents=[dict(credit='Original authors')],
                      flow=dict(kind='branch', revision='a' * 40, change='remove'))
        link = publish.result(record, current, 'main', '')['review']
        body = parse_qs(urlsplit(link).query)['body'][0]
        template = (ROOT / '.github/pull_request_template.md').read_text(encoding='utf-8')
        self.assertEqual(headings(body), headings(template))
        self.assertIn('Original authors', body)
        self.assertIn('a' * 40 + ' · remove', body)
