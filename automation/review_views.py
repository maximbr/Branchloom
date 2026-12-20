"""One-time visual review for this pull request. Only the seeded Garden Shifts fixture is captured."""
import base64
from functools import partial
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit
from wsgiref.simple_server import make_server

from playwright.sync_api import expect

from automation import smoke
from hosted import pilot, preview

BASE = '6346925ed5a0dd1994b67f62ca52d1607c4ef3cb'
IDEA = 'I can only volunteer on Saturdays. Which shifts still have room?'
ANSWER = 'Hide shifts that are already full.'


def example(browser, sites, version, width):
    pending = []
    failed = []
    count = 0
    mobile = width == 390
    with browser.new_context(viewport={'width': width, 'height': 844 if mobile else 850},
                             is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1,
                             locale='en-US', service_workers='block') as ctx:
        def intercept(route):
            req = route.request
            url = urlsplit(req.url)
            origin = f'{url.scheme}://{url.netloc}'
            if origin == smoke.PILOT and url.path == '/api/guide':
                pending.append(route)
                return
            if origin in sites and (req.method == 'GET' or url.path == '/auth/login'):
                local = sites[origin] + url.path + ('?' + url.query if url.query else '')
                return route.fulfill(response=route.fetch(url=local, max_redirects=0))
            if origin == 'https://github.com' and url.path == '/login/oauth/authorize':
                callback = smoke.PILOT + '/?code=test-code&state=' + parse_qs(url.query)['state'][0]
                return route.fulfill(content_type='text/html',
                                     body=f'<script>location.replace({json.dumps(callback)})</script>')
            return route.abort()

        ctx.route('**/*', intercept)
        page = ctx.new_page()
        page.on('pageerror', lambda err: failed.append(str(err)))
        page.set_default_timeout(12000)

        def capture(label, end=None):
            page.evaluate('document.fonts.ready')
            page.wait_for_timeout(360)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (version, width, label)
            assert not failed, failed
            args = {}
            if end:
                box = page.locator(end).bounding_box()
                args['full_page'] = True
                args['clip'] = dict(x=0, y=0, width=width, height=round(box['y'] + box['height'] + 8))
            kind = 'jpeg' if label in ('welcome', 'access') else 'png'
            if kind == 'jpeg':
                args['quality'] = 94
            content = page.screenshot(type=kind, animations='disabled', caret='hide', **args)
            # Transport only the browser's image bytes from this isolated fixture. The CI job has read-only permissions.
            name = f'{version}-{width}-{label}.{kind}'
            print('REVIEW_VIEW', name, len(content), flush=True)
            for i in range(0, len(content), 6000):
                print('REVIEW_IMAGE', name, i, base64.b64encode(content[i:i+6000]).decode(), flush=True)

        def respond(recap, proposal, question):
            nonlocal count
            for _ in range(80):
                if pending:
                    break
                page.wait_for_timeout(50)
            assert len(pending) == 1, (version, count, failed)
            route = pending.pop()
            actual = route.request.post_data_json['input']
            if count == 0:
                assert actual['notes'] == IDEA
            elif count == 1:
                assert actual['notes'] == IDEA + '\n\n' + ANSWER
            count += 1
            result = dict(proposal=proposal, question=question, quote1='volunteer on Saturdays',
                          quote2='', gap='One decision is still open.', action='Check a full Saturday.',
                          phrases='only volunteer on Saturdays')
            if version == 'after':
                result['recap'] = recap
            route.fulfill(json=result)
            expect(page.locator('#guide-question')).to_have_text(question)
            expect(page.locator('#answer')).to_be_visible()

        page.goto(smoke.PAGES + '/')
        expect(page.locator('#start-guide')).to_be_visible()
        capture('welcome', '#start .coast')
        page.locator('#start-guide').click()
        expect(page.locator('#pilot-login')).to_be_visible()
        page.wait_for_load_state('load')
        capture('access', '#signin')
        page.locator('#pilot-login').click()
        expect(page.locator('#thought')).to_be_visible()
        page.locator('#thought').fill(IDEA)
        page.locator('#start-seed').click()
        respond('You want a quick way to find a Saturday shift you can join.',
                'Help volunteers find a Saturday shift with room for them.',
                'What should happen when a shift is already full?')
        page.locator('#answer').fill(ANSWER)
        page.locator('#send-guide').click()
        expect(page.locator('#stop-guide')).to_be_visible()
        capture('thinking')
        respond('Only Saturdays with open spots will show up. That could leave an empty calendar.',
                'Show Saturday shifts with open spots and hide the full ones.',
                'What should volunteers see when every shift is full?')
        capture('dialogue')
        if version == 'after':
            expect(page.locator('.current-turn .captured-text')).to_have_text(ANSWER)
            expect(page.locator('.intent-phrase').last).to_have_text(ANSWER.rstrip('.'))
            expect(page.locator('#guide-reply')).to_contain_text('empty calendar')
            expect(page.locator('#guide-dots')).to_be_hidden()
            expect(page.locator('#guide-question')).to_be_in_viewport()
            page.locator('#answer').fill('Show the next Saturday with an opening.')
            expect(page.locator('#send-guide')).to_be_enabled()
            capture('writing')
            page.locator('#see-earlier').click()
            expect(page.locator('#captured .user-turn:visible')).to_have_count(2)
            page.locator('#jump-latest').click()
            expect(page.locator('#answer')).to_have_value('Show the next Saturday with an opening.')
        print('REVIEW_PASSED', version, width, flush=True)


def review(browser, sites, serve, static, handler):
    for width in (390, 1360):
        example(browser, sites, 'after', width)
    # Read the public parent into a temporary checkout. The main checkout is never modified.
    with TemporaryDirectory() as tmp:
        root = Path(tmp)
        def run(*args):
            subprocess.run(args, cwd=root, check=True, timeout=60)
        run('git', 'init', '-q')
        run('git', 'fetch', '-q', '--no-tags', '--depth=1', 'https://github.com/maximbr/Branchloom.git', BASE)
        run('git', 'checkout', '-q', '--detach', BASE)
        run('node', 'hosted/build.mjs')
        with patch.object(preview, 'PUBLIC', root / 'hosted/dist/site'):
            app = preview.Preview(pilot.Pilot('test-client', 'test-secret', '*', smoke.PILOT))
        with (serve(ThreadingHTTPServer(('127.0.0.1', 0), partial(static, directory=root))) as pages,
              serve(make_server('127.0.0.1', 0, app, handler_class=handler)) as hosted):
            for width in (390, 1360):
                example(browser, {smoke.PAGES: pages, smoke.PILOT: hosted}, 'before', width)
