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
from tests.test_pilot import auto_catalog, copilot_account, record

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
    if token == 'test-token' and method == 'GET' and url == pilot.GITHUB + 'user/installations?per_page=100&page=1':
        return {'total_count': len(github.installs), 'installations': github.installs}
    if token == 'test-token' and method == 'GET' and url == pilot.GITHUB + 'repos/garden-demo/garden' and missing:
        return None
    if token == 'test-token' and method == 'POST' and url == pilot.GITHUB + 'graphql' and github.installs:
        assert body['query'].lstrip().startswith('query')
        return {'data': {'viewer': {'repositories': {'nodes': [], 'pageInfo': {'hasNextPage': False}}}}}
    raise AssertionError(f'Unexpected GitHub operation {method} {url}')


def exercise(browser, width, sites, revision, copilot):
    errors = []
    github.installs = []
    actions = []
    recovery_calls = []

    def intercept(route):
        # Preserve the browser's HTTPS origins, PKCE and CSP. Only the transport
        # goes to local servers. No request falls through to a public host.
        url = urlsplit(route.request.url)
        origin = f'{url.scheme}://{url.netloc}'
        if origin in sites:
            if origin == smoke.RECOVERY and route.request.method == 'POST':
                recovery_calls.append(url.path)
                assert url.path == '/auth/recover'
                assert set(route.request.post_data_json) == {'code', 'verifier'}
                assert 'authorization' not in route.request.headers
            if url.path.startswith(('/github/', '/api/')):
                actions.append(url.path)
            local = sites[origin] + url.path + ('?' + url.query if url.query else '')
            return route.fulfill(response=route.fetch(url=local, max_redirects=0))
        if origin == 'https://github.com' and url.path == '/login/oauth/authorize':
            params = parse_qs(url.query)
            expected = smoke.RECOVERY if page.url.startswith(smoke.RECOVERY + '/') else smoke.PILOT
            assert params['redirect_uri'] == [expected + '/']
            assert params['code_challenge_method'] == ['S256'] and params['code_challenge']
            callback = expected + '/?code=test-code&state=' + params['state'][0]
            return route.fulfill(content_type='text/html',
                                 body=f'<script>location.replace({json.dumps(callback)})</script>')
        if origin == 'https://github.com' and url.path == '/apps/branchloom-pilot/installations/new':
            assert set(parse_qs(url.query)) == {'state'}
            state = parse_qs(url.query)['state'][0]
            assert re.fullmatch('[a-zA-Z0-9_-]{43}', state)
            callback = smoke.PILOT + '/?installation_id=82&setup_action=install&state=' + state
            return route.fulfill(content_type='text/html', body=f'<a href="{callback}">Install for garden-demo</a>')
        if origin == 'https://github.com' and url.path == '/settings/installations/82':
            assert not url.query
            callback = smoke.PILOT + '/?installation_id=82&setup_action=update'
            return route.fulfill(content_type='text/html', body=f'<a href="{callback}">Save selection</a>')
        if origin == 'https://api.github.com' and url.path == '/repos/' + REPO:
            return route.fulfill(json={'default_branch': 'main'})
        if origin == 'https://api.github.com' and url.path == '/repos/' + REPO + '/branches':
            return route.fulfill(json=[{'name': 'main', 'commit': {'sha': revision}}])
        records = ROOT / '.branchloom' / 'contributions'
        if origin == 'https://api.github.com' and url.path == '/repos/' + REPO + '/contents/.branchloom/contributions':
            assert parse_qs(url.query) == {'ref': [revision]}
            return route.fulfill(json=[{'type': 'file', 'name': p.name} for p in records.glob('*.json')])
        if origin == 'https://raw.githubusercontent.com' and url.path.startswith(
                f'/{REPO}/{revision}/.branchloom/contributions/'):
            return route.fulfill(path=records / url.path.split('/')[-1], content_type='application/json')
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
        copilot.rpc.models.list.return_value = auto_catalog(False)
        page.locator('#pilot-login').click()
        expect(page.locator('#pilot-note')).to_contain_text('default Copilot Auto option is unavailable')
        expect(page.locator('#nav-loom')).to_be_hidden()
        copilot.rpc.models.list.return_value = auto_catalog(True)
        page.locator('#pilot-login').click()
        view('setup')
        expect(page.locator('#pilot-user')).to_contain_text('GitHub Copilot Auto')
        copilot.create_session.assert_not_called()
        expect(page.locator('#address')).to_have_value('test/garden')
        assert not actions, actions
        page.locator('#mine').click()
        connect = page.get_by_role('button', name='Choose repositories on GitHub')
        expect(connect).to_be_visible()
        view('setup')
        connect.click()
        install = page.get_by_text('Install for garden-demo')
        expect(install).to_be_visible()
        github.installs = [dict(id=82, app_slug='branchloom-pilot', account=dict(type='User', id=93))]
        install.click()
        expect(page.locator('#lookup-status')).to_contain_text('0 checked')
        expect(page).to_have_url(smoke.PILOT + '/#fork')
        expect(page.locator('#address')).to_have_value('test/garden')
        assert actions == ['/github/list', '/github/connect', '/github/return', '/github/list'], actions
        page.locator('#access summary').click()
        connect.click()
        page.get_by_text('Save selection').click()
        expect(page.locator('#lookup-status')).to_contain_text('0 checked')
        assert actions[4:] == ['/github/connect', '/github/return', '/github/list'], actions
        page.goto(smoke.PILOT + '/?installation_id=82&setup_action=update')
        expect(page.locator('#notice')).to_contain_text('No matching request')
        expect(page).to_have_url(smoke.PILOT + '/#home')
        assert len(actions) == 7, actions
        page.locator('#nav-explore').click()
        view('home')
        expect(page.locator('#explore-status')).to_contain_text('GitHub · project branches')
        page.locator('#results').get_by_role('button', name='Map', exact=True).first.click()
        view('loom')
        expect(page.locator('#inspector a[href*="/tree/"]')).to_have_attribute('href', re.compile('/tree/' + revision))
        page.locator('#nav-explore').click()
        # Access was removed since the lookup. Reconnecting from a confirmed
        # handoff must reopen its review without submitting the handoff again.
        github.installs = []
        page.locator('#file').set_input_files(dict(name='garden.json', mimeType='application/json',
                                                 buffer=json.dumps(record()).encode()))
        view('work')
        page.locator('#handoff').click()
        page.get_by_role('button', name='Review GitHub setup').click()
        check = page.get_by_role('button', name='Check GitHub destination')
        check.click()
        connect.click()
        expect(install).to_be_visible()
        github.installs = [dict(id=83, app_slug='branchloom-pilot', account=dict(type='User', id=93))]
        install.click()
        expect(page.locator('#notice')).to_contain_text('Choose your own GitHub account')
        expect(page).to_have_url(smoke.PILOT + '/#work/garden')
        github.installs = []
        page.locator('#handoff').click()
        page.get_by_role('button', name='Review GitHub setup').click()
        check.click()
        connect.click()
        expect(install).to_be_visible()
        github.installs = [dict(id=82, app_slug='branchloom-pilot', account=dict(type='User', id=93))]
        install.click()
        expect(check).to_be_visible()
        expect(page).to_have_url(smoke.PILOT + '/#work/garden')
        view('work')
        assert actions[7:] == ['/github/plan', '/github/connect', '/github/return'] * 2, actions
        check.click()
        expect(page.get_by_role('button', name='Create repository and branch')).to_be_visible()
        expect(page.locator('#modal')).to_contain_text('garden-demo/garden')
        assert actions[-1] == '/github/plan' and '/github/publish' not in actions and '/api/guide' not in actions
        page.locator('#close').click()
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

        # A distinct origin holds the old browser data. The GitHub-only check
        # can recover this account's handoff without creating a guide session.
        page.goto(smoke.RECOVERY + '/#work/garden')
        expect(page.locator('#recovery')).to_be_visible()
        expect(page.locator('#continue-workspace')).to_have_attribute('href', smoke.PILOT + '/#home')
        page.evaluate('''draft => {
            localStorage.setItem('github:93:branchloom:2:garden', JSON.stringify(draft));
            localStorage.setItem('github:93:branchloom:thought', 'Unfinished seed');
            localStorage.setItem('github:99:branchloom:thought', 'Other account');
            localStorage.setItem('github:99:branchloom:2:garden', JSON.stringify(draft));
            sessionStorage.setItem('branchloom:pilot', JSON.stringify({session:'expired'}));
        }''', record())
        checks = copilot.rpc.models.list.await_count
        page.locator('#recover-drafts').click()
        expect(page.locator('#recovery-note')).to_contain_text('@garden-demo')
        expect(page.locator('#old-drafts')).to_contain_text('Unfinished seed')
        expect(page.locator('#old-drafts')).not_to_contain_text('Other account')
        expect(page.locator('#nav-explore')).to_be_hidden()
        expect(page.locator('#pilot-login')).to_be_hidden()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        with page.expect_download() as download:
            page.locator('#old-drafts').get_by_text('Download handoff').click()
        assert json.loads(download.value.path().read_text()) == record()
        assert copilot.rpc.models.list.await_count == checks and recovery_calls == ['/auth/recover']
        page.locator('#recover-drafts').click()
        expect(page.locator('#old-drafts')).to_be_empty()
        page.goto(smoke.RECOVERY + '/#fork/test/garden')
        expect(page.locator('#continue-workspace')).to_have_attribute('href', smoke.PILOT + '/#fork/test/garden')
        page.locator('#continue-workspace').click()
        view('signin')
        page.locator('#pilot-login').click()
        view('setup')
        expect(page.locator('#address')).to_have_value('test/garden')
        assert page.evaluate('localStorage.getItem("github:93:branchloom:thought")') == 'My project'
        page.locator('#file').set_input_files(dict(name='recovered.json', mimeType='application/json',
                                                  buffer=download.value.path().read_bytes()))
        view('work')
        expect(page).to_have_url(smoke.PILOT + '/#work/garden')
        page.locator('#pilot-login').click()
        view('signin')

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
        # Replay a guided conversation with a local model double. No AI, GitHub or
        # production requests are needed to exercise scrolling and confirmation.
        page.add_init_script("""Object.defineProperty(window, 'LanguageModel', { value: {
          availability: async () => 'available',
          create: async () => ({
            destroy() {},
            prompt: async () => JSON.stringify({
              proposal: 'Build a school signup form.', question: 'Does this cover your goal?',
              quote1: 'school', quote2: 'signup', gap: '', action: 'Try it on a phone.',
              phrases: 'school signup'
            }),
          })
        }});""")
        page.evaluate("""() => {
          const draft = seedProject('comparison', 'Compare public components by maturity and reliability.', 'private');
          const notes = stateOf(draft).entries.get('imagine').notes;
          checkpoint(draft, 'imagine', { notes: notes + '\\n\\nFor example, a school signup form.' },
            'edit', { guideQuestion: 'What is an example?' });
          localStorage.setItem('branchloom:ai', 'browser');
          localStorage.setItem('branchloom:2:' + draft.id, JSON.stringify(draft));
          location.hash = 'work/' + draft.id;
        }""")
        page.reload()
        view('work')
        page.locator('#send-guide').click()
        expect(page.locator('#guide-question')).to_have_text('Does this cover your goal?')
        expect(page.locator('#answer')).to_be_in_viewport()
        expect(page.locator('#keep-guide')).to_be_disabled()
        page.locator('#answer').fill('Compare components first.')
        page.locator('.intent-phrase').first.click()
        expect(page.locator('#captured mark')).to_be_in_viewport()
        page.locator('#jump-latest').click()
        expect(page.locator('#answer')).to_be_in_viewport()
        page.reload()
        expect(page.locator('#answer')).to_have_value('Compare components first.')
        expect(page.locator('#guide-question')).to_have_text('Does this cover your goal?')
        page.locator('#send-guide').click()
        expect(page.locator('#captured .captured-text').last).to_have_text('Compare components first.')
        expect(page.locator('#keep-guide')).to_be_disabled()
        page.locator('#coverage-summary').click()
        expect(page.locator('#coverage-list')).to_contain_text('reliability')
        page.locator('#checked-wording').check()
        expect(page.locator('#keep-guide')).to_be_enabled()
        view('work')
        assert not errors, errors
    print(f'Public pages, denied and approved sign-in, installation, updates, replay, Fork, Explorer, Loom, Seed, sign-out, recovery, offline handoff and guided replies passed at {width}px')


def main():
    revision = subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()
    print('Testing local builds of', revision, flush=True)
    app = preview.Preview(pilot.Pilot('test-client', 'test-secret', '*', smoke.PILOT))
    with (patch.dict(os.environ, RENDER_GIT_COMMIT=revision),
          patch.object(pilot, 'request_json', side_effect=github),
          copilot_account('garden-demo') as (sdk, copilot),
          serve(ThreadingHTTPServer((LOOPBACK, 0), partial(PagesHandler, directory=ROOT))) as pages,
          serve(make_server(LOOPBACK, 0, app, handler_class=PilotHandler)) as hosted):
        sites = {smoke.PAGES: pages, smoke.PILOT: hosted, smoke.RECOVERY: hosted}

        def local_get(url, sha):
            parts = urlsplit(url)
            return smoke.get(sites[f'{parts.scheme}://{parts.netloc}'] + parts.path, sha)

        smoke.check(revision, lambda path: (ROOT / path).read_bytes(), local_get)
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_EXECUTABLE'),
                                                 args=['--host-resolver-rules=MAP * ~NOTFOUND'])
            for width in (390, 1360):
                exercise(browser, width, sites, revision, copilot)
                assert sdk.CopilotClient.call_args.kwargs['github'] == {'token': 'test-token', 'use_logged_in_user': False}
            browser.close()


if __name__ == '__main__':
    main()
