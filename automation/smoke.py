"""Read-only checks for the two public deployments. No sign-in or deployment tokens."""
import argparse
import json
import re
import subprocess
import time
from urllib.error import URLError
from urllib.request import build_opener, HTTPRedirectHandler, Request

PAGES = 'https://www.branchloom.org'
PILOT = 'https://branchloom-pilot.onrender.com'


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def get(url, revision):
    request = Request(url + '?release=' + revision, headers={'Cache-Control': 'no-cache'})
    with build_opener(NoRedirect).open(request, timeout=65) as response:
        if response.status != 200:
            raise ValueError('Unexpected status')
        return response.read(2_000_000), response.headers


def check(revision, baseline, read, fetch=get):
    live, headers = fetch(PILOT + '/live', revision)
    if json.loads(live).get('live') is not True:
        raise ValueError('Pilot is not live')
    deployed = headers.get('X-Branchloom-Revision')
    if deployed != revision and (deployed or not baseline):
        raise ValueError('Pilot revision does not match main')
    health = json.loads(fetch(PILOT + '/health', revision)[0])
    if health.get('ready') is not True:
        raise ValueError('Pilot is not ready')
    if not baseline and health.get('access') != 'copilot':
        raise ValueError('Render must allow all GitHub users with Copilot access')
    html = read('index.html')
    if b'data-guide="browser" data-copilot-api="" data-github-client=""' not in html:
        raise ValueError('Pages must be client-only')
    if fetch(PAGES + '/', revision)[0] != html:
        raise ValueError('Pages HTML differs from main')
    expected = (html.replace(b'src=".branchloom/', b'src="definitions/')
                .replace(b'data-guide="browser"', b'data-guide="pilot"')
                .replace(b'content="no-referrer"', b'content="strict-origin"')
                .replace(b'data-copilot-api=""', f'data-copilot-api="{PILOT}"'.encode()))
    pilot = fetch(PILOT + '/', revision)[0]
    normalized, count = re.subn(rb'data-github-client="[^"]+"', b'data-github-client=""', pilot)
    if count != 1 or normalized != expected:
        raise ValueError('Pilot HTML or sign-in configuration differs from main')
    for path in ('app/explorer.js', 'app/pilot.js', 'app/workspace.js', 'app/style.css', 'app/field-guide.css'):
        for site in (PAGES, PILOT):
            if fetch(site + '/' + path, revision)[0] != read(path):
                raise ValueError(f'{site}/{path} differs from main')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('revision')
    parser.add_argument('--baseline', action='store_true', help='PR check against already published main')
    args = parser.parse_args()
    if not re.fullmatch('[0-9a-f]{40}', args.revision):
        parser.error('Expected a full Git commit SHA')

    def read(path):
        return subprocess.check_output(['git', 'show', args.revision + ':' + path])

    deadline = time.monotonic() + (120 if args.baseline else 720)
    while True:
        try:
            check(args.revision, args.baseline, read)
            print('Pages and pilot checks passed for', args.revision)
            return
        except (ValueError, URLError, OSError) as exc:
            print('Waiting for deployment:', type(exc).__name__, str(exc)[:120], flush=True)
            if time.monotonic() >= deadline:
                raise SystemExit('Production smoke failed')
            time.sleep(20)


if __name__ == '__main__':
    main()
