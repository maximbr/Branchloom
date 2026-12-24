'use strict';

// Preserve the supplied file and draw the full, uncropped frame at both ends.
// Captions and the readable transcript share one timed source.
(() => {
  const film = $('film');
  const play = $('play-film');
  const still = $('last-frame');
  const stage = $('film-stage');
  const label = $('film-label');
  const original = label.textContent;
  if (window.VTTCue && film.addTextTrack) {
    const track = film.addTextTrack('captions', 'English', 'en');
    const lines = Array.from($('transcript').querySelectorAll('[data-start]'));
    lines.forEach((line, index) => {
      const end = lines[index + 1]?.dataset.start ?? 9.85;
      track.addCue(new VTTCue(+line.dataset.start, +end, line.textContent));
    });
    track.mode = 'showing';
  }

  function settle(complete) {
    const focused = document.activeElement === film;
    film.controls = false;
    still.hidden = !complete;
    stage.classList.toggle('finished', complete);
    label.textContent = complete ? 'Watch again' : original;
    play.hidden = false;
    if (focused) play.focus({ preventScroll: true });
  }
  settle(false);
  play.onclick = async () => {
    const focused = document.activeElement === play;
    play.hidden = true;
    still.hidden = true;
    stage.classList.remove('finished');
    film.controls = true;
    if (focused) film.focus({ preventScroll: true });
    try {
      film.currentTime = 0;
      await film.play();
    } catch (error) {
      // Keep the native controls available if the browser requires a second tap.
      if (error.name !== 'AbortError') $('film-error').hidden = false;
    }
  };
  film.onplaying = () => { $('film-error').hidden = true; };
  film.onended = () => settle(true);
  film.onerror = () => { $('film-error').hidden = false; };
  const pause = () => { if (!film.paused) film.pause(); };
  window.addEventListener('pagehide', pause);
  window.addEventListener('hashchange', pause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  // Direct guide links can be bookmarked. On-page links keep the caller's
  // scroll position, draft, selected example and focus on close.
  const sheets = new Map([['#welcome/github', $('github-help')], ['#welcome/local', $('local-help')]]);
  function open(sheet) {
    pause();
    for (const other of sheets.values()) if (other.open && other !== sheet) other.close();
    if (!sheet.open) sheet.showModal();
    sheet.scrollTop = 0;
  }
  for (const [hash, sheet] of sheets) {
    for (const link of document.querySelectorAll('a[href="' + hash + '"]')) {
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

(() => {
  const panel = document.getElementById('fit');
  const choices = panel.querySelectorAll('button[data-fit]');
  const output = panel.querySelector('[role=status]');
  const original = output.textContent;
  for (const item of choices) {
    item.setAttribute('aria-pressed', 'false');
    item.onclick = () => {
      for (const other of choices) other.setAttribute('aria-pressed', String(other === item));
      output.textContent = item.dataset.fit;
    };
  }
  document.getElementById('fit-close').onclick = () => {
    panel.open = false;
    output.textContent = original;
    for (const other of choices) other.setAttribute('aria-pressed', 'false');
    panel.querySelector('summary').focus();
  };
})();
