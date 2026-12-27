'use strict';

// The pilot owns the GitHub and model connections. No prompt or credential in the URL.
const focusDesk = (() => {
  const kinds = {commit:'Commits', issue:'Issues', discussion:'Discussions', fork:'Forks'};
  const colors = ['#197b72','#ae5831','#785072','#36688a'];
  let generation = 0, last, usageLoad = 0, poll;
  const number = n => n == null ? '—' : n.toLocaleString();
  const totals = data => number(data.incoming)+(data.missingIn?'*':'')+' in · '+
    number(data.outgoing)+(data.missingOut?'*':'')+' out';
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
    $('ai-account').hidden = !user;
    $('pilot-user').hidden = !!user;
    if (!user) { last = null; clearTimeout(poll); return; }
    const img = $('ai-avatar');
    img.hidden = false;
    img.alt = '@'+user.login;
    img.onerror = () => { img.hidden = true; };
    img.src = 'https://avatars.githubusercontent.com/u/'+user.userId+'?s=80';
    $('ai-history').title = '@'+user.login+' · AI usage history';
    $('ai-history').onclick = historyPanel;
    refresh();
  }
  async function refresh() {
    clearTimeout(poll);
    const user = pilotAccount, request = ++usageLoad;
    if (!user) return;
    try {
      const result = await historyFor(user);
      if (user !== pilotAccount || request !== usageLoad) return;
      $('ai-tokens').textContent = totals(result)+(temporary?' · tab only':result.offline?' · offline':'');
      if (result.entries.some(e => e.state === 'running')) poll = setTimeout(refresh,5000);
    } catch {
      if (user === pilotAccount && request === usageLoad) $('ai-tokens').textContent = 'View history';
    }
  }
  async function historyPanel() {
    const user = pilotAccount;
    const root = modal('GitHub AI · @'+user.login);
    const summary = el('strong','Loading usage…'), list = el('div',undefined,'ai-log');
    const status = note('This browser only · Branchloom requests. * means partial totals. A dash means GitHub AI supplied no count.');
    root.append(summary,status,list);
    const result = await historyFor(user).catch(()=>null);
    if (user !== pilotAccount || !list.isConnected) return;
    if (!result) { summary.textContent='History unavailable'; return; }
    if (temporary) status.append(' Storage unavailable. New entries may disappear when you leave.');
    if (result.offline) status.append(' Unable to check the latest requests.');
    summary.textContent = totals(result);
    if (!result.entries.length && !result.offline) list.append(note('No AI requests recorded on this device.'));
    let offset = 0;
    const more = button('More history', nextPage, 'link');
    root.append(more);
    function nextPage() {
      for (const row of result.entries.slice(offset,offset+50)) {
        const box = el('div');
        box.append(el('strong',row.action+(row.repo?' · '+row.repo:'')),
          el('span',totals(row)),note(new Date(row.started*1000).toLocaleString()+' · '+row.state+
          (row.models?' · '+row.models:'')+(row.calls>1?' · '+row.calls+' calls':'')));
        list.append(box);
      }
      offset+=50;
      more.hidden=offset>=result.entries.length;
    }
    nextPage();
  }

  function route(view, id) {
    generation++;
    $('focus-link').href = '#focus/'+(validRepo(id)?id:project.origin);
    if (view !== 'focus' || !pilotEnabled || !pilotAccount) return;
    const repo = validRepo(id)?id:last?.repo || project.origin;
    $('focus-repo').value = repo;
    $('focus-repo').oninput = () => {
      $('focus-result').replaceChildren();
      $('focus-status').textContent = 'Read public activity to review this repository.';
    };
    $('focus-repo').disabled = $('focus-read').disabled = false;
    $('focus-form').onsubmit = event => {
      event.preventDefault();
      const name = $('focus-repo').value.trim().replace(/^https:\/\/github\.com\//i,'').replace(/\/$/,'').replace(/\.git$/i,'');
      if (!validRepo(name)) { $('focus-status').textContent = 'Enter owner/repository or a GitHub repository URL.'; return; }
      readRepo(name);
    };
    $('focus-live').href = '#living/'+repo;
    if (last?.repo === repo && last.themes) readRepo(repo);
    else {
      $('focus-result').replaceChildren();
      $('focus-status').textContent = 'Read public activity first. You decide whether to use GitHub AI.';
    }
  }
  async function readRepo(name) {
    const version = ++generation, user = pilotAccount;
    $('focus-result').replaceChildren();
    $('focus-repo').disabled = $('focus-read').disabled = true;
    $('focus-status').textContent = 'Reading public GitHub activity…';
    try {
      const cache = await device(user).read(name.toLowerCase());
      if (generation !== version || user !== pilotAccount) return;
      const data = await pilotPost('/api/focus/read',{repo:name,cache});
      if (generation !== version || user !== pilotAccount) return;
      last = data;
      history.replaceState(null,'','#focus/'+data.repo);
      currentView = location.hash;
      $('focus-live').href = '#living/'+data.repo;
      $('focus-repo').value = data.repo;
      render(data);
      if (data.cached) refresh();
    } catch (error) {
      if (generation === version) $('focus-status').textContent = error.message;
    } finally { if (generation === version) $('focus-repo').disabled = $('focus-read').disabled = false; }
  }
  async function generate(data) {
    const version = ++generation, user = pilotAccount;
    $('focus-repo').disabled = $('focus-read').disabled = true;
    $('focus-result').replaceChildren();
    $('focus-status').textContent = 'GitHub AI is comparing the selected evidence…';
    try {
      const answer = await pilotPost('/api/focus/generate',{ticket:data.ticket,confirm:true});
      if (answer.cache) await device(user).save(data.repo,answer.cache);
      if (generation !== version || user !== pilotAccount) return;
      last = {...data,...answer};
      render(last);
    } catch (error) {
      if (version === generation) $('focus-status').textContent = error.message+' Read the repo again to continue.';
    } finally {
      if (version === generation) $('focus-repo').disabled = $('focus-read').disabled = false;
      refresh();
    }
  }
  function sourceRow(data,item) {
    const row = link(item.title || item.url,item.url);
    row.target = '_blank';
    row.rel = 'noopener noreferrer';
    row.className = 'focus-source';
    row.prepend(el('small',(item.credit?item.credit+' · ':'')+kinds[item.kind]+' · '+(item.updated || '').slice(0,10)+' · '+item.count+
      (item.kind==='fork'?' stars · '+(item.tip?(item.inMainSample?'shared tip':'tip checked'):'listing only'):' comments')));
    const box = el('div',undefined,'focus-item');
    const start = button('Loom →',()=>draft(data,null,[item]));
    start.setAttribute('aria-label','Start Looming from '+item.title);
    box.append(row,start);
    return box;
  }
  // Each ply is one cited item. Time positions the knots. These curves express
  // thematic affinity only, never ancestry, a merge, or a verified return.
  function fabric(data, selected, select) {
    const box = el('div',undefined,'focus-fabric');
    const items = data.evidence.slice().sort((a,b)=>(a.updated||'').localeCompare(b.updated||''));
    const svg = (name,attrs,parent) => {
      const n = document.createElementNS('http://www.w3.org/2000/svg',name);
      for (const [key,val] of Object.entries(attrs)) n.setAttribute(key,val);
      parent.append(n);
      return n;
    };
    const scene = svg('svg',{viewBox:'0 0 360 175','aria-label':'Related activity, oldest to newest',role:'group'},box);
    svg('desc',{},scene).textContent='Each braid runs from its oldest source to its newest. Larger knots show more comments or fork stars.';
    const point = (x,y) => x.toFixed(1)+','+y.toFixed(1);
    const order = data.themes.map((t,i)=>i).sort((i,j)=>Number(i===selected)-Number(j===selected));
    for (const i of order) {
      const t = data.themes[i], main = i===selected, y = 88+(i-(order.length-1)/2)*42;
      const dye = colors[i], strand = svg('g',{opacity:main?1:.45,role:'button',tabindex:0,
        'aria-label':t.name,'aria-pressed':main},scene);
      strand.onclick = () => select(i);
      strand.onkeydown = e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(i,true); }
      };
      const curve = x => y+Math.sin(x/42+i)*10+Math.cos(x/23-i)*3;
      const path = (a,b,fn,stroke,width,opacity) => {
        const d=Array.from({length:85},(_,j)=>{
          const u=j/84,x=a+(b-a)*u;
          return (j?'L':'M')+point(x,fn(x,u));
        }).join('');
        svg('path',{d,stroke,'stroke-width':width,'stroke-linecap':'round',opacity,fill:'none'},strand);
      };
      path(12,341,curve,dye,17,.065);
      path(12,341,curve,'transparent',36,1);
      const refs=items.filter(item=>t.refs.includes(item.id));
      refs.forEach((item,k)=>{
        const time=row=>Date.parse(row.updated) || 0;
        const span=time(refs.at(-1))-time(refs[0]);
        const age=span?(time(item)-time(refs[0]))/span:k/Math.max(1,refs.length-1);
        const x0=14+246*(age*.65+.35*k/Math.max(1,refs.length-1));
        const direction=k%2?1:-1, start=curve(x0)+direction*17;
        const col=item.kind==='fork'?'#748187':item.kind==='discussion'?'#b97c37':item.kind==='issue'?'#cf7640':dye;
        for(let f=-2;f<=2;f++){
          const wave=x=>Math.sin(x/14+k*2.4+f*.14)*(5+f*.7);
          path(x0,334+f*2,(x,u)=>{
            const a=Math.min(1,u*3.3),mix=a*a*(3-2*a);
            return start*(1-mix)+(curve(x)+wave(x)+f*.85+Math.sin(x/6+f)*.54)*mix+
              f*3.7*Math.max(0,(u-.88)/.12)**2;
          },f===1?'#fffcdf':col,f===0?3:1,f===0?.83:.74);
        }
        const knot=svg('circle',{cx:x0,cy:start,r:3.4+Math.min(2.4,Math.log2(item.count+1)*.5),fill:'#fffdf6',stroke:col,'stroke-width':2},strand);
        svg('title',{},knot).textContent=item.title;
      });
      const end=curve(338);
      svg('circle',{cx:339,cy:end,r:12,fill:main?dye:'#fffdfa',stroke:dye},strand);
      svg('text',{x:339,y:end+4,'text-anchor':'middle',fill:main?'white':dye,'font-size':12},strand).textContent=i+1;
    }
    return box;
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
  function render(data,index=0,keyboard=false) {
    const root=$('focus-result');
    const counts=el('div',undefined,'focus-counts');
    for (const [kind,label] of Object.entries(kinds)) {
      const value=data.sources[kind]==='read'?String(data.evidence.filter(x=>x.kind===kind).length):data.sources[kind];
      counts.append(el('span',label+' · '+value));
    }
    root.replaceChildren(counts);
    const prefix=data.repo+' · '+data.head.slice(0,8)+' · ';
    const details=el('details');
    details.append(el('summary','Browse sources · Loom without AI'),...data.evidence.map(item=>sourceRow(data,item)));
    if (!data.themes) {
      $('focus-status').textContent=prefix+'No AI used'+(temporary?' · Storage unavailable':'');
      const preview=el('details');
      preview.append(el('summary','Data sent to GitHub AI'),el('pre',JSON.stringify(data.preview,null,2)));
      root.append(note('Public activity and earlier themes only. No files or private drafts. Results stay on this device.'),details,preview);
      if(data.reuse)root.append(note('Reusing '+data.reuse+' earlier themes with matching evidence.'));
      root.append(button(data.reuse?'Update with GitHub AI →':'Generate with GitHub AI →',()=>generate(data),'primary'),
        note('Uses your GitHub AI allowance. Reading an unchanged sample reopens it for free.'));
      return;
    }
    $('focus-status').textContent=prefix+(data.cached?'Cached on device · no new tokens':'GitHub AI · suggested themes');
    const list=el('div',undefined,'focus-tabs'), select=(i,key=false)=>render(data,i,key);
    data.themes.forEach((t,i)=>{
      const tab=button((i+1)+' · '+t.name,()=>select(i,true));
      tab.setAttribute('aria-pressed',String(index===i));
      list.append(tab);
    });
    const t=data.themes[index], evidence=t.refs.map(id=>data.evidence.find(x=>x.id===id));
    const evidenceBox=el('details');
    evidenceBox.append(el('summary','View '+evidence.length+' sources'),...evidence.map(item=>sourceRow(data,item)));
    const card=el('article',undefined,'focus-suggestion');
    card.append(el('small','Possible direction'),el('h2',t.direction),el('p',t.finding),
      button('Start Looming →',()=>draft(data,t,evidence),'primary'),note(t.test),evidenceBox,
      note('Opens a private, editable idea with sources. You choose when to ask the Guide or publish.'));
    root.append(fabric(data,index,select),list,card,details);
    if (location.hash.startsWith('#focus') && card.getBoundingClientRect().bottom>innerHeight)
      card.querySelector('button.primary').scrollIntoView({block:'nearest'});
    if(keyboard) list.children[index].focus({preventScroll:true});
  }
  function startFromActivity(item,repo,head) {
    const {sha, title, ref, by} = item;
    if (!validRepo(repo) || !validSha(head) || !validRepo(item.repo) || !validSha(sha)) return;
    draft({repo,head},null,[{kind:'commit',id:'c'+sha,title:title || ref || sha.slice(0,8),
      url:'https://github.com/'+item.repo+'/commit/'+sha,credit:by || item.repo+' contributors'}]);
  }
  return {route,account,refresh,startFromActivity};
})();
