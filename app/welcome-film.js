// Keep the original invitation usable until a visitor explicitly asks to play.
(() => {
  const watch = document.querySelector('#watch-film');
  const credit = document.querySelector('#film-credit');
  const film = document.querySelector('#welcome-film');
  const video = film.querySelector('video');
  const toggle = film.querySelector('#film-toggle');
  const back = film.querySelector('#film-back');
  const next = film.querySelector('#film-next');
  const close = film.querySelector('#film-close');
  const status = film.querySelector('#film-status');
  const still = film.querySelector('#film-still');
  const captions = film.querySelector('#film-captions');
  const cues = [...film.querySelectorAll('[data-at]')];
  let index = 0;
  let attempt = 0;
  let timeout;

  function show(i) {
    index = i;
    cues.forEach((cue, n) => { cue.hidden = n !== i; });
    if (still.hidden) return;
    still.style.backgroundImage = 'url("' + cues[i].dataset.src + '")';
    status.textContent = 'Slides · ' + (i + 1) + '/' + cues.length;
    back.disabled = i === 0;
    next.textContent = i === cues.length - 1 ? 'Finish' : 'Next';
  }

  function stop() {
    clearTimeout(timeout);
    attempt++;
    video.pause();
    video.removeAttribute('src');
    video.load();
  }

  function collapse(focus = true, completed = false) {
    if (film.hidden) return;
    film.hidden = true;
    stop();
    watch.hidden = false;
    credit.hidden = !completed;
    watch.textContent = completed ? 'Replay' : 'Watch the intro · 20s';
    if (focus) watch.focus({preventScroll: true});
  }

  function slides() {
    if (film.hidden || !still.hidden) return;
    const focus = film.contains(document.activeElement);
    video.hidden = toggle.hidden = true;
    still.hidden = back.hidden = next.hidden = false;
    stop();
    captions.setAttribute('aria-live', 'polite');
    show(index);
    if (focus) next.focus({preventScroll: true});
  }

  function waitForMedia() {
    clearTimeout(timeout);
    timeout = setTimeout(slides, 12000);
  }

  function play() {
    const current = attempt;
    waitForMedia();
    video.play().catch(() => {
      if (current === attempt) slides();
    });
  }

  watch.hidden = false;
  watch.onclick = () => {
    captions.setAttribute('aria-live', 'off');
    film.hidden = video.hidden = toggle.hidden = false;
    credit.hidden = watch.hidden = still.hidden = back.hidden = next.hidden = true;
    status.textContent = '';
    show(0);
    toggle.textContent = 'Pause';
    toggle.focus({preventScroll: true});
    video.src = 'app/welcome.mp4';
    play();
  };
  video.onwaiting = waitForMedia;
  video.onplaying = () => {
    clearTimeout(timeout);
    toggle.textContent = 'Pause';
  };
  video.onpause = () => {
    clearTimeout(timeout);
    toggle.textContent = 'Resume';
  };
  video.ontimeupdate = () => {
    if (!film.hidden && still.hidden) show(cues.findLastIndex(cue => Number(cue.dataset.at) <= video.currentTime));
  };
  video.onerror = slides;
  video.onended = () => collapse(film.contains(document.activeElement), true);
  toggle.onclick = () => {
    if (video.paused) play();
    else {
      attempt++;
      video.pause();
    }
  };
  close.onclick = () => collapse();
  back.onclick = () => show(index - 1);
  next.onclick = () => index === cues.length - 1 ? collapse(true, true) : show(index + 1);
  film.onkeydown = event => { if (event.key === 'Escape') collapse(); };
  document.querySelector('#request-feature').addEventListener('click', () => collapse(false));
  window.addEventListener('hashchange', () => collapse(false));
  window.addEventListener('pagehide', () => collapse(false));
})();
