'use strict';

(() => {
  // Direct guide links can be bookmarked. On-page links keep the caller's
  // scroll position, draft, selected example and focus on close.
  const sheets = new Map([['#welcome/github', $('github-help')], ['#welcome/local', $('local-help')],
    ['#welcome/request', $('request-help')]]);
  function open(sheet) {
    for (const other of sheets.values()) if (other.open && other !== sheet) other.close();
    if (sheet === $('request-help')) journeyUI.prepareRequest();
    if (!sheet.open) sheet.showModal();
    sheet.scrollTop = 0;
  }
  for (const [hash, sheet] of sheets) {
    const links = [...document.querySelectorAll('a[href="' + hash + '"]')];
    if (hash === '#welcome/request') links.push($('request-feature'));
    for (const link of links) {
      link.addEventListener('click', event => {
        if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        open(sheet);
      });
    }
    sheet.addEventListener('close', () => {
      if (location.hash === hash) history.replaceState(null, '', '#welcome');
    });
  }
  function readLink() {
    for (const [hash, sheet] of sheets) {
      if (location.hash === hash && !pilotEnabled) open(sheet);
      else if (sheet.open) sheet.close();
    }
  }
  window.addEventListener('hashchange', readLink);
  window.addEventListener('DOMContentLoaded', readLink);
  $('back-to-tuning').onclick = () => {
    if (location.hash === '#welcome') {
      window.scrollTo(0, 0);
      $('start-guide').focus({ preventScroll: true });
    }
  };
  $('copy-setup').onclick = () => copyText($('setup-prompt').textContent, $('copy-local'));
})();
