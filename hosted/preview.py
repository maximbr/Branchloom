"""Serve the pilot and its API together without releasing the GitHub Pages site."""
from html import escape
import mimetypes
import os
from pathlib import Path
import re
from urllib.parse import urlencode

# Render keeps RENDER_EXTERNAL_URL on its own domain even after custom DNS
# verification. Only Branchloom's production service adopts this exact alias.
RENDER_ORIGIN = 'https://branchloom-pilot.onrender.com'
WORKSPACE_ORIGIN = 'https://pilot.branchloom.org'

PUBLIC = Path(__file__).parent / 'dist' / 'site'
POLICY = ("default-src 'self'; connect-src 'self' https://api.github.com https://raw.githubusercontent.com; "
          "img-src 'self' https://avatars.githubusercontent.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")


def setup_page(site):
    callback = site + '/'
    params = urlencode({
        'name': 'Branchloom Pilot', 'url': callback, 'callback_urls[]': callback,
        'description': 'Talk through an idea with a guide using your GitHub AI allowance. '
                       'Choose repositories on GitHub and review each change in Branchloom before publishing.',
        'public': 'true', 'webhook_active': 'false', 'request_oauth_on_install': 'false',
        'setup_url': callback, 'setup_on_update': 'true',
        'repository_creation': 'write', 'contents': 'write',
    })
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Branchloom · Pilot setup</title><link rel="stylesheet" href="app/style.css"></head>
<body><main><section class="invite"><div>
<h2>Branchloom pilot setup</h2>
<p>Sign-in is off until the operator connects a GitHub App.</p>
<p>Use <strong>{callback}</strong> for the callback and setup URL. Enable redirect on update.</p>
<p><a href="https://github.com/settings/apps/new?{escape(params)}">Register the GitHub App</a>
 · <a href="https://github.com/maximbr/Branchloom/blob/main/hosted/COPILOT.md">Setup guide</a></p>
<p>In Render, set GITHUB_CLIENT_ID and GITHUB_APP_SLUG, then mount the secret file GITHUB_CLIENT_SECRET. Restart the service.</p>
</div></section></main></body></html>""".encode()


class Preview:
    def __init__(self, api):
        # Never construct a redirect URI from request headers.
        if api.site != WORKSPACE_ORIGIN and not re.fullmatch(r'https://[a-z0-9][a-z0-9-]*\.onrender\.com', api.site):
            raise ValueError('Expected a Render HTTPS origin.')
        self.api = api
        # build.mjs generates just the assets in app/assets.json and the entry page.
        self.assets = {'/' + file.relative_to(PUBLIC).as_posix(): file
                       for file in PUBLIC.rglob('*') if file.is_file() and not file.is_symlink()}
        template = self.assets.pop('/index.html').read_text(encoding='utf-8')
        if api.configured:
            self.index = (template.replace('data-guide="hosted"', 'data-guide="pilot"')
                          .replace('content="no-referrer"', 'content="strict-origin"')
                          .replace('data-copilot-api=""', f'data-copilot-api="{api.site}"')
                          .replace('data-github-client=""', f'data-github-client="{escape(api.client)}"')).encode()
        else:
            self.index = setup_page(api.site)

    def __call__(self, env, start_response):
        path = env['PATH_INFO']
        if env['REQUEST_METHOD'] not in ('GET', 'HEAD'):
            return self.api(env, start_response)
        policy = POLICY
        if path == '/welcome-status' and self.api.configured and self.api.site == WORKSPACE_ORIGIN:
            # A separate, noninteractive document is the only frame allowed on Welcome.
            # No workspace, callback processing, draft code or credentials in this response.
            policy = ("default-src 'none'; script-src 'self'; connect-src 'self'; base-uri 'none'; "
                      "form-action 'none'; frame-ancestors https://www.branchloom.org")
            content = (b'<!doctype html><html lang="en"><meta charset="utf-8"><title>Workspace status</title>'
                       b'<script src="/app/welcome-status.js"></script></html>')
            kind = 'text/html; charset=utf-8'
        elif path == '/live':
            # Render assigns the callback URL before an operator can configure OAuth.
            content, kind = b'{"live":true}', 'application/json'
        elif path in ('/', '/index.html'):
            content, kind = self.index, 'text/html; charset=utf-8'
        elif path in self.assets:
            content = self.assets[path].read_bytes()
            kind = mimetypes.guess_type(path)[0] or 'application/octet-stream'
        else:
            return self.api(env, start_response)
        headers = []
        revision = os.getenv('RENDER_GIT_COMMIT', '')
        if path == '/live' and re.fullmatch('[0-9a-f]{40}', revision):
            headers.append(('X-Branchloom-Revision', revision))
        start_response('200 OK', headers + [
            ('Content-Type', kind), ('Content-Length', str(len(content))),
            ('Cache-Control', 'no-store'), ('Referrer-Policy', 'strict-origin'),
            ('X-Content-Type-Options', 'nosniff'), ('Content-Security-Policy', policy),
        ])
        return [content] if env['REQUEST_METHOD'] == 'GET' else []
