'use strict';

// Only the deployed site can opt in. A link, handoff or saved preference cannot
// choose a server, and the Worker build and local workspaces stay independent.
const pilotConfig = document.documentElement.dataset;
const previewPilot = pilotConfig.guide === 'pilot' &&
  /^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(location.origin) &&
  pilotConfig.copilotApi === location.origin;
const pilotEnabled = previewPilot || (location.origin === 'https://www.branchloom.org' &&
  pilotConfig.guide === 'browser' && !!pilotConfig.copilotApi);
const pendingLogin = 'branchloom:oauth';
const sessionKey = 'branchloom:pilot';
let pilotAccount;
let expiryTimer;
const pendingAccess = 'branchloom:access';
let accessResult;
let retryLogin = false;

function acceptSession(account, expires) {
  if (!account?.session || !account.login || !Number.isSafeInteger(account.userId) ||
      account.userId < 1 || account.provider !== 'copilot' || !Number.isFinite(expires) || expires <= Date.now())
    throw Error('Sign in with GitHub and check your Copilot access.');
  pilotAccount = { ...account, expires };
  clearTimeout(expiryTimer);
  expiryTimer = setTimeout(checkExpiry, expires - Date.now());
}

function checkExpiry() {
  if (pilotAccount && Date.now() >= pilotAccount.expires) forgetAccount('Session expired. Sign in again.');
}

function githubConnected() {
  return companion || (pilotEnabled && workspaceOpen());
}

function showAccount(message) {
  const user = pilotAccount?.login;
  $('pilot-user').textContent = user ? '@' + user + ' · GitHub Copilot' : 'GitHub Copilot';
  $('pilot-note').textContent = message || (user
    ? 'Each reply uses your Copilot allowance. You approve GitHub changes separately.'
    : '');
  $('pilot-login').textContent = user ? 'Sign out' : 'Sign in with GitHub';
  $('pilot-login').classList.toggle('primary', !user);
  $('pilot-login').hidden = false;
  $('pilot-login').disabled = false;
  $('mine').hidden = !user;
}

function forgetAccount(message) {
  const wasOpen = !!pilotAccount;
  clearTimeout(expiryTimer);
  pilotAccount = null;
  try { sessionStorage.removeItem(sessionKey); sessionStorage.removeItem(pendingAccess); } catch { /* Storage was disabled. */ }
  if (wasOpen) {
    // Immediately hide draft content, then discard the DOM and pending actions.
    document.body.hidden = true;
    try {
      commitEdit();
      resetGuide();
      if (message) sessionStorage.setItem('branchloom:login-message', message);
    } finally {
      history.replaceState(null, '', '/#home');
      location.reload();
    }
  } else showAccount(message);
}

async function pilotPost(path, body, signal, resumeToken) {
  const login = path === '/auth/login';
  checkExpiry();
  const token = path === '/auth/session' ? resumeToken : pilotAccount?.session;
  if (!pilotEnabled || (!login && !token))
    throw Error('Sign in with GitHub to continue.');
  const headers = { 'Content-Type': 'application/json' };
  if (!login) headers.Authorization = 'Bearer ' + token;
  const response = await fetch(pilotConfig.copilotApi + path, {
    method: 'POST', headers, body: JSON.stringify(body), credentials: 'omit',
    cache: 'no-store', redirect: 'error', keepalive: path === '/auth/logout',
    signal: signal || AbortSignal.timeout(120000),
  });
  if (response.status === 401 && !login && path !== '/auth/logout') {
    forgetAccount('Sign in again to continue. Your draft is saved here.');
    throw Error('Sign in again at the top of the page.');
  }
  if (!response.headers.get('content-type')?.startsWith('application/json'))
    throw Error('The guide is unavailable. If you requested a write, check GitHub before retrying.');
  const result = await response.json();
  if (!response.ok) {
    const error = Error(result.error || 'GitHub could not complete this request.');
    error.code = result.code;
    throw error;
  }
  return result;
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

async function beginLogin() {
  sessionStorage.removeItem(pendingAccess);
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const state = uid();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  sessionStorage.setItem(pendingLogin, JSON.stringify({ state, verifier, route: location.hash, at: Date.now() }));
  const params = new URLSearchParams({
    client_id: pilotConfig.githubClient, redirect_uri: location.origin + '/', state,
    code_challenge: base64url(new Uint8Array(digest)), code_challenge_method: 'S256',
  });
  if (retryLogin) params.set('prompt', 'select_account');
  location.assign('https://github.com/login/oauth/authorize?' + params);
}

async function finishLogin(params) {
  // Remove the single-use code before any API calls, including a failed login.
  history.replaceState(null, '', '/');
  const saved = sessionStorage.getItem(pendingLogin);
  sessionStorage.removeItem(pendingLogin);
  const pending = saved && JSON.parse(saved);
  if (!pending || params.getAll('state').length !== 1 || params.get('state') !== pending.state ||
      params.getAll('code').length > 1 || !Number.isFinite(pending.at) || Date.now() - pending.at > 600000)
    throw Error('Sign-in expired or started in another tab. Try again here.');
  history.replaceState(null, '', '/' + (pending.route?.startsWith('#') ? pending.route : '#home'));
  if (params.has('error') || !params.get('code')) throw Error('GitHub sign-in was cancelled.');
  const account = await pilotPost('/auth/login', { code: params.get('code'), verifier: pending.verifier });
  // This is an expiring, opaque Branchloom session. GitHub credentials stay on the server.
  const expires = Date.now() + account.ttl * 1000;
  acceptSession(account, expires);
  sessionStorage.setItem(sessionKey, JSON.stringify({ session: account.session, expires }));
}

async function resumeLogin() {
  const saved = JSON.parse(sessionStorage.getItem(sessionKey));
  if (!saved?.session || !(saved.expires > Date.now())) {
    sessionStorage.removeItem(sessionKey);
    return;
  }
  // The free host can restart before this tab's session expires.
  const account = await pilotPost('/auth/session', {}, null, saved.session);
  acceptSession({ ...account, session: saved.session }, Math.min(saved.expires, Date.now() + account.ttl * 1000));
}

// Only a local, tab-scoped intent survives the trip to GitHub. A redirect
// cannot supply a destination, a draft, a review ticket or an action to run.
async function beginAccess(intent) {
  commitEdit();
  if (temporary || (intent.draft && (!guideCanShare() || active.id !== intent.draft)))
    throw Error('Save your draft or download the handoff before leaving this page.');
  const account = pilotAccount;
  const route = location.hash;
  const grant = await pilotPost('/github/connect', {});
  if (account !== pilotAccount || route !== location.hash ||
      (intent.draft && (!$('modal').open || active?.id !== intent.draft || !guideCanShare())))
    throw Error('The workspace changed. Try again from the current project.');
  if (!/^[a-z0-9-]+$/.test(grant.app) || !/^[a-zA-Z0-9_-]{43}$/.test(grant.state) ||
      (grant.installation !== null && !(Number.isSafeInteger(grant.installation) && grant.installation > 0)))
    throw Error('Could not verify the GitHub App. Try again later.');
  const pending = { intent, state: grant.state, installation: grant.installation,
    userId: account.userId, at: Date.now() };
  try {
    sessionStorage.setItem(pendingAccess, JSON.stringify(pending));
  } catch {
    throw Error('Allow temporary tab storage to return from GitHub.');
  }
  location.assign(grant.installation
    ? 'https://github.com/settings/installations/' + grant.installation
    : 'https://github.com/apps/' + grant.app + '/installations/new?state=' + grant.state);
}

async function finishAccess(params) {
  history.replaceState(null, '', '/#home');
  const saved = sessionStorage.getItem(pendingAccess);
  sessionStorage.removeItem(pendingAccess);
  await resumeLogin();
  if (!pilotAccount) return 'Sign in with GitHub to continue. You can check repository access inside Branchloom.';
  try {
    const pending = saved && JSON.parse(saved);
    const expired = 'No matching request in this tab. Choose repositories again from Fork or your draft.';
    if (!pending || pending.userId !== pilotAccount.userId || !Number.isFinite(pending.at) ||
        Date.now() - pending.at > 600000 || params.has('error') || params.has('code') ||
        params.getAll('installation_id').length !== 1 || params.getAll('setup_action').length !== 1 ||
        params.getAll('state').length > 1) throw Error(expired);
    const id = params.get('installation_id');
    const updating = pending.installation !== null;
    if (!/^[1-9][0-9]*$/.test(id) || !Number.isSafeInteger(Number(id)) ||
        params.get('setup_action') !== (updating ? 'update' : 'install') ||
        (updating && String(pending.installation) !== id) ||
        ((!updating || params.has('state')) && params.get('state') !== pending.state))
      throw Error('GitHub did not confirm this request. Choose your personal account and try again.');
    const { draft, repo, address } = pending.intent;
    const target = validId(draft) ? '#work/' + draft : '#fork';
    history.replaceState(null, '', '/' + target);
    const result = await pilotPost('/github/return', { state: pending.state, installation: Number(id) });
    if (!result.connected) throw Error(expired);
    accessResult = { draft, repo, address };
  } catch (error) {
    accessResult = { error: error.message || 'Could not verify repository access. Try again.' };
  }
}

function resumeAccess() {
  if (!accessResult) return;
  const { error, draft, repo, address } = accessResult;
  accessResult = null;
  if (error) return notify(error);
  if (draft) {
    if (active?.id === draft && guideCanShare()) return reviewProject(active);
    return notify('GitHub connected. Open your saved draft and review it again before publishing.');
  }
  if (location.hash !== '#fork') return;
  if (typeof address === 'string') $('address').value = address;
  if (validRepo(repo)) return selectProject(repo, true);
  return findProjects(true);
}

async function initPilot() {
  if (!pilotEnabled) return;
  window.addEventListener('pageshow', event => {
    if (event.persisted && pilotAccount) {
      document.body.hidden = true;
      location.reload();
    } else checkExpiry();
  });
  document.addEventListener('visibilitychange', checkExpiry);
  $('pilot').hidden = false;
  $('pilot-login').hidden = true;
  $('pilot-login').disabled = true;
  $('pilot-login').onclick = async () => {
    $('pilot-login').disabled = true;
    if (pilotAccount) {
      // Capture the current handle, then close the UI even if the network is unavailable.
      pilotPost('/auth/logout', {}).catch(() => {});
      forgetAccount();
      return;
    }
    try {
      await beginLogin();
    } catch {
      showAccount('Allow temporary tab storage to sign in with GitHub.');
    }
  };
  try {
    if (new URL(pilotConfig.copilotApi).origin !== pilotConfig.copilotApi ||
        !pilotConfig.copilotApi.startsWith('https://') || !pilotConfig.githubClient)
      throw Error('The guide needs a configured GitHub App and HTTPS service.');
    const params = new URLSearchParams(location.search);
    if (params.has('installation_id') || params.has('setup_action')) {
      $('pilot-note').textContent = 'Checking repository access with GitHub…';
      const message = await finishAccess(params);
      showAccount(message);
      return;
    } else if (params.has('code') || params.has('error')) {
      retryLogin = true;
      $('pilot-note').textContent = 'Checking your GitHub account and Copilot access…';
      await finishLogin(params);
    } else {
      $('pilot-note').textContent = 'Checking for an existing session…';
      await resumeLogin();
    }
    showAccount(sessionStorage.getItem('branchloom:login-message'));
    sessionStorage.removeItem('branchloom:login-message');
  } catch (error) {
    clearTimeout(expiryTimer);
    pilotAccount = null;
    if (!location.hash || location.hash === '#about' || location.hash.startsWith('#learn')) history.replaceState(null, '', '/#home');
    showAccount(error.message || 'GitHub sign-in failed. Try again.');
  }
}
