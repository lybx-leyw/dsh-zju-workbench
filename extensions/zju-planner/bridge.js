(async () => {
  'use strict';
  const $ = (s, root = document) => root.querySelector(s);
  const all = (s, root = document) => [...root.querySelectorAll(s)];
  const xn = $('#xn')?.value, xq = $('#xq')?.value;
  if (!/^\d{4}-\d{4}$/.test(xn) || !/^\d+$/.test(xq) || $('#zbp-panel')) return;
  const term = `${xn}-${xq}`, key = `basket:${term}`, store = chrome.storage.local;
  const saved = await store.get(null);
  const expired = Object.keys(saved).filter(k => (k.startsWith('basket:') && saved[k]?.expires < Date.now()) || (k.startsWith('zjuPlanner.rating.v1:') && saved[k]?.expiresAt <= Date.now()));
  if (expired.length) await store.remove(expired);
  const prefs = (!expired.includes(key) && saved[key]) || {added:[], hidden:[], locks:{}, teachers:{}, settings:{}};
  prefs.weights ??= {};
  prefs.overrides ??= {};
  const courses = new Map(), enrolled = new Map(), ratings = new Map(), queue = new Set();
  const clean = v => String(v ?? '').replace(/<br\s*\/?\s*>/gi,'<br>').replace(/<(?!br>)[^>]*>/gi,'').replace(/&nbsp;/gi,' ').trim();
  const namesOf = v => [...new Set(clean(v).split(/<br>|[,，、;；\n]/i).map(s=>s.trim()).filter(s=>s && !/^(?:--?|待定|暂无|无)$/.test(s)))];
  const valid = code => typeof code === 'string' && /^[a-z0-9_.-]{3,40}$/i.test(code) && !['constructor','prototype','__proto__','00000000'].includes(code);
  const masked = $('#ylxs')?.value === '2';
  const section = r => ({
    ...Object.fromEntries(['xkkh','jsxm','sksj','xxq','skdd','rs','yxrs'].map(k=>[k,clean(r[k])])),
    masked, split: !!r.split || [r.brs,r.grs].some(n=>n!=null && n!=='' && Number(n)>=0)
  });
  function rowCounts(row){
    const first=sel=>$(sel,row)?.firstChild?.textContent?.trim()||'';
    const rs=first('td.rsxx')||row.dataset.rsxx||'';
    const allPending=first('td.sydd'), major=first('td.bxdd');
    const split=['td.brsxx','td.grsxx'].some(k=>/\d+\s*\//.test(first(k)) && $(k,row)?.getClientRects().length);
    return {rs,yxrs:allPending?`${major}~${allPending}`:'',split,masked};
  }
  const elem = (tag,cls,text) => {const el=document.createElement(tag);el.className=cls;el.textContent=text;if(tag==='button')el.type='button';return el};
  let syncError='', syncing=false, revision=0, port, timer, scanTimer, active=false, messageTimer, stopUntil=0;
  let generation=0, requests=Promise.resolve(), nextRequest=0;
  const frame=elem('iframe','','');frame.id='zbp-panel';frame.title='预备选课篮与课表比较';frame.dataset.mode='off';
  const fab=elem('button','zbp-fab','预备篮');
  const tip=elem('div','zbp-tip','');tip.setAttribute('role','status');
  function toast(text){tip.textContent=text;document.body.append(tip);clearTimeout(messageTimer);messageTimer=setTimeout(()=>tip.remove(),6500)}
  function mode(value){frame.dataset.mode=value;fab.hidden=value!=='off';if(value!=='off')frame.focus()}
  function open(code){mode('side');push();port?.postMessage({focus:code||''})}
  fab.onclick=()=>open();
  function save(){prefs.expires=Date.now()+180*86400000;store.set({[key]:prefs}).catch(()=>toast('预备篮本地保存失败，请检查扩展存储。'))}
  function lookup(code,name){const items=ratings.get(name)?.items||[];return items.length===1?items[0]:items.find(o=>String(o.id)===prefs.teachers[`${code}:${name}`])}
  function snapshot(c){
    const sections=c.sections.map(s=>{
      const teachers=namesOf(s.jsxm).map(name=>{
        const r=ratings.get(name), match=lookup(c.code,name);
        return {name,match,items:r?.items||[],pending:!!prefs.ratings&&!r,error:r?.error};
      });
      const known=teachers.filter(t=>Number.isFinite(t.match?.score));
      return {...s,override:prefs.overrides[s.xkkh],teachers,score_avg_trusted:known.length?known.reduce((n,t)=>n+t.match.score,0)/known.length:null,trusted_missing:prefs.ratings?Math.max(1,teachers.length)-known.length:0};
    });
    return {...c,sections,expectation:prefs.weights[c.code],locks:prefs.locks[c.code]||[]};
  }
  function push(){
    clearTimeout(timer);
    const label=`预备篮 ${courses.size}`;
    if(fab.textContent!==label)fab.textContent=label;
    for(const b of all('.zbp-add')){
      const on=courses.has(b.dataset.code), text=on?'已入篮 · 设置':'+ 加入预备篮';
      b.dataset.added=String(on);if(b.textContent!==text)b.textContent=text;
    }
    port?.postMessage({state:{term,revision,settings:prefs.settings,ratings:!!prefs.ratings,syncing,syncError,hidden:prefs.hidden.filter(c=>enrolled.has(c)),courses:[...courses.values()].map(snapshot)}});
  }
  function change(){revision++;push()}
  function request(kind,extra,token){
    const promise=requests.then(async()=>{
      if(token!==generation)return [];
      if(stopUntil>Date.now())throw Error('教务暂不可查询，请稍后再同步');
      await new Promise(r=>setTimeout(r,Math.max(0,nextRequest-Date.now())));
      if(token!==generation)return [];
      nextRequest=Date.now()+2050;
      const res=await fetch(`/jwglxt/xsxk/zzxkghb_cxZzxkGhb${kind}.html`,{method:'POST',credentials:'same-origin',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(16000),headers:{'X-Requested-With':'XMLHttpRequest','Content-Type':'application/x-www-form-urlencoded; charset=UTF-8'},body:new URLSearchParams({xn,xq,...extra})});
      if(!res.ok){
        if([401,403,429,503].includes(res.status)){
          const retry=res.headers.get('Retry-After');
          stopUntil=Math.max(Date.now()+60000,Date.parse(retry)||0,Date.now()+(Number(retry)||0)*1000);
        }
        throw Error(`教务 HTTP ${res.status}`);
      }
      const data=await res.json();if(!Array.isArray(data))throw Error('教务未返回列表，请确认登录和选课开放时间');return data;
    });
    requests=promise.catch(()=>{});return promise;
  }
  function metadata(head){
    const code=$('input[name=kcdm]',head)?.value;
    if(!valid(code))return null;
    return {code,name:$('.kcmc a',head)?.textContent.trim()||code,credit:parseFloat($('.kcmc i',head)?.textContent)||0,dl:$('#current_dl')?.value||'xk_1',parent:$('input[name=p_xkkh]',head)?.value||`T(${term})-${code}`};
  }
  function headFor(code){return all('.kc_head').find(h=>$('input[name=kcdm]',h)?.value===code && h.getClientRects().length)}
  function readRows(head){
    if(!head)return [];
    return all('tr.body_tr',head.closest('.panel')||head).map(row=>section({
      ...Object.fromEntries(['xkkh','jsxm','sksj','xxq','skdd'].map(k=>[k,$(k==='jsxm'?'td.jsxm a':`td.${k}`,row)?.innerHTML])),
      ...rowCounts(row)
    })).filter(r=>r.xkkh);
  }
  function addCourse(meta){
    const {code}=meta;
    if(courses.has(code))return;
    const chosen=enrolled.get(code)||[];
    const c={...meta,selected:chosen.map(s=>s.xkkh),sections:chosen,loading:true};
    courses.set(code,c);hydrate(c,generation);
  }
  async function hydrate(c,token){
    const head=headFor(c.code), meta=head?metadata(head):c;
    const rows=readRows(head);
    try{
      const data=await request('JxbList',{kcdm:c.code,xkkh:meta.parent||`T(${term})-${c.code}`,dl:meta.dl==='xk_9'?'xk_1':meta.dl||'xk_1',ylxs:$('#ylxs')?.value||'0'},token);
      const found=data.filter(r=>r.xkkh && String(r.xkkh).includes(`(${term})-`)).map(section);
      if(!found.length)throw Error('未获取全部教学班');
      c.sections=[...new Map([...c.sections,...found].map(s=>[s.xkkh,s])).values()];
    }catch(e){
      c.sections=[...new Map([...c.sections,...rows].map(s=>[s.xkkh,s])).values()];
      c.warning=c.sections.length?'仅有已选或页面班次，可能不全':'未读到教学班，请展开课程后同步';
    }
    if(token!==generation||courses.get(c.code)!==c)return;
    c.loading=false;change();enqueueTeachers();
  }
  async function sync(){
    if(syncing)return;
    const token=++generation;syncing=true;syncError='';change();
    try{
      const data=await request('Choosed',{},token);
      const grouped=new Map(), meta=new Map();
      for(const r of data){
        const code=r.t_kcdm||String(r.xkkh).match(/^\([^)]+\)-([^-]+)/)?.[1]||r.kcdm;
        if(!valid(code)||!String(r.xkkh).includes(`(${term})-`))throw Error('有已选记录无法识别，请核对学期与课程号');
        if(!grouped.has(code))grouped.set(code,[]);
        grouped.get(code).push(section(r));meta.set(code,{code,name:clean(r.kcmc)||code,credit:parseFloat(r.xf)||0});
      }
      enrolled.clear();courses.clear();
      for(const [code,list] of grouped)enrolled.set(code,list);
      prefs.hidden=prefs.hidden.filter(code=>enrolled.has(code));
      for(const c of meta.values())if(!prefs.hidden.includes(c.code))addCourse(c);
      for(const c of prefs.added)if(valid(c.code))addCourse(c);
    }catch(e){
      syncError='已选课同步失败，不能确认已选状态。请检查登录，稍后重新同步。';
      for(const c of courses.values())if(c.loading){c.loading=false;c.warning='读取中断，请重新同步'}
      for(const c of prefs.added)if(valid(c.code)&&!courses.has(c.code))addCourse(c);
    }finally{syncing=false;change();scan()}
  }
  function mark(cell){
    const labels=$('.zbp-mark',cell)||elem('span','zbp-mark','');
    const names=namesOf($('a:not(.zbp-link)',cell)?.innerHTML||[...cell.childNodes].filter(n=>n!==labels).map(n=>n.outerHTML||n.textContent).join(''));
    const code=cell.closest('tr')?.dataset.kcdm||cell.closest('.panel')?.querySelector('input[name=kcdm]')?.value||'';
    const sig=JSON.stringify(names.map(n=>[n,ratings.has(n),lookup(code,n)?.id,prefs.ratings]));
    if(labels.dataset.signature===sig)return;
    labels.dataset.signature=sig;labels.replaceChildren();
    if(!prefs.ratings){labels.remove();return}
    for(const name of names){
      if(!ratings.has(name))queue.add(name);
      const t=lookup(code,name),r=ratings.get(name);
      const text=(names.length>1?name+' ':'')+(t?`${t.score?.toFixed(2)??'暂无评分'}${t.count!=null?' · '+t.count+'人':''}`:!r?'查询中…':r.items?.length>1?'同名 · 选择':'暂无评分');
      const el=elem(t?'a':r?.items?.length>1?'button':'span','zbp-link',text);
      if(t){el.href=t.url;el.target='_blank';el.rel='noopener noreferrer';el.title=`${t.name} ${t.college||''} · 查看查老师`}
      else if(el.tagName==='BUTTON')el.onclick=e=>{
        e.stopPropagation();
        const picker=elem('select','zbp-link','');picker.setAttribute('aria-label',`确认${name}的学院`);
        picker.add(new Option('同名，暂不计分',''));
        for(const item of r.items)picker.add(new Option(`${item.college||'未知学院'} · ${item.score??'暂无评分'} · ${item.id}`,item.id));
        picker.onclick=event=>event.stopPropagation();
        picker.onchange=()=>{prefs.teachers[`${code}:${name}`]=picker.value;save();change();labels.remove();scan()};
        el.replaceWith(picker);picker.focus();
      };
      labels.append(el,document.createElement('br'));
    }
    if(!labels.isConnected)cell.append(labels);
  }
  async function enqueueTeachers(){
    if(!prefs.ratings)return;
    for(const c of courses.values())for(const s of c.sections)for(const name of namesOf(s.jsxm))if(!ratings.has(name))queue.add(name);
    if(active)return;active=true;
    try{
      while(prefs.ratings&&queue.size){
        const name=queue.values().next().value;queue.delete(name);if(ratings.has(name))continue;
        let r;try{r=await chrome.runtime.sendMessage({type:'rating',name})}catch{}
        if(!prefs.ratings)break;
        ratings.set(name,r||{items:[],error:'查询失败'});
        for(const cell of all('tr.body_tr td.jsxm'))mark(cell);
        clearTimeout(timer);timer=setTimeout(push,120);
      }
    }finally{active=false;push()}
  }
  function join(head){
    const meta=metadata(head);if(!meta)return;
    if(!courses.has(meta.code)){
      prefs.hidden=prefs.hidden.filter(c=>c!==meta.code);
      prefs.added=prefs.added.filter(c=>c.code!==meta.code);prefs.added.push(meta);save();addCourse(meta);change();
    }
    open(meta.code);
  }
  function markChance(row){
    const cell=$('td.an',row)||$('.xuanke,.tuike',row)?.closest('td');
    if(!cell)return;
    const id=$('td.xkkh',row)?.textContent.trim()||row.dataset.xkkh;
    if(!id)return;
    const submitted=!!$('.tuike,.tuike_bk',row)||[...enrolled.values()].some(rows=>rows.some(s=>s.xkkh===id));
    const estimate=PlannerSolver.estimate({...rowCounts(row),override:prefs.overrides[id]},submitted);
    const tag=$('.zbp-chance',cell)||elem('span','zbp-chance','');
    const text=estimate.value===null?'选中率未知':`${estimate.manual?'手填':'估算'} ${+(estimate.value*100).toFixed(1)}%`;
    tag.title=estimate.note+'。仅供参考，不是官方概率。';
    tag.dataset.risk=String(estimate.value!==null && estimate.value<0.5);
    if(tag.textContent!==text)tag.textContent=text;
    if(!tag.isConnected)cell.append(tag);
  }
  function scan(){
    for(const row of all('tr.body_tr'))markChance(row);
    for(const h of all('.kc_head')){
      if($('.zbp-add',h))continue;
      const meta=metadata(h);if(!meta)continue;
      const b=elem('button','zbp-add',courses.has(meta.code)?'已入篮 · 设置':'+ 加入预备篮');b.dataset.code=meta.code;b.dataset.added=String(courses.has(meta.code));
      b.onclick=e=>{e.preventDefault();e.stopPropagation();join(h)};
      ($('.kcmc',h)||h).insertAdjacentElement($('.kcmc',h)?'afterend':'beforeend',b);
    }
    if(prefs.ratings){for(const cell of all('tr.body_tr td.jsxm'))mark(cell);enqueueTeachers()}
  }
  async function locate(code,id){
    const c=courses.get(code);if(!c?.sections.some(s=>s.xkkh===id))return;
    mode('off');const h=headFor(code);
    const find=()=>all('tr.body_tr').find(row=>row.getClientRects().length && ($('td.xkkh',row)?.textContent.trim()===id||row.dataset.xkkh===id));
    let row=find();
    if(!row&&h?.querySelector('.expand_close.expand1')){
      h.click();for(let i=0;i<30&&!row;i++){await new Promise(r=>setTimeout(r,150));row=find()}
    }
    const target=row||h;
    if(target){target.scrollIntoView({behavior:'smooth',block:'center'});target.classList.add('zbp-hit');setTimeout(()=>target.classList.remove('zbp-hit'),6500)}
    toast(row?'已标出推荐班。请核对余量、限制与班号，再自行操作。':`请在教务搜索 ${code} 并展开，目标班：${id}。未执行选退课。`);
  }
  function receive({data:m}){
    const c=courses.get(m.code);
    if(m.action==='mode'&&['off','side','large'].includes(m.value))mode(m.value);
    if(m.action==='locate')locate(m.code,m.id);
    if(m.action==='sync')sync();
    if(m.action==='locks'&&c){prefs.locks[m.code]=m.ids.filter(id=>c.sections.some(s=>s.xkkh===id));save();change()}
    if(m.action==='settings'){prefs.settings=m.value;save();change()}
    if(m.action==='weight'&&c){
      if(m.value===null)delete prefs.weights[c.code];
      else if(Number.isFinite(m.value)&&m.value>=0.1&&m.value<=100)prefs.weights[c.code]=m.value;
      save();change();
    }
    if(m.action==='override'&&c?.sections.some(s=>s.xkkh===m.id)){
      if(m.value===null)delete prefs.overrides[m.id];
      else if(Number.isFinite(m.value)&&m.value>=0&&m.value<=100)prefs.overrides[m.id]=m.value;
      save();change();scan();
    }
    if(m.action==='remove'&&c){
      if(enrolled.has(m.code))prefs.hidden.push(m.code);
      for(const item of c.sections)delete prefs.overrides[item.xkkh];
      delete prefs.weights[m.code];
      prefs.added=prefs.added.filter(a=>a.code!==m.code);delete prefs.locks[m.code];courses.delete(m.code);save();change();scan();
    }
    if(m.action==='restore'){prefs.hidden=[];save();sync()}
    if(m.action==='ratingToggle'){
      prefs.ratings=!!m.value;queue.clear();ratings.clear();if(!prefs.ratings)for(const el of all('.zbp-mark'))el.remove();save();change();scan();
    }
    if(m.action==='choose'&&c){prefs.teachers[`${c.code}:${m.name}`]=m.value;save();change();scan()}
    if(m.action==='reset'){
      Object.assign(prefs,{added:[],hidden:[],locks:{},teachers:{},settings:{},weights:{},overrides:{},ratings:false});ratings.clear();queue.clear();
      for(const el of all('.zbp-mark'))el.remove();store.remove(key);courses.clear();sync();
    }
  }
  frame.onload=()=>{
    port?.close();const channel=new MessageChannel();port=channel.port1;port.onmessage=receive;
    frame.contentWindow.postMessage('zbp-ready',new URL(chrome.runtime.getURL('panel.html')).origin,[channel.port2]);push();
  };
  frame.src=chrome.runtime.getURL('panel.html');document.body.append(fab,frame);
  let signature=all('[name=right_xkkh]').map(el=>el.value).sort().join(';'),refresh;
  new MutationObserver(()=>{
    clearTimeout(scanTimer);scanTimer=setTimeout(()=>{
      scan();const current=all('[name=right_xkkh]').map(el=>el.value).sort().join(';');
      if(signature!==current){signature=current;clearTimeout(refresh);refresh=setTimeout(()=>{
        const known=[...enrolled.values()].flat().map(s=>s.xkkh).sort().join(';');if(known!==current&&!syncing)sync();
      },1500)}
    },180);
  }).observe(document.body,{childList:true,subtree:true});
  scan();sync();
})();
