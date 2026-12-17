"""Check references shared by the website, local app, documentation and publisher."""
from html.parser import HTMLParser
import json
import re
import unittest
from urllib.parse import parse_qs, urlsplit
from xml.etree import ElementTree

import local
import publish
from automation import smoke


ROOT = publish.ROOT


def headings(markdown):
    return re.findall(r'^#+ (.+)$', markdown, re.MULTILINE)


class PageHead(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.tags = {}
        self.canonicals = []
        self.feed(html.split('</head>')[0])

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        if tag == 'link' and fields.get('rel') == 'canonical':
            self.canonicals.append(fields['href'])
        if tag == 'meta' and 'content' in fields:
            key = fields.get('property') or fields['name']
            if key in self.tags:
                raise ValueError('Duplicate metadata ' + key)
            self.tags[key] = fields['content']


class RepositoryTests(unittest.TestCase):
    def test_public_address_and_share_card_without_javascript(self):
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        home = 'https://' + (ROOT / 'CNAME').read_text().strip() + '/'
        head = PageHead(html)
        meta = head.tags
        self.assertEqual(head.canonicals, [home])
        self.assertEqual(meta['og:url'], home)
        self.assertEqual(meta['og:type'], 'website')
        self.assertNotRegex(meta['robots'].lower(), r'\b(noindex|none)\b')
        website = json.loads(re.search(r'<script type="application/ld\+json">([^<]+)</script>', html)[1])
        self.assertEqual((website['@type'], website['name'], website['url']), ('WebSite', 'Branchloom', home))
        self.assertEqual(meta['twitter:card'], 'summary_large_image')
        for key in ('title', 'description', 'image', 'image:alt'):
            self.assertTrue(meta['og:' + key])
            self.assertEqual(meta['og:' + key], meta['twitter:' + key])
        self.assertEqual(meta['og:title'], re.search(r'<title>([^<]+)</title>', html)[1])
        self.assertEqual(meta['og:description'], meta['description'])
        self.assertEqual(meta['og:image'], home + smoke.SHARE_IMAGE)
        self.assertEqual(meta['og:image:type'], 'image/jpeg')
        image = (ROOT / smoke.SHARE_IMAGE).read_bytes()
        self.assertTrue(image.startswith(b'\xff\xd8') and image.endswith(b'\xff\xd9'))
        self.assertLess(len(image), 100_000)

    def test_only_welcome_is_listed_in_the_sitemap(self):
        home = 'https://' + (ROOT / 'CNAME').read_text().strip() + '/'
        rules = (ROOT / 'robots.txt').read_text().splitlines()
        self.assertIn('User-agent: *', rules)
        self.assertIn('Allow: /', rules)
        self.assertNotIn('Disallow: /', rules)
        self.assertIn('Sitemap: ' + home + 'sitemap.xml', rules)
        sitemap = ElementTree.parse(ROOT / 'sitemap.xml')
        ns = {'s': 'http://www.sitemaps.org/schemas/sitemap/0.9'}
        self.assertEqual([e.text for e in sitemap.findall('s:url/s:loc', ns)], [home])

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
