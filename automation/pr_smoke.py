"""Exercise the checked-out merge in Chromium. Both sites run on loopback."""
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import re
import subprocess
from threading import Thread
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit
from wsgiref.simple_server import make_server, WSGIRequestHandler

from playwright.sync_api import expect, sync_playwright

from automation import smoke
from hosted import pilot, preview
from publish import ROOT

REPO = 'maximbr/Branchloom'
LOOPBACK = '127.0.0.1'


class PagesHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class PilotHandler(WSGIRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def serve(server):
    with server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://{LOOPBACK}:{server.server_port}'
        finally:
            server.shutdown()
            thread.join()


def github(url, method, body, token=None, missing=False):
    if url == pilot.TOKEN_URL and method == 'POST' and body['code'] == 'test-code':
        return {'access_token': 'test-token'}
    if url == pilot.GITHUB + 'user' and method == 'GET' and token == 'test-token':
        return {'id': 93, 'login': 'garden-demo'}
    raise AssertionError(f'Unexpected GitHub operation {method} {url}')


def exercise(browser, width, sites, revision, available):
    errors = []

    def intercept(route):
        # Preserve the browser's HTTPS origins, PKCE and CSP. Only the transport
        # goes to local servers. No request falls through to a public host.
        url = urlsplit(route.request.url)
        origin = f'{url.scheme}://{url.netloc}'
        if origin in sites:
            local = sites[origin] + url.path + ('?' + url.query if url.query else '')
            return route.fulfill(response=route.fetch(url=local, max_redirects=0))
        if origin == 'https://github.com' and url.path == '/login/oauth/authorize':
            params = parse_qs(url.query)
            assert params['redirect_uri'] == [smoke.PILOT + '/']
            assert params['code_challenge_method'] == ['S256'] and params['code_challenge']
            callback = smoke.PILOT + '/?code=test-code&state=' + params['state'][0]
            return route.fulfill(content_type='text/html',
                                 body=f'<script>location.replace({json.dumps(callback)})</script>')
        if origin == 'https://api.github.com' and url.path == '/repos/' + REPO:
            return route.fulfill(json={'default_branch': 'main'})
        if origin == 'https://api.github.com' and url.path == '/repos/' + REPO + '/branches':
            return route.fulfill(json=[{'name': 'main', 'commit': {'sha': revision}}])
        if origin == 'https://raw.githubusercontent.com' and url.path in (
                f'/{REPO}/main/.branchloom/manifest.js', f'/{REPO}/{revision}/.branchloom/contribution.json'):
            return route.fulfill(path=ROOT / '.branchloom' / url.path.split('/')[-1], content_type='text/plain')
        errors.append(f'Unexpected request to {origin}{url.path}')
        route.abort()

    def view(name):
        expect(page.locator('body')).to_have_attribute('data-view', name)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'Overflow at {width}px in {name}'
        assert not errors, errors

    with browser.new_context(viewport={'width': width, 'height': 850}, service_workers='block') as context:
        context.route(re.compile(r'^https?://'), intercept)
        page = context.new_page()
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(smoke.PAGES + '/')
        view('about')
        expect(page.locator('.join')).to_have_attribute('href', 'https://github.com/' + REPO)
        expect(page.locator('#nav-explore')).to_be_hidden()
        page.locator('#nav-learn').click()
        view('learn')
        page.locator('#portraits button').nth(3).click()
        expect(page.locator('#comparison')).to_be_visible()

        page.goto(smoke.PAGES + '/#fork/test/garden')
        view('signin')
        page.locator('#to-render').click()
        expect(page).to_have_url(smoke.PILOT + '/#fork/test/garden')
        view('signin')
        available.return_value = False
        page.locator('#pilot-login').click()
        expect(page.locator('#pilot-note')).to_contain_text('Copilot access is required')
        expect(page.locator('#nav-loom')).to_be_hidden()
        available.return_value = True
        page.locator('#pilot-login').click()
        view('setup')
        available.assert_called_with('test-token', 'garden-demo')
        expect(page.locator('#address')).to_have_value('test/garden')
        page.locator('#nav-explore').click()
        view('home')
        expect(page.locator('#explore-status')).to_contain_text('GitHub · project branches')
        page.locator('#results').get_by_role('button', name='Map', exact=True).first.click()
        view('loom')
        expect(page.locator('#inspector a[href*="/tree/"]')).to_have_attribute('href', re.compile('/tree/' + revision))
        page.locator('#nav-explore').click()
        page.locator('.starts [href="#seed"]').click()
        view('setup')
        page.locator('#thought').fill('My project')
        page.reload()
        view('setup')
        expect(page.locator('#thought')).to_have_value('My project')
        page.locator('#pilot-login').click()
        view('signin')
        expect(page.locator('#nav-explore')).to_be_hidden()

        page.goto((ROOT / 'index.html').as_uri())
        view('home')
        page.locator('#offline-options').click()
        page.get_by_label('How to work').select_option('off')
        page.get_by_role('button', name='Apply settings').click()
        view('home')
        with page.expect_file_chooser() as picker:
            page.locator('[data-import]').click()
        picker.value.set_files(ROOT / 'contributions/first-handoff.json')
        view('work')
        expect(page.locator('#title')).to_have_value('Can a newcomer pick up my idea?')
        assert not errors, errors
    print(f'Public pages, denied and approved sign-in, Fork, Explorer, Loom, Seed, sign-out and offline handoff passed at {width}px')


def main():
    revision = subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()
    print('Testing local builds of', revision, flush=True)
    app = preview.Preview(pilot.Pilot('test-client', 'test-secret', '*', smoke.PILOT))
    with (patch.dict(os.environ, RENDER_GIT_COMMIT=revision),
          patch.object(pilot, 'request_json', side_effect=github),
          patch.object(pilot.copilot_guide, 'available') as available,
          serve(ThreadingHTTPServer((LOOPBACK, 0), partial(PagesHandler, directory=ROOT))) as pages,
          serve(make_server(LOOPBACK, 0, app, handler_class=PilotHandler)) as hosted):
        sites = {smoke.PAGES: pages, smoke.PILOT: hosted}

        def local_get(url, sha):
            parts = urlsplit(url)
            return smoke.get(sites[f'{parts.scheme}://{parts.netloc}'] + parts.path, sha)

        smoke.check(revision, lambda path: (ROOT / path).read_bytes(), local_get)
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_EXECUTABLE'),
                                                 args=['--host-resolver-rules=MAP * ~NOTFOUND'])
            for width in (390, 1360):
                exercise(browser, width, sites, revision, available)
            browser.close()


if __name__ == '__main__':
    main()
