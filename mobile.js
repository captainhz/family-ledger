/* Phone-only login and screenshot import. Provider secrets stay on the server. */
const kimiPreset={endpoint:'https://api.moonshot.cn/v1/chat/completions',model:'kimi-k3.1-pro'};
const kimiCodePreset={endpoint:'https://api.kimi.com/coding/v1/chat/completions',model:'k3.1-pro'};
let modelConfig={...kimiPreset,hasKey:false,canConfigure:false};
let shots=[],shotResults=null,shotBusy=false,shotMessage='',shotError='',shotLoading=false;
let loginJoin=false,modelTesting=false,joinCode='',familyInvitation=null;
function readJoinLink(){
 const match=(location.hash||'').match(/^#join=([A-Za-z0-9_-]{20,100})$/);
 if(match){joinCode=match[1];loginJoin=true;}
}
readJoinLink();
function setLoginMode(join){loginJoin=join;cloud.error='';render();}
function clearJoinLink(){
 joinCode='';
 if(typeof history!=='undefined'&&(location.hash||'').startsWith('#join='))history.replaceState(null,'',location.pathname+location.search);
}

function loginView(){
 const setup=cloud.needsSetup&&!loginJoin;
 return `<section class="login-screen"><div class="login-brand">¥</div><h1>家庭记账</h1><p>把每一笔，记在一起。</p>${!setup?`<div class="book-tabs login-modes"><button class="${!loginJoin?'primary':'quiet'}" onclick="setLoginMode(false)">账号登录</button><button class="${loginJoin?'primary':'quiet'}" onclick="setLoginMode(true)">邀请码注册</button></div>`:''}<section class="box login-card"><h2>${setup?'设置家庭登录账号':loginJoin?'注册并加入家庭':'欢迎回来'}</h2><p>${setup?'首次使用，设置一次，以后用这个账号登录。':loginJoin?'为自己设置新用户名和密码，注册后即可进入家人的共享账本。用户名：3–40 位字母、数字或 ._-；密码至少 8 位，包含大写字母、小写字母和数字。':'输入你的用户名和密码。'}</p><form class="stack" onsubmit="authenticate(event)"><label>用户名<input name="username" required ${setup||loginJoin?'pattern="[A-Za-z0-9_.\\-]{3,40}"':''} maxlength="40" autocomplete="username" autocapitalize="none" placeholder="输入用户名"></label><label>密码<input name="password" type="password" required minlength="${setup||loginJoin?8:1}" maxlength="128" ${setup||loginJoin?'pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9]).{8,128}" title="至少 8 位，包含大写字母、小写字母和数字"':''} autocomplete="${setup||loginJoin?'new-password':'current-password'}" placeholder="${setup||loginJoin?'至少 8 位，含大小写字母和数字':'输入密码'}"></label>${loginJoin?`<label>家庭邀请码<input name="invite" required autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(joinCode)}" placeholder="输入家人给你的邀请码"></label><small>邀请码 24 小时内有效，只能使用一次。请使用尚未注册的新用户名。</small>`:''}${setup||loginJoin?'<label><input type="checkbox" name="privacyAccepted" required>我已阅读并同意<a href="/privacy.html" target="_blank" rel="noopener">隐私与数据说明</a></label>':''}<button class="primary" name="action" value="${setup||loginJoin?'register':'login'}">${setup?'设置并登录':loginJoin?'注册并加入家庭':'登录'}</button><p class="error" role="alert">${esc(cloud.error)}</p></form></section>${!cloud.needsSetup?`<button class="text-button" onclick="setLoginMode(!loginJoin)">${loginJoin?'返回登录':'使用家庭邀请码加入'}</button>`:''}</section>`;
}
async function refreshModelConfig(){
 try{modelConfig={...kimiPreset,...await api('vision/config')};}catch{modelConfig={...kimiPreset,hasKey:false,canConfigure:false};}
}
async function recognitionSettings(){
 if(!cloud.user||cloud.authExpired){render();return;}
 await refreshModelConfig();
 const d=$('dialog'),can=modelConfig.canConfigure;
 const codePreset=modelConfig.endpoint===kimiCodePreset.endpoint;
 const preset=modelConfig.endpoint===kimiPreset.endpoint&&modelConfig.model===kimiPreset.model;
 d.innerHTML=`<form class="stack" onsubmit="saveRecognition(event)"><div class="between"><h2>模型设置</h2><button type="button" onclick="$('dialog').close()">关闭</button></div><div class="notice"><strong id="model-preset-name">${preset?'Kimi K3.1 Pro · 已预置':esc(modelConfig.model)}</strong><small>已预置对应接口和模型；请选择 Key 所属平台，再测试连接。</small></div><label>Key 所属平台<select onchange="selectModelPreset(this.form,this.value)" ${can?'':'disabled'}><option value="open" ${preset?'selected':''}>Kimi 开放平台</option><option value="code" ${codePreset?'selected':''}>Kimi Code / Coding Plan</option><option value="custom" ${!preset&&!codePreset?'selected':''}>自定义接口</option></select></label><label>${preset?'Kimi API Key':'API Key'}<input name="apiKey" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="1000" ${modelConfig.hasKey?'':'required'} placeholder="${modelConfig.hasKey?'已保存，留空保持原密钥':'粘贴你的 Kimi API Key'}" ${can?'':'disabled'}></label><small>Key 需要与所选平台一致。密钥仅保存在服务器。Kimi Code 的可用范围和额度以服务商返回为准。</small><a id="model-key-link" href="${codePreset?'https://www.kimi.com/code/console':'https://platform.kimi.com/console/api-keys'}" target="_blank" rel="noopener">管理平台 API Key ↗</a><details ${preset?'':'open'}><summary>高级设置</summary><div class="stack spaced"><label>接口地址<input name="endpoint" type="url" required value="${esc(modelConfig.endpoint)}" ${can?'':'disabled'}></label><label>模型名称<input name="model" required maxlength="100" value="${esc(modelConfig.model)}" ${can?'':'disabled'}></label><small>预设已填写对应地址和模型。更换服务地址时需重新填写密钥。</small></div></details><p class="error" id="model-error" role="alert"></p><div id="model-test-result" role="status" aria-live="polite"></div>${can?'<small>测试会发起一次短文本模型调用，可能产生少量 API 费用；不发送你的截图。测试当前输入，留空则使用已保存 Key。</small><div class="actions"><button type="button" id="model-test-button" onclick="testModelConnection(this.form)">测试连接</button><button class="primary">保存配置</button></div>':'<p>请让家庭所有者配置模型。</p>'}</form>`;
 if(!d.open)d.showModal();
}
function selectModelPreset(form,value){
 if(value==='custom'){form.querySelector('details').open=true;return;}
 const preset=value==='code'?kimiCodePreset:kimiPreset;
 form.elements.endpoint.value=preset.endpoint;form.elements.model.value=preset.model;
 $('model-preset-name').textContent=value==='code'?'Kimi Code · K3.1 Pro':'Kimi 开放平台 · K3.1 Pro';
 $('model-key-link').href=value==='code'?'https://www.kimi.com/code/console':'https://platform.kimi.com/console/api-keys';
 form.elements.apiKey.required=!modelConfig.hasKey||preset.endpoint!==modelConfig.endpoint;
 $('model-test-result').textContent='已切换平台。请填入该平台 Key，再测试连接。';
 $('model-test-result').className='notice';
}
async function testModelConnection(form){
 if(modelTesting||!form.reportValidity())return;
 modelTesting=true;
 const buttons=[...form.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
 const result=$('model-test-result');result.className='notice';result.textContent='正在测试当前接口、密钥和模型…';$('model-error').textContent='';
 try{
  const report=await api('vision/test','POST',Object.fromEntries(new FormData(form)));
  result.className='notice '+(report.ok?'test-success':'test-failure');
  result.textContent=report.message+' 耗时 '+(report.latencyMs/1000).toFixed(1)+' 秒。'+(report.ok?' 配置尚未自动保存，确认后点击“保存配置”。':'');
 }catch(e){result.className='notice test-failure';result.textContent=e.message;}
 finally{modelTesting=false;buttons.forEach(b=>b.disabled=false);}
}
async function saveRecognition(event){
 event.preventDefault();if(modelTesting)return;const form=event.target,button=form.querySelector('button.primary');
 button.disabled=true;
 try{await api('vision/config','PUT',Object.fromEntries(new FormData(form)));await refreshModelConfig();$('dialog').close();render();toast('模型配置已保存');}
 catch(e){$('model-error').textContent=e.message;}
 finally{button.disabled=false;}
}
function importView(){
 const results=shotResults?.transactions||[];
 const unread=shotResults?.unreadableImages||[];
 return `<div class="head"><div><h1>导入截图</h1><p>支付账单和平台订单截图都可以。</p></div><button class="quiet" onclick="recognitionSettings()">模型设置</button></div><section class="box screenshot-upload"><label class="import-payer">付款成员<select aria-label="本次导入付款成员" onchange="importMember=this.value">${opt(familyMembers(),importMember||defaultPayer())}</select></label><button class="primary full-width" onclick="recognizeScreenshots()" ${!shots.length||shotBusy||shotLoading||!modelConfig.hasKey?'disabled':''}>${shotBusy?'正在识别，请稍候…':shotLoading?'正在准备图片…':'开始识别'+(shots.length?' · '+shots.length+' 张':'')}</button><label class="upload-target"><span class="upload-symbol">＋</span><strong>${shots.length?'继续添加截图':'选择手机截图'}</strong><span>每次最多 15 张，订单与支付截图可混选</span><input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple aria-label="选择手机截图，最多十五张" ${shotBusy||shotLoading?'disabled':''} onchange="selectScreenshots(this.files);this.value=''" ></label>${shots.length?`<div class="between spaced"><span>已选择 ${shots.length} / 15 张</span><button class="text-button" ${shotBusy?'disabled':''} onclick="clearScreenshots()">清空</button></div><div class="shot-grid">${shots.map((s,i)=>`<div class="shot"><img src="${s.data}" alt="截图 ${i+1}"><span>${i+1}</span><button aria-label="移除第${i+1}张截图" ${shotBusy?'disabled':''} onclick="removeScreenshot(${i})">×</button></div>`).join('')}</div>`:''}<p class="muted spaced">${modelConfig.hasKey?'使用家庭共享的 '+esc(modelConfig.model)+' 模型和家庭分类。':'已预置 Kimi，先在“模型设置”中填入 API Key 即可。'}</p><p class="error spaced" role="alert">${esc(shotError)}</p><p role="status">${esc(shotMessage)}</p></section>${shotResults?`<section class="box spaced"><div class="between result-toolbar"><h2>识别结果 · ${results.length} 笔</h2><button class="primary" ${!results.length||shotBusy?'disabled':''} onclick="saveScreenshots()">保存并核对</button></div>${unread.length?`<p class="notice">第 ${unread.map(i=>i+1).join('、')} 张没有读出交易，可换清晰截图后重试。</p>`:''}<p>可以直接修改识别错误。疑似重复和不确定的账目，保存后进入“待确认”。</p>${results.map((t,i)=>`<details class="recognized-entry" ${t.confidence<.9||t.dateDefaulted||t.classificationWarning||t.documentType==='unknown'?'open':''}><summary><span><strong>第 ${t.imageIndex+1} 张${t.documentType==='order'?' · 订单，不重复记账':''}${t.type==='transfer'?' · 资金转移':''}</strong><small>${esc(t.name)} · ${money(t.cents||0)}<br>${esc(t.category)}${t.subcategory?' / '+esc(t.subcategory):''} · ${esc(t.date)}</small></span></summary><div class="stack"><button class="text-button" onclick="removeRecognized(${i})">移除此结果</button><label>截图内容<select aria-label="第${i+1}笔截图内容" onchange="updateRecognized(${i},'documentType',this.value)"><option value="unknown" ${t.documentType==='unknown'?'selected':''}>请选择截图类型</option><option value="payment" ${!t.documentType||t.documentType==='payment'?'selected':''}>支付账单</option><option value="order" ${t.documentType==='order'?'selected':''}>平台订单 · 用于核对</option></select></label>${t.documentType==='order'?`<label>商品内容<input maxlength="1000" value="${esc((t.items||[]).join('；'))}" oninput="updateRecognized(${i},'items',this.value.split('；'))" placeholder="商品名称，多件用分号分隔"></label><small>${esc(t.platform||'平台订单')}${t.orderId?' · 订单号 '+esc(t.orderId):''} · 使用优惠后的实付总额核对</small>`:''}<label>收款方 / 商户<input aria-label="第${i+1}笔收款方" maxlength="100" value="${esc(t.name)}" oninput="updateRecognized(${i},'name',this.value)"></label><div class="form-grid"><label>金额（${(!t.currency||t.currency==='CNY')?'元':esc(t.currency)}）<input type="number" inputmode="decimal" min="0.01" max="999999999" step="0.01" value="${t.cents?(t.cents/100).toFixed(2):''}" oninput="updateRecognized(${i},'cents',this.value)"></label>${['transfer','refund'].includes(t.type)?`<div class="notice">${t.type==='transfer'?'还款 / 转账不计入收支':'退款冲减原消费'}</div>`:`<label>记账类型<select onchange="updateRecognized(${i},'type',this.value)">${t.type==='unknown'?'<option value="">请选择</option>':''}${Object.entries(entryTypes).map(([k,v])=>`<option value="${k}" ${t.type===k?'selected':''}>${v}</option>`).join('')}</select></label>`}</div>${t.type==='transfer'?'':`<div class="form-grid"><label>一级分类<select aria-label="第${i+1}笔一级分类" onchange="updateRecognized(${i},'category',this.value)"><option value="" ${!t.category?'selected':''}>请选择</option>${categoryOptions(t.category,t.type==='income'?'income':'expense')}</select></label><label>二级分类<select aria-label="第${i+1}笔二级分类" onchange="updateRecognized(${i},'subcategory',this.value)">${childOptions(t.category,t.subcategory||'')}</select></label></div>`}<label>支付渠道<select aria-label="第${i+1}笔支付渠道" onchange="updateRecognized(${i},'paymentChannel',this.value)">${paymentChannelOptions(paymentChannel(t))}</select></label><label>日期<input aria-label="第${i+1}笔日期" type="date" value="${esc(t.date)}" onchange="updateRecognized(${i},'date',this.value)"></label>${t.dateDefaulted?'<small class="date-default">未识别出日期，已默认今天，可修改。</small>':''}<small>${t.classificationSource==='rule'?'已使用家庭商户规则 · ':''}${t.classificationWarning?esc(t.classificationWarning)+' · ':''}${t.confidence<.9?'请核对字段与分类 · 保存后待确认':'识别完成 · 保存时检查重复'}</small></div></details>`).join('')}</section>`:''}`;
}
async function compressScreenshot(file,maxDimension=1800,maxBytes=600000){
 const image=new Image(),url=URL.createObjectURL(file);
 try{
  await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('这张图片无法读取，请使用 JPG、PNG 或 WebP 截图'));image.src=url;});
  let scale=Math.min(1,maxDimension/Math.max(image.naturalWidth,image.naturalHeight)),data='';
  const canvas=document.createElement('canvas');
  for(let attempt=0;attempt<5;attempt++){
   canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
   const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   data=canvas.toDataURL('image/jpeg',.82-attempt*.08);if(data.length<=maxBytes)return data;scale*=.85;
  }
  throw Error('图片太大，请裁剪交易详情后重新选择');
 }finally{URL.revokeObjectURL(url);}
}
async function selectScreenshots(files){
 if(shotBusy||shotLoading)return;
 const selected=Array.from(files||[]);if(!selected.length)return;
 if(shots.length+selected.length>15){toast('每次最多 15 张，请减少选择数量。');return;}
 if(selected.some(f=>!f.type.startsWith('image/')||f.size>20*1024*1024)){toast('请选择每张不超过 20 MB 的截图。');return;}
 shotLoading=true;shotError='';render();
 try{
  const prepared=[];for(const file of selected)prepared.push({name:file.name,data:await compressScreenshot(file),evidence:await compressScreenshot(file,480,60000)});
  shots.push(...prepared);shotResults=null;shotMessage='';
 }catch(e){shotError=e.message;}
 finally{shotLoading=false;render();}
}
function clearScreenshots(){if(shotBusy||shotLoading)return;shots=[];shotResults=null;shotError='';shotMessage='';render();}
function removeScreenshot(index){if(shotBusy)return;shots.splice(index,1);shotResults=null;shotMessage='';shotError='';render();}
function removeRecognized(index){shotResults.transactions.splice(index,1);render();}
function updateRecognized(index,key,value){
 const t=shotResults.transactions[index];
 if(key==='datetime'){[t.date,t.paidAt]=value.split('T');t.paidAt=t.paidAt||'';}
 else if(key==='cents'){const number=Number(value);t.cents=Number.isFinite(number)?Math.round(number*100):0;}
 else if(key==='category'){t.category=value;t.subcategory='';}
 else if(key==='type'){t.type=value;t.category=defaultEntryCategory(value);t.subcategory='';}
 else {t[key]=value;if(key==='date')t.dateDefaulted=false;}
 t.confidence=Math.min(t.confidence,.8);
 if(['category','type','documentType'].includes(key))render();
}
async function recognizeScreenshots(){
 if(shotBusy||shotLoading||!shots.length)return;
 if(shots.length>15){toast('每次最多 15 张。');return;}
 shotBusy=true;shotError='';shotMessage='后台正在提取交易信息，通常需要几十秒。';shotResults=null;render();
 try{shotResults=await api('vision/extract','POST',{images:shots.map(s=>s.data)});
  shotResults.transactions.forEach(t=>{if(!t.date){t.date=today();t.dateDefaulted=true;t.confidence=Math.min(t.confidence,.5);}});shotMessage='识别完成，请检查下面的结果。';}
 catch(e){shotError=e.message;shotMessage='截图已保留，可以调整模型设置后重试。';}
 finally{shotBusy=false;render();}
}
function saveScreenshots(){
 if(!shotResults?.transactions.length)return;
 if(cloud.loading||cloud.blocked||cloud.inflight){toast('请等待同步完成后再保存。');return;}
 const all=shotResults.transactions;
 if(all.some(t=>t.documentType==='unknown')){toast('请先选择每笔是支付账单还是平台订单。');return;}
 const raw=all.filter(t=>t.documentType!=='order'),orderInputs=all.filter(t=>t.documentType==='order');
 if(raw.some(t=>!Object.hasOwn(types,t.type))){toast('请选择支出或收入。');return;}
 if(all.some(t=>!t.name.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(t.date)||!t.cents||t.cents<0||t.cents>99999999900)){toast('请补齐每笔的收款方、付款日期和有效金额。');return;}
 const batch=crypto.randomUUID();
 const items=reconcile(raw.map(t=>attachAccount({...t,member:importMember||defaultPayer(),paymentChannel:paymentChannel(t),scope:'家庭',type:t.type,category:t.type==='transfer'?'资金转移':t.category,subcategory:t.type==='transfer'?'':(t.subcategory||''),reviewReasons:[...(t.classificationWarning?[t.classificationWarning]:[]),...(t.confidence<.9?['模型识别不确定，请核对字段与分类']:[]),...(t.dateDefaulted?['未识别出日期，已默认今天，请核对']:[])],status:t.confidence>=.9&&['expense','income'].includes(t.type)&&t.currency==='CNY'?'posted':'pending',evidence:shots[t.imageIndex].evidence,adapter:'multimodal-v1',batch})),state.entries);
 // Even matching source IDs require a person to check screenshot duplicates.
 const entries=items.map(t=>({...t,status:t.match?'pending':t.status,duplicateReview:!!t.match||t.duplicateReview,reason:t.match?'相同交易单号，请确认是否为重复截图':t.reason,external:'',rawFields:{交易单号:t.external||''},match:undefined}));
 const added=entries.length,memberName=importMember||defaultPayer(),orders=[],known=orderRecords();let repeated=0;
 for(const t of orderInputs){
  if(t.platform&&t.orderId&&[...known,...orders].some(o=>o.platform===t.platform&&o.orderId===t.orderId&&o.member===memberName&&o.cents===t.cents&&(o.currency||'CNY')===(t.currency||'CNY'))){repeated++;continue;}
  orders.push({...t,platform:t.platform||'',orderId:t.orderId||'',id:crypto.randomUUID(),member:memberName,status:'unmatched',paymentId:'',evidence:shots[t.imageIndex].evidence,items:(t.items||[]).slice(0,20).map(x=>String(x).trim().slice(0,150)).filter(Boolean)});
 }
 if(!added&&!orders.length){toast('这些订单已保存，无需重复导入。');return;}
 const batches=[...state.batches,{id:batch,source:'截图导入',member:memberName,added,duplicates:repeated,date:today(),fileName:shots.length+' 张截图',adapter:'multimodal-v2',total:added+orders.length,orders}];
 if(save({...state,entries:[...state.entries,...entries],batches})){
  const pending=entries.filter(t=>t.status==='pending').length;
  const focus=[...entries.filter(t=>t.status==='pending'),...orders,...entries][0];if(focus)month=focus.date.slice(0,7);
  const importedYears=[...new Set([...entries,...orders].map(t=>t.date.slice(0,4)))].sort();
  shots=[];shotResults=null;shotMessage='';shotError='';reviewFilter='all';page=pending||orders.length?'review':'home';render();toast(`已保存 ${added} 笔支付账单、${orders.length} 笔订单${orders.length?'，订单等待核对':''}，已归入 ${importedYears.join('、')} 年账本${repeated?'，跳过 '+repeated+' 笔已保存订单':''}`);
 }
}
