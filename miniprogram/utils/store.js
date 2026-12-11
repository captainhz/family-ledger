const api=require('./api'),c=require('./core');
let data=c.empty(),base={},user=null,revision=0,busy=false,pending=null,timer=null,baseUrl='',skipAutoLogin=false,authFlight=null;
function init(){baseUrl=api.defaultBase||wx.getStorageSync('family-ledger-service-url')||'';if(baseUrl){try{api.configure(baseUrl);}catch{baseUrl='';}}}
function snapshot(){return {data,user,revision,busy,pending,baseUrl};}
function requireLogin(){if(!user){wx.reLaunch({url:'/pages/launch/launch'});return false;}return true;}
async function refresh(knownUser=null,redirectOnExpiry=true){if(!user||busy||pending)return;busy=true;try{const me=knownUser||await api.request('me');api.setCSRF(me.csrf);const remote=await api.request('ledger');user=me;revision=remote.revision;base=c.clone(remote.data||{});data=remote.data||c.empty(user.username);}catch(e){if(e.status===401){api.clear();user=null;data=c.empty();if(redirectOnExpiry)wx.reLaunch({url:'/pages/launch/launch'});}throw e;}finally{busy=false;}}
async function login(url,username,password,invite,register=false){
 if(busy||pending)throw Error('请先处理当前同步状态');api.configure(url);baseUrl=api.validateBase(url);skipAutoLogin=false;api.clear();
 await api.request(register?'register':'login','POST',{username,password,...(invite?{invite,joinFamily:true}:{})});
 user=await api.request('me');api.setCSRF(user.csrf);try{await refresh(user,false);}catch(e){user=null;api.clear();throw e;}
 wx.setStorageSync('family-ledger-service-url',baseUrl);
}
function canEdit(){if(!user)throw Error('请先登录');if(user.role==='viewer')throw Error('当前为只读成员');if(busy)throw Error('正在同步，请稍候');if(pending)throw Error('有未确认同步的修改，请到数据页面重试或导出副本');}
async function save(next){canEdit();next=c.clone(next);next.members=c.members(next,user);const operations=c.diff(base,next);if(!operations.length)return;busy=true;pending={requestId:c.id(),operations,data:next};try{const result=await api.request('ledger','PATCH',{requestId:pending.requestId,operations:pending.operations});data=result.data;base=c.clone(data);revision=result.revision;pending=null;}finally{busy=false;}}
async function retry(){if(!pending||busy)return;busy=true;try{const result=await api.request('ledger','PATCH',{requestId:pending.requestId,operations:pending.operations});data=result.data;base=c.clone(data);revision=result.revision;pending=null;}finally{busy=false;}}
async function discardPending(){if(busy)throw Error('同步进行中');pending=null;await refresh();}
async function logout(){if(pending||busy)throw Error('请先处理未同步修改');await api.request('logout','POST',{});skipAutoLogin=true;api.clear();user=null;data=c.empty();base={};wx.reLaunch({url:'/pages/login/login'});}
function startPolling(){stopPolling();timer=setInterval(async()=>{if(typeof getCurrentPages!=='function')return;const route=getCurrentPages().slice(-1)[0]?.route;if(!['pages/book/book','pages/profile/profile','pages/stats/stats','pages/review/review'].includes(route))return;try{await refresh();const page=getCurrentPages().slice(-1)[0];if(page?.render&&!page.data.busy)page.render();}catch{}},10000);}
function stopPolling(){if(timer)clearInterval(timer);timer=null;}
async function model(){return api.request('vision/config');}
async function recognize(images){canEdit();if(images.length<1||images.length>15)throw Error('每次导入 1–15 张截图');return api.request('vision/extract','POST',{images});}
function wechatCode(){return new Promise((resolve,reject)=>wx.login({timeout:10000,success:r=>r.code?resolve(r.code):reject(Error('未获取微信登录凭证，请重试')),fail:()=>reject(Error('微信登录失败，请重试或使用账号登录'))}));}
async function wechatStatus(){return api.request('wechat/status');}
async function wechatLogin(){
 if(busy||pending)throw Error('请先处理当前同步状态');
 const code=await wechatCode();
 api.clear();const result=await api.request('wechat/login','POST',{code});
 if(result.needsBinding)return false;
 user=await api.request('me');api.setCSRF(user.csrf);
 try{await refresh(user,false);}catch(e){user=null;api.clear();throw e;}
 skipAutoLogin=false;return true;
}
async function bindWeChat(password){
 if(!user)throw Error('请先登录账本账号');
 await api.request('wechat/bind','POST',{code:await wechatCode(),password});await refresh();
}
async function unbindWeChat(password){
 if(pending||busy)throw Error('请先处理未同步修改');
 await api.request('wechat/unbind','POST',{password});
 api.clear();user=null;data=c.empty();base={};skipAutoLogin=true;
 wx.reLaunch({url:'/pages/login/login'});
}
function resumeSession(){
 if(user)return Promise.resolve(true);
 if(skipAutoLogin)return Promise.resolve(false);
 if(authFlight)return authFlight;
 authFlight=wechatLogin().finally(()=>{authFlight=null;});
 return authFlight;
}
function canAutoLogin(){return !skipAutoLogin;}
module.exports={init,snapshot,requireLogin,refresh,login,save,retry,discardPending,logout,startPolling,stopPolling,canEdit,model,recognize,wechatStatus,wechatLogin,resumeSession,bindWeChat,unbindWeChat,canAutoLogin,request:api.request};
