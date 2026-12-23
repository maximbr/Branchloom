'use strict';

// This document has two roles. Only the dedicated pilot frame can read pilot
// storage. The public page receives one boolean and cannot use it to sign in.
(() => {
  const home = 'https://www.branchloom.org';
  const pilot = 'https://pilot.branchloom.org';
  const path = '/welcome-status';

  async function activeSession() {
    try {
      const saved = JSON.parse(sessionStorage.getItem('branchloom:pilot'));
      if (!Number.isFinite(saved?.expires) || saved.expires <= Date.now() ||
          typeof saved.session !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(saved.session)) return false;
      const response = await fetch('/auth/session', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + saved.session },
        body: '{}', credentials: 'omit', cache: 'no-store', redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) return false;
      const account = await response.json();
      return Number.isSafeInteger(account?.userId) && account.userId > 0 &&
        ['github', 'copilot'].includes(account.provider) && account.ttl > 0 && saved.expires > Date.now();
    } catch {
      return false;
    }
  }

  if (location.origin === pilot && location.pathname === path && window.parent !== window) {
    activeSession().then(active => window.parent.postMessage(active, home));
    return;
  }
  if (location.origin !== home || window.top !== window || document.documentElement.dataset.guide !== 'browser') return;

  let cleanup;
  let pending = false;
  const link = document.getElementById('my-results');
  function check() {
    pending = false;
    if (requested || cleanup || document.hidden || document.getElementById('start').hidden) return;
    requested = true;
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.title = 'Workspace status';
    frame.referrerPolicy = 'no-referrer';
    frame.src = pilot + path;
    const timer = setTimeout(close, 60000);
    function close() {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
      frame.remove();
      cleanup = null;
    }
    function receive(event) {
      if (event.origin !== pilot || event.source !== frame.contentWindow || typeof event.data !== 'boolean') return;
      close();
      if (event.data) {
        link.textContent = 'Resume →';
        link.setAttribute('data-active', '');
      }
    }
    cleanup = close;
    window.addEventListener('message', receive);
    frame.onerror = close;
    document.body.append(frame);
  }

  let requested = false;
  function schedule() {
    if (requested || pending || document.hidden || !['', '#welcome', '#welcome/gallery'].includes(location.hash)) return;
    pending = true;
    if (window.requestIdleCallback) window.requestIdleCallback(check, { timeout: 1500 });
    else setTimeout(check, 200);
  }
  window.addEventListener('pageshow', schedule);
  window.addEventListener('hashchange', schedule);
  document.addEventListener('visibilitychange', schedule);
  window.addEventListener('pagehide', () => {
    cleanup?.();
    requested = false;
    link.textContent = 'My work';
    link.removeAttribute('data-active');
  });
})();
