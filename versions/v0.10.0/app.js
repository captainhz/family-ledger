const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=cents=>'¥'+(cents/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const entryTypes={expense:'支出',income:'收入'};
const types={expense:'支出',income:'收入',refund:'退款',transfer:'转移',unknown:'待确认'};
const mainPages={home:['▦','账本'],import:['⇧','导入'],members:['◎','我的']};
const pages={home:['▦','总览'],transactions:['☷','交易流水'],import:['⇧','账单导入'],review:['◇','待确认'],stats:['▥','统计分析'],members:['◎','家庭成员']};
const key='family-ledger-v0.10.0';
const initial=()=>({entries:[],members:['我','家人'],rules:{},batches:[]});
let state=initial();
try {state=JSON.parse(localStorage.getItem(key))||state;} catch {}
state=upgradeState(state);
let paymentFilter='', accountFilter='', categoryFilter='', subcategoryFilter='', scopeFilter='';
let page='home', month=today().slice(0,7), member='', flow='', source=0, preview=null, fileError='', importMember='我', scope='家庭', timer;
function save(next=state){if(cloud.user)return queueCloudSave({...next,members:familyMembers(next)});if(cloud.loading){toast('请等待共享账本连接完成。');return false;}try{localStorage.setItem(key,JSON.stringify(next));state=next;return true;}catch{toast('浏览器无法保存，请检查存储权限或空间。');return false;}}
function toast(message){$('toast').textContent=message;$('toast').style.display='block';clearTimeout(timer);timer=setTimeout(()=>$('toast').style.display='none',3000);}
function go(next){page=next;render();window.scrollTo(0,0);}
const opt=(values,selected)=>values.map(v=>`<option ${v===selected?'selected':''}>${esc(v)}</option>`).join('');
const typeOptions=selected=>Object.entries(entryTypes).map(([k,v])=>`<option value="${k}" ${k===selected?'selected':''}>${v}</option>`).join('');
const filtered=()=>state.entries.filter(t=>(!month||t.date.startsWith(month))&&(!paymentFilter||paymentChannel(t)===paymentFilter)&&(!member||t.member===member)&&(!accountFilter||t.accountId===accountFilter||t.toAccountId===accountFilter)&&(!categoryFilter||t.category===categoryFilter)&&(!subcategoryFilter||t.subcategory===subcategoryFilter)&&(!scopeFilter||t.scope===scopeFilter));
const sort=entries=>[...entries].sort((a,b)=>(b.date+(b.paidAt||'')).localeCompare(a.date+(a.paidAt||'')));
function title(name,sub,buttons=''){return `<div class="head"><div><h1>${name}</h1><p>${sub}</p></div><div class="actions">${buttons}</div></div>`;}
const add='<button onclick="edit()">＋ 记一笔</button>';
const upload='<button class="primary" onclick="go(\'import\')">⇧ 导入账单</button>';
function row(t,review=false){
 const amount=(t.type==='income'||t.type==='refund'?'+':t.type==='expense'?'−':'')+money(t.cents);
 return `<div class="row"><div class="merchant"><span class="tile">${esc((t.category||'其他')[0])}</span><div><strong>${esc(t.name)}</strong><small>${esc(t.member)} · ${esc(t.category)}${t.subcategory?' / '+esc(t.subcategory):''}</small><small>${esc(t.date)} ${esc(t.paidAt||'')}${paymentChannel(t)?' · '+esc(paymentChannel(t)):''}${t.linked?.length?' · 已合并':''}${t.orderSummary?'<small>订单商品：'+esc(t.orderSummary)+'</small>':''}</small></div></div><div class="meta"><span class="pill">${esc(t.category+(t.subcategory?' / '+t.subcategory:''))}</span><small>${esc(t.member)} · ${esc(t.scope)}</small></div><div class="amount ${['income','refund'].includes(t.type)?'positive':''}">${amount}<small><button class="quiet" onclick="edit('${t.id}')">${review?'核对':'详情'}</button></small></div></div>`;
}
const list=(rows,review=false)=>`<div class="list">${rows.map(t=>row(t,review)).join('')||'<p>当前筛选下没有记录。</p>'}</div>`;
function analytics(full){
 const entries=filtered().filter(t=>t.status==='posted');
 const sum=kind=>entries.filter(t=>t.type===kind).reduce((a,t)=>a+t.cents,0);
 const income=sum('income'), gross=sum('expense'), refund=sum('refund'), spend=gross-refund;
 const days=month?new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate():31;
 const weeks=Array.from({length:Math.ceil(days/7)},(_,i)=>entries.filter(t=>t.type==='expense'&&Math.floor((Number(t.date.slice(-2))-1)/7)===i).reduce((a,t)=>a+t.cents,0));
 const max=Math.max(1,...weeks);
 const groups=state.taxonomy.map(c=>c.name).map(c=>[c,entries.filter(t=>t.type==='expense'&&t.category===c).reduce((a,t)=>a+t.cents,0)]).filter(([,a])=>a>0).sort((a,b)=>b[1]-a[1]);
 const colors=['#087e62','#54b894','#9ad2ba','#d4e9a8','#d4b884','#9cbdd2','#8b91c5','#e9a899','#7d9e9a','#e4d4b0'];
 let position=0;
 const segments=groups.map(([,n],i)=>{const start=position;position+=n/gross*100;return `${colors[i]} ${start}% ${position}%`;});
 const count=pendingReviewCount();
 return title(full?'统计分析':'家庭账本总览',full?'按月份和付款成员查看已入账收支。':'查看家庭收支、账单流水和待确认交易。',full?'':add+upload)+filters()+
 `<div class="cards"><section class="box dark"><span>本期结余</span><div class="metric">${money(income-spend)}</div><small>收入 − 净支出</small></section><section class="box"><span class="muted">本期净支出</span><div class="metric">${money(spend)}</div><small>退款冲减 ${money(refund)}</small></section><section class="box"><span class="muted">本期收入</span><div class="metric positive">${money(income)}</div><small>${entries.filter(t=>t.type==='income').length} 笔收入</small></section></div>
 <div class="cols"><section class="box"><div class="between"><h2>支出趋势</h2><span class="muted">按月内日期分组 · 原始支出</span></div><div class="bars">${weeks.map((n,i)=>`<div class="barcol"><span>${n?money(n):'—'}</span><div class="bar" style="height:${n/max*95}px"></div><span>${i*7+1}–${Math.min(days,i*7+7)}日</span></div>`).join('')}</div></section>
 <section class="box"><h2>支出构成</h2><div class="split"><div class="ring" role="img" aria-label="支出构成环形图" style="background:${gross?'conic-gradient('+segments.join(',')+')':'#e9efec'}"></div><div class="legend">${groups.map(([c,n],i)=>`<div class="between"><span><i class="dot" style="background:${colors[i]}"></i>${c}</span><b>${(n/gross*100).toFixed(0)}%</b></div>`).join('')||'暂无支出'}</div></div></section></div>`+
 (full?`<section class="box"><h2>成员支出</h2>${familyMembers().filter(m=>!member||m===member).map(m=>`<div class="row"><strong>${esc(m)}</strong><span class="meta">净支出</span><span class="amount">${money(entries.filter(t=>t.member===m).reduce((a,t)=>a+(t.type==='expense'?t.cents:t.type==='refund'?-t.cents:0),0))}</span></div>`).join('')}</section>`:
 `<div class="notice between"><span><strong>${count} 笔待确认</strong> <span class="muted">核对分类、方向或疑似重复交易</span></span><button onclick="go('review')">查看待确认 →</button></div><section class="box"><div class="between"><h2>最近交易</h2><button class="quiet" onclick="go('transactions')">全部流水 →</button></div>${list(sort(entries).slice(0,5))}</section>`);
}
function addMember(event){event.preventDefault();const name=event.target.memberName.value.trim();if(!name||familyMembers().includes(name)){toast('请输入未使用的成员昵称。');return;}if(save({...state,members:[...state.members,name]}))render();}
function clearPreview(){preview=null;fileError='';render();}
function undoBatch(id){
 if(!confirm('撤销此批次的来源。仍有其他来源支持的消费会保留，已人工修改的分类会沿用。'))return;
 const entries=state.entries.flatMap(entry=>{
  const remaining=(entry.linked||[]).filter(link=>link.batch!==id);
  if(entry.batch!==id)return [{...entry,linked:remaining}];
  if(!remaining.length)return [];
  const [promoted,...linked]=remaining;
  return [{...entry,source:promoted.source,external:promoted.external||'',batch:promoted.batch,rawFields:promoted.rawFields||{},sourceLine:promoted.sourceLine,adapter:promoted.adapter,linked}];
 });
 const removed=new Set(state.entries.filter(t=>!entries.some(x=>x.id===t.id)).map(t=>t.id));
 if(entries.some(t=>t.refundOf&&removed.has(t.refundOf))){toast('该批次消费已关联退款，请先处理退款关联后撤销。');return;}
 if(save({...state,entries,batches:state.batches.filter(b=>b.id!==id)})){clearPreview();toast('已撤销批次来源，保留仍有来源的交易');}
}
function removeEntry(id){if(confirm('删除这笔交易？')&&save({...state,entries:state.entries.filter(t=>t.id!==id)})){$('dialog').close();preview=null;render();}}
render();

if(location.protocol!=='file:')connectSession();else {cloud.ready=true;cloud.error='请通过记账服务网址打开';render();}
