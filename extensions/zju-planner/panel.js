(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const text=v=>esc(String(v||'').replace(/<br\s*\/?>/gi,' · '));
  const labels={early8:'早八少',total:'综合分高',chance:'加权选中率高',score:'加权评分高',missing:'缺评教师少',early10:'早十少',changes:'换班少'};
  function ranking(){
    const old=state.settings.order||Object.keys(labels);
    const keys=old.filter(key=>Object.hasOwn(labels,key));
    if(!keys.includes('total'))keys.splice(Math.max(0,keys.indexOf('score')),0,'total','chance');
    return [...new Set([...keys,...Object.keys(labels)])];
  }
  function blend(value){
    $('gradeLabel').textContent=`评分 ${100-value}%`;
    $('chanceLabel').textContent=`选中率 ${value}%`;
  }
  const chanceText=v=>Number.isFinite(v)?`${+(100*v).toFixed(1)}%`:'未知';
  const weight=c=>PlannerSolver.weight(c);
  const chance=(c,s)=>PlannerSolver.estimate(s,c.selected.includes(s.xkkh));
  const covered=c=>c.sections.filter(s=>!c.locks.length||c.locks.includes(s.xkkh)).every(s=>chance(c,s).value!==null);
  function chanceRow(c,s){
    const {value,heat,note}=chance(c,s);
    return `<div class="chance-row"><span><b class="${value===null?'quiet':value<0.5?'risk':''}">估算 ${chanceText(value)}</b>${heatTag(heat)}</span><label>手填 <input type="number" min="0" max="100" step="any" placeholder="自动" value="${esc(s.override)}" data-prob="${esc(c.code)}" data-id="${esc(s.xkkh)}" aria-label="${esc(short(s.xkkh))} 选中率百分比，留空自动"> %</label></div><div class="sub">${esc(note)}</div>`;
  }
  const palette=['#337ab7','#d58512','#31b0d5','#8e6aa8','#3e8f3e','#b56576','#5bc0de','#d9534f'];
  const heatLabel={hot:'热门',normal:'普通',cold:'冷门'};
  const heatTag=heat=>heat?`<span class="heat ${heat}">${heatLabel[heat]}</span>`:'';
  const days=' 一二三四五六日';
  const fmt=(score,n=3)=>Number.isFinite(score)?score.toFixed(n):'—';
  const num=(v,max,min=1)=>Math.max(min,Math.min(max,Math.floor(+v||min)));
  const short=id=>String(id).replace(/^\([^)]+\)-[^-]+-/,'');
  const pct=v=>`${(100*v).toFixed(2)}%`;
  let state,port,worker,result,base,current=0,pinned=-1,week=0,wide=false,aborted=false,error='',stale=false;
  const send=(action,extra={})=>port.postMessage({action,...extra});
  function view(large){
    wide=large;$('basket').hidden=large;$('wide').hidden=!large;$('back').hidden=!large;$('sync').hidden=large;
    $('title').textContent=large?'课表比较':'预备选课篮';send('mode',{value:large?'large':'side'});footer();
  }
  function focus(code){
    view(false);const card=$(`c-${code}`);if(card){card.open=true;card.scrollIntoView({block:'start'})}
  }
  function status(){
    const cs=state.courses,loading=cs.filter(c=>c.loading).length;
    const unavailable=cs.find(c=>!c.sections.length||c.locks.some(id=>!c.sections.some(s=>s.xkkh===id)));
    if(state.syncing)return '同步已选课…';
    if(loading)return `还有 ${loading} 门正在读取班次`;
    if(!cs.length)return '请先在课程行加入预备篮';
    if(unavailable)return `${unavailable.code} 班次不可用，检查锁定或重新同步`;
    return '';
  }
  function footer(){
    if(!state)return;
    const block=status(),has=result?.plans?.length>0;
    $('run').disabled=!worker&&!!block;$('run').textContent=worker?'中止搜索':result?'重新计算':'计算课表';$('show').hidden=wide||!has;
    $('status').className=error||stale?'bad':'';
    $('status').textContent=error||block||(worker?`正在搜索 · ${result?.visited??0}，暂定结果`:stale?'评分已更新，重新计算可刷新排名':aborted?'已中止，结果仅为暂定':has?`最小冲突方案 ${result.count} 套 · 显示 ${result.plans.length} 套`:'仅排课，不会提交选退课');
  }
  function teacher(t,code){
    const m=t.match;
    const link=m&&/^https:\/\/(chalaoshi\.de|dahua309\.uk|chalaoshi\.xhuya\.cn)\//.test(m.url)?`<a rel="noreferrer noopener" target="_blank" href="${esc(m.url)}">${fmt(m.score,2)}${m.count!=null?' · '+esc(m.count)+'人':''}</a>`:'';
    const pick=t.items.length>1?`<select data-teacher="${esc(t.name)}" data-code="${esc(code)}" aria-label="选择${esc(t.name)}的学院"><option value="">同名，暂不计分</option>${t.items.map(o=>`<option value="${esc(o.id)}" ${m?.id===o.id?'selected':''}>${esc(o.college||'未知学院')} · ${fmt(o.score,2)} · ${esc(o.id)}</option>`).join('')}</select>`:'';
    return `<span>${esc(t.name)} ${link||pick||(t.pending?'查询中…':'暂无评分')}</span>${link?pick:''}`;
  }
  function card(c,i){
    const code=esc(c.code),lock=c.locks.length,open=$(`c-${c.code}`)?.open;
    const unavailable=c.locks.some(id=>!c.sections.some(s=>s.xkkh===id));
    return `<details class="course" id="c-${code}" style="--color:${palette[i%palette.length]}" ${open?'open':''}>
      <summary><span class="grow">${esc(c.name)}<small>${code} · ${c.credit} 学分 · 预期 ${weight(c)}${c.selected.length?' · 教务已选':''}</small></span><span class="flag ${lock?'locked':''}">${c.loading?'读取中':c.warning?'班次不全':lock?'锁定 '+lock+' 班':c.sections.length+' 班任选'}</span></summary>
      <div class="priority"><div class="row"><label class="grow"><b>心理预期</b> <input type="number" data-weight="${code}" min="0.1" max="100" step="0.1" value="${weight(c)}" aria-label="${esc(c.name)} 心理预期"></label><button data-default="${code}">按学分恢复</button></div><p>占全篮权重 ${chanceText(weight(c)/state.courses.reduce((n,v)=>n+weight(v),0))}，同时影响评分与选中率。</p></div>
      <div class="tools"><button data-unlock="${code}" ${lock?'':'disabled'}>取消锁定</button>${c.selected.length?`<button data-selected="${code}">仅已选志愿</button>`:''}<span class="grow"></span><button data-remove="${code}">移出篮子</button></div>
      <div class="inset sub">${unavailable?'<b class="bad">锁定班次已失效，请取消锁定。</b>':c.warning?esc(c.warning):'勾选多个班时只从中选一个；全部取消即允许任意班。'}</div>
      ${c.sections.map(s=>`<div class="section ${c.locks.includes(s.xkkh)?'checked':''}"><label><input type="checkbox" data-lock="${code}" value="${esc(s.xkkh)}" ${c.locks.includes(s.xkkh)?'checked':''}>${text(s.jsxm)||'教师待定'}${c.selected.includes(s.xkkh)?'<span class="flag">已选</span>':''}</label>
      <div class="sub">${esc(short(s.xkkh))} · ${text(s.xxq)} ${text(s.sksj)||'时间待定'}</div><div class="sub">${text(s.skdd)}${s.rs?' · 余量/容量 '+text(s.rs):''}</div>
      ${chanceRow(c,s)}
      ${state.ratings?`<div class="tagline sub">${s.teachers.map(t=>teacher(t,c.code)).join('')}</div>`:''}</div>`).join('')}
    </details>`;
  }
  function settings(){
    const {limit=50,weeks=16,share=50}=state.settings,order=ranking();
    if(document.activeElement!==$('share')){$('share').value=share;blend(share)}
    $('rank').innerHTML=order.map((k,i)=>`<div class="row"><span class="grow">${i+1}. ${esc(labels[k])}</span>${[-1,1].map(d=>`<button aria-label="${d<0?'上移':'下移'}${labels[k]}" data-rank="${i}" data-d="${d}" ${order[i+d]?'':'disabled'}>${d<0?'↑':'↓'}</button>`).join('')}</div>`).join('');
    if(document.activeElement!==$('limit'))$('limit').value=limit;
    if(document.activeElement!==$('weeks'))$('weeks').value=weeks;
  }
  function render(){
    const cs=state.courses,credit=cs.reduce((n,c)=>n+c.credit,0);
    $('term').textContent=`${state.term}  ·  本地规划`;$('sync').disabled=state.syncing;
    $('summary').innerHTML=`<div><strong>${cs.length}</strong> 门　<strong>${Number(credit.toFixed(2))}</strong> 学分</div><b>每门排一个班</b>`;
    const warnings=[];
    if(state.syncError)warnings.push(esc(state.syncError));
    if(state.hidden.length)warnings.push(`已忽略 ${state.hidden.map(esc).join('、')}，不会检查与它们的冲突。<button id="restore">恢复已选</button>`);
    if(cs.some(c=>c.warning))warnings.push('部分班次读取不全，结果仅限当前候选。展开对应课程后可重新同步。');
    $('notices').innerHTML=warnings.map(s=>`<div class="warn">${s}</div>`).join('');
    const prev=document.activeElement,prior=prev?.dataset.lock?{code:prev.dataset.lock,id:prev.value}:null;
    const scroll=$('basket').scrollTop;
    $('courses').innerHTML=cs.map(card).join('')||'<div class="empty">在教务课程名旁点「加入预备篮」<p>已选课自动加入，默认允许推荐换班。</p></div>';
    if(prior)[...document.querySelectorAll('[data-lock]')].find(el=>el.dataset.lock===prior.code&&el.value===prior.id)?.focus({preventScroll:true});
    $('basket').scrollTop=scroll;
    const teachers=cs.flatMap(c=>c.sections.flatMap(s=>s.teachers));
    $('rate').checked=state.ratings;
    const pending=teachers.filter(t=>t.pending).length;
    $('rated').textContent=state.ratings?pending?`待查 ${new Set(teachers.filter(t=>t.pending).map(t=>t.name)).size} 位`:`${teachers.filter(t=>Number.isFinite(t.match?.score)).length}/${teachers.length} 条有评分`:'';
    settings();footer();
  }
  function stop(){worker?.terminate();worker=null}
  function update(next){
    if(state&&state.revision!==next.revision){
      stop();result=null;base=null;stale=false;aborted=false;error='';if(wide)view(false);
    }else if(base){
      const values=o=>JSON.stringify(o.courses.map(c=>c.sections.map(s=>[s.score_avg_trusted,s.trusted_missing])));
      stale=values(base)!==values(next);
    }
    state=next;render();
  }
  function solve(){
    if(worker){stop();aborted=true;if(result?.plans.length)display();else view(false);footer();return}
    if(status())return;
    result=null;error='';stale=aborted=false;current=0;pinned=-1;week=0;
    base=structuredClone(state);base.weeks=state.settings.weeks||16;
    worker=new Worker('search-worker.js');
    function fail(msg){error=msg;stop();view(false);footer()}
    worker.onerror=e=>fail(e.message||'搜索线程异常');
    worker.onmessage=({data})=>{
      if(data.error)return fail(data.error);
      if(data.result){stop();result=data.result;if(!result.plans.length)return fail('没有可用方案，请检查锁定班次。')}
      else result=data.partial;
      if(result?.plans?.length){current=0;pinned=-1;display()}
      footer();
    };
    worker.postMessage({courses:base.courses,order:ranking(),share:state.settings.share??50,limit:state.settings.limit||50,weeks:base.weeks});footer();
  }
  function range(nums){
    const uniq=[...new Set(nums)].sort((a,b)=>a-b),out=[];
    for(let i=0;i<uniq.length;i++){const start=uniq[i];while(uniq[i+1]===uniq[i]+1)i++;out.push(start===uniq[i]?start:`${start}–${uniq[i]}`)}
    return out.join('、');
  }
  function weekText(ws){
    if(ws.length===base.weeks)return '全学期';
    if(ws.every(w=>w%2===1)&&ws.length===Math.ceil(base.weeks/2))return '单周';
    if(ws.every(w=>w%2===0)&&ws.length===Math.floor(base.weeks/2))return '双周';
    return `第${range(ws)}周`;
  }
  function describe(slots){
    const times=new Map();
    for(const key of slots){const [w,d,p]=key.split(':').map(Number);const k=`${d}:${p}`;if(!times.has(k))times.set(k,[]);times.get(k).push(w)}
    const groups=new Map();
    for(const [key,ws] of times){const [d,p]=key.split(':').map(Number),k=`${weekText(ws)} 周${days[d]}`;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(p)}
    return [...groups].map(([k,ps])=>`${k} 第${range(ps)}节`).join('；');
  }
  function selected(plan){return base.courses.map((c,i)=>c.sections.find(s=>s.xkkh===plan.ids[i]))}
  function calendar(plan,index){
    const secs=selected(plan),cells=new Map();let nday=5,nperiod=10;
    const collisions=secs.map(()=>new Set());
    for(const {a,b,slots} of plan.conflicts)for(const key of slots){collisions[a].add(key);collisions[b].add(key)}
    secs.forEach((s,i)=>{
      for(const key of PlannerSolver.parse(s,base.weeks).slots){
        const [w,d,p]=key.split(':').map(Number);if(week&&week!==w)continue;
        nday=Math.max(nday,d);nperiod=Math.max(nperiod,p);
        const k=`${d}:${p}`;if(!cells.has(k))cells.set(k,new Map());
        const group=cells.get(k);if(!group.has(i))group.set(i,{ws:[],clash:false});
        const entry=group.get(i);entry.ws.push(w);if(collisions[i].has(key))entry.clash=true;
      }
    });
    const sig=(d,p)=>JSON.stringify([...(cells.get(`${d}:${p}`)||[])]);
    let body='';
    for(let p=1;p<=nperiod;p++){
      body+=`<tr><th>${p}</th>`;
      for(let d=1;d<=nday;d++){
        const group=cells.get(`${d}:${p}`);if(!group){body+='<td></td>';continue}
        const value=sig(d,p);if(value===sig(d,p-1))continue;
        let last=p;while(sig(d,last+1)===value)last++;
        body+=`<td rowspan="${last-p+1}">${[...group].map(([i,{ws,clash}])=>`<div class="block ${clash?'clash':''}" style="--color:${palette[i%palette.length]}" title="${text(secs[i].skdd)}"><b>${clash?'冲突 · ':''}${esc(base.courses[i].name)}</b><span>${text(secs[i].jsxm)}${week?'':' · '+weekText(ws)}</span></div>`).join('')}</td>`;
      }
      body+='</tr>';
    }
    return `<div class="board"><h3>方案 ${index+1} · 综合 ${fmt(plan.total,2)} 分　<span class="sub">加权选中率 ${chanceText(plan.chance)} · 早八 ${plan.early8} · 早十 ${plan.early10} · 评分 ${fmt(plan.score)} · 换班 ${plan.changes}</span></h3><div class="scroll"><table class="calendar"><thead><tr><th>节</th>${[...days.slice(1,nday+1)].map(d=>`<th>周${d}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div></div>`;
  }
  function riskCell(plan,c,s){
    const {value,heat,note}=chance(c,s);
    const share=plan.score===null?1:(base.settings.share??50)/100;
    const loss=covered(c)&&plan.chanceWeight?100*share*weight(c)/plan.chanceWeight*(1-value):null;
    return `<td class="chance-cell" title="${esc(note)}"><b class="${value!==null&&value<0.5?'risk':'success'}">${chanceText(value)}</b>${heatTag(heat)}${s.override!=null?' · 手填':''}<small>预期 ${weight(c)} · ${loss===null?'不计概率':loss===0?'不扣分':`风险 −${fmt(loss,2)} 分`}</small></td>`;
  }
  function details(plan){
    const secs=selected(plan);
    const rows=secs.map((s,i)=>{
      const c=base.courses[i],kept=c.selected.includes(s.xkkh),action=!c.selected.length?'新增':kept?c.selected.length>1?'已有志愿':'不变':'换班';
      const original=c.selected.map(id=>esc(short(id))).join(' / ');
      return `<tr><td><b>${esc(c.name)}</b><br><span class="sub">${esc(c.code)} · ${c.credit} 学分</span></td><td>${text(s.jsxm)}<br><span class="sub">班均 ${fmt(s.score_avg_trusted,2)}${s.trusted_missing?' · 缺评 '+s.trusted_missing:''}</span></td>${riskCell(plan,c,s)}<td>${text(s.xxq)} ${text(s.sksj)}<br><span class="sub">${text(s.skdd)}</span></td><td><span class="${kept?'':'swap'}">${action}</span><br><span class="id" title="${esc(s.xkkh)}">${original&&!kept?original+' → ':''}${esc(short(s.xkkh))}</span></td><td><button data-locate="${i}">定位推荐班</button></td></tr>`;
    });
    return `<h2>方案 ${current+1} · 选择与变更</h2><p>只定位教务原生按钮。请先核对余量、资格、志愿和考试安排，换班前不要盲目退选。</p><div class="board scroll"><table><thead><tr><th>课程</th><th>教师与评分</th><th>选中率估算 / 风险</th><th>时间与地点</th><th>变更 / 班号</th><th>教务页</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  }
  function display(){
    if(!wide)view(true);
    const plans=result.plans,plan=plans[current],compare=pinned>=0&&pinned!==current;
    const temp=worker||aborted;
    $('overview').innerHTML=`<h2>${temp?'暂定结果':plan.iou?'最小冲突':'零冲突'} · ${result.count} 套</h2><p>总 IoU ${pct(plan.iou)}　展示前 ${plans.length} 套</p>`;
    $('list').innerHTML=plans.map((p,i)=>`<button data-index="${i}" class="option ${i===current?'selected':''} ${pinned===i?'pinned':''}"><span class="row"><b>${pinned===i?'对照 ':''}方案 ${i+1}</b><strong>${fmt(p.total,2)} 分</strong></span><span class="probLine">加权选中率 ${chanceText(p.chance)} · 评分 ${fmt(p.score,2)}</span><span class="sub">早八 ${p.early8} · 早十 ${p.early10} · 缺评 ${p.missing} · 换 ${p.changes}</span></button>`).join('');
    $('pick').innerHTML=`<h2>${compare?`方案 ${pinned+1} 与 `:''}方案 ${current+1}</h2><select id="week" aria-label="教学周"><option value="0">全学期</option>${Array.from({length:base.weeks},(_,i)=>`<option ${week===i+1?'selected':''} value="${i+1}">第 ${i+1} 周</option>`).join('')}</select><button id="pin" ${temp?'disabled':''}>${pinned>=0?'取消对照':'设为对照'}</button>`;
    const messages=[];
    const excluded=base.courses.filter(c=>!covered(c));
    if(excluded.length)messages.push(`<div class="warn">${excluded.map(c=>esc(c.name)).join('、')}：有候选班缺少可靠概率，整门暂不参与选中率比较。可手填概率或锁定其他班。</div>`);
    const zero=selected(plan).filter((s,i)=>chance(base.courses[i],s).value===0).map(s=>s.xkkh);
    if(zero.length)messages.push(`<div class="warn">当前方案含估算选中率为 0 的班次（${zero.map(esc).join('、')}）。如非已落实，请谨慎填报，可锁定其他班或手填实际概率。</div>`);
    if(plan.chance!==null)messages.push(`<div class="note">选中率按心理预期加权，不代表全部选上的概率。${plan.score===null?'仅按选中率计分。':`综合分：评分 ${100-(base.settings.share??50)}% + 选中率 ${base.settings.share??50}%。`} 仅供参考。</div>`);
    if(temp)messages.push('<div class="warn">搜索未完成，课表和排名仅为暂定。</div>');
    if(!base.ratings)messages.push('<div class="note">未启用查老师，本次不比较评分和缺评数量。可在预备篮中开启。</div>');
    if(base.hidden.length||base.syncError||base.courses.some(c=>c.warning))messages.push('<div class="warn">存在忽略的已选课、同步失败或班次不全。结果仅针对当前候选。</div>');
    if(base.courses.some(c=>c.sections.some(s=>s.teachers.some(t=>t.pending))))messages.push('<div class="warn">本次使用计算时已取得的评分。教师查询完成后，可重新计算。</div>');
    if(pinned>=0&&!compare)messages.push('<div class="note">已固定这套课表。再选另一套即可比较。</div>');
    for(const index of compare?[pinned,current]:[current]){
      const p=plans[index];if(!p.conflicts.length)continue;
      messages.push(`<div class="alert"><b>方案 ${index+1} 仍有冲突 · 总 IoU ${pct(p.iou)}</b>　${temp?'暂未找到零冲突方案。':'当前候选没有零冲突解。'}不代表教务允许冲突选课。${p.conflicts.map(({a,b,slots})=>`<div class="conflict">${esc(base.courses[a].name)} × ${esc(base.courses[b].name)}：${describe(slots)}（${slots.length} 节）</div>`).join('')}</div>`);
    }
    $('warnings').innerHTML=messages.join('');$('tables').className=compare?'compare':'';
    $('tables').innerHTML=(compare?calendar(plans[pinned],pinned):'')+calendar(plan,current);
    $('changes').innerHTML=details(plan);footer();
  }
  window.addEventListener('message',e=>{
    if(port||e.source!==parent||e.origin!=='https://zdbk.zju.edu.cn'||e.data!=='zbp-ready'||!e.ports[0])return;
    port=e.ports[0];port.onmessage=({data})=>{if(data.state)update(data.state);if('focus' in data)focus(data.focus)};
  });
  $('sync').onclick=()=>send('sync');$('back').onclick=()=>view(false);$('run').onclick=solve;$('show').onclick=display;
  $('close').onclick=()=>send('mode',{value:'off'});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]'))wide?view(false):$('close').click()});
  $('rate').onchange=e=>send('ratingToggle',{value:e.target.checked});
  $('reset').onclick=()=>{
    const d=document.createElement('dialog');d.className='dialog';d.innerHTML='<form method="dialog"><b>重置本学期预备篮？</b><p>清除手动加入、锁定和排序偏好，并重新读取教务已选课。不修改教务记录。</p><div class="row"><button value="cancel">取消</button><button class="primary" value="yes">确认重置</button></div></form>';
    document.body.append(d);d.onclose=()=>{if(d.returnValue==='yes')send('reset');d.remove()};d.showModal();
  };
  function configure(extra){send('settings',{value:{...state.settings,...extra}})}
  $('share').oninput=e=>blend(e.target.value);
  document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('[data-weight],[data-prob]'))e.target.blur()});
  document.addEventListener('change',e=>{
    const el=e.target;
    if(el.id==='share')configure({share:+el.value});
    if(el.dataset.weight){
      const value=el.value===''?null:Math.max(.1,Math.min(100,Math.round(+el.value*10)/10));
      send('weight',{code:el.dataset.weight,value});
    }
    if(el.dataset.prob){
      const value=el.value===''?null:Math.max(0,Math.min(100,+el.value));
      send('override',{code:el.dataset.prob,id:el.dataset.id,value});
    }
  });
  document.addEventListener('change',e=>{
    const el=e.target,{lock,teacher,code}=el.dataset;
    if(lock){const c=state.courses.find(c=>c.code===lock);send('locks',{code:lock,ids:el.checked?[...c.locks,el.value]:c.locks.filter(id=>id!==el.value)})}
    if(teacher)send('choose',{code,name:teacher,value:el.value});
    if(el.id==='weeks'||el.id==='limit'){el.value=num(el.value,el.id==='weeks'?40:500,el.id==='weeks'?2:1);configure({[el.id]:+el.value})}
    if(el.id==='week'){week=+el.value;display()}
  });
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b||!state)return;
    const {rank,d,remove,unlock,selected,index,locate}=b.dataset;
    if(b.id==='restore')send('restore');
    if(remove)send('remove',{code:remove});
    if(unlock)send('locks',{code:unlock,ids:[]});
    if(selected)send('locks',{code:selected,ids:state.courses.find(c=>c.code===selected).selected});
    if(b.dataset.default)send('weight',{code:b.dataset.default,value:null});
    if(rank!=null){const order=ranking(),i=+rank,j=i+Number(d);[order[i],order[j]]=[order[j],order[i]];configure({order})}
    if(index!=null){current=+index;display();document.querySelector('article').scrollTop=0}
    if(b.id==='pin'){pinned=pinned>=0?-1:current;display()}
    if(locate!=null)send('locate',{code:base.courses[locate].code,id:result.plans[current].ids[locate]});
  });
})();
