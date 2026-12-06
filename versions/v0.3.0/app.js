const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=cents=>'¥'+(cents/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const types={expense:'支出',income:'收入',refund:'退款',transfer:'转移',unknown:'待确认'};
const pages={home:['▦','总览'],transactions:['☷','交易流水'],import:['⇧','账单导入'],review:['◇','待确认'],stats:['▥','统计分析'],members:['◎','家庭成员']};
const key='family-ledger-release-0.3.0';
const initial=()=>({entries:structuredClone(demo),members:['我','家人'],rules:{},batches:[]});
let state=initial();
try {state=JSON.parse(localStorage.getItem(key))||state;} catch {}
let page='home', month='2026-11', member='', query='', flow='', source=0, preview=null, fileError='', importMember='我', scope='家庭', timer;
function save(next=state){try{localStorage.setItem(key,JSON.stringify(next));state=next;return true;}catch{toast('浏览器无法保存，请检查存储权限或空间。');return false;}}
function toast(message){$('toast').textContent=message;$('toast').style.display='block';clearTimeout(timer);timer=setTimeout(()=>$('toast').style.display='none',3000);}
function go(next){page=next;render();window.scrollTo(0,0);}
const opt=(values,selected)=>values.map(v=>`<option ${v===selected?'selected':''}>${esc(v)}</option>`).join('');
const typeOptions=selected=>Object.entries(types).filter(([k])=>k!=='unknown').map(([k,v])=>`<option value="${k}" ${k===selected?'selected':''}>${v}</option>`).join('');
function filters(){return `<div class="filters"><input aria-label="月份" type="month" value="${month}" onchange="month=this.value;render()"><select aria-label="付款成员" onchange="member=this.value;render()"><option value="">全部成员</option>${opt(state.members,member)}</select></div>`;}
const filtered=()=>state.entries.filter(t=>(!month||t.date.startsWith(month))&&(!member||t.member===member));
const sort=entries=>[...entries].sort((a,b)=>b.date.localeCompare(a.date));
function title(name,sub,buttons=''){return `<div class="head"><div><h1>${name}</h1><p>${sub}</p></div><div class="actions">${buttons}</div></div>`;}
const add='<button onclick="edit()">＋ 记一笔</button>';
const upload='<button class="primary" onclick="go(\'import\')">⇧ 导入账单</button>';
function row(t,review=false){
 const amount=(t.type==='income'||t.type==='refund'?'+':t.type==='expense'?'−':'')+money(t.cents);
 return `<div class="row"><div class="merchant"><span class="tile">${esc(t.category[0])}</span><div><strong>${esc(t.name)}</strong><small>${esc(t.date)} ${esc(t.paidAt||'')} · ${esc(t.source)}${t.linked?.length?' · 已合并':''}</small></div></div><div class="meta"><span class="pill">${esc(t.category)}</span><small>${esc(t.member)} · ${esc(t.scope)}</small></div><div class="amount ${['income','refund'].includes(t.type)?'positive':''}">${amount}<small><button class="quiet" onclick="edit('${t.id}')">${review?'核对':'详情'}</button></small></div></div>`;
}
const list=(rows,review=false)=>`<div class="list">${rows.map(t=>row(t,review)).join('')||'<p>当前筛选下没有记录。</p>'}</div>`;
function analytics(full){
 const entries=filtered().filter(t=>t.status==='posted');
 const sum=kind=>entries.filter(t=>t.type===kind).reduce((a,t)=>a+t.cents,0);
 const income=sum('income'), gross=sum('expense'), refund=sum('refund'), spend=gross-refund;
 const days=month?new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate():31;
 const weeks=Array.from({length:Math.ceil(days/7)},(_,i)=>entries.filter(t=>t.type==='expense'&&Math.floor((Number(t.date.slice(-2))-1)/7)===i).reduce((a,t)=>a+t.cents,0));
 const max=Math.max(1,...weeks);
 const groups=categories.map(c=>[c,entries.filter(t=>t.type==='expense'&&t.category===c).reduce((a,t)=>a+t.cents,0)]).filter(([,a])=>a>0).sort((a,b)=>b[1]-a[1]);
 const colors=['#087e62','#54b894','#9ad2ba','#d4e9a8','#d4b884','#9cbdd2','#8b91c5','#e9a899','#7d9e9a','#e4d4b0'];
 let position=0;
 const segments=groups.map(([,n],i)=>{const start=position;position+=n/gross*100;return `${colors[i]} ${start}% ${position}%`;});
 const count=state.entries.filter(t=>t.status==='pending').length;
 return title(full?'统计分析':'家庭账本总览',full?'按月份和付款成员查看已入账收支。':'查看家庭收支、账单流水和待确认交易。',full?'':add+upload)+filters()+
 `<div class="cards"><section class="box dark"><span>本期结余</span><div class="metric">${money(income-spend)}</div><small>收入 − 净支出</small></section><section class="box"><span class="muted">本期净支出</span><div class="metric">${money(spend)}</div><small>退款冲减 ${money(refund)}</small></section><section class="box"><span class="muted">本期收入</span><div class="metric positive">${money(income)}</div><small>${entries.filter(t=>t.type==='income').length} 笔收入</small></section></div>
 <div class="cols"><section class="box"><div class="between"><h2>支出趋势</h2><span class="muted">按月内日期分组 · 原始支出</span></div><div class="bars">${weeks.map((n,i)=>`<div class="barcol"><span>${n?money(n):'—'}</span><div class="bar" style="height:${n/max*95}px"></div><span>${i*7+1}–${Math.min(days,i*7+7)}日</span></div>`).join('')}</div></section>
 <section class="box"><h2>支出构成</h2><div class="split"><div class="ring" role="img" aria-label="支出构成环形图" style="background:${gross?'conic-gradient('+segments.join(',')+')':'#e9efec'}"></div><div class="legend">${groups.map(([c,n],i)=>`<div class="between"><span><i class="dot" style="background:${colors[i]}"></i>${c}</span><b>${(n/gross*100).toFixed(0)}%</b></div>`).join('')||'暂无支出'}</div></div></section></div>`+
 (full?`<section class="box"><h2>成员支出</h2>${state.members.filter(m=>!member||m===member).map(m=>`<div class="row"><strong>${esc(m)}</strong><span class="meta">净支出</span><span class="amount">${money(entries.filter(t=>t.member===m).reduce((a,t)=>a+(t.type==='expense'?t.cents:t.type==='refund'?-t.cents:0),0))}</span></div>`).join('')}</section>`:
 `<div class="notice between"><span><strong>${count} 笔待确认</strong> <span class="muted">核对分类、方向或疑似重复交易</span></span><button onclick="go('review')">查看待确认 →</button></div><section class="box"><div class="between"><h2>最近交易</h2><button class="quiet" onclick="go('transactions')">全部流水 →</button></div>${list(sort(entries).slice(0,5))}</section>`);
}
function importView(){
 const items=preview?.items||[];
 const count=kind=>items.filter(t=>kind==='match'?t.match:!t.match&&(kind==='transfer'?t.type==='transfer'&&t.status==='posted':t.status===kind&&(kind==='pending'||t.type!=='transfer'))).length;
 return title('导入账单','选择账单来源，预览解析、分类和去重结果后提交。')+`
 <section class="box"><div class="sources">${channels.map((c,i)=>`<button class="${source===i?'selected':''}" aria-pressed="${source===i}" onclick="chooseSource(${i})"><b>${c}</b><small>${['信用卡交易明细','微信交易账单','支付宝交易明细'][i]}</small></button>`).join('')}</div>
 <div class="filters"><label>付款成员 <select onchange="importMember=this.value;clearPreview()">${opt(state.members,importMember)}</select></label><label>消费归属 <select onchange="scope=this.value;clearPreview()">${opt(['家庭','个人'],scope)}</select></label></div>
 <div class="actions import-modes"><button class="${importMode==='file'?'primary':''}" onclick="switchImport('file')">文件导入</button><button class="${importMode==='image'?'primary':''}" onclick="switchImport('image')">截屏导入</button></div>
 ${importMode==='image'?imageForm():`<div class="drop"><h3>选择 CSV 或 TSV 文件</h3><p>支持 UTF-8 和常见 GB18030 编码，文件上限 5 MB。账单文件在本机解析。</p><input aria-label="账单文件" type="file" accept=".csv,.tsv,.txt" onchange="loadFile(this.files[0])"></div>
 <div class="actions"><button class="primary" onclick="makePreview(samples[source],'内置样例')">试用此渠道样例</button><button onclick="downloadSample()">下载 CSV 样例</button></div>`}${fileError?`<p role="alert" class="error">${esc(fileError)}</p>`:''}</section>
 ${preview?`<section id="import-preview" class="box spaced"><div class="between"><h2>导入预览 · ${esc(preview.name)}</h2><button class="primary" ${items.length?'':'disabled'} onclick="commit()">提交导入</button></div><p>${count('posted')} 笔自动入账 · ${count('pending')} 笔待确认 · ${count('match')} 笔重复 · ${count('transfer')} 笔资金转移</p>
 ${items.map(t=>`<div class="row"><div><strong>${esc(t.name)}</strong><small>${esc(t.date)} ${esc(t.paidAt||'')} · ${esc(t.reason)}</small></div><div class="meta">${esc(t.category)} · ${Math.round(t.confidence*100)}%</div><span class="amount">${money(t.cents)}<small>${t.match?'重复':t.status==='pending'?'待确认':t.type==='transfer'?'资金转移':'自动入账'}</small></span></div>`).join('')}
 ${preview.issues.length?`<details><summary>${preview.issues.length} 条未解析或已跳过记录</summary><p>${preview.issues.map(esc).join('<br>')}</p></details>`:''}</section>`:''}
 <section class="box spaced"><h2>导入历史</h2>${state.batches.slice().reverse().map(b=>`<div class="row"><div><strong>${esc(b.source)}</strong><small>${esc(b.date)} · ${esc(b.member)}</small></div><span class="meta">新增 ${b.added} · 重复 ${b.duplicates}</span><button onclick="undoBatch('${b.id}')">撤销</button></div>`).join('')||'<p>暂无导入批次。</p>'}</section>`;
}
function render(){
 const n=state.entries.filter(t=>t.status==='pending').length;
 $('nav').innerHTML=Object.entries(pages).map(([id,[icon,label]])=>`<button class="${page===id?'active':''}" onclick="go('${id}')" ${page===id?'aria-current="page"':''}><span>${icon}</span>${label}${id==='review'&&n?`<b>${n}</b>`:''}</button>`).join('');
 $('crumb').textContent=pages[page][1];
 if(page==='home'||page==='stats')$('view').innerHTML=analytics(page==='stats');
 if(page==='transactions')$('view').innerHTML=title('交易流水','查看已入账、待确认和资金转移记录。',add+upload)+filters()+`<section class="box"><form class="actions" onsubmit="event.preventDefault();query=this.q.value;render()"><input name="q" aria-label="商户搜索" placeholder="搜索商户" value="${esc(query)}"><button>搜索</button><select aria-label="收支类型" onchange="flow=this.value;render()"><option value="">全部类型</option>${Object.entries(types).map(([k,v])=>`<option value="${k}" ${flow===k?'selected':''}>${v}</option>`).join('')}</select></form>${list(sort(filtered().filter(t=>t.name.includes(query)&&(!flow||flow===t.type))))}</section>`;
 if(page==='import')$('view').innerHTML=importView();
 if(page==='review')$('view').innerHTML=title('待确认交易','先核对疑似重复，再确认类别及收支方向。')+`<section class="box">${list(sort(state.entries.filter(t=>t.status==='pending')),true)}</section>`;
 if(page==='members')$('view').innerHTML=title('家庭成员','以付款成员和消费归属区分家庭账单。')+`<section class="box"><h2>我们的小家</h2>${state.members.map((m,i)=>`<div class="row"><strong>${esc(m)}</strong><span class="meta">${i===0?'账本所有者':'家庭成员'}</span><span class="pill">本地成员</span></div>`).join('')}<form class="actions spaced" onsubmit="addMember(event)"><input name="memberName" maxlength="16" required placeholder="新成员昵称" aria-label="新成员昵称"><button class="primary">添加成员</button></form></section><section class="box spaced"><h2>隐私与存储</h2><p>记录保存在当前浏览器。当前设备上的成员共用这份演示数据，正式版将通过登录和服务端授权隔离个人交易。</p><button onclick="resetLedger()">清空本地数据</button></section>`;
}
function addMember(event){event.preventDefault();const name=event.target.memberName.value.trim();if(!name||state.members.includes(name)){toast('请输入未使用的成员昵称。');return;}if(save({...state,members:[...state.members,name]}))render();}
function resetLedger(){if(confirm('删除这个浏览器中的全部账目、成员和导入历史？')){if(save({entries:[],members:['我','家人'],rules:{},batches:[]})){preview=null;ocrTask++;if(imageUrl)URL.revokeObjectURL(imageUrl);imageUrl='';imageDraft=null;importMember='我';member='';go('home');toast('已清空本地数据');}}}
function clearPreview(){preview=null;fileError='';render();}
function chooseSource(i){source=i;clearPreview();}
function makePreview(text,name){try{const parsed=parseBill(text,channels[source],importMember,scope,state.rules);preview={name,items:reconcile(parsed.entries,state.entries),issues:parsed.issues};fileError='';}catch(e){preview=null;fileError=e.message;}render();}
async function loadFile(file){
 if(!file)return;
 if(file.size>5*1024*1024){preview=null;fileError='文件超过 5 MB。';render();return;}
 const selection=[source,importMember,scope].join('|');
 try{const bytes=await file.arrayBuffer();let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{text=new TextDecoder('gb18030').decode(bytes);}
 if(page==='import'&&importMode==='file'&&selection===[source,importMember,scope].join('|'))makePreview(text,file.name);
 }catch{preview=null;fileError='无法读取文件。';render();}
}
function downloadSample(){const url=URL.createObjectURL(new Blob(['\ufeff',samples[source]],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=channels[source]+'样例.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function commit(){
 if(!preview?.items.length)return;
 const id=crypto.randomUUID(), entries=structuredClone(state.entries);let added=0,duplicates=0;
 for(const t of preview.items){
  if(t.match){
   duplicates++;
   const original=entries.find(x=>x.id===t.match);
   if(original&&!([original,...(original.linked||[])].some(l=>l.source===t.source&&l.external===t.external)))original.linked=[...(original.linked||[]),{source:t.source,external:t.external,batch:id}];
  }else{entries.push({...t,batch:id});added++;}
 }
 const batches=[...state.batches,{id,source:channels[source],member:importMember,added,duplicates,date:new Date().toLocaleDateString('zh-CN')}];
 if(save({...state,entries,batches})){preview=null;if(importMode==='image'){ocrTask++;URL.revokeObjectURL(imageUrl);imageUrl='';imageDraft=null;}render();toast(`已提交 · 新增 ${added} 笔，识别 ${duplicates} 笔重复`);}
}
function undoBatch(id){
 if(state.batches.at(-1)?.id!==id){toast('请按从新到旧的顺序撤销导入。');return;}
 if(!confirm('撤销这个批次的新增记录和来源关联？'))return;
 const entries=state.entries.filter(t=>t.batch!==id).map(t=>({...t,linked:t.linked?.filter(l=>l.batch!==id)}));
 if(save({...state,entries,batches:state.batches.filter(b=>b.id!==id)})){clearPreview();toast('已撤销导入批次');}
}
function edit(id){
 const t=state.entries.find(x=>x.id===id);
 const d=$('dialog');
 const similar=t?.status==='pending'&&(t.duplicateReview||t.reason?.includes('相似'))?duplicateCandidates(t,state.entries):[];
 d.innerHTML=`<form class="stack" onsubmit="finishEdit(event,'${id||''}')"><div class="between"><h2>${t?'交易详情':'手动记一笔'}</h2><button type="button" onclick="$('dialog').close()">关闭</button></div>
 ${t?`<div class="muted">${esc(t.source)}${t.card?' · 卡尾 '+esc(t.card):''}${t.external?' · 单号 '+esc(t.external):''}${t.linked?.length?' · 关联 '+esc(t.linked.map(l=>l.source+' '+l.external).join('、')):''}<br>${esc(t.reason||'')}</div>`:''}
 <label>商户或摘要<input name="merchant" required maxlength="100" value="${esc(t?.name)}"></label>
 <div class="actions"><label>日期<input type="date" name="day" required value="${t?.date||'2026-11-14'}"></label><label>付款时间<input type="time" step="1" name="paidAt" value="${esc(t?.paidAt||'')}"></label><label>金额（元）<input name="amount" type="number" min=".01" max="999999999" step=".01" required value="${t?t.cents/100:''}"></label></div>
 <div class="actions"><label>类型<select name="kind">${t?.type==='unknown'?'<option value="">请选择</option>':''}${typeOptions(t?.type||'expense')}</select></label><label>类别<select name="category">${opt(categories,t?.category||'其他')}</select></label><label>付款人<select name="payer">${opt(state.members,t?.member||'我')}</select></label><label>归属<select name="scope">${opt(['家庭','个人'],t?.scope||'家庭')}</select></label></div>
 ${t?.status==='pending'?'<label style="display:block"><input type="checkbox" name="remember"> 记住这个商户的分类</label>':''}
 ${similar.length?`<label>疑似重复交易<select name="duplicate" required><option value="">请选择处理方式</option><option value="separate">保留两笔独立交易</option>${similar.map(x=>`<option value="${x.id}">合并至 ${esc(x.name)} · ${esc(x.source)} · ${esc(x.paidAt||'只有日期')} · ${money(x.cents)}${x.status==='pending'?' · 待确认':''}</option>`).join('')}</select></label>`:''}
 <div class="actions"><button class="primary">${t?.status==='pending'?'确认入账':'保存交易'}</button>${t?'<button type="button" onclick="removeEntry(\''+id+'\')">删除交易</button>':''}</div></form>`;
 d.showModal();
}
function finishEdit(event,id){
 event.preventDefault();const f=new FormData(event.target), current=state.entries.find(t=>t.id===id), duplicate=f.get('duplicate')==='separate'?null:f.get('duplicate');
 const name=f.get('merchant').trim(), type=f.get('kind');
 if(!name||!type){toast('请填写摘要并选择收支类型。');return;}
 const category=type==='transfer'?'资金转移':f.get('category');
 const entry={...current,id:id||crypto.randomUUID(),source:current?.source||'手动',name,type,category,status:'posted',date:f.get('day'),paidAt:f.get('paidAt')||'',cents:Math.round(Number(f.get('amount'))*100),member:f.get('payer'),scope:f.get('scope')};
 let entries=state.entries.filter(t=>t.id!==id);
 if(duplicate)entries=entries.map(t=>t.id===duplicate?{...t,linked:[...(t.linked||[]),{source:current.source,external:current.external,batch:current.batch},...(current.linked||[])]}:t);
 else entries.push(entry);
 const rules=f.has('remember')&&!duplicate?{...state.rules,[name]:category}:state.rules;
 if(save({...state,entries,rules})){$('dialog').close();preview=null;render();toast(duplicate?'已合并重复交易':'交易已保存');}
}
function removeEntry(id){if(confirm('删除这笔交易？')&&save({...state,entries:state.entries.filter(t=>t.id!==id)})){$('dialog').close();preview=null;render();}}
const recognitionKey='family-ledger-recognition-0.3.0';
const recognitionDefaults={mode:'browser',endpoint:'http://127.0.0.1:8787/recognize',model:'PP-OCRv5'};
let recognition={...recognitionDefaults};
try{recognition={...recognition,...JSON.parse(localStorage.getItem(recognitionKey))};}catch{}
function recognitionSettings(){
 const d=$('dialog');
 d.innerHTML=`<form class="stack" onsubmit="saveRecognition(event)">
 <div class="between"><h2>图片识别设置</h2><button type="button" onclick="$('dialog').close()">关闭</button></div>
 <label>识别引擎<select name="mode" onchange="this.form.querySelector('fieldset').hidden=this.value==='browser'">
 <option value="browser" ${recognition.mode==='browser'?'selected':''}>浏览器 OCR · Tesseract</option>
 <option value="endpoint" ${recognition.mode==='endpoint'?'selected':''}>识别服务 · PaddleOCR / 云端模型</option></select></label>
 <fieldset class="stack" ${recognition.mode==='browser'?'hidden':''}>
 <label>服务地址<input name="endpoint" type="url" placeholder="https://例子域名/recognize" value="${esc(recognition.endpoint)}"></label>
 <label>模型名称<input name="model" maxlength="100" value="${esc(recognition.model)}"></label>
 <small>图片会发送到这个地址。云服务的 API 密钥由服务端管理。</small></fieldset>
 <button class="primary">保存设置</button></form>`;
 d.showModal();
}
function saveRecognition(event){
 event.preventDefault();
 const data=new FormData(event.target);
 const mode=data.get('mode'), endpoint=data.get('endpoint').trim(), model=data.get('model').trim();
 if(mode==='endpoint'){
  try{
   const url=new URL(endpoint);
   if(url.username||url.password||url.search||url.hash||
      !(url.protocol==='https:'||(url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname))))throw Error();
  }catch{toast('请输入 HTTPS 服务地址，或本机 HTTP 地址。');return;}
  if(!model){toast('请填写模型名称。');return;}
 }
 const next={mode,endpoint,model};
 try{localStorage.setItem(recognitionKey,JSON.stringify(next));}
 catch{toast('浏览器无法保存设置。');return;}
 recognition=next;
 $('dialog').close();render();toast('已保存识别设置');
}
let importMode='file', imageDraft=null, imageUrl='', ocrTask=0;
function switchImport(mode){importMode=mode;clearPreview();}
function imageForm(){
 const d=imageDraft||{};
 return `<div class="drop stack"><div><div class="between"><h3>从手机相册选择交易详情截屏</h3><button type="button" onclick="recognitionSettings()">识别设置</button></div><p>${recognition.mode==='browser'?'浏览器 OCR · 首次需联网加载组件，图片在本机识别。':'识别服务 · '+esc(recognition.model)+'，点击识别后将发送图片。'} 每张录入一笔。</p><input type="file" accept="image/*" aria-label="选择截屏" onchange="selectScreenshot(this.files[0])"></div>
 ${imageDraft?`<div class="screenshot-fields"><img src="${imageUrl}" alt="待识别的账单截屏"><form class="stack" onsubmit="previewScreenshot(event)" oninput="updateImageDraft(this)">
 <button type="button" class="quiet" onclick="recognizeScreenshot()" ${d.busy?'disabled':''}>${d.busy?'正在识别…':'识别截屏文字'}</button>
 <small role="status">${esc(d.message||'请核对识别结果，也可对照截屏手动填写。')}</small>
 <label>收款方或交易摘要<input name="name" required maxlength="100" value="${esc(d.name)}"></label>
 <label>付款日期与时间<input type="datetime-local" step="1" name="date" required value="${esc(d.date)}"></label>
 <label>金额（元）<input type="number" name="amount" required min=".01" max="999999999" step=".01" value="${esc(d.amount)}"></label>
 <label>交易类型<select name="kind">${typeOptions(d.kind||'expense')}</select></label>
 ${d.raw?`<details><summary>查看识别原文</summary><p class="ocr-text">${esc(d.raw)}</p></details>`:''}
 <button class="primary">核对无误，生成预览</button></form></div>`:''}</div>`;
}
function selectScreenshot(file){
 if(!file)return;
 if(file.size>15*1024*1024||!file.type.startsWith('image/')){toast('请选择 15 MB 以内的图片。');return;}
 ocrTask++;
 if(imageUrl)URL.revokeObjectURL(imageUrl);
 imageUrl=URL.createObjectURL(file);
 imageDraft={file,kind:'expense'};
 preview=null;fileError='';render();
}
function updateImageDraft(form){
 const data=new FormData(form);
 for(const key of ['name','date','amount','kind'])imageDraft[key]=data.get(key);
 if(preview){preview=null;document.getElementById('import-preview')?.remove();}
}
function parseScreenshot(raw){
 const text=raw.normalize('NFKC').replace(/[^\S\n]+/g,'');
 const date=text.match(/(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})日?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?/);
 const name=text.match(/(?:收款方|收款人|收款账户|交易对方|商户全称|商户名称|交易商户)[：:]?\n?([^\n]+)/)?.[1];
 const amount=(text.match(/(?:付款金额|支付金额|交易金额)[：:]?\n?[¥￥]?[+−-]?([\d,]+\.\d{2}|[\d,]+)/)||text.match(/[¥￥]\s*[+−-]?([\d,]+\.\d{2}|[\d,]+)/))?.[1]?.replaceAll(',','');
 return {name,amount,date:date?`${date[1]}-${date[2].padStart(2,'0')}-${date[3].padStart(2,'0')}T${date[4].padStart(2,'0')}:${date[5]}:${date[6]||'00'}`:undefined,kind:/信用卡还款/.test(text)?'transfer':undefined};
}
let enginePromise;
function loadOcrEngine(){
 if(window.Tesseract)return Promise.resolve(window.Tesseract);
 if(!enginePromise)enginePromise=new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src='https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js';
  script.onload=()=>resolve(window.Tesseract);
  script.onerror=()=>reject(Error('无法加载识别组件'));
  document.head.append(script);
 }).catch(e=>{enginePromise=null;throw e;});
 return enginePromise;
}
async function recognizeScreenshot(){
 const draft=imageDraft, task=++ocrTask;
 draft.busy=true;draft.message='';render();
 let worker, timeoutId, timedOut=false;
 const controller=new AbortController();
 const config={...recognition};
 const work=async()=>{
  if(config.mode==='endpoint'){
   const body=new FormData();
   body.append('image',draft.file);body.append('model',config.model);
   const response=await fetch(config.endpoint,{method:'POST',body,signal:controller.signal,redirect:'error'});
   if(!response.ok)throw Error('识别服务返回 '+response.status);
   const data=await response.json();
   if(typeof data.text!=='string')throw Error('识别服务缺少 text 字段');
   return data.text;
  }
  const engine=await loadOcrEngine();
  if(timedOut||task!==ocrTask)return;
  worker=await engine.createWorker(['chi_sim','eng'],1,{errorHandler(){}});
  if(timedOut||task!==ocrTask){await worker.terminate();return;}
  return (await worker.recognize(draft.file)).data.text;
 };
 try{
  const raw=await Promise.race([work(),new Promise((_,reject)=>{timeoutId=setTimeout(()=>{timedOut=true;controller.abort();reject(Error('识别超时'));},90000);})]);
  if(task!==ocrTask)return;
  const fields=parseScreenshot(raw||'');
  for(const [key,value] of Object.entries(fields))if(value&&(!draft[key]||key==='kind'))draft[key]=value;
  draft.raw=raw;
  draft.message=raw?'识别完成，请逐项核对并补齐字段。':'未读到文字，请对照图片填写。';
 }catch{if(task===ocrTask)draft.message=config.mode==='endpoint'?'识别服务不可用，请检查服务地址、模型及网络，或对照图片填写。':'图片识别暂不可用，请检查网络或对照图片填写。';}
 finally{
  clearTimeout(timeoutId);
  if(worker)worker.terminate().catch(()=>{});
  if(task===ocrTask){draft.busy=false;if(page==='import'&&importMode==='image')render();}
 }
}
function previewScreenshot(event){
 event.preventDefault();updateImageDraft(event.target);
 const {name,date,amount,kind,file}=imageDraft;
 if(!name.trim()){toast('请输入收款方。');return;}
 const csvCell=value=>'"'+String(value).replaceAll('"','""')+'"';
 const direction={expense:'支出',income:'收入',refund:'退款',transfer:'转账'}[kind];
 makePreview('交易时间,交易对方,金额,收/支\n'+[date,name,amount,direction].map(csvCell).join(','),file.name);
}
render();
