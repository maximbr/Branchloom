"""Compare both builds with the selected commit, using local or production HTTP."""
import argparse
import json
import re
import subprocess
import time
from urllib.error import URLError
from urllib.request import build_opener, HTTPRedirectHandler, Request

PAGES = 'https://www.branchloom.org'
PILOT = 'https://pilot.branchloom.org'
RECOVERY = 'https://branchloom-pilot.onrender.com'
SHARE_IMAGE = 'branchloom-sprout.jpg'
MOVIE_LIMIT = 8_000_000


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def get(url, revision):
    request = Request(url + '?release=' + revision, headers={'Cache-Control': 'no-cache'})
    with build_opener(NoRedirect).open(request, timeout=65) as response:
        if response.status != 200:
            raise ValueError('Unexpected status')
        limit = MOVIE_LIMIT if url.endswith('/app/branchloom.mp4') else 2_000_000
        return response.read(limit + 1), response.headers


def check(revision, read, fetch=get):
    live, headers = fetch(PILOT + '/live', revision)
    if json.loads(live).get('live') is not True:
        raise ValueError('Pilot is not live')
    deployed = headers.get('X-Branchloom-Revision')
    if deployed != revision:
        raise ValueError(f'Render revision does not match {revision[:12]}')
    health = json.loads(fetch(PILOT + '/health', revision)[0])
    if health.get('ready') is not True:
        raise ValueError('Pilot is not ready')
    if health.get('access') != 'github':
        raise ValueError('Render must allow GitHub sign-in without requiring Copilot access')
    html = read('index.html')
    if b'data-guide="browser" data-copilot-api="" data-github-client=""' not in html:
        raise ValueError('Pages must be client-only')
    page, headers = fetch(PAGES + '/', revision)
    if page != html:
        raise ValueError(f'Pages HTML differs from {revision[:12]}')
    if re.search(r'\b(noindex|none)\b', headers.get('X-Robots-Tag', ''), re.I):
        raise ValueError('Pages blocks indexing')
    # Only Pages hosts the public discovery files. Clients fetch the preview
    # directly, without a session or the JavaScript application.
    for path in ('robots.txt', 'sitemap.xml', SHARE_IMAGE):
        asset, headers = fetch(PAGES + '/' + path, revision)
        if asset != read(path):
            raise ValueError(f'Pages asset {path} differs from {revision[:12]}')
        if path.endswith('.jpg') and headers.get('Content-Type', '').split(';')[0] != 'image/jpeg':
            raise ValueError('Pages preview must be served as image/jpeg')
    expected = (html.replace(b'src=".branchloom/', b'src="definitions/')
                .replace(b'data-guide="browser"', b'data-guide="pilot"')
                .replace(b'content="no-referrer"', b'content="strict-origin"')
                .replace(b'data-copilot-api=""', f'data-copilot-api="{PILOT}"'.encode()))
    # The old host serves the same build. Its exact browser origin switches
    # the page into recovery mode before any workspace session can start.
    for name, site in (('Render', PILOT), ('Recovery', RECOVERY)):
        page = fetch(site + '/', revision)[0]
        normalized, count = re.subn(rb'data-github-client="[^"]+"', b'data-github-client=""', page)
        if count != 1 or normalized != expected:
            raise ValueError(f'{name} HTML or sign-in configuration differs from {revision[:12]}')
    for path in ('app/explorer.js', 'app/pilot.js', 'app/projects.js', 'app/workspace.js', 'app/style.css',
                 'app/paths.js', 'app/core.js', 'app/guide.js', 'app/guide-contract.js', 'app/field-guide.js',
                 'app/field-guide.css', 'app/theme.css', 'app/studio.css', 'app/studio.js', 'app/design.js',
                 'app/designs.js', 'app/examples.js', 'app/discovery.js', 'app/activity.js', 'app/living.js', 'app/learn.js',
                 'branchloom.svg', 'app/woven-tree-header.webp', 'app/field-guide.webp', 'app/shore.webp', 'app/examples.webp',
                 'app/continuation.js',
                 'app/journey.css',
                 'app/woven-tree.webp',
                 'app/kitchen.js',
                 'app/returns.js',
                 'app/welcome-status.js', 'app/try-here.js',
                 'app/journey.js',
                 'app/paper.webp',
                 'app/loom-start.webp',
                 'app/loom-end.webp',
                 'app/tree-of-work.webp',
                 'app/weave.webp',
                 'app/shore-loom.webp',
                 'app/watercolor.css',
                 'app/film.js',
                 'app/branchloom.mp4'):
        for name, site in (('Pages', PAGES), ('Render', PILOT), ('Recovery', RECOVERY)):
            if fetch(site + '/' + path, revision)[0] != read(path):
                raise ValueError(f'{name} asset {path} differs from {revision[:12]}')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('revision')
    args = parser.parse_args()
    if not re.fullmatch('[0-9a-f]{40}', args.revision):
        parser.error('Expected a full Git commit SHA')

    def read(path):
        return subprocess.check_output(['git', 'show', args.revision + ':' + path])

    deadline = time.monotonic() + 720
    while True:
        try:
            check(args.revision, read)
            print('Pages and pilot checks passed for', args.revision)
            return
        except (ValueError, URLError, OSError) as exc:
            print('Waiting for deployment:', type(exc).__name__, str(exc)[:120], flush=True)
            if time.monotonic() >= deadline:
                raise SystemExit('Production smoke failed')
            time.sleep(20)


if __name__ == '__main__':
    main()
