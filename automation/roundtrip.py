"""Browser acceptance for both promises. Only GitHub and the external agent are fixtures."""
import base64
import json
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect

from automation import smoke
from hosted import pilot
from tests.test_projects import GitHub


def journeys(browser, width, sites, routed_page):
    for fork in (True, False):
        exercise(browser, width, sites, routed_page, fork)


def exercise(browser, width, sites, routed_page, fork):
    gh = GitHub('maximbr/Branchloom', 'public') if fork else GitHub()
    gh.target = 'ada/Branchloom' if fork else 'ada/dinner-for-five'
    result = 'e' * 40
    child = 'copilot/salad'
    pushed = False
    errors = []
    preview = None

    def api(url, method, body, token=None, missing=False):
        if url == pilot.TOKEN_URL:
            assert body['code'] == 'test-code'
            return {'access_token': 'test-token'}
        assert url.startswith(pilot.GITHUB) and token == 'test-token'
        path = url.removeprefix(pilot.GITHUB)
        if path == 'user':
            return dict(login='ada', id=42)
        if path.startswith('user/installations?'):
            install = dict(id=55, app_slug=pilot.APP_SLUG, account=dict(type='User', id=42))
            return dict(total_count=1, installations=[install])
        if path.endswith('/branches?per_page=100'):
            return [dict(name=child, commit=dict(sha=result))] if pushed and not fork else []
        if pushed and '/git/ref/heads/' in path and (fork or path.endswith('/' + child)):
            return {'object': {'sha': result}}
        if '/compare/' in path:
            assert path.endswith(f'/compare/{gh.ref}...{result}?per_page=1')
            return dict(status='ahead', behind_by=0, merge_base_commit=dict(sha=gh.ref))
        if '/contents/.branchloom/previews/' in path:
            if not preview or not path.endswith(f'/{key}.html?ref={result}'):
                return None
            return dict(type='file', encoding='base64', size=len(preview),
                        content=base64.b64encode(preview).decode())
        return gh(path, method, body, missing)

    def intercept(route):
        url = urlsplit(route.request.url)
        origin = 'https://' + url.netloc
        if origin in sites:
            assert url.path != '/api/guide'
            response = route.fetch(url=sites[origin] + url.path, max_redirects=0)
            if url.path == '/preview':
                assert 'sandbox allow-scripts' in response.headers['content-security-policy']
                assert response.status == 200, response.status
            return route.fulfill(response=response)
        if origin == 'https://github.com' and url.path == '/login/oauth/authorize':
            callback = smoke.PILOT + '/?code=test-code&state=' + parse_qs(url.query)['state'][0]
            return route.fulfill(content_type='text/html',
                                 body=f'<script>location.replace({json.dumps(callback)})</script>')
        errors.append(route.request.url)
        route.abort()

    with (patch.object(pilot, 'request_json', side_effect=api),
          patch.object(pilot.copilot_guide, 'available', side_effect=AssertionError('Unexpected AI check')),
          # Playwright's worker blocker itself reads navigator.serviceWorker in opaque frames.
          routed_page(browser, width, intercept, service_workers='allow', mobile=width < 600) as page):
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.set_default_timeout(15000)
        page.goto(smoke.PAGES + '/')
        work = page.locator('#workshop')

        def fits():
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (width, page.url)

        def click(label):
            target = work.get_by_role('button', name=label, exact=True)
            if width < 600:
                target.tap()
            else:
                target.click()

        if fork:
            # The first change stays local and keeps both journeys reachable.
            toggle = page.locator('#change-view')
            toggle.click()
            expect(page.locator('#stories button:visible')).to_have_count(3)
            quick = page.locator('#quick-try')
            quick.get_by_role('button', name='Cook for 2').click()
            expect(quick).to_contain_text('240 g')
            quick.get_by_role('link').click()
            expect(work).to_contain_text('240 g')
            click('Branchloom Guide')
            expect(page.locator('#modal')).to_contain_text('Shopping list')
            expect(page.locator('#modal').get_by_text('Ask the GitHub AI guide →')).to_have_attribute(
                'href', smoke.PILOT + '/#idea/create')
            options = page.locator('#modal .guide-choice')
            expect(options.locator('strong')).to_have_text(['Vibe', 'Riff', 'Masterwork'])
            expect(options.nth(1)).to_have_attribute('href', smoke.PILOT + '/#idea/create/riff')
            expect(options.nth(1)).to_contain_text('cook for more')
            page.get_by_role('button', name='Try it here').click()
            expect(work).to_contain_text('240 g')
            work.get_by_text('← Welcome').click()
            page.locator('#stories button').nth(1).click()
            quick.get_by_role('button', name='Answer').click()
            expect(quick).to_contain_text('Roots')
            quick.get_by_role('link').click()
            expect(work).to_contain_text('Roots')
            click('Keep on this device')
            click('Try again')
            page.reload()
            expect(work).to_contain_text('Which gas')
            click('Stop saving and remove copy')
            work.get_by_text('← Welcome').click()
            expect(page.locator('#recent-apps')).to_be_hidden()
            toggle.click()
            page.locator('#stories button').nth(2).click()
            quick.get_by_role('button', name='Show all').click()
            expect(quick).to_contain_text('8 (full)')
            fits()
            page.locator('#undo-view').click()
            expect(page.locator('#stories button:visible')).to_have_count(0)
            page.goto(smoke.PAGES + '/#welcome/gallery')
            expect(page.locator('#undo-view')).to_be_visible()
            page.locator('#undo-view').click()
            page.reload()
            expect(page.locator('#stories button:visible')).to_have_count(0)
            toggle.click()
            toggle.click()
            page.reload()
            expect(page.locator('#stories button:visible')).to_have_count(3)
            fits()
            page.locator('#improve-title').click()
            click('עברית')
            click('Use this on Welcome')
            page.reload()
            expect(page.locator('#grove')).to_have_attribute('dir', 'rtl')
            page.locator('#request-feature').click()
            expect(page.locator('#request-help')).to_have_attribute('dir', 'rtl')
            expect(page.locator('#request-title')).to_contain_text('בקשת תכונה')
            page.keyboard.press('Escape')
            page.locator('#reset-reading button').click()
            page.locator('#improve-title').click()
            click('Use this on Welcome')
            expect(page.locator('#grove')).to_have_class('grove large')
            page.locator('#improve-title').click()
            html = b"""<!doctype html><html><body><h1>Welcome</h1>
            <button onclick="document.querySelector('h1').style.fontSize='44px'">Larger</button>
            <script>try{parent.document.body.textContent='unsafe'}catch{document.title='isolated'}</script>"""
        else:
            page.locator('#create-title').click()
            expect(work).to_contain_text('600 g')
            click('One fewer serving')
            expect(work).to_contain_text('480 g')
            click('Edit recipe')
            work.locator('.name').fill('Salad </script> & friends')
            click('Save recipe')
            click('Request a feature')
            page.locator('#request-text').fill('Share my list')
            data = page.locator('#request-form').evaluate('form => Object.fromEntries(new FormData(form))')
            assert data['title'] == 'Shopping list · Share my list'
            assert '#try/create' in data['body'] and 'Salad' not in str(data)
            page.keyboard.press('Escape')
            expect(work).to_contain_text('Salad </script> & friends')
            click('Keep on this device')
            work.locator('.item input').first.check()
            page.goto(smoke.PAGES + '/')
            page.reload()
            expect(page.locator('#grove-title')).to_have_text('Welcome back.')
            page.locator('#recent-apps a').click()
            expect(work).to_contain_text('Salad </script> & friends')
            expect(work.locator('.item input').first).to_be_checked()
            expect(work).to_contain_text('480 g')
            with page.expect_download() as event:
                click('Download my app')
            html = event.value.path().read_bytes()
            assert b'480 g' not in html  # generated on interaction from the editable quantities
        fits()
        work.get_by_role('link', name='Use my coding agent').click()
        expect(work.get_by_label('What do you want')).to_be_visible()
        test = work.get_by_label('How will you check')
        check = test.input_value() + ' Observe on a phone.'
        test.fill(check)
        expect(work.get_by_label('Credit (optional)')).to_be_hidden()
        fits()
        click('Sign in with GitHub →')
        expect(work.get_by_label('This describes')).to_be_visible()
        expect(test).to_have_value(check)
        work.get_by_label('Credit (optional)').fill('Ada tested on a phone')
        page.locator('#my-results').click()
        expect(work).to_contain_text('In this tab')
        expect(work.get_by_label('GitHub file permalink')).to_be_hidden()
        work.get_by_role('link', name='Continue draft').click()
        expect(work.get_by_label('Credit (optional)')).to_have_value('Ada tested on a phone')
        if fork:
            work.get_by_label('I checked').check()
        work.get_by_label('This describes').check()
        click('Review GitHub destination →')
        expect(work).to_contain_text('Ready to save?')
        assert not gh.writes
        fits()
        click('Create fork and branch' if fork else 'Create repository and branch')
        expect(work).to_contain_text('Waiting for code')
        key = page.url.split('/')[-1]
        assert gh.ref and f'.branchloom/contributions/{key}.json' in gh.files
        assert gh.writes[0][0] == ('repos/maximbr/Branchloom/forks' if fork else 'user/repos')
        if not fork:
            assert gh.writes[0][2]['private']
        writes = len(gh.writes)
        page.evaluate("""Object.defineProperty(navigator, 'clipboard', {
            configurable: true, value: {writeText: async text => {window.copied = text;}}
        })""")
        click('Copy next action')
        prompt = page.evaluate('window.copied')
        assert gh.target in prompt and gh.ref in prompt and f'.branchloom/previews/{key}.html' in prompt
        work.get_by_text('See instructions or open Copilot desktop').click()
        click('Prepare Copilot link')
        href = work.get_by_role('link', name='Open GitHub Copilot desktop').get_attribute('href')
        session = parse_qs(urlsplit(href).query)['open'][0]
        assert parse_qs(urlsplit(session).query)['prompt'] == [prompt]
        assert 'Ada tested' not in prompt
        fits()
        # Same tab. The production pilot fixture validates its own session.
        page.goto(smoke.PAGES + '/')
        expect(page.locator('#my-results')).to_have_text('Resume →')
        page.locator('#my-results').click()
        expect(page).to_have_url(smoke.PILOT + '/#returns')
        expect(work).to_contain_text('Ready for your agent')
        expect(work).not_to_contain_text('Continue draft')
        pushed = True
        # A user can return to the public invitation in a fresh tab after the agent push.
        page.evaluate('sessionStorage.clear()')
        page.goto(smoke.PAGES + '/')
        page.locator('#my-results').click()
        expect(page.locator('#access-title')).to_contain_text('Pick up where')
        page.locator('#pilot-login').click()
        expect(work).to_contain_text('Last opened')
        if not fork:
            expect(work).to_contain_text('Other branches are available')
            work.get_by_text('Did your agent use another branch?').click()
            work.get_by_label('Other branches').select_option(child)
            click('Check this result')
        expect(work).to_contain_text('Changes found')
        expect(work.locator('iframe')).to_have_count(0)
        result = 'f' * 40
        preview = html
        page.reload()
        expect(work).to_contain_text('Ready to try')
        expect(work.locator('iframe')).to_have_count(0)
        click('Try this version')
        frame = work.frame_locator('iframe')
        expect(work.locator('iframe')).to_have_attribute('sandbox', 'allow-scripts')
        if fork:
            frame.get_by_role('button', name='Larger').click()
            expect(frame.locator('h1')).to_have_css('font-size', '44px')
            assert frame.locator('body').evaluate('() => document.title') == 'isolated'
        else:
            expect(frame.locator('h2')).to_have_text('Salad </script> & friends')
            frame.locator('.item input').first.check()
            frame.get_by_label('One more serving').click()
            expect(frame.locator('body')).to_contain_text('600 g')
            expect(frame.locator('.item input').first).to_be_checked()
        fits()
        click('Something is missing')
        page.evaluate('''Object.defineProperty(navigator, 'clipboard', {
            configurable: true, value: {writeText: async text => {window.copied = text;}}
        })''')
        click('Copy follow-up for my agent')
        assert 'sandbox="allow-scripts"' in page.evaluate('window.copied')
        click('Works for me')
        page.reload()
        expect(work).to_contain_text('You tried this version')
        result = 'd' * 40
        page.reload()
        expect(work).to_contain_text('Ready to try')
        expect(work.locator('iframe')).to_have_count(0)
        if fork:
            # Cross-device recovery starts from the immutable file link, with no local record.
            page.evaluate('localStorage.clear()')
            page.reload()
            expect(work).to_contain_text('What would you like to change?')
            expect(work.get_by_label('GitHub file permalink')).to_be_hidden()
            page.goto(smoke.PILOT + '/#returns/' + key)
            expect(work).to_contain_text('This handoff isn’t saved here.')
            permalink = f'https://github.com/{gh.target}/blob/{gh.ref}/.branchloom/contributions/{key}.json'
            work.get_by_label('GitHub file permalink').fill(permalink)
            work.get_by_label('Repository visibility').select_option('public')
            click('Check and restore')
            expect(work).to_contain_text('Ready to try')
            expect(work.locator('iframe')).to_have_count(0)
        assert len(gh.writes) == writes and not errors, errors
    print(f'Welcome, personal GitHub handoff, return, sandbox interaction and local verdict passed for {gh.target} at {width}px')
