'use strict';

// The surface owns only view state. The activity subscription in living.js
// supplies every project and disposes the view on navigation or refresh.
function livingTapestry(root, data, previous, review, isContribution) {
  const { events: ev, inputs, goals, history, total } = loomThreads.project(data);
  if (!ev.length) return;
  const anchors = new Map();
  for (const event of ev)
    for (const url of loomThreads.anchors(event)) anchors.set(url.toLowerCase(), event);
  let discovery = [], onThreadChange, lastThread;
  const all = [...ev, ...inputs],
    N = ev.length;
  const controller = new AbortController(),
    { signal } = controller;
  const listen = (target, event, fn, opts = {}) => target.addEventListener(event, fn, { ...opts, signal });
  const group = (name, ...items) => {
    const node = el('div', undefined, name);
    node.append(...items);
    return node;
  };
  const action = (label, run, cls) => {
    const b = button(label, run, cls);
    b.type = 'button';
    return b;
  };
  const option = (s, name, value) => {
    const o = el('option', name);
    o.value = value;
    s.append(o);
  };
  const select = (label) => {
    const s = el('select');
    s.setAttribute('aria-label', label);
    return s;
  };
  const sourceLink = (name, url) => {
    const a = link(name, url);
    a.rel = 'noopener noreferrer';
    a.target = '_blank';
    return a;
  };
  const date = (d) =>
    Number.isFinite(Date.parse(d))
      ? new Date(d).toLocaleDateString(undefined, {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          timeZone: 'UTC',
        })
      : 'Date unavailable';
  const keep = previous?.keep || new Map(),
    trail = [];
  const resolve = (id) => all.find((a) => a.id === id);
  const latest = ev.find((e) => e.lit && e.sha === data.commits[0]?.sha);
  const featured = goals.map((_, i) => ev.filter((e) => e.t === i && e.lit && e.item.number).at(-1));
  const revisionOf = (a) => a.sha || a.revision || a.item?.headSha || '';
  // Preserve opened comparisons only while both endpoints still match.
  const identity = (e) => JSON.stringify([e.id, revisionOf(e), e.item?.headSha, e.item?.baseSha]);
  for (const e of ev) {
    const prior = previous?.details.get(identity(e));
    if (prior) Object.assign(e, prior);
  }
  const kept = (a) => [...keep.values()].some((r) => r.id === a.id && r.anchor === identity(a));
  let selected = resolve(previous?.id) || latest || ev.at(-1),
    focus = goals.indexOf(previous?.goal);
  let part = selected.loaded && selected.id === previous?.id ? previous.part : null,
    pending = null,
    request = null,
    frame = 0,
    timer = 0,
    edgeKey = '';
  const short = (e) => (e.item.number ? '#' + e.item.number : e.sha.slice(0, 7));
  const role = (a) => (a.kind === 'idea' ? 'Idea' : a.kind === 'external' ? 'External source' : 'Cited work');
  const marker = (kind, label) => {
    const b = el('span', label, 'tw-mark ' + kind);
    return b;
  };
  const priority = select('Emphasize a thread'),
    picker = select('Find a change, idea or source');
  option(priority, 'All threads', -1);
  goals.forEach((name, i) => option(priority, name, i));
  priority.value = focus;
  for (const [name, choices] of [
    ['Ideas', inputs.filter((a) => a.kind === 'idea')],
    ['External and cited work', inputs.filter((a) => a.kind !== 'idea')],
    ...goals.map((g, i) => [g, ev.filter((e) => e.t === i).reverse()]),
  ]) {
    if (!choices.length) continue;
    const g = el('optgroup');
    g.label = name;
    for (const a of choices) option(g, a.label + (a.revision ? ' · ' + a.revision.slice(0, 7) : ''), a.id);
    picker.append(g);
  }
  const branch = action(
    data.primary + ' · ' + (data.commits[0]?.sha.slice(0, 7) || 'No history'),
    () => go(latest, true),
    'tw-head',
  );
  branch.disabled = !latest;
  branch.setAttribute('aria-label', 'Show latest on ' + data.primary);
  const minus = action('−', () => zoom(0.48)),
    plus = action('+', () => zoom(2.1)),
    fitView = action('Fit', () => {
      remember();
      move(0.5, 0.5, 1);
    });
  minus.setAttribute('aria-label', 'Zoom out');
  plus.setAttribute('aria-label', 'Zoom in');
  const W = el('canvas'),
    M = el('canvas'),
    c = W.getContext('2d'),
    m = M.getContext('2d');
  for (const [canvas, label] of [
    [W, 'Activity by thread, in event order. The picker lists all stitches and sources.'],
    [M, 'Project overview. Drag to move through history.'],
  ]) {
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label);
  }
  const edges = group('tw-edges'),
    labels = group('tw-lanes');
  // Keep a tapped stitch actionable even if the detailed panel is below the fold.
  const peek = action(
    '',
    () => {
      peek.hidden = true;
      if (selected.kind === 'p' && !selected.idea && !selected.loaded) inspect(selected);
      else root.querySelector('.tw-panel').scrollIntoView({ block: 'nearest' });
    },
    'tw-peek',
  );
  peek.hidden = true;
  const plane = group('tw-plane', W, edges, labels, peek);
  plane.style.setProperty('--lanes', goals.length);
  const lanes = goals.map((g, i) => {
    const node = action(g, () => emphasize(focus === i ? -1 : i));
    labels.append(node);
    return node;
  });
  const stage = group('tw-selection'),
    meta = el('div', undefined, 'tw-meta');
  meta.setAttribute('aria-live', 'polite');
  const key = group(
    'tw-key',
    marker('lit', 'On ' + data.primary),
    marker('open', 'Open PR'),
    marker('side', 'Other'),
    marker('idea', 'Idea'),
    marker('external', 'Source'),
  );
  const coverage = el('small', ev.length + ' of ' + total + ' records · Event order', 'tw-coverage');
  key.prepend(coverage);
  const suggestion = el('span', '', 'tw-suggestion');
  suggestion.hidden = true;
  key.append(suggestion);
  const back = action('← Back', backward, 'tw-link');
  root.hidden = false;
  root.append(
    group('tw-bar', branch, priority, group('tw-zoom', minus, fitView, plus)),
    plane,
    group('tw-map', M),
    key,
    group('tw-panel', group('tw-info', meta, back), picker, stage),
  );
  const pi = Math.PI,
    sin = Math.sin,
    cos = Math.cos,
    clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)),
    mix = (a, b, t) => a + (b - a) * t,
    ramp = (x, a, b) => clamp((x - a) / (b - a));
  const bg = '#faf8f0',
    fg = '#183d3e',
    quiet = '#465e59',
    gold = '#a75a19',
    blue = '#325f8d',
    dust = '#8b7151';
  const shine = { rim: '#075954', base: '#008973', high: '#45ebbb', core: '#faffef', glow: '#17d990' };
  const cloth = ['#2d4948', '#8d9284', '#b3b5a6', '#d3d4c7', '#fffdf3'];
  let w,
    h,
    L,
    T,
    H,
    P,
    small,
    pins = [];
  let z = 1,
    cx = 0.5,
    cy = 0.5,
    vy = 1;
  const maxZoom = Math.max(24, 32 * N);
  const heightZoom = (k) => Math.max(1, Math.pow(k / Math.max(1, 0.13 * N), 0.78));
  const px = (x) => L + P * (0.5 + (x - cx) * z),
    py = (y) => T + H * (0.5 + (y - cy) * vy);
  const ux = (x) => cx + ((x - L) / P - 0.5) / z,
    uy = (y) => cy + ((y - T) / H - 0.5) / vy;
  const yc = (t, u) =>
    (t + 0.5 + 0.115 * sin(12 * u + t * 2.65) + 0.055 * cos(21 * u + t * 1.4)) / goals.length;
  const half = () => Math.min(20, (H / goals.length) * 0.23) * vy;
  const center = (e) => yc(e.t, e.x);
  function cam(x, y, q) {
    z = clamp(q, 1, maxZoom);
    vy = heightZoom(z);
    cx = clamp(x, 0.5 / z, 1 - 0.5 / z);
    cy = clamp(y, 0.5 / vy, 1 - 0.5 / vy);
  }
  const at = (e) => (e.kind === 'p' ? [e] : e.items.map((i) => ev[i]));
  const relates = (e) => at(selected).includes(e);
  const relevant = (e) =>
    Math.abs(e.x - cx) < 0.52 / z + 0.5 / N && Math.abs(center(e) - cy) < 0.56 / vy + 0.13;
  function stroke(context, ps, color, thick = 1, alpha = 1, dash) {
    if (!ps.length || alpha <= 0) return;
    context.save();
    context.beginPath();
    context.lineWidth = thick;
    context.strokeStyle = color;
    context.globalAlpha *= alpha;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    if (dash) context.setLineDash(dash);
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (!i) context.moveTo(p[0], p[1]);
      else context.lineTo(p[0], p[1]);
    }
    context.stroke();
    context.restore();
  }
  function shape(ps, color, opacity) {
    c.save();
    c.globalAlpha *= opacity;
    c.fillStyle = color;
    c.beginPath();
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (!i) c.moveTo(p[0], p[1]);
      else c.lineTo(p[0], p[1]);
    }
    c.closePath();
    c.fill();
    c.restore();
  }
  function dot(x, y, r, color, alpha = 1, ctx = c) {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, pi * 2);
    ctx.fill();
    ctx.restore();
  }
  function mark(x, y, kind, col, sz) {
    c.save();
    c.translate(x, y);
    if (kind === 'i') c.rotate(pi / 4);
    c.fillStyle = bg;
    c.fillRect(-sz - 1, -sz - 1, 2 * sz + 2, 2 * sz + 2);
    c.fillStyle = col;
    c.fillRect(-sz, -sz, 2 * sz, 2 * sz);
    c.restore();
  }
  function rounded(x, y, b, h, rad, col, line, alpha = 1) {
    c.save();
    c.globalAlpha *= alpha;
    c.beginPath();
    c.roundRect(x, y, b, h, rad);
    if (col) {
      c.fillStyle = col;
      c.fill();
    }
    if (line) {
      c.lineWidth = 0.9;
      c.strokeStyle = line;
      c.stroke();
    }
    c.restore();
  }
  function textAt(txt, x, y, color, size = 12, align = 'center', weight = 500, face = 'system-ui', ctx = c) {
    ctx.save();
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.font = weight + ' ' + size + 'px ' + face;
    ctx.fillText(txt, x, y);
    ctx.restore();
  }
  function niceWidth(s, size = 12, weight = 550, face = 'system-ui') {
    c.font = weight + ' ' + size + 'px ' + face;
    return c.measureText(s).width;
  }
  function fit(s, width, size = 12, weight = 550, face = 'system-ui') {
    if (niceWidth(s, size, weight, face) <= width) return s;
    let a = 0,
      b = s.length;
    while (a < b) {
      let m = Math.ceil((a + b) / 2);
      if (c.measureText(s.slice(0, m) + '…').width < width) a = m;
      else b = m - 1;
    }
    return s.slice(0, a) + '…';
  }
  let tile = null;
  function linen() {
    let p = document.createElement('canvas');
    p.width = p.height = 260;
    let t = p.getContext('2d');
    let sd = 6234;
    const rand = () => {
      sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0;
      return sd / 4294967296;
    };
    t.fillStyle = bg;
    t.fillRect(0, 0, 260, 260);
    for (let j = 0; j < 65; j++) {
      let a = rand() * 0.05;
      stroke(
        t,
        [
          [j * 4, 0],
          [j * 4 + 0.4, 130],
          [j * 4, 260],
        ],
        dust,
        0.8,
        0.035 + a,
      );
      stroke(
        t,
        [
          [0, j * 4],
          [140, j * 4 + 0.35],
          [260, j * 4],
        ],
        dust,
        0.65,
        0.023 + a,
      );
      for (let i = 0; i < 65; i++) {
        const x = i * 4,
          y = j * 4,
          k = (i + j) % 2;
        t.fillStyle = rand() > 0.45 ? '#ffffff' : dust;
        t.globalAlpha = rand() * 0.12 + 0.025;
        t.fillRect(x + (k ? 1 : 0), y + (k ? 0 : 1), k ? 1 : 3.1, k ? 3.1 : 1);
      }
      t.globalAlpha = 1;
    }
    tile = c.createPattern(p, 'repeat');
  }
  function bgpaint() {
    if (!tile) linen();
    c.fillStyle = tile;
    c.fillRect(0, 0, w, h);
    const a = c.createLinearGradient(0, 0, 0, h);
    a.addColorStop(0, bg);
    a.addColorStop(0.18, bg + '22');
    a.addColorStop(0.82, bg + '22');
    a.addColorStop(1, bg);
    c.fillStyle = a;
    c.fillRect(0, 0, w, h);
  }
  function drawCloth(t, fast) {
    const pal = cloth,
      alpha = (focus < 0 ? 0.24 : focus === t ? 0.44 : 0.12) * mix(1, 0.56, ramp(z, 4, 12));
    const level = ramp(z, 1.5, 7),
      atten = 1 - ramp(z, 6, 25) * 0.54;
    let cols = [],
      count = Math.ceil(w / (fast ? 6 : 2.6)),
      bandH = H * vy;
    for (let i = 0; i <= count; i++) {
      const x = (i * w) / count,
        u = ux(x),
        mid = py(yc(t, u)),
        rad = half(),
        phase = u * 27 + t;
      cols.push({ x, u, y: mid, a: rad, ph: phase });
    }
    if (cols.every((g) => g.y - g.a - 16 > T + H) || cols.every((g) => g.y + g.a + 16 < T)) return;
    const at = (v, s = 0) =>
      cols.map((o) => [
        o.x,
        o.y + o.a * (v + s * sin(o.ph * 1.9 + v * 5) + 0.015 * Math.sin(o.ph * 3 + v * 11)),
      ]);
    function fil(v, a, col, op) {
      shape([...at(v, 0.03), ...at(a, 0.035).reverse()], col, op);
    }
    c.save();
    c.globalAlpha = alpha;
    fil(-1.16, 1.13, pal[2], 0.08);
    fil(-1.02, 1.035, pal[1], 0.14);
    fil(-0.97, 0.98, pal[1], 0.2 * atten);

    const broad = fast ? 6 : 12;
    for (let j = 0; j < broad; j++) {
      let v = (j / broad) * 2 - 1;
      fil(v + 0.008, v + 1.99 / broad, pal[[2, 3, 1, 2, 1, 0][j % 6]], (0.26 + 0.07 * sin(j + t)) * atten);
    }
    let strands = fast ? 14 : clamp(Math.floor(bandH * 0.15), 32, 230);
    const density = (bandH * 0.145) / strands;
    for (let j = 0; j < strands; j++) {
      let atY = ((j + 0.5) / strands) * 2 - 1;
      const s = at(atY, (0.04 + 0.027 * cos(j * 0.62)) * (1 - level * 0.68));
      let color = pal[[2, 1, 0, 3, 2, 3, 1, 4][(j + t) % 8]];
      if (!fast && s.every((p) => p[1] < T - 5 || p[1] > T + H + 5) && z > 8) continue;
      stroke(c, s, color, fast ? 1.4 : clamp(density * 0.79, 0.53, 3), (0.37 + 0.2 * cos(j * 7.4)) * atten);
    }
    if (!fast) {
      const step = clamp(3.1 * Math.pow(z, 0.27), 2.7, 12),
        loops = Math.floor((ux(-2) * P * z) / step);
      c.save();
      for (let j = loops; j < loops + (w + 10) / step; j++) {
        const u = (j * step) / (P * z),
          x = px(u),
          y = py(yc(t, u)),
          a = half();
        const dy = (py(yc(t, u + 0.00004)) - y) / (0.00004 * P * z);
        const inv = 1 / Math.sqrt(1 + dy * dy),
          run = Math.min(1.2, Math.max(-1.2, dy)) * inv;
        const v1 = -a * 0.99,
          v2 = a * 0.99;
        const k = step * 0.86;
        c.lineWidth = Math.min(2.6, step * 0.52);
        c.setLineDash([k * 1.15, k * 0.85]);
        c.lineDashOffset = (-j % 4) * k;
        c.globalAlpha = alpha * 0.34 * atten;
        c.strokeStyle = pal[4];
        c.beginPath();
        c.moveTo(x - run * v1, y + v1);
        c.lineTo(x - run * v2, y + v2);
        c.stroke();
        c.lineDashOffset += k;
        c.strokeStyle = pal[0];
        c.globalAlpha = alpha * 0.28 * atten;
        c.beginPath();
        c.moveTo(x - run * v1 + 0.22, y + v1 + 0.7);
        c.lineTo(x - run * v2 + 0.22, y + v2 + 0.7);
        c.stroke();
      }
      c.restore();
    }
    for (let k of [-1, 1]) {
      stroke(c, at(k, 0.03), pal[0], 0.85, 0.36);
      stroke(c, at(k * 1.04, 0.04), pal[2], 1.05, 0.49);
      stroke(c, at(k * 0.88, 0.035), pal[4], 1.16, 0.87, [2.8, 3.1]);
      for (let j = 0; j < 3; j++) {
        let a = cols.map((o) => [
          o.x,
          o.y + k * o.a * (1.07 + 0.17 * sin(o.ph * 1.4 + j * 0.95 + t) + 0.06 * sin(o.ph * 3.7 + j)),
        ]);
        stroke(c, a, pal[j + 1], 0.72, 0.58);
      }
    }
    for (let j = 0; j < 3; j++) {
      const pts = cols.map((o) => [o.x, o.y + o.a * (0.4 * sin(o.ph + j * 2.09) + 0.2 * sin(o.ph * 1.6 + j))]);
      stroke(c, pts, pal[0], 1.8, 0.28 * (1 - level));
      stroke(c, pts, pal[3 + (j % 2)], 1.32, 0.61 * (1 - level));
    }
    stroke(c, at(0, 0.005), pal[0], 1.4, 0.77);
    stroke(c, at(0, 0.005), pal[4], 0.9, 0.8, [3.1, 5.1]);
    c.restore();
  }
  function halo(x, y, rad, alpha = 1) {
    const g = c.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, shine.glow);
    g.addColorStop(0.34, shine.glow + 'a6');
    g.addColorStop(1, shine.glow + '00');
    c.save();
    c.globalAlpha *= alpha;
    c.fillStyle = g;
    c.fillRect(x - rad, y - rad, 2 * rad, 2 * rad);
    c.restore();
  }
  function litThread(ctx, pts, th, alpha = 1, fast = false) {
    if (!fast) stroke(ctx, pts, shine.glow, th * 2.7, 0.095 * alpha);
    stroke(ctx, pts, shine.glow, th * 1.64, 0.21 * alpha);
    stroke(ctx, pts, shine.rim, th, alpha);
    stroke(ctx, pts, shine.base, th * 0.77, alpha);
    stroke(ctx, pts, shine.high, th * 0.48, alpha);
    stroke(ctx, pts, shine.core, th * 0.21, 0.95 * alpha);
  }
  function ring(x, y, e, rad, bright) {
    if (e.lit) {
      halo(x, y, rad * 2.95 + 7, 0.57);
      if (bright) {
        dot(x, y, rad + (rad < 4 ? 1.8 : 2.7), fg);
        dot(x, y, rad + 1.4, bg);
      }
      dot(x, y, rad + 0.55, shine.rim);
      dot(x, y, rad - 0.34, shine.base);
      dot(x, y, rad * 0.7, shine.high);
      dot(x, y, rad * 0.44, shine.core);
      dot(x - rad * 0.19, y - rad * 0.21, rad * 0.28, shine.core);
      return;
    }
    const col = e.open ? gold : quiet;
    if (bright) {
      dot(x, y, rad + 3, fg);
      dot(x, y, rad + 1.65, bg);
    }
    dot(x, y, rad + 0.8, bg);
    c.save();
    c.strokeStyle = col;
    c.lineWidth = e.open ? 2 : 1.5;
    if (e.open) c.setLineDash([3.6, 2.2]);
    c.beginPath();
    c.arc(x, y, rad, 0, pi * 2);
    c.stroke();
    c.restore();
  }
  // Edge labels share the same event coordinates as the fabric. Route only
  // explicit citations. Nearby words can suggest a lane but never a connection.
  function weave(visible) {
    const ranks = new Map();
    for (const e of visible)
      for (const a of e.links) {
        const score =
          Number(a === selected) * 1000 +
          Number(kept(a)) * 500 +
          Number(relates(e)) * 100 +
          Number(focus === e.t) * 40 +
          Number(a.kind !== 'reference') * 15 +
          a.items.length * 5 +
          Number(a.kind === 'external' && !a.revision) * 8 +
          Number(!validSha(a.revision) || a.name !== a.revision.slice(0, 8)) * 4;
        if (!ranks.has(a) || ranks.get(a).score < score) ranks.set(a, { a, score, e });
      }
    const used = [];
    // Several revisions of the same component stay in the picker. Give
    // unrelated sources a fair share of the space along the edge.
    for (const { a, e } of [...ranks.values()].sort((a, b) => b.score - a.score).slice(0, 80)) {
      const top = a.kind === 'idea',
        sign = top ? 1 : -1;
      if (used.some((o) => o.a.name === a.name && o.top === top)) continue;
      const name = fit(a.name, small ? 83 : 116, 12, 600),
        width = niceWidth(name, 12, 600) + 32;
      let x;
      const origin = clamp(px(e.x), width / 2 + 5, w - width / 2 - 5);
      for (let i = 0; i <= w; i += 5) {
        let test = origin + (i % 10 ? -1 : 1) * i;
        if (test < width / 2 + 4 || test > w - width / 2 - 4) continue;
        if (!used.some((o) => o.top === top && Math.abs(o.x - test) < (width + o.width) / 2 + 6)) {
          x = test;
          break;
        }
      }
      if (x === undefined) continue;
      used.push({ a, x, top, width, name });
      for (const n of a.items) {
        const r = ev[n];
        if (!visible.includes(r)) continue;
        const highlight = a === selected || kept(a);
        const y = top ? T - 10 : h - T + 10,
          qx = clamp(px(r.x), 4, w - 4),
          qy = clamp(py(center(r)), T, h - T);
        c.save();
        c.globalAlpha = highlight ? 0.94 : selected === r || focus === r.t ? 0.58 : 0.23;
        c.beginPath();
        c.moveTo(x, y);
        const bend = Math.abs(qy - y) * 0.42;
        c.bezierCurveTo(x + 4, y + sign * bend, qx - 5, qy - sign * bend, qx, qy);
        c.strokeStyle = top ? gold : blue;
        c.lineWidth = highlight ? 3 : selected === r ? 1.9 : 1.25;
        c.stroke();
        if (highlight) {
          c.setLineDash([3, 2]);
          c.lineWidth = 1.1;
          c.strokeStyle = top ? '#ffd995' : '#bbe5fe';
          c.stroke();
        }
        c.restore();
      }
    }
    const id = JSON.stringify(used.map((o) => [o.a.id, o.name]));
    if (id !== edgeKey) {
      edges.replaceChildren();
      for (const o of used) {
        const b = action(o.name, () => go(o.a), o.top ? 'tw-idea' : 'tw-source');
        b.setAttribute('aria-label', role(o.a) + ' · ' + o.a.name);
        edges.append(b);
      }
      edgeKey = id;
    }
    used.forEach(({ a, x, top, width }, i) => {
      const b = edges.children[i];
      b.style.left = x + 'px';
      b.style.top = (top ? T * 0.45 : h - T * 0.45) + 'px';
      b.style.maxWidth = width + 'px';
      b.setAttribute('aria-pressed', String(a === selected || kept(a)));
    });
  }
  function coordinates(e, kind, j) {
    const list = kind === 'commit' ? e.cs : e.fs;
    const rows = kind === 'commit' ? 1 : Math.min(3, list.length);
    const cols = Math.ceil(list.length / rows);
    const u = e.x + (((Math.floor(j / rows) + 0.5) / cols - 0.5) * 0.86) / N;
    return {
      x: u,
      y: yc(e.t, u) + (kind === 'commit' ? -0.047 : 0.029 + (j % rows) * 0.026),
      slot: 0.86 / N / cols,
    };
  }
  function drawDetails(e) {
    for (const kind of ['commit', 'file']) {
      const files = kind === 'file',
        list = files ? e.fs : e.cs;
      if (!list.length) continue;
      for (let row = 0; row < (files ? Math.min(3, list.length) : 1); row++) {
        const pts = Array.from({ length: 42 }, (_, i) => {
          const u = e.x + ((i / 41 - 0.5) * 0.94) / N;
          return [
            px(u),
            py(yc(e.t, u) + (files ? 0.029 + row * 0.026 : -0.047) * Math.min(1, i / 2, (41 - i) / 2)),
          ];
        });
        if (e.lit && (files || list.every((v) => history.has(v.sha)))) litThread(c, pts, 3, 0.75);
        else stroke(c, pts, quiet, 1.6, 0.72, [3, 4]);
      }
      list.forEach((v, j) => {
        const p = coordinates(e, kind, j),
          x = px(p.x),
          y = py(p.y);
        if (x < 4 || x > w - 4 || y < T + 5 || y > h - T - 5) return;
        const lit = files ? e.lit : history.has(v.sha);
        const width = Math.min(320, p.slot * P * z * 0.92, w - 12);
        const on = e === selected && part?.j === j && part.kind === kind;
        const content = files
          ? [
              v.status + '  +' + v.added + '  −' + v.removed,
              ...v.patch
                .split('\n')
                .filter((s) => /^[+-]/.test(s))
                .slice(0, 3),
            ]
          : [v.title, v.by];
        const count = width > 145 ? clamp(Math.floor((H * vy * 0.024 - 22) / 15), 0, content.length) : 0;
        const ht = 22 + count * 15;
        if (
          width >= 60 &&
          y > T + ht / 2 &&
          y < h - T - ht / 2 &&
          x > width / 2 &&
          x < w - width / 2 &&
          H * vy * 0.024 >= 23
        ) {
          const left = x - width / 2,
            up = y - ht / 2;
          rounded(left, up, width, ht, 5, bg, on ? fg : '#a4ab9f');
          if (lit)
            litThread(
              c,
              [
                [left + 4, up + 1],
                [left + width - 4, up + 1],
              ],
              2.6,
            );
          textAt(
            fit(files ? v.name.split('/').pop() : v.sha.slice(0, 7), width - 12, 11.5, 610),
            left + 6,
            up + 12,
            fg,
            11.5,
            'left',
            610,
          );
          for (let k = 0; k < count; k++)
            textAt(fit(content[k], width - 12, 11), left + 6, up + 27 + k * 15, quiet, 11, 'left');
          pins.push({ x, y, a: e, kind, j, dx: width / 2, dy: ht / 2 });
        } else {
          const r = clamp(width * 0.34, 1.5, 5);
          if (files) rounded(x - r, y - r, r * 2, r * 2, 1, lit ? shine.high : bg, lit ? shine.rim : quiet);
          else ring(x, y, { lit }, r, on);
          pins.push({ x, y, a: e, kind, j, dx: 10, dy: 10 });
        }
      });
    }
  }
  // Suggested relationships are drawn in their own layer. They do not
  // alter the event list, layout, source graph, selection or merge status.
  function suggestedPath() {
    if (!discovery.length) return;
    const violet = '#765384';
    const points = discovery.map(e => [px(e.x), py(center(e))]);
    c.save();
    c.strokeStyle = violet;
    c.lineWidth = 2.3;
    c.setLineDash([4, 4]);
    c.beginPath();
    for (const [i, [x, y]] of points.entries()) {
      if (!i) c.moveTo(x, y);
      else {
        const [a, b] = points[i - 1], mid = (a + x) / 2;
        c.bezierCurveTo(mid, b - 28, mid, y - 28, x, y);
      }
    }
    c.stroke();
    c.setLineDash([]);
    for (const [x, y] of points) {
      c.beginPath();
      c.arc(x, y, small ? 8 : 11, 0, 2 * pi);
      c.stroke();
    }
    c.restore();
  }

  function stitches(visible, fast) {
    suggestedPath();
    const boxes = [],
      ordered = visible
        .slice()
        .sort(
          (a, b) =>
            Number(relates(b)) - Number(relates(a)) ||
            Number(b.open) - Number(a.open) ||
            Number(b === latest) - Number(a === latest),
        );
    const depth = z / N,
      pitch = P * depth;
    for (const e of visible) {
      const x = px(e.x),
        y = py(center(e)),
        active = relates(e) || kept(e) || discovery.includes(e);
      c.save();
      c.globalAlpha = focus < 0 || focus === e.t || active ? 1 : 0.42;
      const size = clamp(pitch * 0.29, 2.1, active ? 7 : 5.2);
      if (e.lit) {
        // The listing lacks file counts. Until inspected, draw just the
        // luminous knot. Only a complete file count can lengthen its thread.
        const length = e.loaded && !e.partial ? 0.23 + (0.68 * Math.log1p(e.fs.length)) / Math.log(101) : 0;
        if (length) {
          const path = Array.from({ length: 32 }, (_, i) => {
            const u = e.x + ((i / 31 - 0.5) * length) / N;
            return [px(u), py(yc(e.t, u))];
          });
          litThread(c, path, 4.8, 1, fast);
        }
      }
      if (depth > 0.28 && e.loaded && z > 1.1) drawDetails(e);
      if (x >= 0 && x < w && y >= T && y <= h - T) {
        if (e.idea) mark(x, y, 'i', gold, size);
        else ring(x, y, e, size, active && pitch > 12);
        pins.push({ a: e, x, y, dx: 14, dy: 15 });
      }
      c.restore();
    }
    for (const e of ordered) {
      const active = relates(e) || kept(e) || discovery.includes(e);
      if (
        !(
          active ||
          (!small && featured.includes(e)) ||
          e.open ||
          e === latest ||
          focus === e.t ||
          pitch > 64 ||
          (!small && e.item.number && e.n % 4 === 0)
        )
      )
        continue;
      if (focus >= 0 && e.t !== focus && !active) continue;
      const x = px(e.x),
        y = py(center(e)),
        s = small ? 11 : 12;
      if (x < 0 || x > w) continue;
      const value = fit(
        pitch > 55 || (!small && (active || featured.includes(e))) ? e.label : short(e),
        pitch > 160 ? Math.min(252, w - 30) : small ? 77 : 139,
        s,
        600,
      );
      const width = niceWidth(value, s, 600) + 13,
        left = clamp(x - width / 2, depth < 0.15 || z <= 1.1 ? L + 3 : 4, w - width - 4);
      if (Math.abs(left + width / 2 - x) > width * 0.63) continue;
      for (const dir of depth > 0.28 && z > 1.1 && e.loaded ? [0] : e.n % 2 ? [-1, 1] : [1, -1]) {
        const ty = y + dir * (small ? 20 : 23);
        if (
          ty < T + 12 ||
          ty > h - T - 12 ||
          boxes.some((b) => b.r > left - 4 && b.l < left + width + 4 && Math.abs(b.y - ty) < 24)
        )
          continue;
        if (dir && pins.some((p) => Math.abs(p.y - ty) < 17 && p.x > left - 5 && p.x < left + width + 5))
          continue;
        boxes.push({ l: left, r: left + width, y: ty });
        rounded(left, ty - 10, width, 21, 6, active ? fg : bg, active ? bg : e.open ? gold : '#b1b9a9');
        textAt(value, left + width / 2, ty + 0.7, active ? '#fffdf5' : fg, s, 'center', 600);
        pins.push({ a: e, x: left + width / 2, y: ty, dx: width / 2 + 2, dy: 11 });
        break;
      }
    }
  }
  function overview() {
    const ww = M.clientWidth - 18;
    m.clearRect(0, 0, M.clientWidth, M.clientHeight);
    goals.forEach((g, i) =>
      stroke(
        m,
        Array.from({ length: 120 }, (_, j) => [9 + (ww * j) / 119, 2 + yc(i, j / 119) * 32]),
        quiet,
        2,
        0.23,
      ),
    );
    let last = -120;
    for (const e of ev) {
      const x = 9 + ww * e.x,
        y = 2 + 32 * center(e);
      if (discovery.includes(e)) dot(x, y, 4, '#765384', 1, m);
      dot(x, y, relates(e) ? 3 : 2, e.lit ? shine.rim : e.open || e.idea ? gold : quiet, 1, m);
      dot(x, y, relates(e) ? 1.7 : 1, e.lit ? shine.high : bg, 1, m);
      const d = new Date(e.date);
      if (!isNaN(+d) && x - last > Math.max(w / 7, 68) && x < w - 30) {
        textAt(
          d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
          Math.max(x, 23),
          44,
          quiet,
          11,
          'center',
          500,
          'system-ui',
          m,
        );
        last = x;
      }
    }
    if (z > 1.01) {
      const a = 9 + ww * (cx - 0.5 / z),
        b = a + ww / z;
      m.fillStyle = bg + 'aa';
      m.fillRect(0, 0, a, 35);
      m.fillRect(b, 0, w - b, 35);
      m.strokeStyle = fg;
      m.strokeRect(a, 2 + 32 * (cy - 0.5 / vy), Math.max(3, ww / z), Math.max(3, 32 / vy));
    }
  }
  function paint(fast = false) {
    if (!w || signal.aborted) return;
    pins = [];
    bgpaint();
    const visible = ev.filter(relevant);
    c.save();
    c.beginPath();
    c.rect(0, T, w, H);
    c.clip();
    for (let i = 0; i < goals.length; i++) drawCloth(i, fast);
    c.restore();
    weave(visible);
    c.save();
    c.beginPath();
    c.rect(0, T, w, H);
    c.clip();
    stitches(visible, fast);
    c.restore();
    lanes.forEach((b, i) => {
      const y = py(yc(i, ux(0)));
      b.hidden = (z > 1.1 && z / N > 0.15) || y < T + 13 || y > h - T - 13;
      b.style.top = y + 'px';
      b.style.maxWidth = L + 'px';
      b.setAttribute('aria-pressed', String(focus === i));
    });
    minus.disabled = z <= 1.001;
    plus.disabled = z >= maxZoom - 0.001;
    W.style.touchAction = z <= 1.001 ? 'pan-y' : 'none';
    fitView.textContent = (z < 10 ? +z.toFixed(1) : Math.round(z)) + '× Fit';
    overview();
  }
  function snapshot() {
    return { id: selected.id, goal: goals[focus], cx, cy, z, part };
  }
  function remember() {
    if (trail.length >= 30) trail.shift();
    trail.push(snapshot());
    back.hidden = false;
  }
  function backward() {
    const before = trail.pop();
    if (!before) return;
    selected = resolve(before.id);
    focus = goals.indexOf(before.goal);
    priority.value = focus;
    part = before.part;
    report();
    move(before.cx, before.cy, before.z);
  }
  function move(x, y, q) {
    peek.hidden = true;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    const x0 = cx,
      y0 = cy,
      z0 = z,
      t0 = performance.now();
    const end = clamp(q, 1, maxZoom);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    function step(now) {
      if (signal.aborted) return;
      const t = reduced ? 1 : clamp((now - t0) / 340);
      const u = t * t * (3 - 2 * t),
        k = z0 * Math.pow(end / z0, u);
      const a = Math.abs(z0 - end) < 0.001 ? u : (1 / z0 - 1 / k) / (1 / z0 - 1 / end);
      const dy = 1 / heightZoom(z0) - 1 / heightZoom(end);
      const b = Math.abs(dy) < 0.00001 ? u : (1 / heightZoom(z0) - 1 / heightZoom(k)) / dy;
      cam(mix(x0, x, a), mix(y0, y, b), k);
      paint(t < 1);
      if (t < 1) frame = requestAnimationFrame(step);
    }
    step(t0);
  }
  function trace(items) {
    const sorted = items.slice().sort((a, b) => a.n - b.n);
    const lo = sorted[0],
      hi = sorted.at(-1);
    const q = items.length === 1 ? Math.max(5, N * 0.72) : Math.min(0.105 * N, (0.9 * N) / (hi.n - lo.n + 1));
    move((lo.x + hi.x) / 2, items.length === 1 ? center(lo) : 0.5, q);
  }
  function emphasize(index) {
    remember();
    focus = index;
    priority.value = index;
    if (index >= 0) {
      const choices = ev.filter((e) => e.t === index);
      selected = choices.find((e) => e === selected) || choices.at(-1);
      part = null;
      if (z / N > 0.14) trace(choices);
      else if (!relevant(selected)) move(selected.x, center(selected), z);
    }
    report();
    paint();
  }
  function go(a, follow = false) {
    const repeat = selected === a;
    remember();
    selected = a;
    part = null;
    report();
    paint();
    if (repeat || follow || !at(a).some(relevant)) trace(at(a));
  }
  function zoom(factor) {
    remember();
    const near = at(selected).find(relevant);
    const target = part
      ? coordinates(selected, part.kind, part.j)
      : near
        ? { x: near.x, y: center(near) }
        : null;
    const lock = factor > 1 && target && Math.abs(target.x - cx) * z <= 0.52;
    move(lock ? target.x : cx, lock ? target.y : cy, z * factor);
  }
  function detail(e, kind, j) {
    remember();
    selected = e;
    part = { kind, j };
    const p = coordinates(e, kind, j);
    report();
    move(p.x, p.y, Math.max(12, N * 1.65, Math.min(238, w * 0.62) / (p.slot * P)));
  }
  async function inspect(e) {
    remember();
    if (e.loaded) {
      trace([e]);
      return;
    }
    request?.abort();
    const token = (request = new AbortController());
    pending = e;
    report();
    try {
      const changes = await publicActivity.changes(data.repo, e.item, token.signal);
      if (token.signal.aborted) return;
      e.fs = changes.files;
      e.cs = changes.commits;
      e.partial = changes.partial;
      e.loaded = true;
      e.error = '';
    } catch (error) {
      if (token.signal.aborted) return;
      e.error = /^This (comparison|request)/.test(error.message)
        ? error.message
        : 'GitHub could not return these changes. Try again later or open the source.';
    } finally {
      if (!token.signal.aborted) {
        pending = null;
        report();
        paint();
        if (selected === e && e.loaded) trace([e]);
      }
    }
  }
  function evidence() {
    const e = selected;
    const v = part && (part.kind === 'file' ? e.fs : e.cs)[part.j];
    const revision =
      part?.kind === 'commit'
        ? v.sha
        : part?.kind === 'file' && e.item.kind === 'request'
          ? e.item.headSha
          : revisionOf(e);
    const repo = e.item?.kind === 'request' ? data.repo : e.repo;
    const path = part?.kind === 'file' ? v.name.split('/') : [];
    const url =
      part?.kind === 'file' && v.status !== 'removed' && path.every((s) => s && s !== '.' && s !== '..')
        ? 'https://github.com/' + repo + '/blob/' + revision + '/' + path.map(encodeURIComponent).join('/')
        : part?.kind === 'commit'
          ? 'https://github.com/' + repo + '/commit/' + v.sha
          : part?.kind === 'file' && e.item.kind === 'request'
            ? e.url + '/files'
            : e.url;
    const title = part?.kind === 'file' ? v.name : part?.kind === 'commit' ? v.title : e.label;
    const author = part?.kind === 'commit' ? v.by : e.item?.by || e.issue?.item.by;
    const credit = author ? author + ' · ' + url : 'Source · ' + url + ' · Verify attribution before reuse';
    return {
      id: e.id,
      anchor: identity(e),
      key: JSON.stringify([e.id, revision, part?.kind, title]),
      title,
      revision,
      url,
      credit,
      date: e.date || e.issue?.date,
      related: at(e).map(identity),
    };
  }
  function makeDraft() {
    const list = [...keep.values()];
    const body = modal('Start a credited draft');
    const goal = el('textarea');
    goal.placeholder = 'What would you like to change?';
    goal.setAttribute('aria-label', goal.placeholder);
    const check = el('textarea');
    check.placeholder = 'How would you check it?';
    check.setAttribute('aria-label', check.placeholder);
    const controls = group('row'),
      msg = el('p', '', 'small');
    body.append(goal, check, ...list.map((r) => el('p', r.title + ' · ' + r.credit, 'small')), msg, controls);
    function prepare() {
      const record = ideaRecord(goal.value.trim() || 'Build on public work from ' + data.repo);
      for (const r of list)
        record.parents.push({
          id: 'github-' + uid(),
          relation: 'extends',
          revision: validSha(r.revision) ? r.revision : 'observed-' + (Date.parse(r.date) || Date.now()),
          location: r.url,
          title: r.title,
          intent: 'Public context. Review the source and license.',
          credit: r.credit,
        });
      checkpoint(record, steps[0].id, {
        source: list.map((r) => r.url).join('\n'),
        next: check.value.trim() || 'Review the sources and agree on an observable outcome.',
      });
      return validate(record);
    }
    if (workspaceOpen())
      controls.append(
        action(
          'Start credited draft',
          () => {
            if (workspaceOpen()) openRecord(prepare());
            else msg.textContent = 'Sign in again to open the draft or download it.';
          },
          'primary',
        ),
      );
    controls.append(action('Download handoff', () => downloadHandoff(prepare())));
    msg.textContent = 'Review the credit before reuse. No AI request or GitHub write.';
  }
  function report() {
    if (focus !== lastThread) {
      lastThread = focus;
      onThreadChange?.();
    }
    peek.hidden = true;
    const e = selected,
      source = e.kind !== 'p',
      point = evidence();
    picker.value = e.id;
    back.hidden = !trail.length;
    stage.replaceChildren();
    const status = source
      ? role(e)
      : e.lit
        ? 'On ' + data.primary
        : e.status === 'Merged'
          ? 'Merged · outside recent history'
          : e.status;
    const desc = source
      ? [
          status,
          e.items.length === 1 ? '1 related record' : e.items.length + ' related records',
          e.revision?.slice(0, 8),
        ]
      : [status, goals[e.t], e.item.by, date(e.date), e.sha?.slice(0, 8)];
    meta.replaceChildren(
      marker(
        source ? e.kind : e.idea ? 'idea' : e.lit ? 'lit' : e.open ? 'open' : 'side',
        desc.filter(Boolean).join(' · '),
      ),
    );
    const related = group('tw-related'),
      actions = group('tw-actions');
    const list = source
      ? at(e)
      : e.links
          .slice()
          .sort(
            (a, b) => Number(b.kind === 'idea') - Number(a.kind === 'idea') || b.items.length - a.items.length,
          );
    const shown = small ? 3 : 6;
    for (const a of list.slice(0, shown)) {
      const b = action(source ? short(a) : a.abbr, () => go(a, true));
      b.setAttribute('aria-label', 'Follow ' + a.label);
      related.append(b);
    }
    if (list.length > shown) related.append(el('small', '+' + (list.length - shown) + ' in list'));
    if (source) actions.append(action('Trace', () => trace(at(e))));
    if (!source && !e.idea && (e.item.kind === 'request' || validSha(e.sha))) {
      actions.append(
        action(pending === e ? 'Reading…' : e.loaded ? 'Locate' : 'Inspect changes', () => inspect(e)),
      );
      actions.lastChild.disabled = pending === e;
      if (!e.loaded) actions.append(githubActions.badge('changes', {
        public: true, target: data.repo, revision: revisionOf(e) || '#' + e.item.number,
      }));
    }
    const issue = e.issue || e;
    if ((issue.idea && issue.item.by) || (!source && isContribution(e.item))) {
      actions.append(action('Loom it in', () => review(issue.item)));
      if (!issue.idea) actions.append(githubActions.badge('history', {
        public: true, target: issue.item.repo, revision: issue.item.sha,
      }));
    }
    actions.append(sourceLink('View source ↗', point.url));
    actions.append(
      action(
        keep.has(point.key) ? 'Remove source' : 'Keep source',
        () => {
          if (keep.has(point.key)) keep.delete(point.key);
          else keep.set(point.key, point);
          report();
          paint();
        },
        'tw-primary',
      ),
    );
    if (e.hints?.length) {
      const claims = el('details', undefined, 'tw-claims');
      claims.append(el('summary', 'Contributor notes · ' + e.hints.length));
      for (const {key, value, sha} of e.hints) {
        const line = el('p');
        line.append(el('strong', key[0].toUpperCase() + key.slice(1) + ' · '), value + ' ',
          sourceLink(sha.slice(0, 7), 'https://github.com/' + e.repo + '/commit/' + sha));
        claims.append(line);
      }
      stage.append(claims);
    }
    stage.append(related, actions);
    if (!source && e.error) stage.append(el('p', e.error, 'tw-note'));
    if (e.loaded) {
      const shelf = group('tw-details');
      shelf.append(
        el(
          'small',
          e.cs.length +
            ' commits · ' +
            e.fs.length +
            ' files' +
            (e.partial ? ' · Partial comparison' : ' · Stitch length by file count, log scale'),
        ),
      );
      for (const [kind, items] of [
        ['commit', e.cs],
        ['file', e.fs],
      ]) {
        if (!items.length) continue;
        const choose = select('Inspect a ' + kind);
        option(choose, 'Choose a ' + kind, '');
        items.forEach((v, i) =>
          option(
            choose,
            kind === 'file' ? v.name + '  +' + v.added + ' −' + v.removed : v.sha.slice(0, 8) + ' · ' + v.title,
            i,
          ),
        );
        if (part?.kind === kind) choose.value = part.j;
        choose.onchange = () => {
          if (choose.value !== '') detail(e, kind, +choose.value);
        };
        shelf.append(choose);
      }
      if (part) {
        const item = (part.kind === 'file' ? e.fs : e.cs)[part.j];
        if (part.kind === 'file') {
          shelf.append(
            el('strong', item.name),
            el(
              'pre',
              item.patch ? 'Diff excerpt\n' + item.patch.slice(0, 1100) : 'No text patch supplied by GitHub.',
            ),
          );
        } else
          shelf.append(
            el(
              'p',
              [
                item.title,
                item.by,
                item.sha,
                history.has(item.sha) ? 'In the observed history' : 'Outside the observed history',
              ].join(' · '),
            ),
          );
      }
      stage.append(shelf);
    }
    if (keep.size) {
      const items = [...keep.values()],
        basket = group('tw-basket', el('small', 'Kept in this view'));
      for (const r of items) {
        const remove = action(r.title.slice(0, 24) + ' ×', () => {
          keep.delete(r.key);
          report();
          paint();
        });
        remove.setAttribute('aria-label', 'Remove ' + r.title);
        basket.append(remove);
      }
      basket.append(action('Start a draft', makeDraft, 'tw-primary'));
      if (keep.size > 1) {
        const shared = ev.filter((v) => items.every((r) => r.related.includes(identity(v))));
        const row = group(
          'tw-related',
          el('small', shared.length ? 'Shared changes' : 'No shared change in this window'),
        );
        for (const v of shared) row.append(action(short(v), () => go(v, true)));
        basket.append(row);
      }
      stage.append(basket);
    }
  }
  function locate(q) {
    const hit = pins
      .filter((p) => Math.abs(p.x - q.x) < p.dx + 2 && Math.abs(p.y - q.y) < p.dy + 2)
      .sort((a, b) => Math.hypot(a.x - q.x, a.y - q.y) - Math.hypot(b.x - q.x, b.y - q.y))[0];
    if (hit) {
      if (hit.kind) detail(hit.a, hit.kind, hit.j);
      else if (hit.a === selected && !selected.idea && !selected.loaded) inspect(selected);
      else {
        go(hit.a);
        peek.textContent = (!hit.a.idea && !hit.a.loaded ? 'Inspect · ' : 'Details · ') + hit.a.label;
        peek.style.top = (q.y > h / 2 ? T + 4 : h - T - 48) + 'px';
        peek.hidden = false;
      }
      return;
    }
    const t = goals.findIndex((g, i) => Math.abs(py(yc(i, ux(q.x))) - q.y) < half() * 1.2);
    if (t >= 0) emphasize(t === focus ? -1 : t);
  }
  const pointers = new Map();
  let anchor,
    drag = false;
  function pos(node, e) {
    const b = node.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  }
  function cursor() {
    const [a, b] = pointers.values();
    return b
      ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)) }
      : { ...a, d: 1 };
  }
  function baseline() {
    const q = cursor();
    anchor = { ...q, u: ux(q.x), v: uy(q.y), z };
  }
  function instant(x, y, k) {
    peek.hidden = true;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    cam(x, y, k);
    frame = requestAnimationFrame(() => paint(true));
    timer = setTimeout(() => paint(), 130);
  }
  function anchored(q, u, v, k) {
    const scale = clamp(k, 1, maxZoom);
    instant(u - ((q.x - L) / P - 0.5) / scale, v - ((q.y - T) / H - 0.5) / heightZoom(scale), scale);
  }
  listen(W, 'pointerdown', (e) => {
    if (e.button !== 0) return;
    cancelAnimationFrame(frame);
    W.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, pos(W, e));
    drag = pointers.size > 1;
    baseline();
  });
  listen(W, 'pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, pos(W, e));
    const q = cursor();
    if (!drag && Math.hypot(q.x - anchor.x, q.y - anchor.y) < 5) return;
    drag = true;
    anchored(q, anchor.u, anchor.v, (anchor.z * q.d) / anchor.d);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    listen(W, type, (e) => {
      if (!pointers.delete(e.pointerId)) return;
      if (!drag && type === 'pointerup') locate(pos(W, e));
      if (pointers.size) baseline();
    });
  listen(
    W,
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey && !e.shiftKey) return;
      e.preventDefault();
      const q = pos(W, e);
      anchored(q, ux(q.x), uy(q.y), z * Math.exp(-clamp(e.deltaY, -90, 90) * 0.012));
    },
    { passive: false },
  );
  function pan(e) {
    const x = clamp((pos(M, e).x - 9) / (w - 18));
    const nearest = ev[Math.min(N - 1, Math.floor(x * N))];
    instant(x, center(nearest), Math.min(Math.max(z, 2), Math.max(2, N * 0.78)));
  }
  listen(M, 'pointerdown', (e) => {
    M.setPointerCapture(e.pointerId);
    pan(e);
  });
  listen(M, 'pointermove', (e) => {
    if (M.hasPointerCapture(e.pointerId)) pan(e);
  });
  priority.onchange = () => emphasize(+priority.value);
  picker.onchange = () => go(resolve(picker.value), true);
  function resize() {
    w = plane.clientWidth;
    h = plane.clientHeight;
    if (!w) return;
    small = w < 620;
    L = small ? 66 : 124;
    T = 47;
    H = h - 2 * T;
    P = Math.max(1, w - L - 12);
    const ratio = clamp(devicePixelRatio, 1.4, 2.25);
    for (const cv of [W, M]) {
      cv.width = Math.round(cv.clientWidth * ratio);
      cv.height = Math.round(cv.clientHeight * ratio);
      cv.getContext('2d').setTransform(cv.width / cv.clientWidth, 0, 0, cv.height / cv.clientHeight, 0, 0);
    }
    tile = null;
    edgeKey = '';
    report();
    paint();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(plane);
  // Keep the chosen record centered across refreshes, including when a
  // fresh event changes the sample size or reorders the inferred threads.
  if (previous?.id === selected.id && previous.z > 1) {
    const target = part ? coordinates(selected, part.kind, part.j) : null;
    const record = at(selected)[0];
    cam(target?.x ?? record.x, target?.y ?? center(record), (previous.z * N) / previous.count);
  }
  resize();
  return {
    scope() {
      const prefix = 'https://github.com/' + data.repo.toLowerCase() + '/';
      const refs = ev.filter(e => e.t === focus).reverse().flatMap(loomThreads.anchors)
        .map(url => url.toLowerCase()).filter(url => url.startsWith(prefix))
        .map(url => url.slice(prefix.length));
      return { name: goals[focus], refs: [...new Set(refs)].slice(0, 100) };
    },
    watchThread(callback) { onThreadChange = callback; },
    highlight(rows, name) {
      discovery = [...new Set(rows.map(row => anchors.get(row.url.toLowerCase())).filter(Boolean))]
        .sort((a, b) => a.n - b.n);
      suggestion.hidden = !name;
      suggestion.textContent = name ? 'AI suggestion · ' + name + ' · ' + discovery.length + ' linked here' : '';
      paint();
      return discovery.length;
    },
    locateSource(row) {
      const item = anchors.get(row.url.toLowerCase());
      if (!item) return false;
      go(item, true);
      plane.scrollIntoView({ block: 'center' });
      return true;
    },
    hasSource(row) { return anchors.has(row.url.toLowerCase()); },
    showMatches() {
      if (!discovery.length) return;
      remember();
      trace(discovery);
      plane.scrollIntoView({ block: 'center' });
    },
    state: () => ({
      ...snapshot(),
      keep,
      count: N,
      details: new Map(
        ev
          .filter((e) => e.loaded)
          .map((e) => [identity(e), { loaded: true, fs: e.fs, cs: e.cs, partial: e.partial }]),
      ),
    }),
    stop() {
      controller.abort();
      request?.abort();
      observer.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    },
  };
}
