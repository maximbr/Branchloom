// Only Welcome starts a silent preview. A deliberate play always starts at zero.
(() => {
  const bar = document.querySelector('#film-bar');
  const watch = document.querySelector('#watch-film');
  const film = document.querySelector('#welcome-film');
  const video = film.querySelector('video');
  const sound = film.querySelector('#film-sound');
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

  function collapse(focus = true) {
    if (film.hidden) return;
    film.hidden = true;
    stop();
    bar.hidden = false;
    if (focus) watch.focus({preventScroll: true});
  }

  function slides() {
    if (film.hidden || !still.hidden) return;
    const focus = film.contains(document.activeElement);
    video.hidden = sound.hidden = toggle.hidden = true;
    still.hidden = back.hidden = next.hidden = false;
    stop();
    captions.setAttribute('aria-live', 'polite');
    show(index);
    if (focus) next.focus({preventScroll: true});
  }

  function waitForMedia() {
    clearTimeout(timeout);
    timeout = setTimeout(slides, 12000);
    return timeout;
  }

  function play() {
    const current = ++attempt;
    const playTimeout = waitForMedia();
    video.play().then(() => {
      if (current === attempt && timeout === playTimeout) clearTimeout(timeout);
    }, error => {
      if (current !== attempt) return;
      // A device may disallow autoplay even for muted video. Offer a manual start.
      if (video.muted && error.name === 'NotAllowedError') collapse(false);
      else slides();
    });
  }

  function start(silent) {
    bar.hidden = still.hidden = back.hidden = next.hidden = true;
    film.hidden = video.hidden = false;
    sound.hidden = !silent;
    toggle.hidden = silent;
    toggle.textContent = 'Pause';
    status.textContent = '';
    captions.setAttribute('aria-live', 'off');
    show(0);
    video.loop = video.muted = silent;
    if (!video.hasAttribute('src')) video.src = 'app/welcome.mp4';
    else video.currentTime = 0;
    play();
    if (!silent) toggle.focus({preventScroll: true});
  }

  watch.onclick = sound.onclick = () => start(false);
  video.onwaiting = () => { if (!video.paused) waitForMedia(); };
  video.onplaying = () => {
    clearTimeout(timeout);
    toggle.textContent = 'Pause';
  };
  video.onpause = () => {
    if (!video.paused) return;
    clearTimeout(timeout);
    toggle.textContent = 'Resume';
  };
  video.ontimeupdate = () => {
    if (!film.hidden && still.hidden) show(cues.findLastIndex(cue => Number(cue.dataset.at) <= video.currentTime));
  };
  video.onerror = slides;
  video.onended = () => collapse(film.contains(document.activeElement));
  toggle.onclick = () => {
    if (video.paused) play();
    else {
      attempt++;
      video.pause();
    }
  };
  close.onclick = () => collapse();
  back.onclick = () => show(index - 1);
  next.onclick = () => index === cues.length - 1 ? collapse() : show(index + 1);
  film.onkeydown = event => { if (event.key === 'Escape') collapse(); };
  window.addEventListener('hashchange', () => collapse(false));
  window.addEventListener('pagehide', () => collapse(false));
  window.addEventListener('DOMContentLoaded', () => {
    const onWelcome = document.body.dataset.view === 'start' && (!window.location.hash || window.location.hash === '#welcome');
    if (onWelcome && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) start(true);
    else bar.hidden = false;
  });
})();
