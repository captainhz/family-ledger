const api=require('./api'),c=require('./core');
let data=c.empty(),base={},user=null,revision=0,demo=false,busy=false,pending=null,timer=null,baseUrl='',skipAutoLogin=false,authFlight=null,refreshFlight=null,stateEpoch=0,loaded=false,pollEpoch=0,draft=null,viewVersion=0;
const draftArchive=new Map();
let startupMessage='正在验证微信身份…';
function invalidateReads(){stateEpoch++;refreshFlight=null;}
function init(){baseUrl=api.defaultBase||wx.getStorageSync('family-ledger-service-url')||'';if(baseUrl){try{api.configure(baseUrl);}catch{baseUrl='';}}}
function owner(){return {username:user?.username,userId:user?.userId||'',householdId:user?.householdId||''};}
function sameOwner(a,b){return !!a&&!!b&&a.username===b.username&&(a.userId||'')===(b.userId||'')&&(a.householdId||'')===(b.householdId||'');}
function selectDraft(){if(draft)draftArchive.set(JSON.stringify(draft.owner),draft);draft=draftArchive.get(JSON.stringify(owner()))||null;}
function clearDraft(){if(draft)draftArchive.delete(JSON.stringify(draft.owner));draft=null;}
function snapshot(){return {data,user,revision,demo,busy,pending,baseUrl,refreshing:!!refreshFlight,viewVersion,draft:user&&draft&&sameOwner(owner(),draft.owner)?draft:null};}
function requireLogin(allowNoFamily=false){if(user?.needsFamily&&!allowNoFamily){wx.reLaunch({url:'/pages/login/login?manual=1'});return false;}if(!user){wx.reLaunch({url:'/pages/launch/launch'});return false;}return true;}
function enterDemo(){
 invalidateReads();loaded=false;api.clear();demo=true;skipAutoLogin=true;user={username:'演示成员',role:'owner',roster:[{username:'演示成员',role:'owner'},{username:'家人',role:'editor'}]};
 data=c.empty(user.username);data.members.push('家人');
 const month=c.today().slice(0,7),prev=c.shifted(month,-1),prior=String(Number(month.slice(0,4))-1)+month.slice(4);
 data.entries=[['demo_salary','工资',1500000,'工资','income',month+'-01'],['demo_food','社区生鲜',8600,'餐饮','expense',c.today()],['demo_toy','宝宝小熊',5900,'养娃','expense',c.today()],['demo_prev','上月生鲜',11000,'餐饮','expense',prev+'-01'],['demo_prior','去年生鲜',9000,'餐饮','expense',prior+'-01']].map(([id,name,cents,category,type,date])=>({id,name,cents,category,type,date,status:'posted',subcategory:category==='养娃'?'玩具':'',member:user.username,scope:'家庭',source:'微信支付',paymentChannel:'微信',currency:'CNY'}));
 base=c.clone(data);revision=0;pending=null;busy=false;
}
function exitDemo(){if(!demo)return;invalidateReads();loaded=false;api.clear();demo=false;user=null;data=c.empty();base={};pending=null;busy=false;}
// Reads never hold the write lock. Invalidated responses cannot overwrite a newer save/session.
function refresh(knownUser=null,redirectOnExpiry=true){
 if(!user||user.needsFamily||demo||busy||pending||draft?.status==='editing'&&sameOwner(owner(),draft.owner))return Promise.resolve(false);
 if(refreshFlight)return refreshFlight.promise;
 const epoch=stateEpoch,identity=user,job={};
 const current=()=>epoch===stateEpoch&&user===identity&&!busy&&!pending;
 refreshFlight=job;
 job.promise=(async()=>{
  try{
   const me=knownUser||await api.request('me');if(!current())return false;
   let remote;try{remote=await api.request('ledger','GET',undefined,loaded?{since:revision}:{});}catch(e){if(loaded&&e.status===400)remote=await api.request('ledger');else throw e;}if(!current())return false;
   if(!Number.isInteger(remote.revision)||remote.revision<0)throw Error('账本响应不完整，请重试');
   if(Array.isArray(remote.changes)){const next=c.clone(base);for(const op of remote.changes){if(op.collection==='settings'){if(op.after===null)delete next[op.id];else next[op.id]=op.after;}else{const rows=next[op.collection]||(next[op.collection]=[]),index=rows.findIndex(x=>x.id===op.id);if(index>=0)rows.splice(index,1);if(op.after!==null)rows.push(op.after);}}remote.data=next;}
   const changed=!loaded||remote.revision!==revision||JSON.stringify(me)!==JSON.stringify(user);
   api.setCSRF(me.csrf);user=me;
   if(!loaded||remote.revision!==revision){revision=remote.revision;data=remote.data||c.empty(me.username);if(!remote.data&&me.familyName)data.preferences.familyName=me.familyName;base=c.clone(remote.data||{});}
   loaded=true;if(changed)viewVersion++;return changed;
  }catch(e){
   if(!current())return false;
   if(e.status===401){invalidateReads();api.clear();user=null;data=c.empty();base={};loaded=false;if(redirectOnExpiry)wx.reLaunch({url:'/pages/launch/launch'});}
   throw e;
  }finally{if(refreshFlight===job)refreshFlight=null;}
 })();return job.promise;
}
async function login(url,username,password,invite,register=false,privacyAccepted=false){
 if(busy||pending)throw Error('请先处理当前同步状态');invalidateReads();loaded=false;api.configure(url);baseUrl=api.validateBase(url);skipAutoLogin=false;api.clear();demo=false;
 const result=await api.request(register?'register':'login','POST',{username,password,bootstrap:true,...(register?{privacyAccepted:privacyAccepted===true,privacyVersion:require('./privacy').version}:{}),...(invite?{invite,joinFamily:true}:{})});
 await adoptLogin(result);
 wx.setStorageSync('family-ledger-service-url',baseUrl);
}
function canEdit(){if(user?.needsFamily)throw Error('请先加入家庭');if(!user)throw Error('请先登录');if(user.role==='viewer')throw Error('当前为只读成员');if(busy)throw Error('正在保存上一项修改，请稍候');if(pending)throw Error('有未确认同步的修改，请到数据页面重试或导出副本');}
function expireSession(){invalidateReads();api.clear();user=null;data=c.empty();base={};loaded=false;viewVersion++;wx.reLaunch({url:'/pages/login/login?manual=1'});}
function handleWriteFailure(e){
 // Only statuses guaranteed by our API to be rejected are safe to mark unsent.
 if(pending&&[400,401,403,409,413,429].includes(e.status)){
  draft={...pending,status:e.status===409?'conflict':e.status===401?'auth':'rejected',error:e.message};pending=null;
  if(e.status===401)expireSession();
 }
}
async function writePending(){
 busy=true;invalidateReads();
 const attempt=pending;
 try{
  const result=await api.request('ledger','PATCH',{requestId:attempt.requestId,operations:attempt.operations});
  if(!result.data||!Number.isInteger(result.revision)||result.revision<revision)throw Error('保存响应不完整，请用原编号重试确认');
  data=result.data;base=c.clone(data);revision=result.revision;loaded=true;viewVersion++;pending=null;
  if(draft&&sameOwner(draft.owner,attempt.owner)&&attempt.resolvesDraft)clearDraft();
 }catch(e){handleWriteFailure(e);throw e;}finally{busy=false;}
}
async function save(next){
 canEdit();next=c.clone(next);next.members=c.members(next,user);
 const operations=c.diff(base,next);if(!operations.length){if(draft?.status==='editing'&&sameOwner(owner(),draft.owner)){clearDraft();data=next;viewVersion++;}return;}
 if(demo){data=next;base=c.clone(next);revision++;viewVersion++;return;}
 if(draft&&sameOwner(owner(),draft.owner)&&!draft.operations.every(old=>operations.some(op=>op.collection===old.collection&&op.id===old.id)))throw Error('请先到数据页面处理未保存草稿，避免覆盖未处理修改');
 pending={requestId:c.id(),operations,data:next,owner:owner(),resolvesDraft:!!draft&&sameOwner(owner(),draft.owner)&&draft.operations.every(old=>operations.some(op=>op.collection===old.collection&&op.id===old.id))};
 await writePending();
}
async function retry(){if(!pending||busy)return;await writePending();}
async function restoreDraft(){
 canEdit();if(!draft||!sameOwner(owner(),draft.owner))throw Error('没有当前账号的未保存修改');
 const expected=draft;await refresh();canEdit();if(draft!==expected||!sameOwner(owner(),draft.owner))throw Error('账号已变化，请重新核对草稿');
 const next=c.clone(base),operations=draft.operations;
 for(const op of operations){
  if(op.collection==='settings'){
   if(JSON.stringify(next[op.id]??null)!==JSON.stringify(op.before??null)&&JSON.stringify(next[op.id]??null)!==JSON.stringify(op.after??null))throw Error('共享设置已变化，请导出副本后核对，不会覆盖其他成员修改');
   if(op.after===null)delete next[op.id];else next[op.id]=c.clone(op.after);
  }else{
   const rows=next[op.collection]||(next[op.collection]=[]),i=rows.findIndex(x=>x.id===op.id),actual=i<0?null:rows[i];
   if(JSON.stringify(actual)!==JSON.stringify(op.before)&&JSON.stringify(actual)!==JSON.stringify(op.after))throw Error('同一账目已变化，请导出副本后核对，不会覆盖其他成员修改');
   if(i>=0)rows.splice(i,1);if(op.after)rows.push(c.clone(op.after));
  }
 }
 data=next;draft.status='editing';viewVersion++;
 const entry=operations.find(op=>op.collection==='entries'&&op.after);return entry?.id||'';
}
async function discardDraft(){if(busy||pending)throw Error('请先确认正在保存的修改');clearDraft();data=c.clone(base);viewVersion++;await refresh();}

async function discardPending(){if(busy)throw Error('同步进行中');invalidateReads();pending=null;await refresh();}
async function logout(forceLocal=false){if(pending||busy)throw Error('请先处理未同步修改');invalidateReads();if(!demo&&!forceLocal){try{await api.request('logout','POST',{});}catch(e){if(e.status!==401){e.allowLocalLogout=true;throw e;}}}loaded=false;viewVersion++;skipAutoLogin=true;api.clear();demo=false;user=null;data=c.empty();base={};wx.reLaunch({url:'/pages/login/login'});}
function startPolling(){stopPolling();const generation=pollEpoch;timer=setInterval(async()=>{
 if(typeof getCurrentPages!=='function')return;
 const page=getCurrentPages().slice(-1)[0];
 if(!page||page.data.busy||page.data.interacting||!['pages/book/book','pages/profile/profile','pages/stats/stats','pages/review/review','pages/manage/manage'].includes(page.route))return;
 try{const changed=await refresh();if(changed)page._ledgerNeedsRender=true;if(generation===pollEpoch&&user&&getCurrentPages().slice(-1)[0]===page&&page.render&&!page.data.busy&&!page.data.interacting&&(page._ledgerNeedsRender||page._ledgerViewVersion!==viewVersion)){page.render();page._ledgerNeedsRender=false;page._ledgerViewVersion=viewVersion;}}catch{}
 },10000);}
function stopPolling(){pollEpoch++;if(timer)clearInterval(timer);timer=null;}
async function model(){if(demo)return {endpoint:'https://api.kimi.com/coding/v1/chat/completions',model:'k3.1-pro',hasKey:false,canConfigure:true};return api.request('vision/config');}
async function recognize(images){canEdit();if(images.length<1||images.length>15)throw Error('每次导入 1–15 张截图');if(demo)return {transactions:images.map((_,i)=>({imageIndex:i,name:'演示账单 '+(i+1),date:c.today(),dateDefaulted:true,cents:1000+i*100,category:'餐饮',subcategory:'买菜',type:'expense',documentType:'payment',currency:'CNY',confidence:.7,source:'微信支付'})),unreadableImages:[]};return api.request('vision/extract','POST',{images});}
function wechatCode(){return new Promise((resolve,reject)=>wx.login({timeout:10000,success:r=>r.code?resolve(r.code):reject(Error('未获取微信登录凭证，请重试')),fail:()=>reject(Error('微信登录失败，请重试或使用账号登录'))}));}
async function wechatStatus(){return api.request('wechat/status');}
async function adoptLogin(result){
 user=result.user||await api.request('me');selectDraft();api.setCSRF(user.csrf);
 try{
  if(result.ledger){const remote=result.ledger;if(!Number.isInteger(remote.revision))throw Error('账本响应不完整，请重新打开');revision=remote.revision;data=remote.data||c.empty(user.username);if(!remote.data&&user.familyName)data.preferences.familyName=user.familyName;base=c.clone(remote.data||{});loaded=true;viewVersion++;}
  else await refresh(user,false);
 }catch(e){user=null;api.clear();throw e;}
}
async function wechatLogin(invitation={}){
 if(demo)throw Error('演示模式无需登录，请先进入真实账本');
 if(busy||pending)throw Error('请先处理当前同步状态');
 startupMessage='正在验证微信身份…';const code=await wechatCode();
 startupMessage='正在读取家庭账本…';
 invalidateReads();loaded=false;api.clear();const result=await api.request('wechat/login','POST',{code,bootstrap:true,...invitation});
 if(result.needsBinding)return false;
 await adoptLogin(result);
 startupMessage='正在打开账本…';skipAutoLogin=false;return true;
}
async function bindWeChat(password){
 if(demo)throw Error('演示模式下不能绑定微信，请先登录真实账本');
 if(!user)throw Error('请先登录账本账号');
 await api.request('wechat/bind','POST',{code:await wechatCode(),password});await refresh();
}
async function unbindWeChat(password){
 if(demo)throw Error('演示模式下无需解绑，请先登录真实账本');
 if(pending||busy)throw Error('请先处理未同步修改');
 await api.request('wechat/unbind','POST',{password});
 invalidateReads();loaded=false;api.clear();user=null;data=c.empty();base={};skipAutoLogin=true;
 wx.reLaunch({url:'/pages/login/login'});
}
function resumeSession(){
 if(user)return Promise.resolve(true);
 if(demo)return Promise.resolve(true);
 if(skipAutoLogin)return Promise.resolve(false);
 if(authFlight)return authFlight;
 authFlight=wechatLogin().finally(()=>{authFlight=null;});
 return authFlight;
}

function sessionExpired(){
 if(pending){draft={...pending,status:'auth',error:'登录已过期，请重新登录后处理未保存修改'};pending=null;}
 expireSession();
}
api.onSessionExpired?.(sessionExpired);
async function accountAction(path,body){
 if(demo)throw Error('请在真实账号中使用账户管理');
 if(!user)throw Error('请先登录');
 if(pending||busy||snapshot().draft)throw Error('请先到数据与备份处理未保存修改');
 if(user.passwordless||(user.wechatBound&&['members/remove','members/transfer','family/leave'].includes(path)))body={...body,code:await wechatCode()};
 await api.request(path,'POST',body);
 if(['account/password','account/close','family/leave'].includes(path)){skipAutoLogin=true;expireSession();}
 else {loaded=false;await refresh();}
}
async function recoverPassword(newPassword){
 if(pending||busy)throw Error('请先处理未保存修改');
 await api.request('account/recover-wechat','POST',{code:await wechatCode(),newPassword});
 skipAutoLogin=true;api.clear();user=null;data=c.empty();base={};loaded=false;
}
async function chooseFamily(path,body){
 if(!user?.needsFamily)throw Error('当前账号已有家庭');
 await api.request('family/'+path,'POST',body);
 user=await api.request('me');api.setCSRF(user.csrf);selectDraft();loaded=false;await refresh(user,false);
}

function canAutoLogin(){return !skipAutoLogin;}
module.exports={init,snapshot,requireLogin,enterDemo,exitDemo,refresh,login,save,retry,discardPending,logout,startPolling,stopPolling,canEdit,model,recognize,wechatStatus,wechatLogin,resumeSession,bindWeChat,unbindWeChat,canAutoLogin,restoreDraft,discardDraft,accountAction,recoverPassword,chooseFamily,startupStatus:()=>startupMessage,evidence:value=>require('./evidence').get(value),request:api.request};
