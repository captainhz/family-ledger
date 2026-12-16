const cloud={user:null,revision:0,pending:null,inflight:false,blocked:false,loading:false,message:'本机账本',timer:null,error:'',base:{},ready:false,needsSetup:false};
function cloudStatus(){
 return '<div class="sync-status" role="status">'+esc(cloud.message)+(cloud.error?' · '+esc(cloud.error):'')+' <button class="quiet" onclick="go(\'connection\')">共享设置</button></div>';
}
async function api(path,method='GET',body){
 const response=await fetch('/api/'+path,{method,credentials:'same-origin',headers:{...(body?{'Content-Type':'application/json'}:{}),...(cloud.user?{'X-CSRF-Token':cloud.user.csrf}:{})},body:body?JSON.stringify(body):undefined});
 let data;try{data=await response.json();}catch{throw Error('当前页面未连接账本服务，请从服务网址打开。');}
 if(!response.ok){if(response.status===401&&cloud.user){cloud.authExpired=true;clearInterval(cloud.timer);}const error=Error(data.error||'服务请求失败');error.status=response.status;throw error;}
 return data;
}
function outboxKey(){return 'family-ledger-outbox-'+cloud.user.householdId;}
function queueCloudSave(next){
 if(cloud.loading||cloud.blocked){toast('请先在共享设置中处理同步状态。');return false;}
 if(cloud.user.role==='viewer'){toast('当前为只读成员。');return false;}
 try{localStorage.setItem(outboxKey(),JSON.stringify({revision:cloud.revision,baseData:cloud.base,data:next}));}
 catch{toast('本机空间不足，无法保存待同步副本。');return false;}
 state=structuredClone(next);
 cloud.pending=structuredClone(next);
 cloud.message='正在保存到数据库…';cloud.error='';
 flushCloud();
 return true;
}
async function flushCloud(){
 if(cloud.inflight||!cloud.pending||cloud.blocked)return;
 cloud.inflight=true;
 const snapshot=cloud.pending;cloud.pending=null;
 try{
  const result=await api('ledger','PATCH',{requestId:crypto.randomUUID(),operations:diffState(cloud.base,snapshot)});
  const remote=result.data;
  if(cloud.pending)cloud.pending=rebaseState(snapshot,cloud.pending,remote);
  state=structuredClone(cloud.pending||remote);
  cloud.base=structuredClone(remote);
  cloud.revision=result.revision;
  if(cloud.pending)localStorage.setItem(outboxKey(),JSON.stringify({revision:cloud.revision,baseData:cloud.base,data:cloud.pending}));
  else localStorage.removeItem(outboxKey());
  cloud.message='已同步 · 版本 '+cloud.revision;
 }catch(e){
  // Keep the newest local edit. Conflict recovery never silently replaces either copy.
  cloud.pending=cloud.pending||snapshot;
  cloud.blocked=true;cloud.conflict=e.status===409;cloud.error=e.message;
  cloud.message=e.status===409?'发现同步冲突':'同步未完成';
 }finally{
  cloud.inflight=false;
  if(!cloud.blocked&&cloud.pending)flushCloud();
  render();
 }
}
async function connectSession(){
 cloud.loading=true;cloud.error='';cloud.message='正在连接…';
 try{
  const user=await api('me');
  const remote=await api('ledger');
  cloud.user=user;cloud.authExpired=false;cloud.revision=remote.revision;cloud.base=structuredClone(remote.data||{});
  // A new server book starts empty. Local data is imported only by an explicit action.
  state=remote.data?validateBackup({format:'family-ledger',version:2,data:remote.data}):upgradeState({entries:[],members:[user.username],rules:{},batches:[]});
  cloud.pending=null;cloud.blocked=false;cloud.conflict=false;preview=null;
  const outbox=localStorage.getItem(outboxKey());
  if(outbox){
   const saved=JSON.parse(outbox);
   state=validateBackup({format:'family-ledger',version:2,data:saved.data});
   cloud.pending=structuredClone(state);cloud.blocked=true;
   cloud.error='发现上次未确认同步的副本，请先下载备份，再采用服务器账本。';
  }
  member='';paymentFilter='';accountFilter='';categoryFilter='';subcategoryFilter='';scopeFilter='';
  importMember=defaultPayer();importAccount='';
  await refreshModelConfig();
  cloud.message=cloud.pending?'发现待恢复副本':'家庭共享 · '+user.username+' · '+roleName(user.role);
  clearInterval(cloud.timer);cloud.timer=setInterval(pollCloud,10000);
 }catch(e){cloud.user=null;cloud.error=e.status===401?'':e.message;cloud.message='尚未连接共享账本';try{cloud.needsSetup=(await api('setup-status')).needsSetup;}catch{}}
 finally{cloud.ready=true;cloud.loading=false;render();}
}
function roleName(role){return {owner:'所有者',editor:'可编辑',viewer:'只读'}[role]||role;}
async function pollCloud(){
 if(!cloud.user||cloud.loading||cloud.inflight||cloud.pending||cloud.blocked||$('dialog').open)return;
 cloud.loading=true;let needsRender=syncCalendarBook();
 try{
  const user=await api('me'), remote=await api('ledger?since='+cloud.revision);
  const rosterChanged=JSON.stringify(cloud.user.roster)!==JSON.stringify(user.roster);
  cloud.user=user;
  if(remote.revision!==cloud.revision){
   state=validateBackup({format:'family-ledger',version:2,data:applyChanges(cloud.base,remote.changes)});
   cloud.base=structuredClone(state);
   cloud.revision=remote.revision;preview=null;
   cloud.message='已同步 · 版本 '+cloud.revision;needsRender=true;
  }else if(rosterChanged)needsRender=true;
 }catch(e){cloud.error=e.message;cloud.message='连接中断';needsRender=true;}
 finally{cloud.loading=false;if(needsRender)render();}
}
function connectionView(){
 if(!cloud.user||cloud.authExpired)return title('家庭共享','登录后，所有设备通过服务端数据库访问同一本家庭账本。')+
 `<section class="box"><p>需从账本服务的 HTTP 或 HTTPS 网址打开。当前账号可以创建家庭，或凭一次性邀请码加入。</p>
 <form class="stack" onsubmit="authenticate(event)"><label>用户名<input name="username" required pattern="[A-Za-z0-9_.\\-]{3,40}" autocomplete="username" placeholder="3–40 位字母、数字或 ._-"></label><label>密码<input name="password" type="password" required minlength="1" maxlength="128" autocomplete="current-password"></label>
 <label>邀请码（加入已有家庭时填写）<input name="invite" autocomplete="off"></label>
 <label><input type="checkbox" name="privacyAccepted">注册前请阅读并同意<a href="/privacy.html" target="_blank" rel="noopener">隐私与数据说明</a></label><div class="actions"><button name="action" value="login" class="primary">登录</button><button name="action" value="register">注册并创建 / 加入家庭</button></div></form>
 ${cloud.pending?'<button onclick="exportBackup()">下载未同步副本</button>':''}<p class="error">${esc(cloud.error)}</p></section>`;
 return backTitle('家庭共享',cloud.user.username+' · '+roleName(cloud.user.role))+`
 <section class="box spaced"><div class="between"><div><h2>${esc(familyName())}</h2><small>家庭名称</small></div>${cloud.user.role!=='viewer'?'<button onclick="editFamilyName()">编辑名称</button>':''}</div></section>
 <section class="box stack spaced"><h2>同步状态</h2><p>${esc(cloud.message)}${cloud.error?' · '+esc(cloud.error):''}</p><small>每 10 秒检查增量更新，编辑中的表单暂停自动更新。家庭成员均可查看共享账本的全部交易，个人归属目前仅为分类。</small>
 ${cloud.pending||cloud.blocked?`<div class="notice"><p>未提交的修改仍保留在当前页面。可先下载备份，再选择处理方式。</p><div class="actions"><button onclick="exportBackup()">下载当前副本</button><button onclick="retryCloud()">重试保存</button><button onclick="acceptRemote()">采用服务器账本</button></div></div>`:''}
 <button onclick="manualRefresh()">刷新账本</button>
 ${cloud.user.role==='owner'?'<button onclick="importLocalBook()">导入此浏览器原有账本</button>':''}
 <button onclick="disconnectCloud()">退出登录</button></section>
 <section class="box spaced"><h2>付款成员</h2>${familyMembers().map(m=>`<div class="setting-row"><strong>${esc(m)}</strong></div>`).join('')}<form class="actions spaced" onsubmit="addMember(event)"><input name="memberName" required maxlength="16" aria-label="新成员昵称" placeholder="成员昵称"><button>添加</button></form><small>昵称用于账目归属；需要独立登录的家人请使用下方邀请注册。</small></section><section class="box spaced"><h2>家庭账号与权限</h2>${cloud.user.roster.map(u=>`<div class="setting-row"><span>${esc(u.username)}</span><span>${roleName(u.role)}</span>${cloud.user.role==='owner'&&u.role!=='owner'?`<button onclick="changeRole('${u.id}','${u.role==='editor'?'viewer':'editor'}')">设为${u.role==='editor'?'只读':'可编辑'}</button>`:''}</div>`).join('')}
 ${cloud.user.role==='owner'?`<form class="actions spaced" onsubmit="createInvite(event)"><select name="role"><option value="editor">可编辑成员</option><option value="viewer">只读成员</option></select><button>生成邀请链接</button></form><div id="invitation">${invitationView()}</div>`:''}</section>`;
}
async function authenticate(event){
 event.preventDefault();
 const form=event.target, action=event.submitter?.value||'login';
 const body=Object.fromEntries(new FormData(form));if(action==='register'){if(body.privacyAccepted!=='on'){cloud.error='注册前请阅读并同意隐私与数据说明。';render();return;}body.privacyAccepted=true;body.privacyVersion='2026-12-16';}
 if(action==='register'&&(!/^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9]).{8,128}$/.test(body.password||''))){cloud.error='密码至少 8 位，须包含大写字母、小写字母和数字。';render();return;}
 if(action==='register'&&loginJoin)body.joinFamily=true;
 const button=event.submitter||form.querySelector('button.primary');button.disabled=true;
 try{await api(action,'POST',body);form.reset();page='home';loginJoin=false;clearJoinLink();await connectSession();}
 catch(e){cloud.error=e.message;render();}
 finally{button.disabled=false;}
}
async function manualRefresh(){
 if(cloud.inflight||cloud.pending||cloud.blocked){toast('请先处理尚未同步的修改。');return;}
 await connectSession();
}
async function retryCloud(){
 if(cloud.inflight)return;
 if(cloud.blocked&&(cloud.conflict||cloud.error.includes('冲突')||cloud.error.includes('副本'))){toast('请先下载当前副本，再采用服务器账本。可在最新账本中补录修改。');return;}
 cloud.blocked=false;cloud.error='';flushCloud();
}
async function acceptRemote(){
 if(cloud.inflight){toast('请等待本次保存结束。');return;}
 if(!confirm('采用服务器账本会替换当前未同步修改。确认已下载需要保留的副本？'))return;
 localStorage.removeItem(outboxKey());
 await connectSession();
}
async function disconnectCloud(){
 if(shotBusy||shotLoading){toast('请等待截图处理完成后再退出。');return;}
 if(cloud.inflight||cloud.pending){toast('退出前请先保存修改，或下载副本后采用服务器账本。');return;}
 try{
  await api('logout','POST');clearInterval(cloud.timer);
  cloud.user=null;cloud.authExpired=false;cloud.blocked=false;cloud.error='';cloud.message='本机账本';
  state=upgradeState(JSON.parse(localStorage.getItem(key))||initial());
  page='home';shots=[];shotResults=null;modelConfig={};familyInvitation=null;render();
 }catch(e){toast(e.message);}
}
function importLocalBook(){
 if(cloud.inflight||cloud.pending||cloud.blocked){toast('请先处理同步状态。');return;}
 try{
  const local=JSON.parse(localStorage.getItem(key));
  if(!local){toast('此浏览器没有旧账本。');return;}
  if(!confirm('将用此浏览器原有的 '+local.entries.length+' 笔账目替换家庭共享账本。请确认已备份共享数据。'))return;
  const next=validateBackup({format:'family-ledger',version:2,data:upgradeState(local)});
  if(save(next)){render();}
 }catch(e){toast('导入失败 · '+e.message);}
}
function invitationView(){
 if(!familyInvitation||familyInvitation.householdId!==cloud.user?.householdId)return '<p>生成后把注册链接发给家人，家人用自己的手机注册即可加入。</p>';
 return `<div class="notice stack"><strong>邀请家人加入</strong><label>注册链接<textarea id="invite-link" readonly rows="3">${esc(familyInvitation.url)}</textarea></label><button type="button" class="primary" onclick="copyInviteLink()">复制注册链接</button><label>邀请码<input readonly value="${esc(familyInvitation.code)}"></label><small>24 小时内有效，仅限一位家人使用。打开链接 → 设置新用户名和密码 → 点击“注册并加入家庭”。已在其他账号登录时，请使用家人的手机打开链接。</small><p id="invite-copy-status" role="status"></p></div>`;
}
async function copyInviteLink(){
 if(!familyInvitation)return;
 try{await navigator.clipboard.writeText(familyInvitation.url);$('invite-copy-status').textContent='注册链接已复制，粘贴到微信发给家人即可。';}
 catch{$('invite-link').focus();$('invite-link').select();$('invite-copy-status').textContent='请长按上方链接复制，再发给家人。';}
}
async function createInvite(event){
 event.preventDefault();const button=event.target.querySelector('button');button.disabled=true;
 try{
  const result=await api('invites','POST',{role:new FormData(event.target).get('role')});
  const url=new URL('mobile.html',location.href);url.hash='join='+result.code;
  familyInvitation={code:result.code,url:url.href,householdId:cloud.user.householdId};
  $('invitation').innerHTML=invitationView();
 }catch(e){toast(e.message);}
 finally{button.disabled=false;}
}
async function changeRole(userId,role){
 try{await api('members/role','POST',{userId,role});cloud.user=await api('me');render();}
 catch(e){toast(e.message);}
}
window.addEventListener('beforeunload',event=>{if(cloud.pending||cloud.inflight){event.preventDefault();event.returnValue='';}});

function diffState(before,after){
 const operations=[];
 const collections=['entries','accounts','batches','recurring'];
 for(const collection of collections){
  const old=new Map((before[collection]||[]).map(row=>[row.id,row]));
  const next=new Map((after[collection]||[]).map(row=>[row.id,row]));
  for(const id of new Set([...old.keys(),...next.keys()])){
   const previous=old.get(id)||null, value=next.get(id)||null;
   if(JSON.stringify(previous)!==JSON.stringify(value))operations.push({collection,id,before:previous,after:value});
  }
 }
 for(const id of new Set([...Object.keys(before),...Object.keys(after)])){
  if(collections.includes(id))continue;
  const previous=before[id]??null,value=after[id]??null;
  if(JSON.stringify(previous)!==JSON.stringify(value))operations.push({collection:'settings',id,before:previous,after:value});
 }
 return operations;
}
function applyChanges(base,operations){
 const result=structuredClone(base);
 for(const op of operations){
  if(op.collection==='settings'){
   if(op.after===null)delete result[op.id];else Object.defineProperty(result,op.id,{value:structuredClone(op.after),enumerable:true,writable:true,configurable:true});
  }else{
   result[op.collection]=(result[op.collection]||[]).filter(row=>row.id!==op.id);
   if(op.after!==null)result[op.collection].push(structuredClone(op.after));
  }
 }
 return result;
}
function rebaseState(before,after,remote){
 const ops=diffState(before,after);
 for(const op of ops){
  const actual=op.collection==='settings'?remote[op.id]??null:(remote[op.collection]||[]).find(row=>row.id===op.id)||null;
  if(!sameValue(actual,op.before)&&!sameValue(actual,op.after))throw Error('连续编辑遇到冲突，请先下载副本后核对');
 }
 return applyChanges(remote,ops);
}

function sameValue(a,b){
 const normalize=value=>Array.isArray(value)?value.map(normalize):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,normalize(value[key])])):value;
 return JSON.stringify(normalize(a))===JSON.stringify(normalize(b));
}
