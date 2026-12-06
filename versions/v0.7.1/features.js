function today(){return new Date().toLocaleDateString('sv-SE');}
function upgradeState(data){
 const taxonomy=categories.map(name=>({name,children:[],active:true}));
 const children={'餐饮':['随便吃','买菜','饮料咖啡','外卖','水果','水'],'交通':['停车费','打车','公交地铁'],'居住':['房租','物业'],'日用购物':['日用品','家居']};
 taxonomy.forEach(c=>c.children=(children[c.name]||[]).map(name=>({name,active:true})));
 taxonomy.push({name:'固定费用',active:true,children:['打扫','话费'].map(name=>({name,active:true}))},{name:'social',active:true,children:[{name:'请咖啡',active:true}]});
 return {...data,schemaVersion:2,taxonomy:data.taxonomy||taxonomy,accounts:data.accounts||[
  {id:'cash',name:'现金',type:'现金',owner:data.members[0]||'我',card:'',active:true},
  {id:'wx',name:'微信零钱',type:'储值',owner:data.members[0]||'我',card:'',active:true},
  {id:'ali',name:'支付宝余额',type:'储值',owner:data.members[0]||'我',card:'',active:true},
  {id:'cmb',name:'招商信用卡',type:'信用卡',owner:data.members[0]||'我',card:'1234',active:true}
 ],recurring:data.recurring||[],budgets:data.budgets||{},accountAliases:data.accountAliases||{},merchantAliases:data.merchantAliases||{},entries:data.entries.map(t=>({...t,subcategory:t.subcategory||'',note:t.note||''}))};
}
let importAccount='';
function accountName(id){return state.accounts.find(a=>a.id===id)?.name||'账户待补充';}
function accountOptions(selected,includeInactive=false){
 return state.accounts.filter(a=>a.active||includeInactive||a.id===selected).map(a=>`<option value="${esc(a.id)}" ${a.id===selected?'selected':''}>${esc(a.name)} · ${esc(a.owner)}${a.active?'':'（已停用）'}</option>`).join('');
}
function categoryOptions(selected){
 return state.taxonomy.filter(c=>c.active||c.name===selected).map(c=>`<option ${c.name===selected?'selected':''}>${esc(c.name)}</option>`).join('');
}
function childOptions(category,selected){
 return '<option value="">未细分</option>'+(state.taxonomy.find(c=>c.name===category)?.children||[]).filter(c=>c.active||c.name===selected).map(c=>`<option ${c.name===selected?'selected':''}>${esc(c.name)}</option>`).join('');
}
function filters(){
 return `<div class="filters"><input aria-label="月份" type="month" value="${month}" onchange="month=this.value||today().slice(0,7);render()"><select aria-label="付款成员" onchange="member=this.value;render()"><option value="">全部成员</option>${opt(state.members,member)}</select>
 <details class="more-filters"><summary>筛选条件${accountFilter||categoryFilter||scopeFilter?' · 已启用':''}</summary><div class="filters">
 <select aria-label="账户" onchange="accountFilter=this.value;render()"><option value="">全部账户</option>${accountOptions(accountFilter,true)}</select>
 <select aria-label="分类" onchange="categoryFilter=this.value;subcategoryFilter='';render()"><option value="">全部类别</option>${categoryOptions(categoryFilter)}</select>
 ${categoryFilter?`<select aria-label="子类" onchange="subcategoryFilter=this.value;render()"><option value="">全部子类</option>${childOptions(categoryFilter,subcategoryFilter).replace('<option value="">未细分</option>','')}</select>`:''}
 <select aria-label="归属" onchange="scopeFilter=this.value;render()"><option value="">全部归属</option>${opt(['家庭','个人'],scopeFilter)}</select>
 <button onclick="accountFilter='';categoryFilter='';subcategoryFilter='';scopeFilter='';member='';render()">重置筛选</button></div></details></div>`;
}
function bookTabs(){
 return `<div class="book-tabs">${[['home','流水'],['stats','统计'],['review','待确认']].map(([id,label])=>`<button class="${page===id?'primary':'quiet'}" onclick="go('${id}')">${label}${id==='review'?' · '+state.entries.filter(t=>t.status==='pending').length:''}</button>`).join('')}</div>`;
}
function dailyList(rows){
 const dates=[...new Set(sort(rows).map(t=>t.date))];
 return dates.map(date=>{
  const group=sort(rows.filter(t=>t.date===date));
  const spend=group.filter(t=>t.status==='posted').reduce((n,t)=>n+(t.type==='expense'?t.cents:t.type==='refund'?-t.cents:0),0);
  return `<div class="day-heading"><b>${esc(date)}</b><span>净支出 ${money(spend)}</span></div>${list(group)}`;
 }).join('')||'<p>本月暂无记录，可以记一笔或导入账单。</p>';
}
function bookHome(){
 const entries=filtered().filter(t=>t.status==='posted');
 const income=entries.filter(t=>t.type==='income').reduce((n,t)=>n+t.cents,0);
 const spend=entries.reduce((n,t)=>n+(t.type==='expense'?t.cents:t.type==='refund'?-t.cents:0),0);
 const budget=state.budgets[month];
 const totalSpend=state.entries.filter(t=>t.status==='posted'&&t.date.startsWith(month)).reduce((n,t)=>n+(t.type==='expense'?t.cents:t.type==='refund'?-t.cents:0),0);
 return title('我们的小家','一起把每笔账记清楚。','<button class="primary" onclick="edit()">＋ 记一笔</button>')+bookTabs()+filters()+
 `<div class="cards"><div class="box dark">本月结余<div class="metric">${money(income-spend)}</div><small>已确认收入 − 净支出</small></div><div class="box">本月支出<div class="metric">${money(spend)}</div><small>退款已冲减</small></div><div class="box">本月收入<div class="metric positive">${money(income)}</div><small>转账不计收支</small></div></div>
 ${budget?`<div class="notice between"><span>月预算 ${money(budget)} · 剩余 ${money(budget-totalSpend)}</span><button onclick="go('stats')">查看</button></div>`:''}
 <section class="box spaced"><form class="actions" onsubmit="event.preventDefault();query=this.q.value;render()"><input name="q" aria-label="搜索流水" placeholder="搜索商户或备注" value="${esc(query)}"><button>搜索</button><select aria-label="收支类型" onchange="flow=this.value;render()"><option value="">全部类型</option>${Object.entries(types).map(([k,v])=>`<option value="${k}" ${flow===k?'selected':''}>${v}</option>`).join('')}</select></form>
 ${dailyList(filtered().filter(t=>(t.name+' '+(t.note||'')).includes(query)&&(!flow||t.type===flow)))}</section>
 <button class="quick-add primary" aria-label="快捷记一笔" onclick="edit()">＋ 记一笔</button>`;
}
function render(){
 const locked=!cloud.user||cloud.authExpired;
 document.body.classList.toggle('signed-out',locked);
 if(locked){$('view').innerHTML=cloud.ready?loginView():'<div class="login-screen"><div class="login-brand">¥</div><h1>家庭记账</h1><p role="status">正在连接家庭账本…</p></div>';return;}
 if(page==='transactions')page='home';
 const active=page==='import'?'import':['members','accounts','categories','recurring','storage','connection','rules'].includes(page)?'members':'home';
 $('nav').innerHTML=Object.entries(mainPages).map(([id,[icon,label]])=>`<button class="${active===id?'active':''}" onclick="go('${id}')" ${active===id?'aria-current="page"':''}><span>${icon}</span>${label}</button>`).join('');
 $('crumb').textContent=mainPages[active][1];
 let html='';
 if(page==='home')html=bookHome();
 if(page==='stats')html=bookTabs()+analytics(true)+analysisDetails();
 if(page==='review')html=reviewView();
 if(page==='import')html=importView();
 if(page==='members')html=myView();
 if(page==='accounts')html=accountsView()+accountMovements();
 if(page==='rules')html=ruleSettings();
 if(page==='categories')html=categoriesView();
 if(page==='recurring')html=recurringView();
 if(page==='storage')html=storageView();
 if(page==='connection')html=connectionView();
 $('view').innerHTML=cloudStatus()+html;
}
function myView(){
 return title('我的','管理家庭、账户和记账习惯。')+`<section class="box"><h2>家庭成员</h2>${state.members.map(m=>`<div class="between setting-row"><strong>${esc(m)}</strong><span class="pill">付款成员</span></div>`).join('')}<form class="actions spaced" onsubmit="addMember(event)"><input name="memberName" required maxlength="16" aria-label="新成员昵称" placeholder="成员昵称"><button>添加</button></form></section>
 <div class="settings-grid spaced">${[['connection','家庭共享','登录、同步与成员权限'],['accounts','付款账户','信用卡、零钱和储值账户'],['categories','分类管理','二级分类与自定义排序'],['rules','分类与商户规则','查看、撤销规则和别名'],['recurring','固定支出','每月生成待确认草稿'],['storage','数据与备份','导出、恢复与新建空账本']].map(([id,name,sub])=>`<button class="box" onclick="go('${id}')"><strong>${name} →</strong><small>${sub}</small></button>`).join('')}
 <button class="box" onclick="recognitionSettings()"><strong>多模态模型设置 →</strong><small>接口地址、模型名称与 API Key</small></button></div><p class="spaced">家庭共享入口管理登录账号与权限；这里的付款成员昵称用于账目归属。共享账本中的全部记录对已加入账号可见。</p>`;
}
function backTitle(name,sub){return title(name,sub,'<button onclick="go(\'members\')">返回我的</button>');}
function accountsView(){
 return backTitle('付款账户','渠道描述怎么付，账户记录从哪里扣款。')+`<section class="box">${state.accounts.map(a=>`<div class="setting-row"><div><strong>${esc(a.name)}</strong><small>${esc(a.type)} · ${esc(a.owner)}${a.card?' · 尾号 '+esc(a.card):''}${a.active?'':' · 已停用'}</small></div><button onclick="toggleAccount('${a.id}')">${a.active?'停用':'启用'}</button></div>`).join('')}
 <form class="stack spaced" onsubmit="addAccount(event)"><h2>新增账户</h2><label>名称<input name="name" required maxlength="30" placeholder="例如，饭卡"></label><div class="actions"><label>类型<select name="type">${opt(['银行卡','信用卡','储值','现金'],'银行卡')}</select></label><label>所属成员<select name="owner">${opt(state.members,'我')}</select></label><label>卡尾号（可选）<input name="card" inputmode="numeric" pattern="[0-9]{4}" maxlength="4"></label></div><button class="primary">添加账户</button></form></section>`;
}
function addAccount(event){
 event.preventDefault();const f=new FormData(event.target), name=f.get('name').trim();
 if(!name||state.accounts.some(a=>a.name===name&&a.owner===f.get('owner'))){toast('名称为空或同成员已有这个账户。');return;}
 if(save({...state,accounts:[...state.accounts,{id:crypto.randomUUID(),name,type:f.get('type'),owner:f.get('owner'),card:f.get('card'),active:true}]}))render();
}
function toggleAccount(id){if(save({...state,accounts:state.accounts.map(a=>a.id===id?{...a,active:!a.active}:a)}))render();}
function categoriesView(){
 return backTitle('分类管理','停用的类别仍保留在历史账单中。')+`<section class="box">${state.taxonomy.map((c,i)=>`<div class="category-group"><div class="between"><strong>${esc(c.name)}${c.active?'':' · 已停用'}</strong><div class="actions"><button aria-label="上移${esc(c.name)}" ${i===0?'disabled':''} onclick="moveCategory(${i},-1)">↑</button><button aria-label="下移${esc(c.name)}" ${i===state.taxonomy.length-1?'disabled':''} onclick="moveCategory(${i},1)">↓</button><button onclick="toggleCategory(${i})">${c.active?'停用':'启用'}</button></div></div>
 <div class="actions spaced">${c.children.map((child,j)=>`<button class="quiet" onclick="toggleCategory(${i},${j})">${esc(child.name)}${child.active?' ✓':'（停用）'}</button>`).join('')}</div>
 <form class="actions spaced" onsubmit="addChild(event,${i})"><input name="name" required maxlength="20" placeholder="添加子类" aria-label="${esc(c.name)}新子类"><button>添加</button></form></div>`).join('')}
 <form class="actions spaced" onsubmit="addCategory(event)"><input name="name" required maxlength="20" placeholder="新增一级分类" aria-label="新分类"><button class="primary">新增分类</button></form></section>`;
}
function addCategory(event){
 event.preventDefault();const name=new FormData(event.target).get('name').trim();
 if(!name||state.taxonomy.some(c=>c.name===name)){toast('类别名称为空或已存在。');return;}
 if(save({...state,taxonomy:[...state.taxonomy,{name,active:true,children:[]}]}))render();
}
function addChild(event,i){
 event.preventDefault();const name=new FormData(event.target).get('name').trim(), taxonomy=structuredClone(state.taxonomy);
 if(!name||taxonomy[i].children.some(c=>c.name===name)){toast('子类名称为空或已存在。');return;}
 taxonomy[i].children.push({name,active:true});if(save({...state,taxonomy}))render();
}
function toggleCategory(i,j){
 const taxonomy=structuredClone(state.taxonomy), target=j===undefined?taxonomy[i]:taxonomy[i].children[j];
 if(j===undefined&&target.name==='资金转移'){toast('资金转移为必要类别。');return;}
 target.active=!target.active;if(save({...state,taxonomy}))render();
}
function moveCategory(i,delta){
 const taxonomy=structuredClone(state.taxonomy), other=i+delta;
 if(other<0||other>=taxonomy.length)return;
 [taxonomy[i],taxonomy[other]]=[taxonomy[other],taxonomy[i]];
 if(save({...state,taxonomy}))render();
}
function candidateCard(t){
 return `<div class="candidate"><strong>${esc(t.name)} · ${money(t.cents)}</strong><p>${esc(t.date)} ${esc(t.paidAt||'时间缺失')}<br>${esc(t.source)} · ${esc(accountName(t.accountId))}<br>${esc(t.member)} · ${esc(t.category)}${t.subcategory?' / '+esc(t.subcategory):''} · ${t.status==='pending'?'待确认':'已入账'}</p></div>`;
}
function edit(id){
 const t=state.entries.find(x=>x.id===id);
 const similar=t&&t.status==='pending'?duplicateCandidates(t,state.entries):[];
 const category=t?.category||'餐饮';
 $('dialog').innerHTML=`<form class="stack" onsubmit="finishEdit(event,'${id||''}')"><div class="between"><h2>${t?'核对账单':'记一笔'}</h2><button type="button" onclick="$('dialog').close()">关闭</button></div>
 <label class="amount-input">金额（元）<input name="amount" inputmode="decimal" type="number" min=".01" max="999999999" step=".01" required value="${t?t.cents/100:''}" placeholder="0.00"></label>
 <label>收款方或摘要<input name="merchant" maxlength="100" required value="${esc(t?.name)}" placeholder="例如，家庭晚餐"></label>
 <div class="form-grid"><label>类型<select name="kind" required onchange="this.form.querySelector('[data-transfer]').hidden=this.value!=='transfer';this.form.querySelector('[data-refund]').hidden=this.value!=='refund'">${t?.type==='unknown'?'<option value="">请选择</option>':''}${typeOptions(t?.type||'expense')}</select></label>
 <label>一级分类<select name="category" onchange="this.form.elements.subcategory.innerHTML=childOptions(this.value,'')">${categoryOptions(category)}</select></label>
 <label>二级分类<select name="subcategory">${childOptions(category,t?.subcategory||'')}</select></label>
 <label>付款账户<select name="account"><option value="">账户待补充</option>${accountOptions(t?.accountId||state.preferences?.accountId||'')}</select></label>
 <label data-transfer ${t?.type==='transfer'?'':'hidden'}>转入账户<select name="toAccount"><option value="">待匹配</option>${accountOptions(t?.toAccountId||'')}</select></label>
 <label>日期<input type="date" name="day" required value="${t?.date||today()}"></label><label>付款时间<input type="time" name="paidAt" step="1" value="${esc(t?.paidAt||'')}"></label>
 <label>付款人<select name="payer">${opt(state.members,t?.member||'我')}</select></label><label>消费归属<select name="scope">${opt(['家庭','个人'],t?.scope||'家庭')}</select></label></div>
 <div data-refund ${t?.type==='refund'?'':'hidden'} class="stack"><label>退款关联原消费<select name="refundOf"><option value="">不关联（或非退款）</option>${state.entries.filter(x=>x.type==='expense'&&x.status==='posted').map(x=>`<option value="${x.id}" ${t?.refundOf===x.id?'selected':''}>${esc(x.date)} · ${esc(x.name)} · ${money(x.cents)}</option>`).join('')}</select></label>
 <label class="checkbox"><input type="checkbox" name="refundUnlinked" ${t?.refundUnlinked?'checked':''}>退款原消费不在本账本，作为独立退款确认</label></div>
 ${t&&(t.currency||'CNY')!=='CNY'?`<label>原币 ${esc(t.currency)} ${t.cents/100}，换算人民币金额<input name="converted" type="number" min=".01" step=".01" required></label>`:''}
 ${t?.reviewReasons?.some(r=>r.includes('分期'))?`<label>分期处理<select name="installment" required><option value="">请选择</option><option value="expense">本次确认消费本金 / 费用</option><option value="transfer">仅偿还已记账本金，作为资金转移</option></select></label>`:''}
 <label class="checkbox"><input type="checkbox" name="rememberAccount">记住本收款渠道的账户对应关系</label>
 <label>备注<input name="note" maxlength="300" value="${esc(t?.note)}"></label>
 ${t?.evidence?`<details><summary>查看原始截屏</summary><a href="${t.evidence}" target="_blank" rel="noopener"><img class="evidence" src="${t.evidence}" alt="账单原始截屏"></a></details>`:''}
 ${t?.ocrText?`<details><summary>查看识别原文</summary><p class="ocr-text">${esc(t.ocrText)}</p></details>`:''}
 ${t?`<small>${esc(t.source)} · ${esc(t.external||'无交易单号')}<br>${esc(t.reason||'')}${t.linked?.length?' · 关联来源 '+esc(t.linked.map(l=>l.source).join('、')):''}</small>`:''}
 ${t?.status==='pending'?'<label class="checkbox"><input type="checkbox" name="remember">记住此商户的分类</label>':''}
 ${similar.length?`<section class="duplicate-box"><h3>有 ${similar.length} 笔相似交易，请核对</h3>${candidateCard(t)}${similar.map(candidateCard).join('')}<label>处理方式<select name="duplicate" required><option value="">请选择</option><option value="separate">保留两笔独立交易</option>${similar.map(x=>`<option value="${x.id}">合并至 ${esc(x.source)} · ${esc(x.date)} · ${esc(x.name)}</option>`).join('')}</select></label></section>`:''}
 <div class="actions"><button class="primary">${t?.status==='pending'?'确认并保存':'保存账单'}</button>${t?`<button type="button" onclick="removeEntry('${t.id}')">删除</button>`:''}</div></form>`;
 $('dialog').showModal();
}
function finishEdit(event,id){
 event.preventDefault();
 const f=new FormData(event.target), current=state.entries.find(t=>t.id===id), kind=f.get('kind'), name=f.get('merchant').trim();
 let cents=Math.round(Number(f.get('amount'))*100), date=f.get('day'), accountId=f.get('account'), toAccountId=kind==='transfer'?f.get('toAccount'):'';
 if(!name||!Object.hasOwn(types,kind)||kind==='unknown'||!Number.isSafeInteger(cents)||cents<=0||!date){toast('请填写有效的金额、日期和交易类型。');return;}
 if(accountId&&accountId===toAccountId){toast('转入和转出账户需分别选择。');return;}
 const category=kind==='transfer'?'资金转移':f.get('category'), subcategory=kind==='transfer'?'':f.get('subcategory');
 const refundOf=kind==='refund'?f.get('refundOf'):'';
 const original=state.entries.find(x=>x.id===refundOf);
 if(kind==='refund'&&!refundOf&&!f.has('refundUnlinked')){toast('请关联原消费，或确认原消费不在本账本。');return;}
 if(current&&(current.currency||'CNY')!=='CNY'){
  cents=Math.round(Number(f.get('converted'))*100);
  if(!Number.isSafeInteger(cents)||cents<=0){toast('请填写有效的人民币换算金额。');return;}
 }
 if(original&&state.entries.filter(x=>x.id!==id&&x.id!==f.get('duplicate')&&x.type==='refund'&&x.status==='posted'&&x.refundOf===refundOf).reduce((n,x)=>n+x.cents,0)+cents>original.cents){toast('累计退款不能超过原消费金额。');return;}
 const entry={...current,id:id||crypto.randomUUID(),source:current?.source||'手动',name,cents,date,type:kind,category,subcategory,accountId,toAccountId,note:f.get('note'),currency:'CNY',originalCurrency:current?.currency!=='CNY'?current?.currency:current?.originalCurrency,originalCents:current?.currency&&current.currency!=='CNY'?current.cents:current?.originalCents,refundOf,refundUnlinked:f.has('refundUnlinked'),paidAt:f.get('paidAt')||'',member:f.get('payer'),scope:f.get('scope'),status:'posted'};
 if(original){entry.category=original.category;entry.subcategory=original.subcategory||'';}
 if(f.get('installment')==='transfer'){entry.type='transfer';entry.category='资金转移';entry.subcategory='';}
 if(entry.type==='transfer'&&(!entry.accountId||!entry.toAccountId)){entry.status='pending';entry.reviewReasons=['还款转出和转入账户待配对'];}
 let entries=state.entries.filter(t=>t.id!==id);
 const choice=f.get('duplicate'), duplicate=choice&&choice!=='separate'?choice:null;
 if(current?.status==='pending'&&duplicateCandidates(current,state.entries).length&&!choice){toast('请先选择合并或保留。');return;}
 const target=entries.find(t=>t.id===duplicate);
 if(duplicate){
  if(!target||!duplicateCandidates(current,state.entries).some(t=>t.id===duplicate)){toast('重复候选已变化，请重新核对。');return;}
  entries=entries.map(t=>t.id===duplicate?{...t,status:entry.status,reviewReasons:entry.reviewReasons,category:entry.category,subcategory:entry.subcategory,
   accountId:entry.accountId||t.accountId,toAccountId:entry.toAccountId||t.toAccountId,currency:entry.currency,refundOf:entry.refundOf||t.refundOf,evidence:t.evidence||current.evidence,ocrText:t.ocrText||current.ocrText,
   linked:[...(t.linked||[]),{...current,linked:undefined},...(current.linked||[])]}:t);
 }else{
  if(!current&&duplicateCandidates(entry,entries).length){entry.status='pending';entry.duplicateReview=true;entry.reason='手工记录与现有账目相似，请核对';}
  entries.push(entry);
 }
 const rules=f.has('remember')?{...state.rules,[name]:{category,subcategory}}:state.rules;
 const accountAliases=f.has('rememberAccount')&&current?{...state.accountAliases,[accountAliasKey(current)]:accountId}:state.accountAliases;
 if(save({...state,entries,rules,accountAliases,preferences:{accountId}})){
  $('dialog').close();preview=null;month=date.slice(0,7);render();toast(duplicate?'已合并，保留来源证据':entry.status==='pending'?'已送入待确认':'账单已保存');
 }
}
async function prepareEvidence(file,draft){
 try{
  const bitmap=await createImageBitmap(file), canvas=document.createElement('canvas');
  const scale=Math.min(1,1000/Math.max(bitmap.width,bitmap.height));
  canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  draft.evidence=canvas.toDataURL('image/jpeg',.7);
 }catch{draft.message='图片可继续识别，原图缩略图无法保存。';}
}
function analysisDetails(){
 const entries=filtered().filter(t=>t.status==='posted');
 const net=rows=>rows.reduce((n,t)=>n+(t.type==='expense'?t.cents:t.type==='refund'?-t.cents:0),0);
 const groups=[...new Set(entries.filter(t=>['expense','refund'].includes(t.type)).map(t=>JSON.stringify([t.category,t.subcategory||''])))];
 const previous=new Date(Number(month.slice(0,4)),Number(month.slice(5))-2,1).toLocaleDateString('sv-SE').slice(0,7);
 const prior=state.entries.filter(t=>t.status==='posted'&&t.date.startsWith(previous)&&(!member||t.member===member)&&(!accountFilter||t.accountId===accountFilter||t.toAccountId===accountFilter)&&(!categoryFilter||t.category===categoryFilter)&&(!subcategoryFilter||t.subcategory===subcategoryFilter)&&(!scopeFilter||t.scope===scopeFilter));
 return `<section class="box spaced"><div class="between"><h2>净支出对比</h2><span>较上月 ${money(net(entries)-net(prior))}</span></div><p>当前筛选下上月净支出 ${money(net(prior))}。无记录按零计。</p>
 <form class="actions" onsubmit="setBudget(event)"><label>本月家庭总预算（元）<input name="amount" type="number" min="0" max="999999999" step=".01" required value="${(state.budgets[month]||0)/100}"></label><button>保存预算</button></form><small>预算对应整月全部家庭成员，首页清空筛选后查看执行情况。</small></section>
 <section class="box spaced"><h2>分类明细</h2>${groups.map(key=>{
  const [category,sub]=JSON.parse(key);
  return `<div class="setting-row"><span>${esc(category)}${sub?' / '+esc(sub):''}</span><div>${money(net(entries.filter(t=>t.category===category&&(t.subcategory||'')===sub)))} <button onclick="drillCategory(${esc(JSON.stringify(category))},${esc(JSON.stringify(sub))})">查看流水</button></div></div>`;
 }).join('')||'<p>暂无可分析的交易。</p>'}</section>`;
}
function drillCategory(category,sub){categoryFilter=category;subcategoryFilter=sub;go('home');}
function setBudget(event){
 event.preventDefault();const cents=Math.round(Number(new FormData(event.target).get('amount'))*100);
 if(!Number.isSafeInteger(cents)||cents<0){toast('请输入有效预算。');return;}
 if(save({...state,budgets:{...state.budgets,[month]:cents}})){render();toast('已保存本月预算');}
}
function recurringView(){
 return backTitle('固定支出','选择月份生成草稿，核对实际账单后入账。')+`<section class="box"><div class="actions"><input type="month" aria-label="固定支出月份" value="${month}" onchange="month=this.value||today().slice(0,7);render()"><button class="primary" onclick="generateRecurring()">生成本月待确认</button></div>
 ${state.recurring.map(r=>`<div class="setting-row"><div><strong>${esc(r.name)}</strong><small>每月 ${r.day} 日 · ${money(r.cents)} · ${esc(accountName(r.accountId))}${r.active?'':' · 已停用'}</small></div><button onclick="toggleRecurring('${r.id}')">${r.active?'停用':'启用'}</button></div>`).join('')||'<p>添加房租、保洁或话费等固定支出。</p>'}
 <form class="stack spaced" onsubmit="addRecurring(event)"><h2>添加每月固定支出</h2><label>摘要<input name="name" required maxlength="100"></label><div class="form-grid"><label>金额（元）<input name="amount" type="number" min=".01" max="999999999" step=".01" required></label><label>每月日期<input name="day" type="number" min="1" max="31" required value="1"></label><label>类别<select name="category">${categoryOptions('固定费用')}</select></label><label>账户<select name="accountId"><option value="">待补充</option>${accountOptions('')}</select></label><label>付款人<select name="member">${opt(state.members,'我')}</select></label></div><button>添加固定支出</button></form></section>`;
}
function addRecurring(event){
 event.preventDefault();const f=new FormData(event.target), name=f.get('name').trim();
 if(!name)return;
 const rule={id:crypto.randomUUID(),name,cents:Math.round(Number(f.get('amount'))*100),day:Number(f.get('day')),category:f.get('category'),accountId:f.get('accountId'),member:f.get('member'),active:true};
 if(save({...state,recurring:[...state.recurring,rule]}))render();
}
function toggleRecurring(id){if(save({...state,recurring:state.recurring.map(r=>r.id===id?{...r,active:!r.active}:r)}))render();}
function generateRecurring(){
 const days=new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate(), entries=[...state.entries];let added=0;
 for(const rule of state.recurring.filter(r=>r.active)){
  const token=rule.id+'-'+month;
  if(entries.some(t=>t.recurringToken===token||(t.linked||[]).some(l=>l.recurringToken===token)))continue;
  entries.push({id:crypto.randomUUID(),name:rule.name,date:month+'-'+String(Math.min(days,rule.day)).padStart(2,'0'),cents:rule.cents,category:rule.category,subcategory:'',accountId:rule.accountId,member:rule.member,scope:'家庭',source:'固定支出草稿',type:'expense',status:'pending',recurringToken:token,reason:'按周期生成，请核对实际付款日期和金额'});added++;
 }
 if(save({...state,entries})){render();toast(added?'已生成 '+added+' 笔待确认草稿':'本月草稿已存在，或尚未添加固定支出');}
}
function storageView(){
 return backTitle('数据与备份','备份包含账单、成员、账户、分类、固定支出和截屏缩略图。')+`<section class="box stack"><h2>本机账本</h2><p>共 ${state.entries.length} 笔交易。备份文件包含家庭财务信息，请存放在自己管理的位置。</p><button class="primary" onclick="exportBackup()">下载完整备份</button><label>恢复备份<input type="file" accept=".json" onchange="restoreBackup(this.files[0])"></label><button onclick="loadDemo()">载入演示账本</button><button onclick="newEmptyBook()">新建空账本</button><small>恢复和新建会替换当前账本，确认窗口可选择先取消并下载备份。</small></section>`;
}
function exportBackup(){
 const url=URL.createObjectURL(new Blob([JSON.stringify({format:'family-ledger',version:2,exportedAt:new Date().toISOString(),data:state},null,2)],{type:'application/json'}));
 const link=document.createElement('a');link.href=url;link.download='家庭记账备份-'+today()+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function validateBackup(payload){
 if(payload.format!=='family-ledger'||payload.version!==2)throw Error('备份格式不兼容');
 const d=payload.data;
 if(!d||!Array.isArray(d.entries)||!Array.isArray(d.members)||!d.members.length||!d.members.every(m=>typeof m==='string'&&m.length<=100))throw Error('成员数据无效');
 for(const field of ['accounts','taxonomy','recurring','batches'])if(!Array.isArray(d[field]))throw Error('备份缺少 '+field);
 if(!d.rules||typeof d.rules!=='object'||Array.isArray(d.rules))throw Error('分类规则无效');
 const ids=new Set();
 const safeId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(id);
 for(const t of d.entries){
  if(!safeId(t.id)||ids.has(t.id)||typeof t.name!=='string'||typeof t.category!=='string'||!Number.isSafeInteger(t.cents)||t.cents<=0||!Object.hasOwn(types,t.type)||!['posted','pending'].includes(t.status)||!/^\d{4}-\d{2}-\d{2}$/.test(t.date)||!Number.isFinite(Date.parse(t.date))||new Date(t.date).toISOString().slice(0,10)!==t.date||!d.members.includes(t.member)||typeof t.source!=='string')throw Error('交易数据无效');
  if(t.evidence&&!/^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(t.evidence))throw Error('截屏数据无效');
  if(t.linked&&(!Array.isArray(t.linked)||!t.linked.every(l=>typeof l.source==='string')))throw Error('关联来源无效');
  ids.add(t.id);
 }
 if(!d.accounts.every(a=>safeId(a.id)&&typeof a.name==='string'&&typeof a.type==='string'&&d.members.includes(a.owner)&&typeof a.active==='boolean'))throw Error('账户数据无效');
 if(new Set(d.accounts.map(a=>a.id)).size!==d.accounts.length)throw Error('账户标识重复');
 if(!d.taxonomy.every(c=>typeof c.name==='string'&&typeof c.active==='boolean'&&Array.isArray(c.children)&&c.children.every(x=>typeof x.name==='string'&&typeof x.active==='boolean'))||!d.taxonomy.some(c=>c.name==='资金转移'&&c.active))throw Error('分类数据无效');
 if(!d.recurring.every(r=>safeId(r.id)&&typeof r.name==='string'&&Number.isSafeInteger(r.cents)&&r.cents>0&&Number.isInteger(r.day)&&r.day>=1&&r.day<=31&&d.members.includes(r.member)&&typeof r.category==='string'&&typeof r.active==='boolean'))throw Error('周期规则无效');
 if(!d.budgets||typeof d.budgets!=='object'||Array.isArray(d.budgets)||!Object.entries(d.budgets).every(([month,value])=>/^\d{4}-(0[1-9]|1[0-2])$/.test(month)&&Number.isSafeInteger(value)&&value>=0))throw Error('预算数据无效');
 if(!Object.values(d.rules).every(rule=>typeof rule==='string'||rule&&typeof rule.category==='string'&&typeof (rule.subcategory||'')==='string'))throw Error('商户规则无效');
 if(!d.batches.every(b=>safeId(b.id)&&typeof b.source==='string'))throw Error('批次数据无效');
 for(const key of ['accountAliases','merchantAliases'])if(d[key]&&(!d[key]||typeof d[key]!=='object'||Array.isArray(d[key])||!Object.values(d[key]).every(v=>typeof v==='string')))throw Error('别名映射无效');
 return upgradeState(d);
}
async function restoreBackup(file){
 if(!file)return;
 try{
  if(file.size>20*1024*1024)throw Error('文件超过 20 MB');
  const data=validateBackup(JSON.parse(await file.text()));
  if(!confirm('将使用备份中的 '+data.entries.length+' 笔账目替换本机账本。确认已经保存需要保留的数据？'))return;
  if(save(data)){preview=null;member='';accountFilter='';categoryFilter='';subcategoryFilter='';scopeFilter='';importAccount='';importMember=state.members[0];month=state.entries.at(-1)?.date.slice(0,7)||today().slice(0,7);render();toast('备份已恢复');}
 }catch(e){toast('恢复失败 · '+e.message);}
}
function newEmptyBook(){
 if(!confirm('将替换当前账本。请先下载需要保留的备份，再确认新建空账本。'))return;
 const next=upgradeState({entries:[],members:['我','家人'],rules:{},batches:[]});
 if(save(next)){preview=null;member='';accountFilter='';categoryFilter='';subcategoryFilter='';scopeFilter='';importAccount='';importMember='我';month=today().slice(0,7);go('home');}
}

function loadDemo(){
 if(!confirm('将用演示账目替换当前账本。请先下载需要保留的备份，再确认继续。'))return;
 if(save(upgradeState({entries:structuredClone(demo),members:['我','家人'],rules:{},batches:[]}))){
  preview=null;month='2026-11';member='';accountFilter='';categoryFilter='';subcategoryFilter='';scopeFilter='';go('home');
 }
}
