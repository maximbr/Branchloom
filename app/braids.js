'use strict';

// The pilot owns the GitHub and model connections. No prompt or credential in the URL.
const focusDesk = (() => {
  const kinds = {commit:'Commits', issue:'Issues', discussion:'Discussions', fork:'Forks', pull:'Pull requests'};
  const colors = ['#197b72','#ae5831','#785072','#36688a'];
  let usageLoad = 0, poll;
  const compact = new Intl.NumberFormat(undefined, {notation:'compact', maximumSignificantDigits:3});
  function totals(data, short = false) {
    function count(value, missing) {
      if (value == null || (missing && missing === data.entries.length)) return '—';
      const label = short && value >= 10000 ? compact.format(value) : value.toLocaleString();
      return label + (missing ? '*' : '');
    }
    return count(data.incoming,data.missingIn)+' in · '+count(data.outgoing,data.missingOut)+' out';
  }
  const note = text => el('p',text,'small');
  // Keep receipts and the last signed result on this device. No source bodies,
  // prompts, session handles or GitHub credentials go into this database.
  const memory = new Map();
  let temporary = false;
  function device(user) {
    if (memory.has(user.userId)) return memory.get(user.userId);
    const db = new Promise((resolve, reject) => {
      const open = indexedDB.open('branchloom-ai-v1-'+user.userId, 1);
      open.onupgradeneeded = () => {
        open.result.createObjectStore('usage', {keyPath:'id'});
        open.result.createObjectStore('themes');
      };
      open.onsuccess = () => resolve(open.result);
      open.onerror = open.onblocked = () => reject(Error('Device storage unavailable'));
    });
    async function transaction(name, mode, run) {
      const storage = await db;
      return new Promise((resolve,reject) => {
        const tx = storage.transaction(name,mode);
        const request = run(tx.objectStore(name));
        tx.oncomplete = () => resolve(request?.result);
        tx.onabort = tx.onerror = () => reject(Error('Device storage unavailable'));
      });
    }
    const local = new Map(), cache = new Map();
    const store = {
      async read(name) {
        try { return await transaction('themes','readonly',s=>s.get(name)); }
        catch { temporary=true; return cache.get(name); }
      },
      async save(name,entry) {
        cache.set(name,entry);
        try { await transaction('themes','readwrite',s=>s.put(entry,name)); }
        catch { temporary=true; }
      },
      async merge(receipts) {
        for (const row of receipts) {
          if (local.get(row.id)?.state !== 'running' && local.has(row.id)) continue;
          local.set(row.id,row);
        }
        try {
          const saved = await transaction('usage','readwrite',s=>{
            for (const row of receipts) if (row.state !== 'running') s.put(row);
            return s.getAll();
          });
          for (const row of saved) local.set(row.id,row);
        } catch { temporary=true; }
        return [...local.values()].sort((a,b)=>b.started-a.started ||
          Number(b.id.split('-')[1])-Number(a.id.split('-')[1]));
      }
    };
    memory.set(user.userId,store);
    return store;
  }
  async function historyFor(user) {
    const store=device(user), receipts=[];
    let before;
    try {
      do {
        const result=await pilotPost('/api/usage',{before});
        if (user!==pilotAccount) throw Error('Session changed');
        receipts.push(...result.entries);
        before=result.before;
      } while(before);
    } catch {
      if (user!==pilotAccount) throw Error('Session changed');
      // Retain locally reported totals during short outages.
      const entries=await store.merge(receipts);
      return summarize(entries,true);
    }
    return summarize(await store.merge(receipts),false);
  }
  function summarize(entries,offline) {
    const result={entries,offline,incoming:0,outgoing:0,missingIn:0,missingOut:0};
    for (const row of entries) {
      if (row.incoming==null) result.missingIn++;
      else result.incoming+=row.incoming;
      if (row.outgoing==null) result.missingOut++;
      else result.outgoing+=row.outgoing;
    }
    return result;
  }
  function account(user) {
    $('ai-account').hidden = $('provider-usage').hidden = !user;
    $('pilot-user').hidden = !!user;
    $('ai-tokens').textContent = 'View usage';
    if (!user) { clearTimeout(poll); return; }
    const img = $('ai-avatar');
    img.hidden = false;
    img.alt = '@'+user.login;
    img.onerror = () => { img.hidden = true; };
    img.src = 'https://avatars.githubusercontent.com/u/'+user.userId+'?s=80';
    $('ai-history').title = '@'+user.login+' · GitHub AI settings and usage';
    $('ai-history').onclick = () => historyPanel();
    $('provider-usage').onclick = () => historyPanel('Guide');
    refresh();
  }
  // Long turns can be inspected while they run. Finish with the settled receipt
  // even if the user left the view or closed the details in the meantime.
  function track() {
    clearTimeout(poll);
    poll = setTimeout(refresh, 900);
  }
  let updatePanel;
  async function refresh() {
    clearTimeout(poll);
    const user = pilotAccount, request = ++usageLoad;
    if (!user) return;
    const result = await historyFor(user).catch(() => null);
    if (user !== pilotAccount || request !== usageLoad) return;
    const label = !result ? 'View usage' : result.offline ? 'Offline · usage' :
      temporary ? 'Tab usage' : totals(result, true);
    $('ai-tokens').textContent = label;
    $('ai-tokens').title = result ? totals(result)+' tokens' : label;
    $('provider-usage').textContent = result ? 'Usage · '+totals(result,true) : label;
    updatePanel?.(result);
    if (result?.entries.some(e => e.state === 'running')) poll = setTimeout(refresh,5000);
  }
  function historyPanel(context, preview) {
    const user = pilotAccount;
    if (!user) return;
    const provider = guideProviders.copilot;
    const root = modal(provider.name);
    $('heading').prepend($('guide-provider').querySelector('svg').cloneNode(true));
    const panel = el('div', undefined, 'ai-panel');
    const settings = context === 'Guide' ? providerSettings() : 'Model: '+provider.model;
    const privacy = note('');
    providerDisclosure(privacy, provider, context === 'Focus' ? provider.focus :
      context === 'Guide' ? provider.disclosure : provider.usage);
    const summary = el('strong','Loading usage…','ai-total');
    const stamp = new Intl.DateTimeFormat(undefined, {dateStyle:'medium',timeStyle:'short'});
    const status = note(''), list = el('div',undefined,'ai-log');
    const more = button('More history', () => nextPage(), 'link');
    more.hidden = true;
    panel.append(el('strong','@'+user.login+' · '+settings), privacy,
      ...(context === 'Guide' || preview ? [guideRequestDetails(preview)] : []),
      el('h4', 'Tokens on this device'), summary, status, list, more);
    root.append(panel);
    let entries = [], offset = 0;
    updatePanel = result => {
      if (user !== pilotAccount || !panel.isConnected) return;
      if (!result) { summary.textContent = 'History unavailable'; return; }
      summary.textContent = totals(result);
      status.textContent = [
        temporary ? 'Storage unavailable. New entries may disappear when you leave.' : 'Branchloom requests in this browser.',
        result.offline ? 'Showing saved history. Latest requests unavailable.' : '',
        result.missingIn || result.missingOut ? 'A dash means unreported. An asterisk marks a partial count.' : '',
      ].filter(Boolean).join(' ');
      entries = result.entries;
      const visible = Math.max(offset, 50);
      offset = 0;
      list.replaceChildren();
      if (!entries.length && !result.offline) list.append(note('No requests yet.'));
      nextPage(visible);
    };
    $('modal').addEventListener('close', () => { updatePanel = null; }, {once:true});
    refresh();
    function nextPage(size = 50) {
      const limit = offset + size;
      for (const row of entries.slice(offset,limit)) {
        const box = el('div');
        box.dataset.state = row.state;
        box.append(el('strong',row.action+(row.repo?' · '+row.repo:'')),
          el('span',totals(row)),note(stamp.format(row.started*1000)+' · '+row.state+
          (row.models?' · '+row.models:'')+(row.calls>1?' · '+row.calls+' calls':'')));
        list.append(box);
      }
      offset = limit;
      more.hidden = offset >= entries.length;
    }
  }

  // The Loom owns the repository, selection and lifetime. Recheck a stored
  // answer or prepare an explicit review. Neither path can call the model.
  function attach(snapshot, cloth) {
    const repo = snapshot.repo.toLowerCase(), head = snapshot.commits[0].sha;
    const root = $('loom-discovery'), status = $('focus-status'), result = $('focus-result');
    const choice = $('discovery-kind'), review = $('discovery-review'), join = $('discovery-join');
    const user = pilotAccount;
    const prompts = {
      connections: 'Which changes share an outcome?',
      gaps: 'What still needs attention?',
      reuse: 'What could we build on?',
    };
    const preference = 'branchloom:discovery:' + repo;
    choice.value = 'connections';
    try {
      const saved = sessionStorage.getItem(preference);
      if (Object.hasOwn(prompts, saved)) choice.value = saved;
    } catch { /* The selected question is optional across sign-in. */ }
    root.hidden = false;
    join.hidden = !!user;
    join.href = '#join/' + snapshot.repo;
    join.onclick = () => {
      try { sessionStorage.setItem('branchloom:resume-thread:' + repo, cloth.scope().name || ''); }
      catch { /* Sign-in can still return to the project. */ }
    };
    review.hidden = !user;
    githubActions.beside(review, user ? 'sources' : null,
      () => ({ target: repo, revision: head, question: prompts[choice.value], scope: cloth.scope().name }));
    let epoch = 0, pending, stopped = false;
    const current = n => !stopped && epoch === n && user === pilotAccount;
    const storeKey = () => JSON.stringify([repo, choice.value, cloth.scope().name || '']);
    function busy(value) {
      choice.disabled = review.disabled = value;
      review.setAttribute('aria-expanded', String(!!result.childElementCount));
    }
    function clear() {
      epoch++;
      pending?.abort();
      cloth.highlight([]);
      result.replaceChildren();
      review.textContent = 'Review sources';
      busy(false);
      status.textContent = '';
    }
    function reset() {
      clear();
      const scope = cloth.scope();
      if (scope.name) status.textContent = 'Exploring ' + scope.name + ' · Choose All threads for the whole project.';
      if (user) read(true);
    }
    async function read(cachedOnly) {
      const n = ++epoch, key = storeKey(), question = choice.value, scope = cloth.scope();
      try {
        const cache = await device(user).read(key);
        if (!current(n) || (!cache && cachedOnly)) return;
        busy(true);
        if (scope.name && !scope.refs.length)
          throw Error('No public matches for this thread. Choose All threads.');
        status.textContent = 'Checking sources on GitHub…';
        pending = new AbortController();
        const data = await pilotPost('/api/focus/read',
          {repo, head, cache, question, scope:scope.refs},
          AbortSignal.any([pending.signal, AbortSignal.timeout(45000)]));
        if (!current(n)) return;
        if (data.repo !== repo || data.head !== head) throw Error('Project changed. Use Check now.');
        render(data, cloth, () => generate(data, key), prompts[question], scope.name);
        review.textContent = 'Hide';
        if (data.cached) refresh();
      } catch (error) {
        if (current(n)) status.textContent = error.message;
      } finally {
        if (current(n)) busy(false);
      }
    }
    async function generate(data, key) {
      const n = ++epoch;
      busy(true);
      result.replaceChildren();
      status.textContent = 'The Guide is reviewing the selected sources…';
      track();
      try {
        const answer = await pilotPost('/api/focus/generate',{ticket:data.ticket,confirm:true});
        if (answer.cache && user === pilotAccount) await device(user).save(key, answer.cache);
        if (!current(n)) return;
        render({...data,...answer}, cloth, null, '', cloth.scope().name);
        result.querySelector('.focus-tabs button').focus({preventScroll:true});
      } catch (error) {
        if (current(n)) {
          status.textContent = error.message + ' Review sources to try again.';
          review.textContent = 'Review sources';
        }
      } finally {
        if (current(n)) busy(false);
        refresh();
      }
    }
    review.onclick = () => result.childElementCount ? clear() : read(false);
    choice.onchange = () => {
      try { sessionStorage.setItem(preference, choice.value); } catch { /* Optional. */ }
      reset();
    };
    cloth.watchThread(reset);
    reset();
    return {stop() {
      stopped = true;
      pending?.abort();
      cloth.watchThread(null);
      choice.onchange = review.onclick = join.onclick = null;
      result.replaceChildren();
      status.textContent = '';
      root.hidden = true;
    }};
  }
  function sourceRow(data,item,cloth) {
    const row = link(item.title || item.url,item.url);
    row.target = '_blank';
    row.rel = 'noopener noreferrer';
    row.className = 'focus-source';
    const count = item.count == null ? '' : item.count+' '+(item.kind === 'fork' ? 'star' : 'comment')+(item.count === 1 ? '' : 's');
    const tip = item.kind === 'fork' ? (item.tip ? (item.inMainSample ? 'shared tip' : 'tip checked') : 'listing only') : '';
    row.prepend(el('small',[item.credit, item.kind, (item.updated || '').slice(0,10), count, tip].filter(Boolean).join(' · ')));
    const box = el('div',undefined,'focus-item');
    const start = button('Start an idea',()=>draft(data,null,[item]));
    start.setAttribute('aria-label','Start an idea from '+item.title);
    box.append(row);
    if (cloth.hasSource(item)) box.append(button('Locate', () => cloth.locateSource(item), 'link'));
    box.append(start);
    return box;
  }

  // Each source joins its braid in date order. The whole labeled row is one
  // touch and keyboard target. These are suggested connections, not ancestry.
  function braid(evidence, index) {
    const svg = (name,attrs,parent) => {
      const n = document.createElementNS('http://www.w3.org/2000/svg',name);
      for (const [key,val] of Object.entries(attrs)) n.setAttribute(key,val);
      parent?.append(n);
      return n;
    };
    const scene = svg('svg',{viewBox:'0 0 184 46','aria-hidden':true});
    const items = evidence.slice().sort((a,b)=>(a.updated||'').localeCompare(b.updated||''));
    const dye = colors[index];
    const curve = x => 23+Math.sin(x/28+index)*4;
    const time = row => Date.parse(row.updated) || 0;
    const span = time(items.at(-1))-time(items[0]);
    items.forEach((item,k)=>{
      const order = k/Math.max(1,items.length-1);
      const age = span ? (time(item)-time(items[0]))/span : order;
      const x0 = 9+104*(age*.5+order*.5), start = curve(x0)+(k%2 ? 11 : -11);
      const col = {fork:'#738993',discussion:'#ba8037',issue:'#ce7042'}[item.kind] || dye;
      for (let f=-2; f<=2; f++) {
        const d = Array.from({length:48},(_,j)=>{
          const u = j/47, x = x0+(156-x0)*u;
          const a = Math.min(1,u*3.5), mix = a*a*(3-2*a);
          const wave = Math.sin(x/10+k*2.4+f*.16)*(4+f*.65);
          const y = start*(1-mix)+(curve(x)+(wave+f*.9)*Math.min(1,(1-u)*6))*mix;
          return (j?'L':'M')+x.toFixed(1)+','+y.toFixed(1);
        }).join('');
        svg('path',{d,stroke:f===1?'#fffcdf':col,'stroke-width':f===0?3:1,
          'stroke-linecap':'round',opacity:f===0?.9:.65,fill:'none'},scene);
      }
      const knot=svg('circle',{cx:x0,cy:start,r:3+Math.min(2.2,Math.log2(item.count+1)*.5),
        fill:'#fffdf6',stroke:col,'stroke-width':2},scene);
      svg('title',{},knot).textContent=item.title;
    });
    const tip = 'M155 '+curve(156);
    svg('path',{d:tip+'q1 -14 20 -16 q-2 14 -20 16',fill:dye,opacity:.88},scene);
    svg('path',{d:tip+'q14 -4 23 8 q-13 5 -23 -8',fill:'#e79932'},scene);
    return scene;
  }
  function draft(data, theme, evidence) {
    const item=evidence[0];
    const record=ideaRecord(theme?.direction || 'What could we improve in '+data.repo+' based on this '+item.kind+'?');
    for (const e of evidence) {
      record.parents.push({id:'github-'+e.id,relation:'extends',location:e.url,
        revision:e.kind==='commit'?e.url.split('/').pop():e.tip || 'observed-'+(Date.parse(e.updated)||data.head),
        title:e.title || e.url,intent:'Public '+e.kind+' referenced as context.',
        credit:e.credit || data.repo+' contributors'});
    }
    const source=['https://github.com/'+data.repo+'/tree/'+data.head,...evidence.map(x=>x.url)].join('\n');
    checkpoint(record,steps[0].id,{title:theme?.name || item.title || data.repo,source,
      context:theme?'GitHub AI suggestion for '+data.repo+' at '+data.head+'. Check against the cited public work. '+theme.finding:
        'Review the linked '+item.kind+' as untrusted context before proposing a change.',
      next:theme?.test || 'Check the linked source and choose an observable outcome.',
      credit:data.repo+' contributors'+(theme?' · Direction suggested by GitHub AI':'')});
    openRecord(validate(record));
  }
  function render(data, cloth, ask, question, scope) {
    const root = $('focus-result');
    const flow = el('div', undefined, 'focus-flow');
    const card = el('article', undefined, 'focus-card');
    const actions = el('div', undefined, 'ai-action');
    const details = el('details', undefined, 'focus-all');
    const counts = el('p',undefined,'focus-counts');
    for (const [kind,label] of Object.entries(kinds)) {
      const value = data.sources[kind] === 'read' ? data.evidence.filter(x=>x.kind===kind).length : data.sources[kind];
      counts.append(el('span',label+' · '+value));
    }
    const n = data.evidence.length;
    details.append(el('summary','Browse '+n+' source'+(n===1?'':'s')), counts,
      note('Start a private idea from any source. You can ask the Guide later.'),
      ...data.evidence.map(item=>sourceRow(data,item,cloth)));
    const revision = link(data.head.slice(0,8),'https://github.com/'+data.repo+'/tree/'+data.head);
    revision.setAttribute('aria-label','Open '+data.repo+' at '+data.head.slice(0,8)+' on GitHub');
    revision.target = '_blank';
    revision.rel = 'noopener noreferrer';
    const status = (scope ? scope + ' · ' : '') +
      (data.cached ? 'Cached AI suggestions · no new tokens' : data.themes ? 'GitHub AI suggestions' : 'No AI used');
    $('focus-status').replaceChildren(status+' · ',revision,temporary?' · tab only':'');
    root.replaceChildren(flow);
    if (!data.themes) {
      const preview = el('details');
      preview.append(el('summary','What the Guide will see'),
        note('Public activity, contributor notes and matching suggestions. No file contents or private drafts.'),
        el('pre',JSON.stringify(data.preview,null,2)));
      const start = button(data.reuse?'Update suggestions':'Ask the Guide', ask, 'primary guide-action');
      actions.append(providerBadge(guideProviders.copilot,'Focus',data.preview),start);
      card.append(el('h2', question), note(data.preview.evidence.length + ' public records · ' +
        data.reuse + ' earlier suggestions · Uses your GitHub AI allowance.'));
      flow.append(card, actions, preview, details);
      weaveGuide(flow,card,start);
      return;
    }
    const list = el('div',undefined,'focus-tabs');
    list.setAttribute('role','group');
    list.setAttribute('aria-label','Choose a direction');
    const sources = el('details', undefined, 'focus-cited');
    const start = button('Start an idea →',null,'primary');
    actions.append(start);
    flow.classList.add('focus-suggestion');
    card.setAttribute('aria-live','polite');
    const locate = button('Show on Loom', () => cloth.showMatches(), 'link');
    actions.prepend(locate);
    flow.append(list,card,actions,sources,details);
    const choices = data.themes.map((theme,i)=>{
      const evidence = theme.refs.map(id=>data.evidence.find(x=>x.id===id));
      const tab = button('',()=>choose(i));
      tab.append(braid(evidence,i),el('span',theme.name));
      list.append(tab);
      return {tab,theme,evidence};
    });
    function choose(index) {
      const {theme,evidence} = choices[index];
      for (const [i,choice] of choices.entries()) choice.tab.setAttribute('aria-pressed',String(index===i));
      const linked = cloth.highlight(evidence, theme.name);
      locate.hidden = !linked;
      card.replaceChildren(el('h2',theme.direction),el('p',theme.test),
        note(linked ? 'Violet marks show the cited work.' : 'Sources are outside this view.'));
      sources.replaceChildren(el('summary','Why this idea?'),el('p',theme.finding),
        note('Each knot is a source, oldest first. Larger knots mean more comments or fork stars.'),
        ...evidence.map(item=>sourceRow(data,item,cloth)));
      start.onclick = () => draft(data,theme,evidence);
    }
    choose(0);
    weaveGuide(flow,card,start);
  }
  function startFromActivity(item,repo,head) {
    const {sha, title, ref, by} = item;
    if (!validRepo(repo) || !validSha(head) || !validRepo(item.repo) || !validSha(sha)) return;
    draft({repo,head},null,[{kind:'commit',id:'c'+sha,title:title || ref || sha.slice(0,8),
      url:'https://github.com/'+item.repo+'/commit/'+sha,credit:by || item.repo+' contributors'}]);
  }
  return {attach,account,refresh,track,historyPanel,startFromActivity};
})();
