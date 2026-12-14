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

function githubConnected() {
  return companion || !!pilotAccount;
}

function showAccount(message) {
  const user = pilotAccount?.login;
  document.body.classList.toggle('pilot-guest', !user);
  $('pilot-user').textContent = user ? '@' + user + ' · GitHub Copilot' : 'GitHub Copilot pilot';
  $('pilot-note').textContent = message || (user
    ? 'Each reply uses your Copilot allowance. You approve GitHub changes separately.'
    : 'Invited testers can use their own Copilot account for Seed and Branch. Your drafts stay on this device.');
  $('pilot-login').textContent = user ? 'Sign out' : 'Sign in with GitHub';
  $('pilot-login').classList.toggle('primary', !user);
  $('pilot-login').disabled = false;
  $('mine').hidden = !user;
}

function forgetAccount(message) {
  pilotAccount = null;
  sessionStorage.removeItem(sessionKey);
  showAccount(message);
}

async function pilotPost(path, body, signal) {
  const login = path === '/auth/login';
  if (!pilotEnabled || (!login && !pilotAccount))
    throw Error('Sign in with GitHub to continue.');
  const headers = { 'Content-Type': 'application/json' };
  if (!login) headers.Authorization = 'Bearer ' + pilotAccount.session;
  const response = await fetch(pilotConfig.copilotApi + path, {
    method: 'POST', headers, body: JSON.stringify(body), credentials: 'omit',
    cache: 'no-store', redirect: 'error', signal: signal || AbortSignal.timeout(120000),
  });
  if (response.status === 401 && !login) {
    forgetAccount('Sign in again to continue. Your draft is saved here.');
    throw Error('Sign in again at the top of the page.');
  }
  if (!response.headers.get('content-type')?.startsWith('application/json'))
    throw Error('The guide is unavailable. If you requested a write, check GitHub before retrying.');
  const result = await response.json();
  if (!response.ok) throw Error(result.error || 'GitHub could not complete this request.');
  return result;
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

async function beginLogin() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const state = uid();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  sessionStorage.setItem(pendingLogin, JSON.stringify({ state, verifier, route: location.hash, at: Date.now() }));
  const params = new URLSearchParams({
    client_id: pilotConfig.githubClient, redirect_uri: location.origin + '/', state,
    code_challenge: base64url(new Uint8Array(digest)), code_challenge_method: 'S256',
  });
  location.assign('https://github.com/login/oauth/authorize?' + params);
}

async function finishLogin(params) {
  // Remove the single-use code before any API calls, including a failed login.
  history.replaceState(null, '', '/');
  const saved = sessionStorage.getItem(pendingLogin);
  sessionStorage.removeItem(pendingLogin);
  const pending = saved && JSON.parse(saved);
  if (!pending || params.get('state') !== pending.state || Date.now() - pending.at > 600000)
    throw Error('Sign-in expired or started in another tab. Try again here.');
  history.replaceState(null, '', '/' + pending.route);
  if (params.has('error') || !params.get('code')) throw Error('GitHub sign-in was cancelled.');
  const account = await pilotPost('/auth/login', { code: params.get('code'), verifier: pending.verifier });
  // This is an expiring, opaque Branchloom session. GitHub credentials stay on the server.
  sessionStorage.setItem(sessionKey, JSON.stringify({ ...account, expires: Date.now() + account.ttl * 1000 }));
  pilotAccount = account;
}

async function resumeLogin() {
  const saved = JSON.parse(sessionStorage.getItem(sessionKey));
  if (!saved?.session || !(saved.expires > Date.now())) {
    sessionStorage.removeItem(sessionKey);
    return;
  }
  // The free host can restart before this tab's session expires.
  pilotAccount = { session: saved.session };
  try {
    const { login } = await pilotPost('/auth/session', {});
    pilotAccount.login = login;
  } catch (error) {
    pilotAccount = null;
    throw error;
  }
}

async function initPilot() {
  if (!pilotEnabled) return;
  $('pilot').hidden = false;
  $('pilot-login').disabled = true;
  $('pilot-login').onclick = async () => {
    $('pilot-login').disabled = true;
    if (pilotAccount) {
      commitEdit();
      resetGuide();
      try {
        await pilotPost('/auth/logout', {});
      } catch {
        // Clear this tab even if the service cannot be reached.
      }
      forgetAccount();
      location.reload();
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
    if (params.has('code') || params.has('error')) {
      $('pilot-note').textContent = 'Checking your GitHub invitation…';
      await finishLogin(params);
    } else {
      await resumeLogin();
    }
    showAccount();
  } catch (error) {
    showAccount(error.message || 'GitHub sign-in failed. Try again.');
  }
}
