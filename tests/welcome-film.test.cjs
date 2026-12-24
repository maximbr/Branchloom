const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync(require.resolve('../app/welcome-film.js'), 'utf8');

function player() {
  const document = { activeElement: null, body: { dataset: { view: 'start' } } };
  const timers = new Map();
  let nextTimer = 0;
  const element = (hidden = false) => ({
    hidden, style: {}, dataset: {}, attributes: {},
    focus() { document.activeElement = this; },
    setAttribute(name, value) { this.attributes[name] = value; },
    removeAttribute(name) { delete this.attributes[name]; },
    addEventListener(name, callback) { this['on' + name] = callback; },
  });
  const bar = element(true), watch = element(), sound = element(), request = element();
  const video = element(), toggle = element(), back = element(true), next = element(true);
  const close = element(), status = element(), still = element(true), captions = element();
  captions.attributes['aria-live'] = 'off';
  const cues = [element(), element(true)];
  cues.forEach((cue, i) => { cue.dataset = { at: String(i), src: i + '.webp' }; });
  const children = { video, '#film-sound': sound, '#film-toggle': toggle, '#film-back': back, '#film-next': next,
    '#film-close': close, '#film-status': status, '#film-still': still, '#film-captions': captions };
  const film = {
    hidden: true,
    querySelector: selector => children[selector],
    querySelectorAll: () => cues,
    contains: target => Object.values(children).includes(target) || cues.includes(target),
  };
  video.hasAttribute = name => !!video[name];
  video.pause = () => {};
  video.load = () => {};
  video.play = () => Promise.resolve();
  document.querySelector = selector => ({ '#watch-film': watch, '#film-bar': bar, '#welcome-film': film,
    '#start-guide': request })[selector];
  const window = {
    addEventListener(name, callback) { this[name] = callback; },
    location: { hash: '' },
    matchMedia: () => ({ matches: false }),
  };
  new Function('document', 'window', 'setTimeout', 'clearTimeout', source)(
    document, window, callback => { const id = ++nextTimer; timers.set(id, callback); return id; },
    id => timers.delete(id),
  );
  return { window, document, watch, bar, sound, request, film, video, toggle, back, next, close, still, captions, cues, timers };
}

test('fallback announces captions and replay disables announcements during video', () => {
  const p = player();
  p.watch.onclick();
  assert.equal(p.captions.attributes['aria-live'], 'off');
  p.video.onerror();
  assert.equal(p.captions.attributes['aria-live'], 'polite');
  assert.equal(p.document.activeElement, p.next);
  p.next.onclick();
  assert.equal(p.cues[1].hidden, false);
  p.back.onclick();
  assert.equal(p.cues[0].hidden, false);
  p.close.onclick();
  assert.equal(p.document.activeElement, p.watch);
  p.watch.onclick();
  assert.equal(p.captions.attributes['aria-live'], 'off');
});

test('asynchronous completion and fallback only move focus from within the film', () => {
  for (const inside of [false, true]) {
    const finished = player();
    finished.watch.onclick();
    if (!inside) finished.request.focus();
    finished.video.onended();
    assert.equal(finished.document.activeElement, inside ? finished.watch : finished.request);
    assert.equal(finished.film.hidden, true);

    const failed = player();
    failed.watch.onclick();
    if (!inside) failed.request.focus();
    failed.video.onerror();
    assert.equal(failed.document.activeElement, inside ? failed.next : failed.request);
    assert.equal(failed.still.hidden, false);
  }
});

test('explicit Escape returns focus to Play video', () => {
  const p = player();
  p.watch.onclick();
  p.film.onkeydown({ key: 'Escape' });
  assert.equal(p.document.activeElement, p.watch);
  assert.equal(p.film.hidden, true);
});

test('silent preview keeps focus, Sound starts over once and completion restores the bar', () => {
  const p = player();
  p.request.focus();
  p.window.DOMContentLoaded();
  assert.equal(p.document.activeElement, p.request);
  assert.ok(p.video.muted && p.video.loop && p.bar.hidden && !p.sound.hidden);
  p.video.currentTime = 12;
  p.sound.onclick();
  assert.equal(p.video.currentTime, 0);
  assert.equal(p.video.muted, false);
  assert.equal(p.video.loop, false);
  assert.equal(p.sound.hidden, true);
  p.video.onended();
  assert.equal(p.bar.hidden, false);
  assert.equal(p.film.hidden, true);
  p.watch.onclick();
  assert.equal(p.video.muted, false);
  p.close.onclick();
  assert.equal(p.bar.hidden, false);
});

test('a resolved Sound restart clears its fallback without another playing event', async () => {
  const p = player();
  p.window.DOMContentLoaded();
  await Promise.resolve();
  p.sound.onclick();
  assert.equal(p.timers.size, 1);
  await Promise.resolve();
  assert.equal(p.timers.size, 0);
  assert.equal(p.still.hidden, true);
});

test('old play resolutions do not cancel a newer attempt or buffering timeout', async () => {
  const p = player();
  let resolveFirst;
  p.video.play = () => new Promise(resolve => { resolveFirst = resolve; });
  p.window.DOMContentLoaded();
  let resolveSecond;
  p.video.play = () => new Promise(resolve => { resolveSecond = resolve; });
  p.sound.onclick();
  resolveFirst();
  await Promise.resolve();
  assert.equal(p.timers.size, 1);
  resolveSecond();
  await Promise.resolve();
  assert.equal(p.timers.size, 0);

  p.video.play = () => new Promise(resolve => { resolveFirst = resolve; });
  p.watch.onclick();
  p.video.paused = false;
  p.video.onwaiting();
  resolveFirst();
  await Promise.resolve();
  assert.equal(p.timers.size, 1);
  [...p.timers.values()][0]();
  assert.equal(p.still.hidden, false);
});

test('autoplay denial, reduced motion and non-Welcome routes offer manual playback', async () => {
  for (const mode of ['blocked', 'reduced', 'other']) {
    const p = player();
    if (mode === 'reduced') p.window.matchMedia = () => ({ matches: true });
    if (mode === 'other') p.document.body.dataset.view = 'workshop';
    p.video.play = () => Promise.reject({ name: 'NotAllowedError' });
    p.window.DOMContentLoaded();
    await Promise.resolve();
    assert.equal(p.bar.hidden, false);
    assert.equal(p.film.hidden, true);
    if (mode !== 'blocked') assert.equal(p.video.src, undefined);
  }
});
