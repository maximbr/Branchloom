'use strict';

// The public braids provide context only. The reviewed GitHub plan supplies
// the exact checkpoint boundary and is the only source of write instructions.
const feedbackReview = (() => {
  const icons = { imagine: 'idea', define: 'target', design: 'pencil', build: 'code', test: 'check', share: 'share' };
  const labels = { branch: 'Start', edit: 'Edit', visit: 'Open', review: 'Review', complete: 'Confirm',
    reopen: 'Reopen', combine: 'Combine', migrate: 'Import', create: 'Create', draft: 'Draft' };

  function tag(stage, name = true) {
    const node = el('span', undefined, 'stage-tag ' + stage);
    node.append(loomArt('art-' + (icons[stage] || 'idea')));
    if (name) node.append(stages.get(stage).name);
    return node;
  }

  function age(value) {
    const time = Date.parse(value);
    const minutes = Math.floor((Date.now() - time) / 60000);
    if (!Number.isFinite(time)) return 'Date unknown';
    if (minutes < -1 || minutes >= 30 * 1440)
      return new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    if (minutes < 1) return 'just now';
    if (minutes < 60) return minutes + 'm ago';
    if (minutes < 1440) return Math.floor(minutes / 60) + 'h ago';
    return Math.floor(minutes / 1440) + 'd ago';
  }

  async function braids(record, box) {
    const stop = new AbortController();
    $('modal').addEventListener('close', () => stop.abort(), { once: true });
    try {
      const rows = await publicActivity.feedbackThreads(record, stop.signal);
      if (!box.isConnected || stop.signal.aborted) return;
      box.replaceChildren();
      if (!rows.length) box.append(el('small', 'No other threads in this version.'));
      for (const row of rows) {
        const source = link('', row.url);
        source.target = '_blank';
        source.rel = 'noopener noreferrer';
        const title = el('span', row.title, 'braid-title');
        title.dir = 'auto';
        source.title = row.title;
        const time = el('small', age(row.date), 'strand-age');
        if (Number.isFinite(Date.parse(row.date))) {
          time.title = 'Last committed ' + new Date(row.date).toLocaleString();
          const days = (Date.now() - Date.parse(row.date)) / 86400000;
          const scale = el('span');
          scale.setAttribute('aria-hidden', 'true');
          for (const threshold of [Infinity, 30, 7, 1])
            scale.append(el('i', undefined, days >= 0 && days < threshold ? 'fresh' : ''));
          time.append(scale);
        }
        source.append(tag(row.stage), title, time);
        box.append(source);
      }
    } catch {
      if (!stop.signal.aborted) box.replaceChildren(el('small', 'Thread history unavailable.'));
    }
  }

  function open(record) {
    const state = stateOf(record);
    const stage = confirmedStage(record);
    const body = modal('Review public feedback');
    const review = el('div', undefined, 'feedback-review');
    const title = el('h2', titleOf(state));
    title.dir = 'auto';
    const idea = el('div', undefined, 'review-idea');
    const words = el('p', state.confirmed.get(stage) || aim(state));
    words.dir = 'auto';
    idea.append(tag(stage || state.stage), words);
    const threads = el('div', 'Finding recent threads…', 'braid-sources');
    const sources = el('div', undefined, 'review-braids');
    const pin = link('Branchloom · ' + record.flow.revision.slice(0, 8),
      'https://github.com/' + project.origin + '/tree/' + record.flow.revision);
    pin.target = '_blank';
    pin.rel = 'noopener noreferrer';
    const base = el('div', undefined, 'braid-heading');
    base.append(el('strong', 'Braided threads'), pin);
    sources.append(base, loomArt('art-review-braid'), threads);
    const setup = el('div');
    const captions = el('div', undefined, 'review-captions');
    const download = button('Download', () => downloadHandoff(record), 'link');
    captions.append(button('Go back', () => $('modal').close(), 'link'), download);
    review.append(title, idea, sources, setup, captions);
    body.append(review);
    focusMilestone();
    braids(record, threads);
    previewGitHub(record, setup);
  }

  function checkpoints(record, base) {
    const events = record.events.slice(base.count);
    const box = el('div', undefined, 'incoming');
    const head = el('div', undefined, 'braid-heading');
    head.append(el('strong', base.tip ? 'Your branch' : 'Your new branch'),
      el('strong', '+' + events.length + (events.length === 1 ? ' checkpoint' : ' checkpoints')));
    box.append(head);
    if (base.count) {
      const last = record.events[base.count - 1];
      box.append(el('small', base.count + ' already public · Last checkpoint ' + age(last.at), 'prior-count'));
    }
    if (!events.length) return box;
    const line = el('ol', undefined, 'checkpoint-line');
    const groups = new Map();
    for (const e of events) {
      const item = el('li');
      const name = e.kind === 'edit' && e.changes.credit && !e.changes.notes ? 'Credit' : labels[e.kind];
      const stage = stages.get(e.stage).name;
      item.title = stage + ' · ' + name + ' · ' + new Date(e.at).toLocaleString();
      item.append(tag(e.stage, false), el('span', stage + ' · ', 'sr'), name);
      if (e.kind === 'visit') item.className = 'visit';
      line.append(item);
      groups.set(e.stage, (groups.get(e.stage) || 0) + 1);
    }
    const legend = el('div', undefined, 'checkpoint-legend');
    for (const [stage, count] of groups) {
      const label = tag(stage);
      label.append(' ×' + count);
      legend.append(label);
    }
    if (events.length > 5) {
      const all = el('details');
      all.append(el('summary', 'Show new checkpoints'), line);
      box.append(legend, all);
    } else box.append(line, legend);
    return box;
  }

  function prepare(record, plan, panel, status, confirm) {
    const base = plan.feedbackBase;
    if (plan.visibility !== 'public' || plan.origin !== project.origin || plan.branch !== branchName(record) ||
        !Number.isInteger(base?.count) || base.count < 0 || base.count > record.events.length ||
        (base.tip !== null && !validSha(base.tip))) throw Error('Check the feedback branch again.');
    const state = stateOf(record);
    const details = el('details', undefined, 'review-history');
    const raw = el('details');
    raw.append(el('summary', 'Full handoff · ' + record.events.length + ' checkpoints'),
      el('pre', JSON.stringify(record, null, 2)));
    details.append(el('summary', 'History & credit'), el('p', state.credit || 'Check contributor credit.'),
      button('Edit credits and next step', share, 'link'), el('pre', plan.summary), raw);
    const destination = plan.create === 'fork' ? 'Create public fork' : base.tip ? 'Update public branch' : 'Create public branch';
    status.className = 'review-target';
    status.replaceChildren(el('strong', destination + ' · ' + plan.repo),
      el('small', 'All revisions become public, including deleted text.'));
    panel.replaceChildren(checkpoints(record, base), details, status);
    const resume = base.count === record.events.length && base.tip;
    if (resume) status.textContent = 'All checkpoints are already public in ' + plan.repo + '.';
    confirm.className = 'primary publish-thread';
    confirm.replaceChildren(loomArt('art-publish-thread'), el('strong', resume ? 'Resume' : 'Publish'), loomArt('art-public-tree'));
    confirm.setAttribute('aria-description', resume ? 'Restore the commit link and continuation choices' :
      destination + ' as @' + plan.user + ' in ' + plan.repo);
    panel.append(confirm);
  }
  return { open, prepare };
})();
