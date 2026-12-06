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
function familyMembers(data=state){return [...new Set([...(data.members||[]),...(cloud.user?.roster||[]).map(u=>u.username),...(cloud.user?.username?[cloud.user.username]:[])])];}
function defaultPayer(){return cloud.user?.username||familyMembers()[0];}
function defaultEntryAccount(){const id=state.preferences?.accountId;return state.accounts.some(a=>a.id===id&&a.active&&a.owner===defaultPayer())?id:'';}
const paymentChannels=['支付宝','微信','银行卡'];
function paymentChannel(t){
 if(paymentChannels.includes(t.paymentChannel))return t.paymentChannel;
 const source=t.source||'';
 if(/支付宝/.test(source))return '支付宝';
 if(/微信/.test(source))return '微信';
 if(/银行|信用卡|储蓄卡|借记卡|招行/.test(source))return '银行卡';
 const account=state.accounts.find(a=>a.id===t.accountId),hint=t.payment||'';
 if(/支付宝/.test(hint))return '支付宝';if(/微信/.test(hint))return '微信';
 return /银行|信用卡|储蓄卡|借记卡/.test((account?.type||'')+hint)?'银行卡':'';
}
function paymentChannelOptions(selected){return '<option value="">请选择</option>'+opt(paymentChannels,selected);}
function accountName(id){return state.accounts.find(a=>a.id===id)?.name||'';}
function accountOptions(selected,includeInactive=false){
 return state.accounts.filter(a=>a.active||includeInactive||a.id===selected).map(a=>`<option value="${esc(a.id)}" ${a.id===selected?'selected':''}>${esc(a.name)} · ${esc(a.owner)}${a.active?'':'（已停用）'}</option>`).join('');
}
function categoryKind(category){return category.kind||(/工资|薪资|奖金|利息|收入|红包/.test(category.name)?'income':'expense');}
function orderedCategories(items,includeDeleted=false){
 return items.map((item,index)=>({item,index})).filter(({item})=>includeDeleted||!item.deleted).sort((a,b)=>Number(b.item.active)-Number(a.item.active)||(Number.isFinite(a.item.order)?a.item.order:a.index+1)-(Number.isFinite(b.item.order)?b.item.order:b.index+1)||a.index-b.index);
}
function categoryOptions(selected,kind){
 const rows=orderedCategories(state.taxonomy).filter(({item:c})=>(c.active&&c.name!=='资金转移'&&(!kind||categoryKind(c)===kind))||c.name===selected);
 if(selected&&!rows.some(({item:c})=>c.name===selected))rows.unshift({item:{name:selected,active:false,deleted:true}});
 return rows.map(({item:c})=>`<option value="${esc(c.name)}" ${c.name===selected?'selected':''}>${esc(c.name)}${c.deleted?'（已删除）':c.active?'':'（已停用）'}</option>`).join('');
}
function childOptions(category,selected){
 const children=state.taxonomy.find(c=>c.name===category)?.children||[];
 const rows=orderedCategories(children).filter(({item:c})=>c.active||c.name===selected);
 if(selected&&!rows.some(({item:c})=>c.name===selected))rows.push({item:{name:selected,deleted:true}});
 return '<option value="">未细分</option>'+rows.map(({item:c})=>`<option value="${esc(c.name)}" ${c.name===selected?'selected':''}>${esc(c.name)}${c.deleted?'（已删除）':c.active?'':'（已停用）'}</option>`).join('');
}
function filters(){
 return `<div class="filters"><input aria-label="月份" type="month" value="${month}" onchange="month=this.value||today().slice(0,7);render()"><select aria-label="付款成员" onchange="member=this.value;render()"><option value="">全部成员</option>${opt(familyMembers(),member)}</select>
 <details class="more-filters"><summary>筛选条件${paymentFilter||accountFilter||categoryFilter||scopeFilter?' · 已启用':''}</summary><div class="filters">
 <select aria-label="支付渠道" onchange="paymentFilter=this.value;render()"><option value="">全部渠道</option>${opt(paymentChannels,paymentFilter)}</select>
 <select aria-label="分类" onchange="categoryFilter=this.value;subcategoryFilter='';render()"><option value="">全部类别</option>${categoryOptions(categoryFilter)}</select>
 ${categoryFilter?`<select aria-label="子类" onchange="subcategoryFilter=this.value;render()"><option value="">全部子类</option>${childOptions(categoryFilter,subcategoryFilter).replace('<option value="">未细分</option>','')}</select>`:''}
 <select aria-label="归属" onchange="scopeFilter=this.value;render()"><option value="">全部归属</option>${opt(['家庭','个人'],scopeFilter)}</select>
 <button onclick="paymentFilter='';accountFilter='';categoryFilter='';subcategoryFilter='';scopeFilter='';member='';render()">重置筛选</button></div></details></div>`;
}
function bookTabs(){
 return `<div class="book-tabs">${[['home','流水'],['stats','统计'],['review','待确认']].map(([id,label])=>`<button class="${page===id?'primary':'quiet'}" onclick="go('${id}')">${label}${id==='review'?' · '+pendingReviewCount():''}</button>`).join('')}</div>`;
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
 <section class="box spaced"><select aria-label="收支类型" onchange="flow=this.value;render()"><option value="">全部收支</option>${Object.entries(entryTypes).map(([k,v])=>`<option value="${k}" ${flow===k?'selected':''}>${v}</option>`).join('')}</select>
 ${dailyList(filtered().filter(t=>!flow||t.type===flow))}</section>
 <button class="quick-add primary" aria-label="快捷记一笔" onclick="edit()">＋ 记一笔</button>`;
}
function render(){
 const locked=!cloud.user||cloud.authExpired;
 document.body.classList.toggle('signed-out',locked);
 if(locked){$('view').innerHTML=cloud.ready?loginView():'<div class="login-screen"><div class="login-brand">¥</div><h1>家庭记账</h1><p role="status">正在连接家庭账本…</p></div>';return;}
 if(['rules','recurring'].includes(page))page='members';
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

 if(page==='categories')html=categoriesView();

 if(page==='storage')html=storageView();
 if(page==='connection')html=connectionView();
 $('view').innerHTML=(joinCode?'<div class="notice">此浏览器已登录账号。邀请链接请发给家人，用家人的手机打开并注册。若需换账号，请先在家庭共享中退出登录。</div>':'')+(page==='members'?cloudStatus():cloud.blocked?'<div class="notice" role="status">'+esc(cloud.error||'同步需要处理')+' <button onclick="go(\'connection\')">查看同步</button></div>':'')+html;
}
function myView(){
 return title('我的','管理家庭、账户和记账习惯。')+`<section class="box"><h2>家庭成员</h2>${familyMembers().map(m=>`<div class="between setting-row"><strong>${esc(m)}</strong><span class="pill">${cloud.user?.roster?.some(u=>u.username===m)?esc(roleName(cloud.user.roster.find(u=>u.username===m).role)):'付款成员'}</span></div>`).join('')}<form class="actions spaced" onsubmit="addMember(event)"><input name="memberName" required maxlength="16" aria-label="新成员昵称" placeholder="成员昵称"><button>添加</button></form></section>
 <div class="settings-grid spaced">${[['connection','家庭共享','登录、同步与成员权限'],['accounts','付款账户','信用卡、零钱和储值账户'],['categories','分类管理','二级分类与自定义排序'],['storage','数据与备份','导出、恢复与新建空账本']].map(([id,name,sub])=>`<button class="box" onclick="go('${id}')"><strong>${name} →</strong><small>${sub}</small></button>`).join('')}
 <button class="box" onclick="recognitionSettings()"><strong>多模态模型设置 →</strong><small>接口地址、模型名称与 API Key</small></button></div><p class="spaced">家庭共享入口管理登录账号与权限；这里的付款成员昵称用于账目归属。共享账本中的全部记录对已加入账号可见。</p>`;
}
function backTitle(name,sub){return title(name,sub,'<button onclick="go(\'members\')">返回我的</button>');}
function accountsView(){
 return backTitle('付款账户','渠道描述怎么付，账户记录从哪里扣款。')+`<section class="box">${state.accounts.map(a=>`<div class="setting-row"><div><strong>${esc(a.name)}</strong><small>${esc(a.type)} · ${esc(a.owner)}${a.card?' · 尾号 '+esc(a.card):''}${a.active?'':' · 已停用'}</small></div><button onclick="toggleAccount('${a.id}')">${a.active?'停用':'启用'}</button></div>`).join('')}
 <form class="stack spaced" onsubmit="addAccount(event)"><h2>新增账户</h2><label>名称<input name="name" required maxlength="30" placeholder="例如，饭卡"></label><div class="actions"><label>类型<select name="type">${opt(['银行卡','信用卡','储值','现金'],'银行卡')}</select></label><label>所属成员<select name="owner">${opt(familyMembers(),defaultPayer())}</select></label><label>卡尾号（可选）<input name="card" inputmode="numeric" pattern="[0-9]{4}" maxlength="4"></label></div><button class="primary">添加账户</button></form></section>`;
}
function addAccount(event){
 event.preventDefault();const f=new FormData(event.target), name=f.get('name').trim();
 if(!name||state.accounts.some(a=>a.name===name&&a.owner===f.get('owner'))){toast('名称为空或同成员已有这个账户。');return;}
 if(save({...state,accounts:[...state.accounts,{id:crypto.randomUUID(),name,type:f.get('type'),owner:f.get('owner'),card:f.get('card'),active:true}]}))render();
}
function toggleAccount(id){if(save({...state,accounts:state.accounts.map(a=>a.id===id?{...a,active:!a.active}:a)}))render();}
function categoryOrderControl(index,childIndex,position,count,name){
 return `<label class="order-control">序号<input aria-label="${esc(name)}排序序号" type="number" inputmode="numeric" min="1" max="${count}" step="1" value="${position}" onchange="setCategoryOrder(${index},this.value,${childIndex===undefined?'undefined':childIndex})"></label>`;
}
function categoriesView(){
 const visible=orderedCategories(state.taxonomy).filter(({item:c})=>c.name!=='资金转移');
 const group=active=>{
  const rows=visible.filter(({item:c})=>c.active===active);
  if(!rows.length)return '';
  return `<section class="box spaced"><h2>${active?'使用中':'已停用'} · ${rows.length}</h2>${rows.map(({item:c,index:i},position)=>{
   const children=orderedCategories(c.children);
   return `<div class="category-group"><div class="category-top"><div><strong>${esc(c.name)}</strong><small>${categoryKind(c)==='income'?'收入':'支出'}</small></div>${categoryOrderControl(i,undefined,position+1,rows.length,c.name)}</div><div class="actions spaced"><button class="quiet" onclick="toggleCategory(${i})">${c.active?'停用':'启用'}</button><button class="danger-button" onclick="deleteCategory(${i})">删除</button></div>${children.length?`<div class="child-categories">${children.map(({item:child,index:j})=>{
    const peers=children.filter(({item:x})=>x.active===child.active);
    return `<div class="child-category"><div><span>${esc(child.name)}</span>${child.active?'':'<small>已停用</small>'}</div>${categoryOrderControl(i,j,peers.findIndex(x=>x.index===j)+1,peers.length,c.name+' / '+child.name)}<button class="text-button" onclick="toggleCategory(${i},${j})">${child.active?'停用':'启用'}</button><button class="text-button danger-button" onclick="deleteCategory(${i},${j})">删除</button></div>`;
   }).join('')}</div>`:''}<form class="actions spaced" onsubmit="addChild(event,${i})"><input name="name" required maxlength="20" placeholder="添加子类" aria-label="${esc(c.name)}新子类"><button>添加</button></form></div>`;
  }).join('')}</section>`;
 };
 return backTitle('分类管理','修改序号调整位置，停用类别始终排在后面。')+`<form class="box stack" onsubmit="addCategory(event)"><label>新增分类<input name="name" required maxlength="20" placeholder="分类名称"></label><div class="actions"><select name="kind" aria-label="分类收支方向"><option value="expense">支出分类</option><option value="income">收入分类</option></select><button class="primary">添加</button></div></form>`+group(true)+group(false);
}
function addCategory(event){
 event.preventDefault();const f=new FormData(event.target),name=f.get('name').trim(),kind=f.get('kind')==='income'?'income':'expense';
 if(!name){toast('请输入类别名称。');return;}
 const taxonomy=structuredClone(state.taxonomy),existing=taxonomy.find(c=>c.name===name);
 if(existing&&!existing.deleted){toast('类别名称已存在。');return;}
 const active=orderedCategories(taxonomy).filter(({item:c})=>c.active&&c.name!=='资金转移').map(({item})=>item);active.forEach((c,index)=>c.order=index+1);
 const order=active.length+1;
 if(existing)Object.assign(existing,{active:true,deleted:false,kind,order});
 else taxonomy.push({name,kind,active:true,order,children:[]});
 if(save({...state,taxonomy}))render();
}
function addChild(event,i){
 event.preventDefault();const name=new FormData(event.target).get('name').trim(),taxonomy=structuredClone(state.taxonomy),children=taxonomy[i].children;
 const existing=children.find(c=>c.name===name);
 if(!name||existing&&!existing.deleted){toast('子类名称为空或已存在。');return;}
 const active=orderedCategories(children).filter(({item:c})=>c.active).map(({item})=>item);active.forEach((c,index)=>c.order=index+1);
 const order=active.length+1;
 if(existing)Object.assign(existing,{active:true,deleted:false,order});else children.push({name,active:true,order});
 if(save({...state,taxonomy}))render();
}
function toggleCategory(i,j){
 const taxonomy=structuredClone(state.taxonomy),target=j===undefined?taxonomy[i]:taxonomy[i].children[j];
 if(j===undefined&&target.name==='资金转移')return;
 target.active=!target.active;
 const peers=j===undefined?taxonomy:taxonomy[i].children;
 const sorted=orderedCategories(peers).filter(({item:c})=>c!==target&&c.active===target.active&&c.name!=='资金转移').map(({item})=>item);sorted.forEach((c,index)=>c.order=index+1);target.order=sorted.length+1;
 if(save({...state,taxonomy}))render();
}
function setCategoryOrder(i,value,j){
 const position=Number(value),taxonomy=structuredClone(state.taxonomy),items=j===undefined?taxonomy:taxonomy[i].children,target=items[j===undefined?i:j];
 const peers=orderedCategories(items).filter(({item:c})=>c.active===target.active&&c.name!=='资金转移').map(({item})=>item);
 if(!Number.isInteger(position)||position<1||position>peers.length){toast('请输入 1–'+peers.length+' 的整数序号。');render();return;}
 peers.splice(peers.indexOf(target),1);peers.splice(position-1,0,target);peers.forEach((c,index)=>c.order=index+1);
 if(save({...state,taxonomy}))render();
}
function deleteCategory(i,j){
 const category=state.taxonomy[i],target=j===undefined?category:category.children[j];
 if(j===undefined&&target.name==='资金转移')return;
 if(!confirm('删除“'+target.name+'”？历史账目保留原分类；以后新增不再显示。'))return;
 const taxonomy=structuredClone(state.taxonomy),removed=j===undefined?taxonomy[i]:taxonomy[i].children[j];
 removed.deleted=true;removed.active=false;
 if(save({...state,taxonomy})){render();toast('分类已删除，历史账目保留');}
}
function candidateCard(t){
 return `<div class="candidate"><strong>${esc(t.name)} · ${money(t.cents)}</strong><p>${esc(t.date)} ${esc(t.paidAt||'时间缺失')}<br>${esc(paymentChannel(t))}<br>${esc(t.member)} · ${esc(t.category)}${t.subcategory?' / '+esc(t.subcategory):''} · ${t.status==='pending'?'待确认':'已入账'}</p></div>`;
}
function defaultEntryCategory(kind){return orderedCategories(state.taxonomy).find(({item:c})=>c.active&&c.name!=='资金转移'&&categoryKind(c)===kind)?.item.name||(kind==='income'?'收入':'支出');}
function edit(id,kind,draft){
 const t=state.entries.find(x=>x.id===id);
 if(t&&['transfer','refund'].includes(t.type)){editSpecial(id);return;}
 kind=kind||(['expense','income'].includes(t?.type)?t.type:'income');
 const d=draft||{},category=d.category||t?.category||defaultEntryCategory(kind);
 const value=(key,fallback='')=>Object.hasOwn(d,key)?d[key]:fallback;
 const similar=t?.status==='pending'?duplicateCandidates(t,state.entries):[];
 const name=value('merchant',t?.name||'');
 $('dialog').innerHTML=`<form class="stack" onsubmit="finishEdit(event,'${id||''}')"><div class="between edit-toolbar"><h2>${t?'核对账单':'记一笔'}</h2><div class="actions"><button type="button" onclick="$('dialog').close()">关闭</button><button class="primary">${t?.status==='pending'?'确认保存':'保存'}</button></div></div><div class="book-tabs entry-kind" role="group" aria-label="记账类型">${Object.entries(entryTypes).map(([k,v])=>`<button type="button" class="${kind===k?'primary':'quiet'}" aria-pressed="${kind===k}" onclick="changeEntryKind('${k}','${id||''}',this.form)">${v}</button>`).join('')}</div><input name="kind" type="hidden" value="${kind}"><label class="amount-input">${kind==='income'?'收入':'支出'}金额<input name="amount" inputmode="decimal" type="number" min=".01" max="999999999" step=".01" required value="${esc(value('amount',t?t.cents/100:''))}" placeholder="0.00"></label>${kind==='income'?`<label>收入分类<select name="category" onchange="this.form.elements.subcategory.value=''">${categoryOptions(category,kind)}</select></label><input type="hidden" name="subcategory" value="${esc(value('subcategory',t?.subcategory||''))}">`:`<div class="form-grid"><label>一级分类<select name="category" onchange="this.form.elements.subcategory.innerHTML=childOptions(this.value,'')">${categoryOptions(category,kind)}</select></label><label>二级分类<select name="subcategory">${childOptions(category,value('subcategory',t?.subcategory||''))}</select></label></div>`}<label>支付渠道<select name="paymentChannel">${paymentChannelOptions(value('paymentChannel',t?paymentChannel(t):''))}</select></label><label>日期<input name="day" type="date" required value="${esc(value('day',t?.date||today()))}"></label>${kind==='expense'?`<label>收款方 / 摘要<input name="merchant" maxlength="100" value="${esc(name)}" placeholder="可不填，默认使用分类名称"></label>`:''}<label>备注<input name="note" maxlength="300" value="${esc(value('note',t?.note||''))}" placeholder="选填"></label><details><summary>更多</summary><div class="stack spaced">${kind==='income'?`<label>收入来源<input name="merchant" maxlength="100" value="${esc(name)}" placeholder="选填，例如公司或付款人"></label>`:''}<label>${kind==='income'?'到账':'付款'}账户<select name="account"><option value="">不指定账户</option>${accountOptions(value('account',t?.accountId||defaultEntryAccount()))}</select></label><label>${kind==='income'?'收入':'付款'}成员<select name="payer">${opt(familyMembers(),value('payer',t?.member||defaultPayer()))}</select></label><label>时间<input name="paidAt" type="time" step="1" value="${esc(value('paidAt',t?.paidAt||''))}"></label><label>归属<select name="scope">${opt(['家庭','个人'],value('scope',t?.scope||'家庭'))}</select></label></div></details>${orderEvidenceView(t)}${t?.evidence?`<details><summary>查看原始截图</summary><img class="evidence" src="${t.evidence}" alt="账单截图"></details>`:''}${similar.length?`<section class="duplicate-box"><h3>相似交易，请确认</h3>${candidateCard(t)}${similar.map(candidateCard).join('')}<label>处理方式<select name="duplicate" required><option value="">请选择</option><option value="separate">保留两笔</option>${similar.map(x=>`<option value="${x.id}">合并至 ${esc(x.name)} · ${esc(x.date)}</option>`).join('')}</select></label></section>`:''}${t&&(t.currency||'CNY')!=='CNY'?`<label>原币 ${esc(t.currency)} ${t.cents/100}，换算人民币金额<input name="converted" type="number" min=".01" step=".01" required></label>`:''}<div class="actions">${t?`<button type="button" onclick="removeEntry('${t.id}')">删除</button>`:''}</div></form>`;
 if(!$('dialog').open)$('dialog').showModal();
}
function changeEntryKind(kind,id,form){
 const draft=Object.fromEntries(new FormData(form));
 draft.category=defaultEntryCategory(kind);draft.subcategory='';
 edit(id,kind,draft);
}
function editSpecial(id){
 const t=state.entries.find(x=>x.id===id);
 const similar=t&&t.status==='pending'?duplicateCandidates(t,state.entries):[];
 const category=t?.category||'餐饮';
 $('dialog').innerHTML=`<form class="stack" onsubmit="finishEdit(event,'${id||''}')"><div class="between edit-toolbar"><h2>${t?'核对账单':'记一笔'}</h2><div class="actions"><button type="button" onclick="$('dialog').close()">关闭</button><button class="primary">${t?.status==='pending'?'确认保存':'保存'}</button></div></div>
 <label class="amount-input">金额（元）<input name="amount" inputmode="decimal" type="number" min=".01" max="999999999" step=".01" required value="${t?t.cents/100:''}" placeholder="0.00"></label>
 <label>收款方或摘要<input name="merchant" maxlength="100" required value="${esc(t?.name)}" placeholder="例如，家庭晚餐"></label>
 <input name="kind" type="hidden" value="${t.type}"><div class="notice">${t.type==='transfer'?'还款 / 转账只核对账户，不计入收支。':'退款冲减原消费，不重复计入收入。'}</div><div class="form-grid">
 <label>一级分类<select name="category" onchange="this.form.elements.subcategory.innerHTML=childOptions(this.value,'')">${categoryOptions(category)}</select></label>
 <label>二级分类<select name="subcategory">${childOptions(category,t?.subcategory||'')}</select></label>
 <label>付款账户<select name="account"><option value="">选填</option>${accountOptions(t?.accountId||defaultEntryAccount())}</select></label>
 <label data-transfer ${t?.type==='transfer'?'':'hidden'}>转入账户<select name="toAccount"><option value="">待匹配</option>${accountOptions(t?.toAccountId||'')}</select></label>
 <label>支付渠道<select name="paymentChannel">${paymentChannelOptions(paymentChannel(t))}</select></label><label>日期<input type="date" name="day" required value="${t?.date||today()}"></label><label>付款时间<input type="time" name="paidAt" step="1" value="${esc(t?.paidAt||'')}"></label>
 <label>付款人<select name="payer">${opt(familyMembers(),t?.member||defaultPayer())}</select></label><label>消费归属<select name="scope">${opt(['家庭','个人'],t?.scope||'家庭')}</select></label></div>
 <div data-refund ${t?.type==='refund'?'':'hidden'} class="stack"><label>退款关联原消费<select name="refundOf"><option value="">不关联（或非退款）</option>${state.entries.filter(x=>x.type==='expense'&&x.status==='posted').map(x=>`<option value="${x.id}" ${t?.refundOf===x.id?'selected':''}>${esc(x.date)} · ${esc(x.name)} · ${money(x.cents)}</option>`).join('')}</select></label>
 <label class="checkbox"><input type="checkbox" name="refundUnlinked" ${t?.refundUnlinked?'checked':''}>退款原消费不在本账本，作为独立退款确认</label></div>
 ${t&&(t.currency||'CNY')!=='CNY'?`<label>原币 ${esc(t.currency)} ${t.cents/100}，换算人民币金额<input name="converted" type="number" min=".01" step=".01" required></label>`:''}
 ${t?.reviewReasons?.some(r=>r.includes('分期'))?`<label>分期处理<select name="installment" required><option value="">请选择</option><option value="expense">本次确认消费本金 / 费用</option><option value="transfer">仅偿还已记账本金，作为资金转移</option></select></label>`:''}
 
 <label>备注<input name="note" maxlength="300" value="${esc(t?.note)}"></label>
 ${orderEvidenceView(t)}${t?.evidence?`<details><summary>查看原始截屏</summary><a href="${t.evidence}" target="_blank" rel="noopener"><img class="evidence" src="${t.evidence}" alt="账单原始截屏"></a></details>`:''}
 ${t?.ocrText?`<details><summary>查看识别原文</summary><p class="ocr-text">${esc(t.ocrText)}</p></details>`:''}
 ${t?`<small>${esc(paymentChannel(t))} · ${esc(t.external||'无交易单号')}<br>${esc(t.reason||'')}${t.linked?.length?' · 关联来源 '+esc([...new Set(t.linked.map(l=>paymentChannel({...t,...l})).filter(Boolean))].join('、')):''}</small>`:''}
 
 ${similar.length?`<section class="duplicate-box"><h3>有 ${similar.length} 笔相似交易，请核对</h3>${candidateCard(t)}${similar.map(candidateCard).join('')}<label>处理方式<select name="duplicate" required><option value="">请选择</option><option value="separate">保留两笔独立交易</option>${similar.map(x=>`<option value="${x.id}">合并至 ${esc(paymentChannel(x))} · ${esc(x.date)} · ${esc(x.name)}</option>`).join('')}</select></label></section>`:''}
 <div class="actions">${t?`<button type="button" onclick="removeEntry('${t.id}')">删除</button>`:''}</div></form>`;
 $('dialog').showModal();
}
function finishEdit(event,id){
 event.preventDefault();
 const f=new FormData(event.target), current=state.entries.find(t=>t.id===id), kind=f.get('kind'), name=(f.get('merchant')||'').trim()||(f.get('category')||entryTypes[kind]||'记账');
 let cents=Math.round(Number(f.get('amount'))*100), date=f.get('day'), accountId=f.get('account'), toAccountId=kind==='transfer'?f.get('toAccount'):'';
 if(!name||!Object.hasOwn(types,kind)||kind==='unknown'||!Number.isSafeInteger(cents)||cents<=0||!date){toast('请填写有效的金额、日期和交易类型。');return;}
 if(current?.orderEvidence?.length&&(kind!=='expense'||cents!==current.cents||f.get('payer')!==current.member)){toast('此支出已关联订单，修改金额、成员或收支类型前请先在订单核对中解除关联。');return;}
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
 const entry={...current,id:id||crypto.randomUUID(),source:current?.source||'手动',paymentChannel:paymentChannels.includes(f.get('paymentChannel'))?f.get('paymentChannel'):paymentChannel(current||{}),name,cents,date,type:kind,category,subcategory,accountId,toAccountId,note:f.get('note'),currency:'CNY',originalCurrency:current?.currency!=='CNY'?current?.currency:current?.originalCurrency,originalCents:current?.currency&&current.currency!=='CNY'?current.cents:current?.originalCents,refundOf,refundUnlinked:f.has('refundUnlinked'),paidAt:f.get('paidAt')||'',member:f.get('payer'),scope:f.get('scope'),status:'posted'};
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
 const taxonomy=state.taxonomy.some(c=>c.name===category)?state.taxonomy:[...state.taxonomy,{name:category,kind,active:true,children:[]}];
 if(save({...state,entries,rules,accountAliases,taxonomy,preferences:{...state.preferences,accountId}})){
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
 <form class="stack spaced" onsubmit="addRecurring(event)"><h2>添加每月固定支出</h2><label>摘要<input name="name" required maxlength="100"></label><div class="form-grid"><label>金额（元）<input name="amount" type="number" min=".01" max="999999999" step=".01" required></label><label>每月日期<input name="day" type="number" min="1" max="31" required value="1"></label><label>类别<select name="category">${categoryOptions('固定费用')}</select></label><label>账户<select name="accountId"><option value="">待补充</option>${accountOptions('')}</select></label><label>付款人<select name="member">${opt(familyMembers(),defaultPayer())}</select></label></div><button>添加固定支出</button></form></section>`;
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
 return backTitle('数据与备份','备份包含账单、成员、账户、分类和截屏缩略图。')+`<section class="box stack"><h2>本机账本</h2><p>共 ${state.entries.length} 笔交易。备份文件包含家庭财务信息，请存放在自己管理的位置。</p><button class="primary" onclick="exportBackup()">下载完整备份</button><label>恢复备份<input type="file" accept=".json" onchange="restoreBackup(this.files[0])"></label><button onclick="loadDemo()">载入演示账本</button><button onclick="newEmptyBook()">新建空账本</button><small>恢复和新建会替换当前账本，确认窗口可选择先取消并下载备份。</small></section>`;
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
 const orderIds=new Set();for(const b of d.batches){if(b.orders!==undefined&&(!Array.isArray(b.orders)||b.orders.length>150))throw Error('订单资料无效');for(const o of b.orders||[]){if(!validOrderRecord(o,d.members)||orderIds.has(o.id))throw Error('订单资料无效或重复');orderIds.add(o.id);}}
 for(const key of ['accountAliases','merchantAliases'])if(d[key]&&(!d[key]||typeof d[key]!=='object'||Array.isArray(d[key])||!Object.values(d[key]).every(v=>typeof v==='string')))throw Error('别名映射无效');
 return upgradeState(d);
}
async function restoreBackup(file){
 if(!file)return;
 try{
  if(file.size>20*1024*1024)throw Error('文件超过 20 MB');
  const data=validateBackup(JSON.parse(await file.text()));
  if(!confirm('将使用备份中的 '+data.entries.length+' 笔账目替换本机账本。确认已经保存需要保留的数据？'))return;
  if(save(data)){preview=null;member='';paymentFilter='';accountFilter='';categoryFilter='';subcategoryFilter='';scopeFilter='';importAccount='';importMember=defaultPayer();month=state.entries.at(-1)?.date.slice(0,7)||today().slice(0,7);render();toast('备份已恢复');}
 }catch(e){toast('恢复失败 · '+e.message);}
}
function newEmptyBook(){
 if(!confirm('将替换当前账本。请先下载需要保留的备份，再确认新建空账本。'))return;
 const next=upgradeState({entries:[],members:['我','家人'],rules:{},batches:[]});
 if(save(next)){preview=null;member='';paymentFilter='';accountFilter='';categoryFilter='';subcategoryFilter='';scopeFilter='';importAccount='';importMember='我';month=today().slice(0,7);go('home');}
}

function loadDemo(){
 if(!confirm('将用演示账目替换当前账本。请先下载需要保留的备份，再确认继续。'))return;
 if(save(upgradeState({entries:structuredClone(demo),members:['我','家人'],rules:{},batches:[]}))){
  preview=null;month='2026-11';member='';paymentFilter='';accountFilter='';categoryFilter='';subcategoryFilter='';scopeFilter='';go('home');
 }
}
