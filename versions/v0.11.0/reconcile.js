let statementMonth='', mappingDraft=null, importedText='', importedName='', fileLoad=0, reviewFilter='all';
function taskKind(t){
 if(duplicateCandidates(t,state.entries).length||t.duplicateReview)return 'duplicate';
 if((t.currency||'CNY')!=='CNY'||t.type==='unknown')return 'fields';
 if(t.type==='transfer')return 'transfer';
 if(t.type==='refund'&&!t.refundOf&&!t.refundUnlinked)return 'refund';
 return 'category';
}
const taskNames={duplicate:'疑似重复',fields:'字段待核对',transfer:'转账待配对',refund:'退款待关联',category:'分类待确认',orders:'订单核对'};
let reviewSelected=new Set();
function batchReviewBlock(t){
 if(t.status!=='pending')return '状态已变化';
 if(t.duplicateReview||duplicateCandidates(t,state.entries).length)return '疑似重复，请逐笔核对';
 if(!['expense','income'].includes(t.type))return '请逐笔核对交易类型';
 if((t.currency||'CNY')!=='CNY')return '需先换算人民币';
 if(!t.name?.trim()||!Number.isSafeInteger(t.cents)||t.cents<=0||!/^\d{4}-\d{2}-\d{2}$/.test(t.date)||Number.isNaN(Date.parse(t.date))||new Date(t.date).toISOString().slice(0,10)!==t.date)return '请先补齐账单字段';
 if(!t.category)return '请先选择分类';
 if((t.reviewReasons||[]).some(r=>/分期|账户.*(歧义|冲突|多个)/.test(r)))return '请先逐笔核对';
 return '';
}
function reviewRows(){return sort(state.entries.filter(t=>t.status==='pending'&&inBookYear(t)&&(reviewFilter==='all'||taskKind(t)===reviewFilter)));}
function setReviewFilter(value){reviewFilter=value;reviewSelected.clear();render();}
function toggleReview(id,checked){
 const t=reviewRows().find(t=>t.id===id);if(!t||batchReviewBlock(t))return;
 if(checked)reviewSelected.add(id);else reviewSelected.delete(id);render();
}
function selectReviewAll(checked){reviewSelected=new Set(checked?reviewRows().filter(t=>!batchReviewBlock(t)).map(t=>t.id):[]);render();}
function confirmReviewBatch(){
 if(cloud.user?.role==='viewer'){toast('当前为只读成员。');return;}
 if(cloud.loading||cloud.blocked||cloud.inflight||cloud.pending){toast('请等待同步完成后再确认。');return;}
 const chosen=reviewRows().filter(t=>reviewSelected.has(t.id)&&!batchReviewBlock(t));
 if(!chosen.length){toast('请先勾选要确认的账单。');return;}
 const expense=chosen.filter(t=>t.type==='expense').reduce((n,t)=>n+t.cents,0),income=chosen.filter(t=>t.type==='income').reduce((n,t)=>n+t.cents,0);
 if(!confirm('确认已核对这 '+chosen.length+' 笔账单的金额、日期和分类？\n支出 '+money(expense)+'，收入 '+money(income)+'。\n确认后计入收支统计。'))return;
 const requested=new Set(chosen.map(t=>t.id));
 const ids=new Set(state.entries.filter(t=>requested.has(t.id)&&!batchReviewBlock(t)).map(t=>t.id));
 if(!ids.size){reviewSelected.clear();render();toast('账单已变化，请重新核对。');return;}
 if(save({...state,entries:state.entries.map(t=>ids.has(t.id)?{...t,status:'posted',reviewReasons:[],dateDefaulted:false,reviewedAt:new Date().toISOString()}:t)})){
  reviewSelected.clear();render();toast('已确认 '+ids.size+' 笔账单');
 }
}
function reviewView(){
 const pending=sort(state.entries.filter(t=>t.status==='pending'&&inBookYear(t))),visible=reviewRows(),eligible=visible.filter(t=>!batchReviewBlock(t));
 reviewSelected=new Set([...reviewSelected].filter(id=>eligible.some(t=>t.id===id)));
 const readonly=cloud.user?.role==='viewer',busy=cloud.loading||cloud.blocked||cloud.inflight||!!cloud.pending;
 return title('待确认账单','勾选已核对的账单，一次确认入账。')+bookTabs()+yearBookPicker()+
 `<div class="filters"><button class="${reviewFilter==='all'?'primary':''}" onclick="setReviewFilter('all')">全部 ${pendingReviewCount()}</button>${Object.entries(taskNames).filter(([id])=>id===reviewFilter||(id==='orders'?orderRecords().some(o=>inBookYear(o)&&orderNeedsReview(o)):pending.some(t=>taskKind(t)===id))).map(([id,label])=>`<button class="${reviewFilter===id?'primary':''}" onclick="setReviewFilter('${id}')">${label} ${id==='orders'?orderRecords().filter(o=>inBookYear(o)&&orderNeedsReview(o)).length:pending.filter(t=>taskKind(t)===id).length}</button>`).join('')}</div>
 <section class="box"><div class="batch-review-toolbar"><label class="checkbox"><input type="checkbox" aria-label="全选当前可批量确认账单" ${eligible.length&&reviewSelected.size===eligible.length?'checked':''} ${!eligible.length||readonly?'disabled':''} onchange="selectReviewAll(this.checked)">全选当前可确认项</label><button class="primary" ${!reviewSelected.size||readonly||busy?'disabled':''} onclick="confirmReviewBatch()">确认所选 · ${reviewSelected.size} 笔</button></div><small>疑似重复、还款、退款和字段不全的账单，请逐笔核对。</small>${visible.map(t=>{const blocked=batchReviewBlock(t);return `<div class="review-select-row"><input type="checkbox" aria-label="选择${esc(t.name)} ${esc(money(t.cents))}" ${reviewSelected.has(t.id)?'checked':''} ${blocked||readonly?'disabled':''} onchange="toggleReview('${t.id}',this.checked)"><div>${row(t,true)}${blocked?`<small class="review-blocked">${esc(blocked)}</small>`:t.dateDefaulted?'<small class="review-blocked">日期未识别，已默认今天，请核对。</small>':''}</div></div>`;}).join('')||'<p>当前筛选下没有待确认账单。</p>'}</section>${['all','orders'].includes(reviewFilter)?orderReviewPanel():''}`;
}
function coverageView(){
 const groups=new Map();
 for(const batch of state.batches.filter(b=>b.start&&b.end)){
  const key=[batch.member,batch.source,batch.accountIds?.join(',')||'未明确账户'].join('|');
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(batch);
 }
 return `<section class="box spaced"><div class="between"><h2>账单覆盖与对账</h2><button onclick="go('review')">待处理 ${state.entries.filter(t=>t.status==='pending').length} →</button></div><p>日期范围依据文件内交易推断，范围内也可能缺少账单。</p>
 ${[...groups.values()].map(batches=>{
  const sorted=[...batches].sort((a,b)=>a.start.localeCompare(b.start));
  const first=sorted[0],last=batches.at(-1),gaps=[];let end=first.end;
  for(const batch of sorted.slice(1)){
   if(Date.parse(batch.start)-Date.parse(end)>86400000)gaps.push(end+' 至 '+batch.start+' 之间');
   if(batch.end>end)end=batch.end;
  }
  return `<div class="setting-row"><div><b>${esc(first.member)} · ${esc(paymentChannel(first))}</b><small>${esc(first.accountIds?.map(accountName).join('、')||'')}<br>${esc(first.start)} 至 ${esc(end)} · 最近导入 ${esc(last.date)}<br>${gaps.length?'可能缺口 '+gaps.map(esc).join('、'):'未发现文件日期范围之间的间隔，完整性待核对'}</small></div></div>`;
 }).join('')||'<p>导入后将在这里显示渠道、账户和日期范围。</p>'}</section>`;
}
function mappingView(){
 if(!importedText)return '';
 const table=splitCSV(importedText,mappingDraft?.separator===1?'\t':mappingDraft?.separator===2?';':',');
 const header=table[mappingDraft?.header||0]||[];
 const options=header.map((name,i)=>`<option value="${i}">${i+1} · ${esc(name||'空列')}</option>`).join('');
 return `<details class="box spaced" ${fileError?'open':''}><summary>手动映射字段</summary><form class="stack spaced" onsubmit="applyMapping(event)">
 <div class="form-grid"><label>分隔符<select onchange="mappingDraft={separator:Number(this.value),header:0};render()"><option value="0" ${!mappingDraft?.separator?'selected':''}>逗号</option><option value="1" ${mappingDraft?.separator===1?'selected':''}>制表符</option><option value="2" ${mappingDraft?.separator===2?'selected':''}>分号</option></select></label><label>表头行（从 1 开始）<input type="number" min="1" max="${table.length}" value="${(mappingDraft?.header||0)+1}" onchange="mappingDraft={separator:mappingDraft?.separator||0,header:Number(this.value)-1};render()"></label>
 ${[['date','付款日期'],['name','收款方'],['amount','金额'],['direction','收支方向']].map(([id,label])=>`<label>${label}<select name="${id}" required><option value="">请选择</option>${options}</select></label>`).join('')}</div>
 <button>按映射重新预览</button></form></details>`;
}
function applyMapping(event){
 event.preventDefault();const f=new FormData(event.target);
 const mapping={separator:mappingDraft?.separator||0,header:mappingDraft?.header||0};
 for(const key of ['date','name','amount','direction'])mapping[key]=Number(f.get(key));
 if(new Set(Object.values(Object.fromEntries(['date','name','amount','direction'].map(k=>[k,mapping[k]])))).size<4){toast('请为四个字段分别选择列。');return;}
 makePreview(importedText,importedName,mapping);
}
async function fileText(file){
 if(/\.(xlsx|zip)$/i.test(file.name)){
  if(!cloud.user)throw Error('XLSX / ZIP 需要先登录本机服务；也可解压或另存为 CSV 后导入。');
  const bytes=new Uint8Array(await file.arrayBuffer());
  let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  const result=await api('files/parse','POST',{name:file.name,content:btoa(binary),password:$('zip-password')?.value||''});
  return result.text;
 }
 const bytes=await file.arrayBuffer();
 try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{return new TextDecoder('gb18030').decode(bytes);}
}
function accountAliasKey(t){return [t.member,t.source,t.payment||'',t.card||''].join('|');}
function matchAccount(t){
 const aliases=state.accountAliases||{};
 const alias=aliases[accountAliasKey(t)];
 if(alias)return state.accounts.filter(a=>a.active&&a.owner===t.member&&a.id===alias);
 if(t.card){
  return state.accounts.filter(a=>a.active&&a.owner===t.member&&a.card===t.card&&(!/招商|招行/.test(t.payment||'')||/招商|招行/.test(a.name)));
 }
 return state.accounts.filter(a=>a.active&&a.owner===t.member&&((t.source===channels[1]&&/零钱/.test(t.payment||'')&&a.name==='微信零钱')||(t.source===channels[2]&&t.payment==='余额'&&a.name==='支付宝余额')));
}
function attachAccount(t){
 const candidates=matchAccount(t);
 const chosen=importAccount?state.accounts.find(a=>a.id===importAccount&&a.active&&a.owner===t.member):candidates.length===1?candidates[0]:null;
 const reasons=[...(t.reviewReasons||[])];
 if(candidates.length>1)reasons.push('同尾号存在多个账户，请选择');
 if(t.type==='transfer'&&!chosen)reasons.push('还款账户需核对');
 if(t.type==='transfer'&&chosen?.type==='信用卡')return {...t,accountId:'',toAccountId:chosen.id,reviewReasons:[...reasons,'还款转出账户待选择'],status:'pending'};
 return {...t,accountId:chosen?.id||'',reviewReasons:reasons,status:reasons.length?'pending':t.status};
}
function ruleSettings(){
 return backTitle('分类与商户规则','规则用于后续导入，单笔修改仍可保留例外。')+
 `<section class="box"><h2>已记住的分类规则</h2>${Object.entries(state.rules).map(([name,value],i)=>`<div class="setting-row"><div><b>${esc(name)}</b><small>${esc(typeof value==='string'?value:value.category+(value.subcategory?' / '+value.subcategory:''))}</small></div><button onclick="removeRule(${i})">删除规则</button></div>`).join('')||'<p>在待确认账单中勾选「记住此商户」即可建立规则。</p>'}</section>
 <section class="box spaced"><h2>商户别名</h2><p>将账单里的不同名称归为同一商户，匹配结果仍需确认。</p>${Object.entries(state.merchantAliases||{}).map(([name,target],i)=>`<div class="setting-row"><span>${esc(name)} → ${esc(target)}</span><button onclick="removeAlias(${i})">删除</button></div>`).join('')}
 <form class="stack spaced" onsubmit="addAlias(event)"><label>账单原名称<input name="from" required maxlength="100"></label><label>统一商户名<input name="to" required maxlength="100"></label><button>保存别名</button></form></section>`;
}
function removeRule(index){const rules={...state.rules};delete rules[Object.keys(rules)[index]];if(save({...state,rules}))render();}
function addAlias(event){
 event.preventDefault();const f=new FormData(event.target), from=f.get('from').trim(), to=f.get('to').trim();
 if(!from||!to)return;
 if(save({...state,merchantAliases:{...state.merchantAliases,[from]:to}}))render();
}
function removeAlias(index){const aliases={...state.merchantAliases};delete aliases[Object.keys(aliases)[index]];if(save({...state,merchantAliases:aliases}))render();}
function accountMovements(){
 return `<section class="box spaced"><h2>已入账账户变动</h2><p>仅统计本账本全部已确认流水。信用卡为负表示新增欠款，尚未录入期初余额。</p>${state.accounts.map(a=>{
  const delta=state.entries.filter(t=>t.status==='posted').reduce((n,t)=>n+(t.accountId===a.id?(['income','refund'].includes(t.type)?t.cents:-t.cents):0)+(t.type==='transfer'&&t.toAccountId===a.id?t.cents:0),0);
  return `<div class="setting-row"><span>${esc(a.name)}</span><b>${money(delta)}</b></div>`;
 }).join('')}</section>`;
}
