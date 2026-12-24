const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync(require.resolve('../app/welcome-film.js'), 'utf8');

function player() {
  const document = { activeElement: null };
  const element = (hidden = false) => ({
    hidden, style: {}, dataset: {}, attributes: {},
    focus() { document.activeElement = this; },
    setAttribute(name, value) { this.attributes[name] = value; },
    removeAttribute(name) { delete this.attributes[name]; },
    addEventListener(name, callback) { this['on' + name] = callback; },
  });
  const watch = element(true), credit = element(true), request = element();
  const video = element(), toggle = element(), back = element(true), next = element(true);
  const close = element(), status = element(), still = element(true), captions = element();
  captions.attributes['aria-live'] = 'off';
  const cues = [element(), element(true)];
  cues.forEach((cue, i) => { cue.dataset = { at: String(i), src: i + '.webp' }; });
  const children = { video, '#film-toggle': toggle, '#film-back': back, '#film-next': next,
    '#film-close': close, '#film-status': status, '#film-still': still, '#film-captions': captions };
  const film = {
    hidden: true,
    querySelector: selector => children[selector],
    querySelectorAll: () => cues,
    contains: target => Object.values(children).includes(target) || cues.includes(target),
  };
  video.pause = () => {};
  video.load = () => {};
  video.play = () => Promise.resolve();
  document.querySelector = selector => ({ '#watch-film': watch, '#film-credit': credit, '#welcome-film': film,
    '#request-feature': request })[selector];
  const window = { addEventListener() {} };
  new Function('document', 'window', 'setTimeout', 'clearTimeout', source)(
    document, window, () => 1, () => {},
  );
  return { document, watch, credit, request, film, video, toggle, back, next, close, still, captions, cues };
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

test('explicit Escape still returns focus to replay', () => {
  const p = player();
  p.watch.onclick();
  p.film.onkeydown({ key: 'Escape' });
  assert.equal(p.document.activeElement, p.watch);
  assert.equal(p.film.hidden, true);
});

test('credit appears only after completion, beside Replay', () => {
  for (const slides of [false, true]) {
    const p = player();
    assert.equal(p.credit.hidden, true);
    p.watch.onclick();
    if (slides) p.video.onerror();
    p.close.onclick();
    assert.equal(p.credit.hidden, true);
    p.watch.onclick();
    if (slides) {
      p.video.onerror();
      p.next.onclick();
      assert.equal(p.credit.hidden, true);
      p.next.onclick();
    } else p.video.onended();
    assert.equal(p.credit.hidden, false);
    assert.equal(p.watch.textContent, 'Replay');
    p.watch.onclick();
    assert.equal(p.credit.hidden, true);
    p.film.onkeydown({ key: 'Escape' });
    assert.equal(p.credit.hidden, true);
  }
});
