"""Browser acceptance for both promises. GitHub, the guide reply and the external agent are fixtures."""
import base64
import json
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect

from automation import smoke
from hosted import pilot
import publish
from tests.test_projects import GitHub


def journeys(browser, width, sites, routed_page):
    exercise(browser, width, sites, routed_page, True, feedback=True)
    for fork in (True, False):
        exercise(browser, width, sites, routed_page, fork)


def exercise(browser, width, sites, routed_page, fork, feedback=False):
    gh = GitHub('maximbr/Branchloom', 'public') if fork else GitHub()
    gh.target = 'ada/Branchloom' if fork else 'ada/dinner-for-five'
    result = 'e' * 40
    child = 'copilot/salad'
    pushed = False
    if feedback:
        gh.files[publish.MANIFEST_FILE] = 'const project = ' + json.dumps(publish.MANIFEST) + ';'
    errors = []
    preview = None

    def api(url, method, body, token=None, missing=False):
        if url == pilot.TOKEN_URL:
            assert body['code'] == 'test-code'
            return {'access_token': 'test-token'}
        assert url.startswith(pilot.GITHUB) and token == 'test-token'
        path = url.removeprefix(pilot.GITHUB)
        if path == 'user':
            return dict(login=gh.user, id=42 if gh.user == 'ada' else 43)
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
            assert feedback or url.path != '/api/guide'
            response = route.fetch(url=sites[origin] + url.path, max_redirects=0)
            if url.path == '/preview':
                assert 'sandbox allow-scripts' in response.headers['content-security-policy']
                assert response.status == 200, response.status
            return route.fulfill(response=response)
        if origin == 'https://github.com' and url.path == '/login/oauth/authorize':
            callback = smoke.PILOT + '/?code=test-code&state=' + parse_qs(url.query)['state'][0]
            return route.fulfill(content_type='text/html',
                                 body=f'<script>location.replace({json.dumps(callback)})</script>')
        braid = '/contents/.branchloom/contributions' in url.path or gh.source + '/' + gh.default in url.path or (
            url.path == '/repos/' + str(gh.source) + '/commits' and 'path' in parse_qs(url.query))
        if feedback and braid and origin in ('https://api.github.com', 'https://raw.githubusercontent.com'):
            assert route.request.method == 'GET'
            return braid_read(gh, route, url)
        if feedback and gh.ref and origin in ('https://api.github.com', 'https://raw.githubusercontent.com'):
            assert route.request.method == 'GET'
            return feedback_read(gh, route, url, landed=width > 820 and gh.user == 'maximbr')
        errors.append(route.request.url)
        route.abort()

    with (patch.object(pilot, 'request_json', side_effect=api),
          patch.object(pilot.copilot_guide, 'available', return_value='models',
                       side_effect=None if feedback else AssertionError('Unexpected AI check')) as access,
          # Playwright's worker blocker itself reads navigator.serviceWorker in opaque frames.
          routed_page(browser, width, intercept, service_workers='allow', mobile=width < 600) as page):
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.set_default_timeout(15000)
        page.goto(smoke.PAGES + '/')
        if feedback:
            check_feedback(page, gh, access, width)
            assert not errors, errors
            return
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
            expect(options.nth(1)).to_have_text('Riff')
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
            page.locator('#why-github').click()
            page.locator('#github-help a[href="#welcome/request"]').click()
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
            click('Branchloom Guide')
            page.locator('#modal').get_by_role('link', name='Suggest a change').click()
            expect(page.locator('#feedback-link')).to_have_attribute('href', smoke.PILOT + '/#idea/feedback/create')
            page.locator('#issue-toggle').click()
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
        work.locator('[data-action=write]').click()
        expect(page.locator('dialog.gh-details')).to_contain_text(gh.target)
        expect(page.locator('dialog.gh-details')).to_contain_text('New fork' if fork else 'Default branch files')
        page.keyboard.press('Escape')
        assert not gh.writes
        fits()
        click('Create fork and branch' if fork else 'Create repository and branch')
        expect(work).to_contain_text('Waiting for code')
        key = page.url.split('/')[-1]
        assert gh.ref and f'.branchloom/contributions/{key}.json' in gh.files
        if not fork:
            expect(work.get_by_text('Follow this thread', exact=False)).to_have_count(0)
        assert gh.writes[0][0] == ('repos/maximbr/Branchloom/forks' if fork else 'user/repos')
        if not fork:
            assert gh.writes[0][2]['private']
        writes = len(gh.writes)
        page.evaluate("""Object.defineProperty(navigator, 'clipboard', {
            configurable: true, value: {writeText: async text => {window.copied = text;}}
        })""")
        click('Copy instructions')
        prompt = page.evaluate('window.copied')
        assert gh.target in prompt and gh.ref in prompt and f'.branchloom/previews/{key}.html' in prompt
        click('GitHub Copilot desktop options')
        href = work.get_by_role('link', name='Open GitHub Copilot desktop').get_attribute('href')
        session = parse_qs(urlsplit(href).query)['open'][0]
        assert parse_qs(urlsplit(session).query)['prompt'] == [prompt]
        assert 'Ada tested' not in prompt
        click('VS Code options')
        link = urlsplit(work.get_by_role('link', name='Open VS Code').get_attribute('href'))
        assert (link.scheme, link.netloc, link.path) == ('vscode', 'agents', '/new')
        assert parse_qs(link.query) == {'prompt': [prompt]}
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


def braid_read(gh, route, url):
    """Only committed project files and dates are read. No draft or search terms."""
    directory = '.branchloom/contributions'
    endpoint = '/repos/' + gh.source
    names = ['responsive-header.json', 'field-guide.json']
    if url.netloc == 'raw.githubusercontent.com':
        name = url.path.split('/')[-1]
        assert name in names and url.path == f'/{gh.source}/{gh.default}/{directory}/{name}'
        return route.fulfill(body=(publish.ROOT / directory / name).read_bytes(), content_type='text/plain')
    if url.path == endpoint + '/contents/' + directory:
        assert parse_qs(url.query) == {'ref': [gh.default]}
        return route.fulfill(json=[{'name': name, 'type': 'file'} for name in names])
    assert url.path == endpoint + '/commits'
    query = parse_qs(url.query)
    assert query['sha'] == [gh.default] and query['path'][0] in [directory + '/' + n for n in names]
    return route.fulfill(json=[dict(sha='c' * 40, commit=dict(committer=dict(date='2026-12-17T09:00:00Z')))])


def feedback_read(gh, route, url, landed):
    """The second reader sees only the public fork, its ref and the exact committed file."""
    repo = gh.source
    name = gh.writes[-1][2]['ref'].removeprefix('refs/heads/')
    if url.netloc == 'raw.githubusercontent.com':
        path = '.branchloom/contributions/' + name.split('/')[1] + '.json'
        assert url.path == f'/{gh.target}/{gh.ref}/{path}'
        return route.fulfill(body=gh.files[path], content_type='text/plain')
    # An unrelated push after feedback must never become its source or enter the task.
    tip = 'd' * 40
    if url.path == '/repos/' + gh.target + '/commits' and 'path' in parse_qs(url.query):
        params = parse_qs(url.query)
        assert params['sha'] == [tip]
        assert params['path'] == ['.branchloom/contributions/' + name.split('/')[1] + '.json']
        return route.fulfill(json=[dict(sha=gh.ref)])
    upstream = '/repos/' + repo
    fork = '/repos/' + gh.target
    data = {
        '/search/repositories': dict(items=[]),
        upstream: dict(full_name=repo, default_branch='main', private=False, has_issues=True),
        upstream + '/branches': [dict(name='main', commit=dict(sha=gh.default))],
        upstream + '/commits': [dict(sha=gh.default, commit=dict(
            message=f'Welcome\nSource: https://github.com/{gh.target}/commit/{gh.ref}'))],
        upstream + '/issues': [dict(number=42, id=42, state='open', user=dict(login='sam'),
                                   title='A separate issue', updated_at='2026-06-01T12:00:00Z')],
        upstream + '/pulls': [],
        upstream + '/forks': [dict(full_name=gh.target, private=False)],
        fork + '/branches': [dict(name=name, commit=dict(sha=tip))],
        fork + '/commits': [dict(sha=tip, author=dict(login='ada'),
                                 commit=dict(message='Unrelated later change'))],
    }
    if landed:
        data[upstream + '/commits'].append(dict(sha=tip, commit=dict(message='Accept feedback')))
    return route.fulfill(json=data[url.path])


def check_feedback(page, gh, access, width):
    """Check the main feedback route through the actual pilot, publisher and public reader."""
    thought = 'Show what changed since my last visit so I can catch up on a project.'
    reply = dict(title='Catch up on project changes', proposal=thought, question='Does this describe your request?', gap='',
                 quote1='since my last visit', quote2='catch up on a project',
                 action='Define the view for new commits and an empty timeline.', phrases='', recap='You want to spot new work.')
    with patch.object(pilot.copilot_guide, 'reply', return_value=reply) as guide:
        page.locator('#why-github').click()
        page.locator('#github-help a[href="#welcome/request"]').click()
        expect(page.locator('#issue-option')).not_to_have_attribute('open', '')
        page.locator('#feedback-link').click()
        expect(page).to_have_url(smoke.PILOT + '/#idea/feedback')
        expect(page.locator('#access-next')).to_contain_text('public commit')
        page.locator('#pilot-login').click()
        expect(page.locator('#feedback-status')).to_contain_text('@ada')
        access.assert_called_once()
        assert not guide.called and not gh.writes
        page.locator('#thought').fill(thought)
        page.locator('#start-seed').click()
        expect(page.locator('#keep-guide')).to_be_visible()
        expect(page.locator('#keep-guide')).to_be_enabled()
        expect(page.locator('#working-title')).to_have_text(reply['title'])
        expect(page.locator('#guide-wording')).to_be_empty()
        assert guide.call_count == 1 and guide.call_args.args[2] == thought
        assert 'leave focused feedback' in guide.call_args.args[1]['messages'][0]['content']
        page.locator('#keep-guide + [data-action=review]').click()
        expect(page.locator('dialog.gh-details')).to_contain_text('public threads')
        page.keyboard.press('Escape')
        assert guide.call_count == 1 and not gh.writes
        page.locator('#keep-guide').click()
        dialog = page.locator('#modal')
        expect(dialog).to_contain_text('@ada proposed this change')
        confirm = dialog.get_by_role('button', name='Publish', exact=True)
        expect(confirm).to_be_visible()
        expect(dialog.locator('.braid-sources a')).to_have_count(2)
        expect(dialog.locator('.checkpoint-line li')).to_have_count(5)
        # Only the linked title carries the navigation cue, never the stage or age.
        expect(dialog.locator('.braid-title').first).to_have_css('text-decoration-line', 'underline')
        for tag in ('.strand-age', '.stage-tag', '.checkpoint-line li'):
            expect(dialog.locator(tag).first).to_have_css('text-decoration-line', 'none')
        history = dialog.locator('.review-history > summary')
        history.press('Enter')
        expect(dialog.locator('.review-history')).to_have_attribute('open', '')
        history.press('Enter')
        expect(dialog.locator('.review-history')).not_to_have_attribute('open', '')
        expect(dialog.locator('.checkpoint-legend')).to_contain_text('Imagine ×4')
        expect(dialog.locator('.checkpoint-line .visit')).to_have_count(1)
        expect(dialog).to_contain_text('Create public fork · ada/Branchloom')
        expect(dialog.locator('button.primary')).to_have_count(1)
        with page.expect_download() as saved:
            dialog.get_by_text('Download', exact=True).click()
        assert len(json.loads(saved.value.path().read_text())['events']) == 5
        dialog.get_by_text('Go back', exact=True).click()
        expect(dialog).not_to_be_visible()
        page.locator('#stage-publish').click()
        expect(confirm).to_be_visible()
        expect(dialog.locator('.braid-sources a')).to_have_count(2)
        assert not gh.writes
        confirm.click()
        expect(dialog.get_by_text('View feedback commit')).to_be_visible()
        assert gh.ref and len(gh.writes) == 4 and gh.writes[0][0] == 'repos/' + gh.source + '/forks'
        assert gh.writes[-2][2]['parents'] == [gh.default]
        assert gh.writes[-2][2]['message'].startswith('Feedback · ' + reply['title'])
        assert gh.writes[-1][2]['ref'].startswith('refs/heads/branchloom/feedback-')
        url = f'https://github.com/{gh.target}/commit/{gh.ref}'
        expect(dialog.get_by_text('View feedback commit')).to_have_attribute('href', url)
        expect(dialog).to_contain_text('Imagine published!')
        expect(dialog.locator('.growing-tree')).to_be_visible()
        page.emulate_media(reduced_motion='reduce')
        assert dialog.locator('.growing-tree').evaluate('node => node.getAnimations({subtree:true}).length') == 0
        page.emulate_media(reduced_motion='no-preference')
        expect(dialog.locator('.loom-choice')).to_have_count(2)
        expect(dialog).to_contain_text('Thanks! Now others can Loom along.')
        dialog.get_by_role('button', name='Continue Looming with your Coding Agent').click()
        expect(dialog.locator('.guide-task')).to_contain_text('Imagine → Define')
        expect(dialog.locator('.guide-task')).to_contain_text(reply['action'])
        expect(dialog.locator('h2')).to_have_text(reply['title'])
        expect(dialog.locator('pre')).to_be_hidden()
        page.evaluate('''Object.defineProperty(navigator, 'clipboard', {
            configurable: true, value: {writeText: async text => {window.copied = text;}}
        })''')
        dialog.get_by_role('button', name='Copy instructions').click()
        assert gh.ref in page.evaluate('window.copied')
        expect(dialog).to_contain_text('Copied!')
        dialog.get_by_text('← Back to choices').click()
        dialog.get_by_role('button', name='Continue Looming with the AI Guide').click()
        expect(page.locator('#guide-stage')).to_have_text('Define')
        expect(page.locator('#stage-saved')).to_contain_text('published')
        assert guide.call_count == 1 and len(gh.writes) == 4
        # Simulate reopening the same handoff without the local publication marker.
        page.evaluate("write('branchloom:published-stage:' + active.id, ''); updateButtons()")
        page.locator('#stage-publish').click()
        expect(dialog).to_contain_text('+0 checkpoints')
        dialog.get_by_role('button', name='Resume', exact=True).click()
        expect(dialog.get_by_text('View feedback commit')).to_have_attribute('href', url)
        expect(dialog.locator('.loom-choice')).to_have_count(2)
        assert len(gh.writes) == 4
        dialog.get_by_role('button', name='Continue Looming with the AI Guide').click()
        page.locator('#stage-publish').click()
        work = page.locator('#workshop')
        work.get_by_text('Follow this thread in ' + gh.source).click()
        expect(work.locator('.thread-proof')).to_contain_text('Cited on main')
        expect(work).to_contain_text('This branch changed')
        work.get_by_text('Continue with the guide →').click()
        expect(page.locator('#guide-stage')).to_have_text('Define')
        assert guide.call_count == 1 and len(gh.writes) == 4
        page.locator('#pilot-login').click()
        expect(page.locator('#login-label')).to_have_text('Sign in with GitHub')
        gh.user = 'maximbr'
        page.goto(smoke.PILOT + '/#join/' + gh.source)
        page.locator('#pilot-login').click()
        expect(page.locator('#pilot-user')).to_contain_text('@maximbr')
        result = page.locator('#living-result')
        page.locator('#living-filter').select_option('feedback')
        expect(result.locator('h2').first).to_contain_text('Feedback on main' if width > 820 else 'Feedback commits')
        expect(result).not_to_contain_text('A separate issue')
        result.get_by_text('Loom it in').click()
        expect(dialog).to_contain_text(thought)
        expect(dialog.locator('.thread-proof')).to_contain_text('Cited on main')
        expect(dialog).to_contain_text('@ada proposed this change')
        expect(dialog.get_by_text('View original commit')).to_have_attribute('href', url)
        page.evaluate('''() => Object.defineProperty(navigator, 'clipboard', {
            configurable: true, value: { writeText: async text => { window.credit = text; } }
        })''')
        dialog.get_by_text('Copy coding task').click()
        task = page.evaluate('window.credit')
        assert gh.ref in task and 'd' * 40 not in task and 'git cherry-pick -x' in task
        assert 'Unrelated later change' not in task and thought not in task
        dialog.get_by_text('Copy credit').click()
        assert '@ada proposed this change' in page.evaluate('window.credit')
        assert url in page.evaluate('window.credit')
        assert dialog.evaluate('node => node.scrollWidth <= node.clientWidth')
        dialog.get_by_text('Start credited draft').click()
        expect(page.locator('#notes')).to_have_value(thought)
        page.reload()
        expect(page.locator('#lineage')).to_contain_text('@ada proposed this change')
        expect(page.locator('#source')).to_have_value(url + '\nhttps://github.com/' + gh.source + '/tree/' + gh.default)
        assert len(gh.writes) == 4 and guide.call_count == 1
    print(f'Guided feedback, public fork and commit, second account and credit passed at {width}px')
