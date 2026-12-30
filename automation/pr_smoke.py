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
from urllib.parse import parse_qs, urljoin, urlsplit
from wsgiref.simple_server import make_server, WSGIRequestHandler, WSGIServer

from playwright.sync_api import expect, sync_playwright

from automation import smoke
from automation.roundtrip import journeys
from hosted import pilot, preview
from publish import ROOT
from tests.test_focus import meter
from tests.test_pilot import NOTES, REPLY, auto_catalog, copilot_account, record

REPO = 'maximbr/Branchloom'
AGENT_DOCS = 'https://docs.github.com/en/copilot/concepts/agent-capabilities/about-agents/about-github-copilot-agents'
LOOPBACK = '127.0.0.1'


# Chromium requests the deferred scripts and artwork together on each OAuth
# redirect. The default five-slot loopback backlog can drop connections while
# Playwright forwards this burst. Keep the pilot single-threaded like production.
class PagesServer(ThreadingHTTPServer):
    request_queue_size = 128


class PilotServer(WSGIServer):
    request_queue_size = 128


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


def try_examples(page, view, revision):
    """A visitor can use, remix and test without a model or a hosted account."""
    studio = page.locator('#studio')

    def press(name):
        studio.get_by_role('button', name=name, exact=True).click()

    def example(kind):
        page.locator('#examples a[href="#studio/' + kind + '"]').click()
        view('studio')

    def offline():
        page.locator('header .brand').click()
        view('start')
        if not page.locator('#offline-link').is_visible():
            page.locator('.more-options > summary').click()
        page.locator('#offline-link').click()
        view('offline')

    offline()
    page.locator('#wish').fill('Keep this idea while I explore')
    page.locator('#prepare-brief').click()
    dialog = page.locator('#modal')
    brief = dialog.get_by_label('Brief for your AI')
    expect(brief).to_have_value(re.compile('Keep this idea while I explore'))
    brief.fill('Reviewed text only')
    page.evaluate('''() => Object.defineProperty(navigator, 'clipboard', {
        configurable: true, value: {writeText: async t => {window.copied = t;}}
    })''')
    dialog.get_by_role('button', name='Copy brief').click()
    assert page.evaluate('window.copied') == 'Reviewed text only'
    page.locator('#close').click()
    example('recipe')
    press('5')
    expect(studio).to_contain_text('600 g')
    press('2')
    expect(studio).to_contain_text('240 g')
    press('5')
    press('See how it’s made →')
    studio.locator('[data-control=part-2]').click()
    studio.locator('[data-control=buy-0]').click()
    expect(studio).to_contain_text('1 of 4 checked')
    press('Make a copy')
    studio.get_by_label('Working title').fill('Meal with friends')
    press('Choose parts →')
    press('8')
    expect(studio).to_contain_text('960 g')
    press('Design')
    press('Add design')
    dialog = page.locator('#modal')
    dialog.locator('input[type=file]').set_input_files(ROOT / 'app/examples.webp')
    dialog.get_by_label('Design name').fill('A study')
    dialog.get_by_label('Creator, AI model').fill('Test artwork')
    dialog.get_by_role('button', name='Save this version').click()
    studio.get_by_label('Notes for A study').fill('More space for the title')
    page.reload()
    view('studio')
    expect(studio.get_by_label('Notes for A study')).to_have_value('More space for the title')
    expect(studio.locator('.preview-heading canvas')).to_be_visible()
    press('Prepare AI brief')
    expect(brief).to_have_value(re.compile('More space for the title'))
    assert 'base64' not in brief.input_value()
    page.evaluate("() => Object.defineProperty(navigator, 'clipboard', {value: undefined})")
    dialog.get_by_role('button', name='Copy brief').click()
    expect(dialog.get_by_role('status')).to_contain_text('Text selected')
    assert brief.evaluate('e => e.selectionStart === 0 && e.selectionEnd === e.value.length')
    page.locator('#close').click()
    press('Share')
    press('Review file and credits →')
    with page.expect_download() as result:
        dialog.get_by_role('button', name='Download handoff').click()
    data = result.value.path().read_bytes()
    handoff = json.loads(data)
    assert handoff['flow'] == {'kind': 'idea'} and not handoff['parents']
    assert b'More space for the title' in data and b'base64' not in data
    assert all(event['kind'] != 'complete' for event in handoff['events'])
    page.locator('#close').click()
    page.locator('#nav-ideas').click()
    view('ideas')
    page.locator('#ideas .idea-row').filter(has_text='Chickpea salad').click()
    expect(studio).to_contain_text('600 g')
    offline()
    expect(page.locator('#wish')).to_have_value('Keep this idea while I explore')

    example('cards')
    press('Add my own question')
    studio.get_by_label('Question', exact=True).fill('שלום <input>')
    studio.get_by_label('Answer', exact=True).fill('Hello')
    press('Add and practice')
    expect(studio.locator('.flash h3')).to_have_text('שלום <input>')
    press('Show answer')
    press('Try again')
    for _ in range(2):
        press('Show answer')
        press('Got it')
    press('Retry missed cards (1)')
    expect(studio.locator('.flash h3')).to_have_text('שלום <input>')
    expect(studio.locator('.flash')).to_contain_text('1 left')
    offline()

    example('garden')
    expect(studio.locator('[data-control=shift-8]')).to_be_disabled()
    press('Try Noor’s fix')
    expect(studio.locator('[data-control=shift-8]')).to_have_count(0)
    expect(studio.locator('[data-control=shift-15]')).to_be_enabled()
    press('What if all shifts fill up?')
    expect(studio).to_contain_text('All shifts are full')
    press('Leave a test note')
    press('Needs a change')
    studio.get_by_label('What happened?').fill('The first version showed a full Saturday.')
    press('Share')
    expect(studio).to_contain_text('The first version showed a full Saturday.')
    offline()
    page.locator('#start-idea').click()
    view('studio')
    expect(studio.get_by_label('Your idea', exact=True)).to_have_value('Keep this idea while I explore')
    press('Choose parts →')
    press('Browse example sources')
    expect(dialog.get_by_role('button', name='Scan GitHub')).to_have_count(0)
    expect(dialog).to_contain_text('Static examples')
    dialog.get_by_role('button', name='Add reference').first.click()
    expect(studio).to_contain_text('Local reference')
    expect(studio.get_by_role('button', name='Check public project')).to_have_count(0)
    expect(studio.get_by_text('See live work →').first).to_have_attribute('href', re.compile('^' + smoke.PILOT + '/#living/'))
    offline()
    return data


def guide_branch(page, name):
    control = page.locator('#thread-' + name)
    if control.get_attribute('aria-expanded') != 'true':
        control.click()
    expect(page.locator('#' + control.get_attribute('aria-controls'))).to_be_visible()


def try_idea_paths(page, view, revision, actions):
    idea = page.url
    dialog = page.locator('#modal')
    expect(page.locator('#project-info')).to_contain_text('No repository chosen')
    expect(page.locator('#guide-panel')).to_be_hidden()
    expect(page.locator('#journey')).to_be_hidden()
    expect(page.locator('#work-search')).to_be_hidden()
    expect(page.locator('#provider-details')).to_be_hidden()
    page.locator('#guide-provider').click()
    expect(page.locator('#provider-details')).to_contain_text('AI allowance')
    expect(page.locator('#provider-usage')).to_be_visible()
    page.locator('#provider-usage').click()
    expect(page.locator('#modal .ai-log')).to_contain_text('Guide')
    expect(page.locator('#modal .ai-total')).to_have_text('— in · — out')
    page.keyboard.press('Escape')
    page.locator('#guide-provider').press('Escape')
    expect(page.locator('#provider-details')).to_be_hidden()
    guide_branch(page, 'draft')
    history = page.locator('#timeline').inner_text()
    guide_branch(page, 'hints')
    expect(page.locator('#guide-notes')).to_be_hidden()
    expect(page.locator('#ask-again')).to_be_visible()
    expect(page.locator('#ask-again')).to_have_class(re.compile('guide-action'))
    expect(page.locator('#send-guide')).to_have_class(re.compile('guide-action'))
    expect(page.locator('.ai-action:has(#ask-again) .provider-mark use')).to_have_attribute('href', '#github-mark')
    page.locator('#step-help summary').click()
    expect(page.locator('#step-help blockquote')).to_contain_text('Saturdays')
    expect(page.locator('#step-help li')).to_have_count(2)
    page.locator('#step-help summary').click()
    guide_branch(page, 'explore')
    # Even when small-screen row spacing applies, leave room for the leaf.
    assert page.locator('#work-search').evaluate("""button => {
        const leaf = getComputedStyle(button, '::before');
        return parseFloat(getComputedStyle(button).paddingLeft) >=
            parseFloat(leaf.left) + parseFloat(leaf.width) + 4;
    }""")
    page.locator('#work-help summary').click()
    expect(page.locator('#path-tip')).to_be_visible()
    page.locator('#work-help summary').click()
    expect(page.locator('#timeline')).to_have_text(history)
    # Try two real detours. Neither should send the reply or change the checkpoint.
    draft = 'Keep my reply while I explore.'
    page.locator('#answer').fill(draft)
    page.locator('#work-search').click()
    dialog.get_by_role('button', name='Back to guide').click()
    expect(page.locator('#answer')).to_be_focused()
    expect(page.locator('#guide-panel')).to_be_hidden()
    guide_branch(page, 'explore')
    page.locator('#work-designs').click()
    view('studio')
    page.locator('#studio').get_by_text('← Back to guide').click()
    view('work')
    expect(page.locator('#answer')).to_have_value(draft)
    expect(page.locator('#guide-question')).to_have_text(REPLY['question'])
    expect(page.locator('#timeline')).to_have_text(history)
    expect(page.locator('#guide-panel')).to_be_hidden()
    page.locator('#answer').fill('')
    assert actions == ['/api/guide'], actions
    # Stopping after one contribution must not make a second model request.
    if page.locator('#guide-coverage').is_visible():
        page.locator('#coverage-summary').click()
        page.locator('#checked-wording').check()
    expect(page.locator('#keep-guide')).to_have_text('Confirm Imagine → Define')
    page.locator('#keep-guide').click()
    expect(page.locator('#guide-stage')).to_have_text('Define')
    expect(page.locator('#stage-saved')).to_have_text('✓ Imagine confirmed')
    page.locator('#stage-publish').click()
    expect(dialog).to_contain_text('Publish your idea')
    page.locator('#close').click()
    assert actions == ['/api/guide']
    page.locator('#handoff').click()
    expect(dialog).to_contain_text('Imagine confirmed')
    expect(dialog.get_by_text('Review GitHub setup')).to_have_count(0)
    dialog.get_by_label('Contributors and sources').fill('Lee found the full shift.')
    dialog.get_by_label('Next step').fill('Check capacity.')
    with page.expect_download() as idea_file:
        dialog.get_by_role('button', name='Download handoff').click()
    saved_idea = json.loads(idea_file.value.path().read_bytes())
    assert saved_idea['flow'] == {'kind': 'idea'}
    assert saved_idea['events'][-2]['changes']['credit'] == 'Lee found the full shift.'
    assert saved_idea['events'][-1]['changes']['next'] == 'Check capacity.'
    page.locator('#close').click()
    guide_branch(page, 'explore')
    page.locator('#work-search').click()
    field = dialog.get_by_label('Search GitHub for public projects')
    expect(field).to_have_value('')
    field.fill('calendar')
    dialog.get_by_role('button', name='Search GitHub').click()
    expect(dialog).to_contain_text('A calendar tool')
    expect(dialog).not_to_contain_text('private/hidden')
    dialog.get_by_text('Add this version').click()
    expect(dialog).to_contain_text('Added · ' + revision[:8])
    page.locator('#close').click()
    expect(page.locator('#source')).to_have_value(re.compile(revision))
    guide_branch(page, 'explore')
    page.locator('#work-path').click()
    dialog.get_by_role('button', name='Improve a project').click()
    dialog.get_by_role('button', name='Check project').click()
    expect(dialog).to_contain_text(revision)
    assert dialog.evaluate('e => e.scrollWidth <= e.clientWidth')
    dialog.get_by_label('Type of change').select_option('change')
    dialog.get_by_role('button', name='Prepare Fork').click()
    expect(page.locator('#project-info')).to_contain_text('Fork · ' + REPO)
    assert idea != page.url
    page.locator('#handoff').click()
    expect(dialog.get_by_text('Review GitHub setup')).to_have_count(0)
    with page.expect_download() as saved:
        dialog.get_by_role('button', name='Download handoff').click()
    draft = json.loads(saved.value.path().read_bytes())
    assert draft['flow'] == dict(kind='branch', change='change', repo=REPO, revision=revision, visibility='public')
    assert draft['parents'][0]['revision'] == revision
    assert draft['events'][0]['changes']['notes'] == NOTES
    assert draft['events'][:len(saved_idea['events'])] == saved_idea['events']
    assert any(e['kind'] == 'complete' for e in draft['events'])
    assert any(e['kind'] == 'reopen' for e in draft['events'])
    page.locator('#close').click()
    page.goto(idea)
    expect(page.locator('#project-info')).to_contain_text('No repository chosen')
    guide_branch(page, 'explore')
    page.locator('#work-path').click()
    dialog.get_by_role('button', name='Start a new project').click()
    expect(dialog.get_by_label('Who should see it?')).to_have_value('private')
    dialog.get_by_label('New repository name').fill('open-calendar')
    dialog.get_by_label('Who should see it?').select_option('public')
    dialog.get_by_role('button', name='Prepare Seed').click()
    expect(page.locator('#project-info')).to_contain_text('Seed · open-calendar · public')
    page.goto(idea)
    expect(page.locator('#project-info')).to_contain_text('No repository chosen')
    guide_branch(page, 'explore')
    page.locator('#work-path').click()
    dialog.get_by_role('button', name='Use what exists').click()
    dialog.get_by_label('What fits, and what should someone try next?').fill('Test the Saturday filter.')
    dialog.get_by_role('button', name='Save recommendation and hand off').click()
    expect(dialog.get_by_label('Next step')).to_have_value(re.compile('Test the Saturday filter'))
    expect(dialog.get_by_label('Next step')).to_have_value(re.compile(revision))
    page.locator('#close').click()
    guide_branch(page, 'progress')
    page.locator('#journey').get_by_role('button', name='Test').click()
    expect(page.locator('#guide-stage')).to_contain_text('Test')
    guide_branch(page, 'hints')
    page.locator('#step-help summary').press('Enter')
    expect(page.locator('#step-help blockquote')).to_contain_text('June 8')
    expect(page.locator('#step-help li').first).to_contain_text('Expected and observed')
    view('work')
    expect(page.locator('#journey')).not_to_contain_text('✓ Build')
    # A compatibility check inside Looming must also lead to an actionable choice.
    guide_branch(page, 'explore')
    page.locator('#work-parts').click()
    view('studio')
    studio = page.locator('#studio')
    studio.get_by_role('button', name='Check public project').click()
    expect(studio).to_contain_text('Compatible project · ' + revision)
    studio.get_by_role('button', name='Review sources before choosing a path').click()
    studio.get_by_role('button', name='Review file and credits →').click()
    dialog.get_by_role('button', name='Save and choose a path').click()
    view('work')
    dialog.get_by_role('button', name='Improve a project').click()
    dialog.get_by_role('button', name='Check project').click()
    expect(dialog).to_contain_text(revision)
    page.locator('#close').click()
    assert actions == ['/api/guide'], actions


def try_workspace_sources(page, view, revision):
    page.locator('#nav-studio').click()
    view('setup')
    expect(page.locator('#thought')).to_be_visible()
    # Legacy example links still let a contributor check a source.
    page.goto(smoke.PILOT + '/#studio/recipe')
    view('studio')
    studio = page.locator('#studio')
    dialog = page.locator('#modal')

    def press(name):
        studio.get_by_role('button', name=name, exact=True).click()

    press('Make a copy')
    studio.get_by_label('Your idea', exact=True).fill('Explore public work')
    press('Choose parts →')
    press('Find public handoffs')
    dialog.get_by_role('button', name='Scan GitHub').click()
    expect(dialog.get_by_role('status')).to_contain_text(REPO + ' · ')
    dialog.get_by_role('button', name='Add reference').first.click()
    expect(studio).to_contain_text('Contribution · ')
    studio.get_by_role('button', name='Remove', exact=True).click()
    press('Bring in a project')
    dialog.get_by_label('Public GitHub project').fill(REPO)
    dialog.get_by_label('Which part or change?').fill('Improve the examples')
    dialog.get_by_role('button', name='Add to plan').click()
    press('Check public project')
    expect(studio).to_contain_text('Compatible project · ' + revision)
    press('Share')
    studio.get_by_label('Where does it belong?').select_option('0')
    studio.get_by_label('Type of change').select_option('change')
    press('Review file and credits →')
    expect(dialog).to_contain_text('Fork · ' + REPO)
    expect(dialog.locator('pre')).to_contain_text(revision)
    page.locator('#close').click()


@contextmanager
def routed_page(browser, width, intercept, *, java_script_enabled=True, service_workers='block', mobile=False):
    with browser.new_context(viewport={'width': width, 'height': 850}, service_workers=service_workers,
                             java_script_enabled=java_script_enabled, is_mobile=mobile, has_touch=mobile,
                             device_scale_factor=2 if mobile else 1) as context:
        context.route(re.compile(r'^https?://'), intercept)

        def avatar(route):
            assert route.request.method == 'GET' and 'authorization' not in route.request.headers
            route.fulfill(content_type='image/webp', body=(ROOT / 'app/sprout.webp').read_bytes())
        context.route(re.compile(r'^https://avatars[.]githubusercontent[.]com/u/\d+[?]s=80$'), avatar)
        try:
            yield context.new_page()
        finally:
            # Image preloads can outlive the page load event. Let the local
            # fetches finish before the context disposes their request client.
            context.unroute_all(behavior='wait')


def try_focus(page, revision):
    """Exercise the signed-in flow without a provider request or any GitHub writes."""
    source = 'https://github.com/' + REPO + '/commit/' + revision
    item = dict(id='c123', kind='commit', url=source, title='Shared calendar',
                credit='@visitor', count=2, updated='2026-12-22T12:00:00Z')
    sample = dict(repo=REPO.lower(), head=revision, fingerprint=revision, evidence=[item],
                  sources=dict(commit='read', issue='read', discussion='disabled', fork='read', pull='read'))

    def answer(token, prompt):
        meter(133, 41)
        return json.dumps(dict(themes=[
            dict(name='Calendar', direction='Add shift reminders.',
                 finding='Garden shifts', test='Try Saturday', refs=['c123']),
            dict(name='Availability', direction='Show free days.',
                 finding='Weekday shifts', test='Try Monday', refs=['c123']),
        ]))

    with (patch.object(pilot.focus, 'collect', return_value=sample),
          patch.object(pilot.copilot_guide, 'complete', side_effect=answer) as model):
        page.locator('#nav-live').click()
        expect(page.locator('#living-weave')).to_be_visible()
        expect(page.locator('#focus')).to_have_count(0)
        expect(page.locator('#focus-result')).to_be_empty()
        model.assert_not_called()
        page.locator('#discovery-review').click()
        generate = page.locator('#focus-result button.primary')
        expect(generate).to_have_text('Ask the Guide')
        expect(generate).to_have_class(re.compile('guide-action'))
        badge = page.locator('#focus-result .provider-badge')
        expect(badge.locator('use')).to_have_attribute('href', '#github-mark')
        badge.click()
        expect(page.locator('#modal')).to_contain_text('Model: Auto')
        expect(page.locator('#modal')).to_contain_text('public activity')
        expect(page.locator('#modal a[href="https://www.githubstatus.com/"]')).to_be_visible()
        page.keyboard.press('Escape')
        # Opening a source directly preserves its credit and makes no AI request.
        page.locator('.focus-all summary').click()
        page.locator('.focus-all .focus-item').get_by_text('Start an idea').click()
        expect(page.locator('#work')).to_be_visible()
        expect(page.locator('#lineage')).to_contain_text('@visitor')
        expect(page.locator('#source')).to_have_value(re.compile(re.escape(source)))
        page.locator('#nav-live').click()
        page.locator('#discovery-review').click()
        expect(generate).to_be_visible()
        model.assert_not_called()
        generate.click()
        expect(page.locator('.focus-suggestion')).to_contain_text('Add shift reminders.')
        expect(page.locator('#ai-tokens')).to_contain_text('133 in')
        second = page.locator('.focus-tabs button').last
        second.press('Enter')
        expect(second).to_be_focused()
        expect(second).to_have_attribute('aria-pressed', 'true')
        expect(page.locator('.focus-card')).to_contain_text('Try Monday')
        expect(page.locator('.tw-suggestion')).to_contain_text('Availability · 1 linked here')
        expect(page.locator('#living-weave')).to_be_visible()
        page.get_by_text('Show on Loom', exact=True).click()
        page.clock.fast_forward(600)
        expect(page.locator('.tw-zoom')).not_to_contain_text('1× Fit')
        strands = page.locator('.focus-flow .guide-weave.front path')
        expect(strands.first).to_be_attached()
        closed = strands.count()
        page.locator('.focus-cited summary').click()
        expect(strands.nth(closed)).to_be_attached()
        expect(page.locator('.focus-cited')).to_contain_text('Weekday shifts')
        expect(page.locator('.focus-cited a')).to_have_attribute('href', source)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        # A fresh session has no server receipts. Reopen the same browser's saved records.
        page.locator('#pilot-login').click()
        expect(page.locator('#pilot-login')).to_contain_text('Sign in')
        page.goto(smoke.PILOT + '/#focus/' + REPO)
        expect(page).to_have_url(smoke.PILOT + '/#living/' + REPO)
        expect(page.locator('#living-weave')).to_be_visible()
        page.locator('#discovery-join').click()
        page.locator('#pilot-login').click()
        expect(page.locator('#discovery-review')).to_be_visible()
        expect(page.locator('#ai-tokens')).to_contain_text('133 in')
        expect(page.locator('#focus-status')).to_contain_text('Cached')
        expect(page.locator('.tw-suggestion')).to_contain_text('Calendar')
        thread = page.get_by_label('Emphasize a thread')
        thread.select_option('0')
        expect(page.locator('.tw-suggestion')).to_be_hidden()
        expect(page.locator('#focus-status')).to_contain_text('Exploring')
        thread.select_option('-1')
        expect(page.locator('#focus-status')).to_contain_text('Cached')
        page.locator('#discovery-kind').select_option('reuse')
        expect(page.locator('.tw-suggestion')).to_be_hidden()
        page.locator('#discovery-review').click()
        expect(page.locator('#focus-result')).to_contain_text('What could we build on?')
        page.locator('#discovery-kind').select_option('connections')
        expect(page.locator('#focus-status')).to_contain_text('Cached')
        page.locator('#ai-history').click()
        expect(page.locator('.ai-log')).to_contain_text('133 in · 41 out')
        expect(page.locator('.ai-log')).to_contain_text('cached')
        expect(page.locator('.ai-total')).to_have_text('133 in · 41 out')
        page.keyboard.press('Escape')
        page.locator('.focus-suggestion .primary').click()
        expect(page.locator('#work')).to_be_visible()
        expect(page.locator('#notes')).to_have_value('Add shift reminders.')
        expect(page.locator('#source')).to_have_value(re.compile(re.escape(source)))
        model.assert_called_once()


def try_living(browser, width, sites, revision):
    """Two independent readers see external pushes. No account, manifest or handoff."""
    project = dict(full_name=REPO, has_issues=True, default_branch='trunk', private=False)
    fork = dict(full_name='lee/garden', default_branch='trunk', private=False)
    other = dict(full_name='sam/calendar', default_branch='stable', private=False)
    tip, fork_tip = 'a' * 40, 'b' * 40
    errors, reads = [], []
    hidden = False
    requests = []
    sentence = 'Add a short tour & show new features #1'
    source = 'https://github.com/' + REPO + '/issues/42'
    credit = '@visitor proposed the change in ' + source

    def intercept(route):
        request = route.request
        url = urlsplit(request.url)
        origin = 'https://' + url.netloc
        if origin in sites:
            assert url.path not in ('/api/guide', '/github/publish')
            return route.fulfill(response=route.fetch(url=sites[origin] + url.path, max_redirects=0))
        if origin == 'https://github.com' and url.path == '/login/oauth/authorize':
            params = parse_qs(url.query)
            assert params['redirect_uri'] == [smoke.PILOT + '/']
            callback = smoke.PILOT + '/?code=test-code&state=' + params['state'][0]
            return route.fulfill(content_type='text/html',
                                 body=f'<script>location.replace({json.dumps(callback)})</script>')
        if origin == 'https://github.com' and url.path == '/' + REPO + '/issues/new':
            assert request.method == 'GET' and not request.headers.get('referer')
            requests.append(parse_qs(url.query))
            return route.fulfill(content_type='text/html', body='Review draft')
        assert page.url.startswith(smoke.PILOT + '/')
        assert url.netloc == 'api.github.com' and request.method == 'GET', request.url
        assert not {'cookie', 'authorization', 'referer'} & request.all_headers().keys()
        reads.append(url.path)
        if url.path == '/search/repositories':
            assert any(term in parse_qs(url.query)['q'][0] for term in ('in:readme', 'calendar in:name'))
            return route.fulfill(json={'items': [project, other]})
        if url.path.endswith('/commits') and parse_qs(url.query)['per_page'] == ['1']:
            sha = parse_qs(url.query)['sha'][0]
            return route.fulfill(json=[dict(sha=sha, author=dict(login='jay'),
                                            commit=dict(message='Update map' if sha == fork_tip else 'Improve text'))])
        if url.path == '/repos/lee/garden/branches':
            return route.fulfill(json=[dict(name='trunk', commit=dict(sha=revision)),
                                       dict(name='maps', commit=dict(sha=fork_tip))])
        if url.path == '/repos/' + REPO and hidden:
            return route.fulfill(status=404, json={})
        root = other if url.path.startswith('/repos/sam/calendar') else project
        suffix = url.path.removeprefix('/repos/' + root['full_name'])
        primary = root['default_branch']
        data = {
            '': root,
            '/issues': [dict(number=42, id=123, title=requests[0]['title'][0], state='open',
                             updated_at='2026-06-01T12:00:00Z', user=dict(login='visitor'),
                             body='Do not copy this into a coding task.'),
                        dict(number=15, state='open', pull_request=dict(url='pull'))],
            '/forks': [fork] if root == project else [],
            '/branches': [dict(name=primary, commit=dict(sha=revision)), dict(name='fix/labels', commit=dict(sha=tip))],
            '/pulls': [dict(number=15, draft=True, title='Try a shared schedule', state='open',
                            user=dict(login='lee'), head=dict(repo=fork, sha='c' * 40, ref='schedule'),
                            base=dict(ref=primary))] if parse_qs(url.query).get('state') == ['open'] else [
                dict(number=14, title='Show open shifts', state='closed', merged_at='2026-06-01T12:00:00Z',
                     head=dict(repo=fork, sha='f' * 40, ref='open-shifts'), base=dict(ref=primary))],
            '/commits': [dict(sha=revision, author=dict(login='sam'),
                              commit=dict(message='Share a garden calendar\nSource: https://github.com/' +
                                          root['full_name'] + '/commit/' + 'a' * 40,
                                          committer=dict(date='2026-06-01T12:00:00Z')))],
        }
        if suffix == '/commits/' + revision:
            return route.fulfill(json=dict(**data['/commits'][0], files=[
                dict(filename='garden plots.js', status='modified', additions=1, deletions=0,
                     patch='+<img src=x onerror="window.unsafe=true">')]))
        if suffix not in data:
            errors.append(request.url)
            return route.abort()
        route.fulfill(json=data[suffix])

    with routed_page(browser, width, intercept) as page:
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.clock.install()
        page.goto(smoke.PAGES + '/')
        assert not reads
        expect(page.locator('#start-guide')).to_have_attribute('href', smoke.PILOT + '/#idea')
        expect(page.locator('#start .primary')).to_have_count(1)
        expect(page.locator('#stories article')).to_have_count(3)
        assert page.locator("#stories a").evaluate_all("links => links.map(a => a.hash)") == [
            "#try/create", "#try/cards", "#try/garden"]
        expect(page.locator('#idea-form')).to_be_hidden()
        expect(page.locator('#nav-ideas')).to_be_hidden()
        # Only the sentence and a fixed project context reach GitHub's compose page.
        page.locator('#why-github').click()
        page.locator('#github-help a[href="#welcome/request"]').click()
        expect(page.locator('#feedback-link')).to_be_focused()
        expect(page.locator('#request-text')).to_be_hidden()
        page.locator('#issue-toggle').click()
        expect(page.locator('#request-text')).to_be_focused()
        page.locator('#request-text').fill('   ')
        expect(page.locator('#request-review')).to_be_disabled()
        page.locator('#request-text').fill(sentence)
        page.keyboard.press('Escape')
        page.locator('#why-github').click()
        page.locator('#github-help a[href="#welcome/request"]').click()
        expect(page.locator('#request-text')).to_have_value(sentence)
        assert not requests and not reads
        with page.context.expect_page() as draft:
            page.locator('#request-review').click()
        expect(draft.value.locator('body')).to_have_text('Review draft')
        draft.value.close()
        assert set(requests[0]) == {'title', 'body'} and requests[0]['title'] == [sentence]
        assert smoke.PILOT + '/#living/' + REPO in requests[0]['body'][0]
        page.keyboard.press('Escape')
        page.locator('#start-live').click()
        expect(page).to_have_url(smoke.PILOT + '/#living')
        expect(page.locator('#nav-welcome')).to_have_attribute('href', smoke.PAGES + '/#welcome')
        result = page.locator('#living-result')
        expect(result).to_contain_text('Share a garden calendar')
        weave = page.locator('#living-weave')
        expect(weave.locator('.tw-head')).to_contain_text('trunk')
        assert not any(path.endswith('/commits/' + revision) for path in reads)
        weave.locator('.tw-head').click()
        weave.get_by_text('Inspect changes', exact=True).click()
        weave.get_by_label('Inspect a file').select_option('0')
        expect(weave.locator('pre')).to_contain_text('<img src=x')
        expect(weave.locator('pre img')).to_have_count(0)
        weave.get_by_text('Keep source', exact=True).click()
        weave.get_by_text('Start a draft', exact=True).click()
        with page.expect_download() as handoff:
            page.locator('#modal').get_by_text('Download handoff').click()
        parent = json.loads(handoff.value.path().read_text())['parents'][0]
        assert parent['revision'] == revision and '@sam' in parent['credit']
        assert parent['location'].endswith('/blob/' + revision + '/garden%20plots.js')
        page.keyboard.press('Escape')
        weave.get_by_text('Remove source', exact=True).click()
        weave.locator('.tw-zoom').get_by_text('Fit').click()
        expect(result).to_contain_text(sentence)
        expect(result.locator('.thread-proof')).to_contain_text('Cited on trunk')
        page.locator('[data-filter=landed]').click()
        expect(result).to_contain_text('Merged into trunk')
        expect(result).to_contain_text('Show open shifts')
        expect(result).not_to_contain_text('Try a shared schedule')
        page.locator('[data-filter=forks]').click()
        expect(result).to_contain_text('lee/garden')
        page.locator('#living-filter').select_option('issues')
        expect(result.locator('article')).to_have_count(1)
        expect(result.get_by_role('link', name=sentence)).to_have_attribute('href', source)
        result.get_by_text('Loom it in').click()
        dialog = page.locator('#modal')
        expect(dialog).to_contain_text(credit)
        assert dialog.evaluate('node => node.scrollWidth <= node.clientWidth')
        page.evaluate('''() => Object.defineProperty(navigator, 'clipboard', {
            configurable: true, value: {writeText: async t => {window.copied = t;}}
        })''')
        dialog.get_by_text('Copy coding task').click()
        task = page.evaluate('window.copied')
        assert credit in task and revision in task and 'Do not copy' not in task
        dialog.get_by_text('Copy credit').click()
        assert page.evaluate('window.copied') == credit
        with page.expect_download() as saved:
            dialog.get_by_text('Download handoff').click()
        idea = json.loads(saved.value.path().read_text())
        assert idea['flow'] == {'kind': 'idea'} and idea['parents'][0]['credit'] == credit
        assert idea['parents'][0]['location'] == source and idea['parents'][0]['intent'] == sentence
        assert not any(e['kind'] == 'complete' for e in idea['events'])
        page.keyboard.press('Escape')
        page.locator('#living-filter').select_option('active')
        expect(result).to_contain_text('Draft · #15')
        expect(result).to_contain_text('maps')
        expect(result).to_contain_text('fix/labels')
        expect(page.locator('#living-related')).to_contain_text('sam/calendar')
        expect(page.locator('#living-status')).not_to_contain_text('Partial')
        for size in (320, 768, width):
            page.set_viewport_size(dict(width=size, height=850))
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), size
        page.locator('#living-query').fill('maps')
        expect(result).not_to_contain_text('fix/labels')
        fork_tip = 'd' * 40
        page.clock.fast_forward(15 * 60000)
        expect(result).to_contain_text(fork_tip[:8])
        expect(page.locator('#living-query')).to_have_value('maps')
        expect(result.get_by_role('button', name='Pin to idea')).to_have_count(0)
        expect(page.locator('#site-label')).to_contain_text('Public view')
        page.locator('#living-related a').first.click()
        expect(result).to_contain_text('Latest on stable')
        page.locator('#site-action').click()
        expect(page.locator('#signin')).to_be_visible()
        expect(page.locator('#access-next')).to_contain_text('sam/calendar')
        expect(page.locator('#browse-guest')).to_have_attribute('href', '#living/sam/calendar')
        page.locator('#pilot-login').click()
        expect(page.locator('#pilot-user')).to_contain_text('@garden-demo')
        expect(page).to_have_url(smoke.PILOT + '/#living/sam/calendar')
        expect(result).to_contain_text('Latest on stable')
        page.locator('#living-query').fill('fix/labels')
        result.get_by_role('button', name='Pin to idea').click()
        page.locator('#modal').get_by_role('button', name='Start a new idea').click()
        expect(page.locator('#work')).to_be_visible()
        expect(page.locator('#source')).to_have_value(re.compile(tip))
        guide_branch(page, 'explore')
        page.locator('#work-parts').click()
        studio = page.locator('#studio')
        expect(studio).to_contain_text('Pinned at ' + tip[:8])
        old = tip
        tip = 'e' * 40
        page.clock.fast_forward(15 * 60000)
        expect(studio).to_contain_text('This branch changed')
        expect(studio.locator('.thread-proof')).to_contain_text('Cited on stable')
        expect(studio.locator(f'a[href$="/tree/{old}"]').first).to_be_visible()
        # A guided project with no local design board should be a pin target too.
        handoff = record()
        handoff['events'][0]['changes']['title'] = 'My existing idea'
        page.locator('#file').set_input_files(dict(name='existing.json', mimeType='application/json',
                                                  buffer=json.dumps(handoff).encode()))
        expect(page).to_have_url(smoke.PILOT + '/#work/garden')
        page.goto(smoke.PILOT + '/#living/sam/calendar')
        page.locator('#living-query').fill('fix/labels')
        result.get_by_role('button', name='Pin to idea').click()
        page.locator('#modal').get_by_role('button', name='My existing idea').click()
        expect(studio).to_contain_text('Pinned at ' + tip[:8])
        studio.get_by_text('← Back to guide').click()
        expect(page).to_have_url(smoke.PILOT + '/#work/garden')
        expect(page.locator('#source')).not_to_have_value(re.compile(tip))
        page.goto(smoke.PILOT + '/#living/' + REPO)
        page.locator('#living-query').fill('@visitor')
        result.get_by_text('Loom it in').click()
        dialog.get_by_text('Start credited draft').click()
        expect(page.locator('#work')).to_be_visible()
        expect(page.locator('#source')).to_have_value(source + '\nhttps://github.com/' + REPO + '/tree/' + revision)
        expect(page.locator('#notes')).to_have_value(sentence)
        expect(page.locator('#lineage')).to_contain_text(credit)
        page.reload()
        expect(page.locator('#lineage')).to_contain_text(credit)
        try_focus(page, revision)
        page.locator('#nav-welcome').click()
        # The static invitation is visible before the application has loaded.
        # Wait for routing before checking that the previous poller is gone.
        expect(page.locator('body')).to_have_attribute('data-view', 'start')
        page.wait_for_load_state('load')
        expect(page.locator('#start')).to_be_visible()
        count = len(reads)
        page.clock.fast_forward(20 * 60000)
        assert len(reads) == count
        assert not errors, errors

    with routed_page(browser, width, intercept) as page:
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(smoke.PILOT + '/#living/' + REPO)
        expect(page.locator('#living-result')).to_contain_text(tip[:8])
        expect(page.locator('#living-result')).to_contain_text(fork_tip[:8])
        hidden = True
        page.locator('#living-refresh').click()
        expect(page.locator('#living-status')).to_contain_text('No public repository')
        expect(page.locator('#living-result')).to_be_empty()
        page.locator('#living-repo').fill('calendar')
        page.locator('#living-form button').click()
        expect(page.locator('#living-matches a').last).to_have_attribute('href', '#living/sam/calendar')
        page.locator('#living-repo').fill('https://github.com/sam/calendar.git')
        page.locator('#living-form button').click()
        expect(page.locator('#living-result')).to_contain_text('Latest on stable')
        assert not errors, errors
    print(f'GitHub request, credited draft, public pushes, parallel fork, pin and independent reader passed at {width}px')


def try_film_playback(browser, width, sites):
    def intercept(route):
        url = urlsplit(route.request.url)
        origin = f'{url.scheme}://{url.netloc}'
        if origin in sites:
            return route.fulfill(response=route.fetch(url=sites[origin] + url.path, max_redirects=0))
        route.abort()

    with routed_page(browser, width, intercept) as page:
        page.goto(smoke.PAGES + '/#welcome')
        video = page.locator('#welcome-film video')
        captions = page.locator('#film-captions span:visible')
        bar = page.locator('#film-bar')
        expect(page.locator('#request-feature')).to_have_count(0)
        expect(bar).to_be_hidden()
        expect(page.locator('#film-sound')).to_be_visible()
        moving = "() => { const v = document.querySelector('#welcome-film video'); return !v.paused && v.currentTime > 0; }"
        page.wait_for_function(moving)
        assert video.evaluate('v => v.loop && v.muted')
        expect(page.locator('#film-captions')).to_have_attribute('aria-live', 'off')
        expect(captions).to_have_text('That’s how Branchloom works.', timeout=10000)
        video.evaluate('v => { v.playbackRate = 4; }')
        expect(captions).to_have_text('Branchloom. What would you change?', timeout=30000)
        expect(video).to_have_css('opacity', '0')
        expect(captions).to_have_text('Previous visitors asked for a video.')
        expect(video).to_have_css('opacity', '1')
        video.evaluate('v => { v.playbackRate = 1; }')
        expect(captions).to_have_text('That’s how Branchloom works.', timeout=10000)
        page.locator('#film-sound').click()
        page.wait_for_function(moving)
        assert video.evaluate('v => !v.muted && !v.loop && v.currentTime < 2.8')
        expect(captions).to_have_text('Previous visitors asked for a video.')
        page.locator('#film-toggle').click()
        expect(page.locator('#film-toggle')).to_have_text('Resume')
        assert video.evaluate('v => v.paused')
        video.evaluate('v => { v.playbackRate = 4; }')
        page.locator('#film-toggle').click()
        expect(page.locator('#film-toggle')).to_have_text('Pause')
        expect(bar).to_be_visible(timeout=30000)
        expect(page.locator('#welcome-film')).to_be_hidden()
        assert page.locator('.welcome-art').bounding_box()['height'] < 80
        expect(page.locator('#watch-film')).to_have_text('Play video')
        credit = page.locator('#film-credit')
        expect(credit).to_have_text('Credits')
        expect(credit).to_have_attribute('href', re.compile(r'https://github.com/maximbr/Branchloom/commit/[0-9a-f]{40}$'))
        assert not video.get_attribute('src')
        page.locator('#watch-film').click()
        page.wait_for_function(moving)
        assert video.evaluate('v => !v.muted && !v.loop')
        page.locator('#film-close').click()
        expect(credit).to_be_visible()
        assert not video.get_attribute('src')
    print(f'Welcome video playback, captions, pause, completion and replay passed at {width}px')


def exercise(browser, width, sites, revision, copilot):
    errors = []
    github.installs = []
    actions = []
    recovery_calls = []
    tree_requests = []

    def intercept(route):
        # Preserve the browser's HTTPS origins, PKCE and CSP. Only the transport
        # goes to local servers. No request falls through to a public host.
        request = route.request
        url = urlsplit(request.url)
        origin = f'{url.scheme}://{url.netloc}'
        if origin in sites:
            if url.path == '/app/welcome.mp4':
                return route.fulfill(status=404, body='Missing video')
            if url.path == '/app/woven-tree-header.webp':
                tree_requests.append(origin)
            if origin == smoke.RECOVERY and route.request.method == 'POST':
                recovery_calls.append(url.path)
                assert url.path == '/auth/recover'
                assert set(route.request.post_data_json) == {'code', 'verifier'}
                assert 'authorization' not in route.request.headers
            if url.path.startswith(('/github/', '/api/')) and url.path != '/api/usage':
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
        if origin in ('https://api.github.com', 'https://raw.githubusercontent.com') and page.url.startswith(smoke.PAGES):
            errors.append('Unexpected GitHub read on Welcome')
            return route.abort()
        if origin == 'https://api.github.com' and url.path == '/search/repositories':
            assert request.method == 'GET' and page.url.startswith(smoke.PILOT)
            assert not {'cookie', 'authorization', 'referer'} & request.all_headers().keys()
            assert parse_qs(url.query) == {'q': ['calendar is:public archived:false'], 'per_page': ['6']}
            return route.fulfill(json={'items': [dict(full_name=REPO, private=False, description='A calendar tool',
                                                     language='JavaScript', license=dict(spdx_id='MIT')),
                                                dict(full_name='private/hidden', private=True)]})
        if origin == 'https://api.github.com' and url.path == '/repos/' + REPO + '/commits/HEAD':
            return route.fulfill(json={'sha': revision})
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
                f'/{REPO}/{revision}/.branchloom/manifest.js', f'/{REPO}/{revision}/.branchloom/process.js',
                f'/{REPO}/main/.branchloom/manifest.js', f'/{REPO}/{revision}/.branchloom/contribution.json'):
            return route.fulfill(path=ROOT / '.branchloom' / url.path.split('/')[-1], content_type='text/plain')
        errors.append(f'Unexpected request to {origin}{url.path}')
        route.abort()

    def view(name):
        expect(page.locator('body')).to_have_attribute('data-view', name)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'Overflow at {width}px in {name}'
        assert not errors, errors
        if name == 'offline':
            check_header()

    def check_header(home='#welcome'):
        size = page.viewport_size['width']
        brand = page.locator('header .brand')
        expect(brand).to_have_accessible_name('Branchloom')
        expect(brand).to_have_attribute('href', home)
        image = brand.locator('img')
        path, pixels = ('app/sprout.webp', 36) if size <= 820 else ('app/woven-tree-header.webp', 60)
        expect(image).to_have_js_property('currentSrc', urljoin(page.url, path))
        image.evaluate('img => img.decode()')
        expect(image).to_have_js_property('naturalWidth', pixels * 3)
        expect(image).to_have_css('width', f'{pixels}px')
        expect(image).to_have_css('height', f'{pixels}px')
        mark = brand.bounding_box()
        nav = page.locator('header nav').bounding_box()
        assert (nav['y'] >= mark['y'] + mark['height']) == (size <= 820), (size, mark, nav)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), size

    # The public invitation and all three examples are present before scripts run.
    with routed_page(browser, width, intercept, java_script_enabled=False) as page:
        page.goto(smoke.PAGES + '/')
        expect(page.locator('#start h1')).to_be_visible()
        expect(page.locator('noscript a[href="app/welcome.mp4"]')).to_be_visible()
        expect(page.locator('noscript a[href$="/issues/new"]')).to_be_visible()
        expect(page.locator('header .brand')).to_be_visible()
        assert bool(tree_requests) == (width > 820), (width, tree_requests)
        expect(page.locator('#stories article:visible')).to_have_count(3)
        expect(page.locator('#start-live')).to_have_attribute('href', smoke.PILOT + '/#living')
        expect(page.locator('#start-guide')).to_have_attribute('href', smoke.PILOT + '/#idea')
        expect(page.locator('#signin')).to_be_hidden()
        page.locator('#nav-about').click()
        expect(page.locator('#start')).to_be_hidden()
        expect(page.locator('#about-title')).to_be_visible()
        page.locator('#about-roots summary').click()
        expect(page.locator('#about-thought')).to_be_visible()
        expect(page.locator('#about-thought')).to_have_attribute('href', re.compile(r'/issues/new.*thought.md'))
        page.locator('#nav-welcome').click()
        expect(page.locator('#start h1')).to_be_visible()
        assert not errors and not actions, (errors, actions)

    # Go through the real sign-in and prompt validation routes on our local
    # builds. Mock only the external GitHub and Copilot boundaries.
    with routed_page(browser, width, intercept) as page:
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(smoke.PAGES + '/?source=invite#welcome')
        view('start')
        check_header()
        expect(page.locator('link[rel="icon"]')).to_have_attribute('href', 'branchloom.svg')
        expect(page.locator('.guide-name img')).to_have_attribute('src', 'app/sprout.webp')
        if width > 820:
            for size in (820, 821, width):
                page.set_viewport_size(dict(width=size, height=850))
                check_header()
        dimensions = page.evaluate("""async () => {
            const get = key => document.querySelector('meta[property="og:' + key + '"]').content;
            const jpg = new Image();
            jpg.src = get('image');
            await jpg.decode();
            // Simulate a messaging app taking a 64px center square from a wide card.
            // Reserve four pixels of paper on each side so neither ribbon is clipped.
            const canvas = document.createElement('canvas');
            canvas.width = 128;
            canvas.height = 64;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(jpg, 0, 0, 128, 64);
            const pixels = ctx.getImageData(0, 0, 128, 64).data;
            let painted = 0;
            for (let i = 0; i < pixels.length; i += 4) {
                if (Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) >= 200) continue;
                const x = i / 4 % 128, y = Math.floor(i / 4 / 128);
                if (x < 36 || x >= 92 || y < 4 || y >= 60) throw Error('Share artwork outside safe square');
                painted++;
            }
            if (painted < 400) throw Error('Share artwork too small for a thumbnail');
            return [jpg.naturalWidth, jpg.naturalHeight, +get('image:width'), +get('image:height')];
        }""")
        assert dimensions == [1280, 640, 1280, 640], dimensions
        page.evaluate("""() => Object.defineProperty(navigator, 'clipboard', {
            configurable: true, value: {writeText: async text => {window.copied = text;}}
        })""")
        expect(page.locator('#film-still')).to_be_visible()
        expect(page.locator('#film-captions')).to_have_attribute('aria-live', 'polite')
        expect(page.locator('#film-captions')).to_have_attribute('aria-atomic', 'true')
        expect(page.locator('#film-captions span:visible')).to_have_text('Previous visitors asked for a video.')
        page.locator('#film-next').click()
        expect(page.locator('#film-captions span:visible')).to_have_text('That’s how Branchloom works.')
        for _ in range(page.locator('#film-captions [data-at]').count() - 2):
            page.locator('#film-next').click()
        expect(page.locator('#film-ending')).to_be_visible()
        expect(page.locator('.film-frame')).to_have_css('background-image', re.compile(r'welcome-19\.webp'))
        page.locator('#film-back').click()
        expect(page.locator('#film-ending')).to_be_hidden()
        page.locator('#film-close').click()
        expect(page.locator('#watch-film')).to_have_text('Play video')
        expect(page.locator('#film-credit')).to_be_visible()
        # Navigation, commands and descriptive copy must differ before hover.
        expect(page.locator('#film-credit')).to_have_css('text-decoration-line', 'underline')
        expect(page.locator('#watch-film')).to_have_css('border-top-style', 'solid')
        expect(page.locator('#grove-intro')).to_have_css('text-decoration-line', 'none')
        expect(page.locator('#first-note')).to_contain_text('require GitHub AI access')
        expect(page.locator('#tune-loom')).to_have_attribute('href', smoke.PILOT + '/#idea/branchloom')
        page.locator('#why-github').click()
        expect(page.locator('#github-help')).to_contain_text('Copilot Free')
        page.locator('#github-help a[href="#welcome/local"]').click()
        expect(page.locator('#local-help')).to_be_visible()
        page.locator('#copy-setup').click()
        expect(page.locator('#copy-local')).to_contain_text('Copied')
        assert 'python local.py' in page.evaluate('window.copied')
        page.keyboard.press('Escape')
        expect(page.locator('#local-help')).to_be_hidden()
        expect(page.locator('#calendar-home #replay')).to_be_hidden()
        page.locator('#saturdays').press('Space')
        expect(page.locator('#garden-rows li:visible')).to_have_count(1)
        expect(page.locator('#garden-rows .available')).to_contain_text('Jun 15')
        page.locator('#garden-story').click()
        view('learn')
        expect(page.locator('#calendar-learn #saturdays')).to_be_checked()
        page.locator('#saturdays').uncheck()
        page.locator('header .brand').click()
        view('start')
        expect(page.locator('#calendar-home #garden-rows li:visible')).to_have_count(3)
        page.locator('.more-options > summary').click()
        page.locator('#bill-demo summary').click()
        expect(page.locator('#bill-result')).to_have_text('2 people pay 11.67 each and 1 person pays 11.66.')
        page.locator('#bill-total').fill('36')
        expect(page.locator('#bill-result')).to_have_text('3 people pay 12.00 each.')
        page.locator('.more-options > summary').click()
        page.locator('#copy-welcome').click()
        expect(page.locator('#welcome-share')).to_contain_text('Copied')
        assert page.evaluate('window.copied') == smoke.PAGES + '/'
        expect(page.locator('#guide-entry-note a')).to_have_attribute('href', AGENT_DOCS)
        expect(page.locator('#start')).not_to_contain_text('Copilot')
        page.locator('#tune-loom').click()
        expect(page).to_have_url(smoke.PILOT + '/#idea/branchloom')
        view('signin')
        expect(page.locator('#access-next')).to_contain_text('Tune the Loom')
        expect(page.locator('#access-next')).to_contain_text('not for me')
        expect(page.locator('#skip-to-request')).to_have_attribute('href', smoke.PAGES + '/#welcome/issue')
        page.locator('#skip-guide').click()
        view('start')
        page.goto(smoke.PAGES + '/#welcome/request')
        expect(page.locator('#request-help')).to_be_visible()
        page.keyboard.press('Escape')
        expect(page).to_have_url(smoke.PAGES + '/#welcome')
        page.locator('#start-guide').click()
        expect(page).to_have_url(smoke.PILOT + '/#idea')
        view('signin')
        check_header(smoke.PAGES + '/#welcome')
        expect(page.locator('#access-details')).to_contain_text('approve each change')
        expect(page.locator('#access-links a').first).to_have_attribute('href', AGENT_DOCS)
        expect(page.locator('#login-mark')).to_be_visible()
        expect(page.locator('#signin')).not_to_contain_text('Copilot')
        page.locator('#pilot-login').click()
        view('setup')
        check_header(smoke.PAGES + '/#welcome')
        if width > 820:
            page.set_viewport_size(dict(width=821, height=850))
            check_header(smoke.PAGES + '/#welcome')
            page.set_viewport_size(dict(width=width, height=850))
        expect(page.locator('#thought')).to_be_visible()
        choices = page.locator('#guide-starters button')
        expect(choices.locator('strong')).to_have_text(['Vibe', 'Riff', 'Masterwork'])
        expect(choices.first).to_have_attribute('aria-pressed', 'true')
        expect(page.locator('#seed-action .provider-badge use')).to_have_attribute('href', '#github-mark')
        expect(page.locator('#start-seed')).to_have_text('Ask the guide')
        expect(page.locator('#thought')).to_have_attribute('placeholder', 'What would you like to create?')
        expect(page.locator('#guide-direction')).to_have_text('We are exploring an idea. Identify opportunities and possibilities.')
        page.locator('#thought').fill('Keep these words')
        page.locator('#seed-action .provider-badge').click()
        expect(page.locator('#modal')).to_contain_text('Model: Auto')
        expect(page.locator('#modal a[href="https://www.githubstatus.com/"]')).to_be_visible()
        page.keyboard.press('Escape')
        expect(page.locator('#thought')).to_have_value('Keep these words')
        assert not actions
        choices.last.click()
        expect(choices.last).to_have_attribute('aria-pressed', 'true')
        expect(page.locator('#next-prompt')).to_contain_text('Your idea · Masterwork')
        expect(page.locator('#next-prompt')).to_contain_text('Keep these words')
        choices.last.click()
        expect(page.locator('#next-prompt')).to_contain_text('Focus on added value and excellence.')
        choices.first.click()
        expect(page.locator('#next-prompt')).not_to_contain_text('Your idea · Masterwork')
        expect(page.locator('#thought')).to_be_focused()
        page.evaluate("location.hash = '#idea/branchloom'")
        expect(page.locator('#first-impression')).to_be_visible()
        expect(page.locator('#guide-starters')).to_be_hidden()
        expect(page.locator('#thought')).to_have_value('')
        expect(page.locator('#seed-title')).to_contain_text('At first glance')
        view('setup')
        page.locator('#first-impression a').last.click()
        choices.nth(1).click()
        expect(page.locator('#thought')).to_have_attribute('placeholder', 'Which part of Branchloom would you make easier to use?')
        page.evaluate("location.hash = '#idea/create/riff'")
        expect(page.locator('#thought')).to_have_attribute('placeholder', 'How should the list change when you cook for more people?')
        expect(choices.nth(1)).to_have_attribute('aria-pressed', 'true')
        view('setup')
        page.evaluate("location.hash = '#idea'")
        expect(page.locator('#thought')).to_have_value('Keep these words')
        expect(page.locator('#new-project')).to_be_hidden()
        expect(page.locator('#setup-nav')).to_be_hidden()
        expect(page.locator('#seed #guide-privacy')).to_contain_text('GitHub AI')
        expect(page.locator('#login-mark')).to_be_hidden()
        expect(page.locator('#seed-options')).to_be_hidden()
        expect(page.locator('#idea-stage')).to_be_hidden()
        strands = page.locator('#begin .guide-weave.front path')
        initial = strands.count()
        assert initial > 0
        page.locator('#idea-step').click()
        expect(page.locator('#idea-stage')).to_be_visible()
        expect(strands.nth(initial)).to_be_attached()
        with_stage = strands.count()
        page.locator('#begin > #peek > summary').click()
        expect(strands.nth(with_stage)).to_be_attached()
        page.locator('#begin > #peek > summary').click()
        expect(strands).to_have_count(with_stage)
        expect(page.locator('#thought')).to_have_value('Keep these words')
        assert not actions
        page.locator('#thought').fill(NOTES)
        page.locator('#idea-help summary').press('Enter')
        for stage in ('define', 'design', 'build', 'test', 'share', 'imagine'):
            page.locator('#idea-stage').select_option(stage)
            expect(page.locator('#idea-help summary')).to_contain_text(stage.title())
            expect(page.locator('#idea-help blockquote')).to_be_visible()
            expect(page.locator('#idea-help li')).to_have_count(2)
            expect(page.locator('#thought')).to_have_value(NOTES)
            view('setup')
        page.locator('#idea-help summary').press('Enter')
        assert not actions
        with patch.object(pilot.copilot_guide, 'reply', return_value=REPLY) as model:
            page.locator('#start-seed').click()
            view('work')
            expect(page.locator('#guide-question')).to_have_text(REPLY['question'])
            expect(page.locator('#guide-provider')).to_have_text('GitHub AI')
            expect(page.locator('#guide-provider use')).to_have_attribute('href', '#github-mark')
            expect(page.locator('.current-turn .captured-text')).to_have_text(NOTES)
            expect(page.locator('#send-guide')).to_be_disabled()
            expect(page.locator('#ask-again')).to_be_hidden()
            expect(page.locator('#guide-dots')).to_be_hidden()
            model.assert_called_once()
            assert model.call_args.args[2] == NOTES
            assert 'Identify opportunities and possibilities.' in model.call_args.args[1]['messages'][0]['content']
        assert actions == ['/api/guide'], actions
        try_idea_paths(page, view, revision, actions)
        actions.clear()
        assert not errors, errors

    with routed_page(browser, width, intercept) as page:
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(smoke.PAGES + '/')
        view('start')
        draft = try_examples(page, view, revision)
        assert not actions
        copilot.create_session.assert_not_called()
        page.locator('#nav-about').click()
        view('about')
        expect(page.locator('#about-title')).to_contain_text('Who gets to shape software?')
        for source in ('https://www.gnu.org/philosophy/free-sw.html', 'https://opensource.org/osd'):
            expect(page.locator(f'.root-threads a[href="{source}"]')).to_be_visible()
        thought = page.locator('#about-thought')
        expect(thought).to_be_visible()
        expect(thought).to_have_attribute('href', f'https://github.com/{REPO}/issues/new?template=thought.md')
        expect(page.locator('.about-reflection')).to_contain_text('public')
        roots = page.locator('#about-roots')
        expect(roots.locator('p').first).to_be_hidden()
        roots.locator('summary').click()
        expect(roots.locator('p').first).to_be_visible()
        expect(roots).to_contain_text('free software movement')
        expect(roots).to_contain_text('GitHub')
        expect(roots).to_contain_text('MIT license')
        assert not actions
        copilot.create_session.assert_not_called()
        expect(page.locator('.join')).to_have_attribute('href', 'https://github.com/' + REPO)
        expect(page.locator('#nav-explore')).to_be_hidden()
        page.locator('#nav-learn').click()
        view('learn')
        # A newcomer tries an outcome before deciding how much detail to read.
        expect(page.locator('#saturdays')).to_be_in_viewport()
        page.locator('#saturdays').check()
        expect(page.locator('#garden-rows .full')).to_be_hidden()
        page.locator('#replay').click()
        expect(page.locator('#garden-rows .full')).to_be_visible()
        page.locator('#replay').click()
        expect(page.locator('#test-outcome')).to_contain_text('Only June 15')
        for level in (0, 1, 2, 0):
            page.locator(f'#toolbar button[data-depth="{level}"]').click()
            assert page.locator('#technical-roots').is_visible() == (level == 2)
            if not level:
                # Access requirements stay visible even at the simplest depth.
                expect(page.locator('#learn .invite')).to_contain_text('GitHub AI access')
                expect(page.locator('#learn .agent-thread')).to_be_hidden()
                expect(page.locator('#setup-flow')).to_be_hidden()
            expect(page.locator('#saturdays')).to_be_checked()
            view('learn')
        page.locator('#portraits button').nth(3).click()
        expect(page.locator('#comparison')).to_be_visible()
        page.locator('#story-criteria summary').click()
        for stage in ('imagine', 'define', 'design', 'build', 'test', 'share'):
            page.locator(f'#story-stages [data-stage="{stage}"]').click()
            expect(page.locator('#story-stage')).to_have_text(stage.title())
            expect(page.locator('#story-purpose')).not_to_be_empty()
            expect(page.locator('#story-checks li:visible')).to_have_count(2)
            view('learn')
        assert not actions

        page.goto(smoke.PAGES + '/#living/test/garden')
        view('signin')
        expect(page.locator('#to-render')).to_have_attribute('href', smoke.PILOT + '/#living/test/garden')
        expect(page.locator('#access-details')).to_be_hidden()
        page.goto(smoke.PAGES + '/#fork/test/garden')
        view('signin')
        expect(page.locator('#access-details')).to_be_visible()
        page.locator('#to-render').click()
        expect(page).to_have_url(smoke.PILOT + '/#fork/test/garden')
        view('signin')
        copilot.rpc.models.list.return_value = auto_catalog(False)
        page.locator('#pilot-login').click()
        expect(page.locator('#pilot-note')).to_contain_text('GitHub AI can’t choose a model')
        expect(page.locator('#nav-loom')).to_be_hidden()
        copilot.rpc.models.list.return_value = auto_catalog(True)
        page.locator('#pilot-login').click()
        view('setup')
        expect(page.locator('#pilot-user')).to_contain_text('GitHub · @garden-demo')
        expect(page.locator('#pilot-note')).to_contain_text('GitHub chooses the model automatically')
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
        try_workspace_sources(page, view, revision)
        page.locator('#nav-explore').click()
        view('home')
        # Carry a reviewed guest draft to the guided workspace without copying browser storage.
        page.locator('#file').set_input_files(dict(name='recipe.json', mimeType='application/json', buffer=draft))
        view('work')
        expect(page.locator('#title')).to_have_value('Meal with friends')
        guide_branch(page, 'explore')
        page.locator('#work-parts').click()
        view('studio')
        expect(page.locator('#studio')).to_contain_text('960 g')
        expect(page.locator('#studio canvas')).to_have_count(0)
        page.locator('#nav-ideas').click()
        view('ideas')
        page.locator('#nav-explore').click()
        view('home')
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
        # Inspect the handoff before planning and the actual GitHub plan before publishing.
        before = list(actions)
        page.locator('#modal [data-action=review]').click()
        details = page.locator('dialog.gh-details')
        expect(details).to_contain_text('Read only')
        expect(details).to_contain_text('garden-demo/garden')
        page.keyboard.press('Escape')
        expect(check).to_be_visible()
        assert actions == before
        check.click()
        expect(page.get_by_role('button', name='Create repository and branch')).to_be_visible()
        page.locator('#modal [data-action=write]').click()
        expect(details).to_contain_text('branchloom/garden')
        expect(details).to_contain_text('.branchloom/contributions/garden.json')
        expect(details).to_contain_text('.branchloom/manifest.js')
        expect(details).to_contain_text('private')
        assert details.evaluate('node => node.scrollWidth <= node.clientWidth')
        details.get_by_role('button', name='Close').click()
        expect(page.locator('#modal')).to_contain_text('garden-demo/garden')
        assert actions[-1] == '/github/plan' and '/github/publish' not in actions and '/api/guide' not in actions

        # Exercise the continuation UI with a simulated save response. Never open the launcher.
        def fake_save(route):
            assert route.request.post_data_json['confirmed'] is True
            route.fulfill(json={'commit': 'a' * 40, 'message': 'Saved in the fixture',
                                'url': 'https://github.com/garden-demo/garden/tree/branchloom/garden'})

        page.route(smoke.PILOT + '/github/publish', fake_save)
        page.get_by_role('button', name='Create repository and branch').click()
        expect(page.locator('.published-stage')).to_contain_text('restricted access')
        expect(page.locator('.published-stage a')).to_have_attribute('href', 'https://github.com/garden-demo/garden')
        page.locator('.published-stage [data-action=saved]').click()
        expect(details).to_contain_text('a' * 40)
        page.keyboard.press('Escape')
        expect(page.locator('#modal')).not_to_contain_text('public record')
        expect(page.locator('.growing-tree')).to_have_count(0)
        page.get_by_role('button', name='Continue Looming with your Coding Agent').click()
        launcher = page.get_by_role('link', name='Open GitHub Copilot desktop')
        expect(launcher).to_have_count(0)
        page.get_by_role('button', name='GitHub Copilot desktop options').click()
        url = urlsplit(launcher.get_attribute('href'))
        assert (url.scheme, url.netloc, url.path) == ('https', 'github.com', '/copilot/app/launch')
        params = parse_qs(urlsplit(parse_qs(url.query)['open'][0]).query)
        assert params['repo'] == ['garden-demo/garden'] and params['branch'] == ['branchloom/garden']
        assert 'a' * 40 in params['prompt'][0] and NOTES not in params['prompt'][0]
        page.unroute(smoke.PILOT + '/github/publish', fake_save)
        page.locator('#close').click()
        page.locator('#nav-explore').click()
        page.locator('.starts [href="#seed"]').click()
        view('setup')
        expect(page.locator('#guide-starters button')).to_have_count(3)
        expect(page.locator('#seed-options > summary')).to_contain_text('Private')
        page.locator('#seed-options > summary').click()
        page.locator('#visibility').select_option('public')
        page.locator('#seed-options > summary').click()
        expect(page.locator('#seed-options > summary')).to_contain_text('Public')
        page.locator('#thought').fill('My project')
        page.locator('#guide-starters button').first.click()
        expect(page.locator('#next-prompt')).to_contain_text('New project · Vibe')
        page.reload()
        view('setup')
        expect(page.locator('#thought')).to_have_value('My project')
        # The first selected fork has its question in the field, before the user
        # ever switches operation. Inspect the prompt without asking the Guide.
        page.route(smoke.PILOT + '/github/project', lambda route: route.fulfill(json=dict(
            revision=revision, visibility='public', manifest=(ROOT / '.branchloom/manifest.js').read_text(),
            process=(ROOT / '.branchloom/process.js').read_text())), times=1)
        page.goto(smoke.PILOT + '/#fork')
        page.locator('#example').click()
        expect(page.locator('#fork-starters button')).to_have_count(3)
        expect(page.locator('#outcome')).to_have_class('sr')
        page.locator('#fork-starters button').nth(1).click()
        page.locator('#change').fill('Keep the original sources visible.')
        page.locator('#contribute > #peek > summary').click()
        expect(page.locator('#next-prompt')).to_contain_text('Keep the original sources visible.')
        page.locator('#branch-action .provider-mark').click()
        expect(page.locator('#modal')).to_contain_text('Model: Auto')
        page.keyboard.press('Escape')
        expect(page.locator('#change')).to_have_value('Keep the original sources visible.')
        view('setup')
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
        view('offline')
        page.locator('#wish').fill('A tool for a class trip')
        page.locator('#prepare-brief').click()
        expect(page.get_by_label('Brief for your AI')).to_have_value(re.compile('A tool for a class trip'))
        page.locator('#close').click()
        page.locator('#go-explorer').click()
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
        page.locator('#manual #step-help summary').click()
        expect(page.locator('#manual #step-help li:visible')).to_have_count(2)
        # Replay a guided conversation with a local model double. No AI, GitHub or
        # production requests are needed to exercise scrolling and confirmation.
        page.add_init_script("""Object.defineProperty(window, 'LanguageModel', { value: {
          availability: async () => 'available',
          create: async () => ({
            destroy() {},
            prompt: async (text) => {
              if (window.holdReply) await new Promise(resolve => { window.finishReply = resolve; });
              if (window.failReply) throw Error('invalid response');
              window.sent = JSON.parse(text);
              return JSON.stringify({
                recap: 'The school form is one example of the comparison.',
                proposal: 'Build a school signup form.', question: 'Does this cover your goal?',
                quote1: 'school', quote2: 'signup', gap: '', action: 'Try it on a phone.',
                phrases: 'school signup'
              });
            },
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
        expect(page.locator('#guide-provider')).to_contain_text('Browser AI')
        expect(page.locator('#guide-provider svg')).to_have_count(0)
        page.locator('#send-guide').click()
        expect(page.locator('#guide-question')).to_have_text('Does this cover your goal?')
        expect(page.locator('#guide-reply')).to_have_text('The school form is one example of the comparison.')
        expect(page.locator('#guide-wording p')).to_have_text('Build a school signup form.')
        expect(page.locator('#guide-draft')).to_be_hidden()
        assert page.evaluate("""() => {
            const [context, wording, question, answer] = ['guide-reply', 'guide-wording', 'guide-question', 'answer']
              .map(id => document.getElementById(id));
            const rect = node => node.getBoundingClientRect();
            return rect(context).bottom <= rect(wording).top && rect(wording).bottom <= rect(question).top &&
              rect(question).bottom <= rect(answer).top && question.control === answer &&
              parseFloat(getComputedStyle(question).fontSize) > parseFloat(getComputedStyle(context).fontSize);
        }"""), width
        expect(page.locator('#answer')).to_be_in_viewport()
        expect(page.locator('#keep-guide')).to_be_disabled()
        page.locator('#answer').fill('Compare components first.')
        expect(page.locator('#send-guide')).to_be_enabled()
        guide_branch(page, 'hints')
        expect(page.locator('#ask-again')).to_be_hidden()
        page.locator('#resume-guide').press('Escape')
        expect(page.locator('#answer')).to_be_focused()
        guide_branch(page, 'draft')
        page.locator('.intent-phrase').first.click()
        expect(page.locator('#captured mark')).to_be_in_viewport()
        page.locator('#jump-latest').click()
        expect(page.locator('#answer')).to_be_in_viewport()
        page.reload()
        expect(page.locator('#answer')).to_have_value('Compare components first.')
        expect(page.locator('#guide-question')).to_have_text('Does this cover your goal?')
        page.evaluate('window.holdReply = true')
        page.locator('#send-guide').click()
        page.wait_for_function('!!window.finishReply')
        expect(page.locator('#guide-dots')).to_be_in_viewport()
        expect(page.locator('#guide-status')).to_have_text('Thinking about your reply')
        expect(page.locator('#guide-response')).to_have_attribute('aria-busy', 'true')
        expect(page.locator('#answer')).to_be_hidden()
        expect(page.locator('.current-turn .previous-guide')).to_contain_text('Does this cover your goal?')
        expect(page.locator('.current-turn .captured-text')).to_have_text('Compare components first.')
        assert page.evaluate("""() => {
            const question = document.querySelector('.current-turn .answered-question').getBoundingClientRect();
            const reply = document.querySelector('.current-turn .user-turn').getBoundingClientRect();
            const guide = document.querySelector('.guide-voice').getBoundingClientRect();
            return question.bottom <= reply.top && reply.bottom <= guide.top &&
              Math.abs(guide.right - reply.right) < 2 && document.documentElement.scrollWidth <= innerWidth;
        }"""), width
        page.emulate_media(reduced_motion='reduce')
        expect(page.locator('#guide-dots i').first).to_have_css('animation-name', 'none')
        page.locator('#stop-guide').click()
        page.evaluate('() => { window.finishReply(); window.holdReply = false; window.failReply = true; }')
        expect(page.locator('#guide-status')).to_contain_text('Stopped')
        expect(page.locator('#guide-dots')).to_be_hidden()
        expect(page.locator('#keep-guide')).to_be_hidden()
        page.locator('#send-guide').click()
        expect(page.locator('#guide-status')).to_contain_text('No step was confirmed')
        expect(page.locator('#guide-dots')).to_be_hidden()
        page.evaluate('window.failReply = false')
        page.locator('#send-guide').click()
        expect(page.locator('#guide-question')).to_have_text('Does this cover your goal?')
        assert page.evaluate('window.sent.previousQuestion') == 'Does this cover your goal?'
        assert page.evaluate('window.sent.currentNotes').count('Compare components first.') == 1
        expect(page.locator('#guide-response')).to_have_attribute('aria-busy', 'false')
        expect(page.locator('#guide-dots')).to_be_hidden()
        page.locator('#see-earlier').click()
        expect(page.locator('#captured .user-turn:visible')).to_have_count(3)
        page.locator('#jump-latest').click()
        expect(page.locator('#captured .user-turn:visible')).to_have_count(1)
        expect(page.locator('#captured .captured-text').last).to_have_text('Compare components first.')
        expect(page.locator('#keep-guide')).to_be_disabled()
        page.locator('#coverage-summary').click()
        expect(page.locator('#coverage-list')).to_contain_text('reliability')
        page.locator('#checked-wording').check()
        expect(page.locator('#keep-guide')).to_be_enabled()
        view('work')
        assert not errors, errors
    print(f'Responsive header, Welcome to guide, editable offline briefs, clipboard fallback, three examples, local designs, handoff transfer, public pages, denied and approved sign-in, installation, updates, replay, Fork, Explorer, Loom, Seed, sign-out, recovery, offline handoff and guided replies passed at {width}px')


def main():
    revision = subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip()
    print('Testing local builds of', revision, flush=True)
    with (patch.dict(os.environ, RENDER_GIT_COMMIT=revision),
          patch.object(pilot, 'request_json', side_effect=github),
          copilot_account('garden-demo') as (sdk, copilot),
          serve(PagesServer((LOOPBACK, 0), partial(PagesHandler, directory=ROOT))) as pages,
          sync_playwright() as playwright):
        browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_EXECUTABLE'),
                                             args=['--host-resolver-rules=MAP * ~NOTFOUND'])
        for width in (390, 1360):
            # Independent devices use independent test services. Sharing the same
            # fixture account otherwise carries sessions and rate limits across runs.
            app = preview.Preview(pilot.Pilot('test-client', 'test-secret', '*', smoke.PILOT))
            server = make_server(LOOPBACK, 0, app, server_class=PilotServer, handler_class=PilotHandler)
            with serve(server) as hosted:
                sites = {smoke.PAGES: pages, smoke.PILOT: hosted, smoke.RECOVERY: hosted}

                def local_get(url, sha):
                    parts = urlsplit(url)
                    return smoke.get(sites[f'{parts.scheme}://{parts.netloc}'] + parts.path, sha)

                smoke.check(revision, lambda path: (ROOT / path).read_bytes(), local_get)
                copilot.rpc.models.list.return_value = auto_catalog(True)
                journeys(browser, width, sites, routed_page)
                try_living(browser, width, sites, revision)
                try_film_playback(browser, width, sites)
                exercise(browser, width, sites, revision, copilot)
                assert sdk.CopilotClient.call_args.kwargs['github'] == {'token': 'test-token', 'use_logged_in_user': False}
        browser.close()


if __name__ == '__main__':
    main()
