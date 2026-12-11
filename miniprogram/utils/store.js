const api=require('./api'),c=require('./core');
let data=c.empty(),base={},user=null,revision=0,demo=false,busy=false,pending=null,timer=null,baseUrl='',skipAutoLogin=false,authFlight=null;
function init(){baseUrl=api.defaultBase||wx.getStorageSync('family-ledger-service-url')||'';if(baseUrl){try{api.configure(baseUrl);}catch{baseUrl='';}}}
function snapshot(){return {data,user,revision,demo,busy,pending,baseUrl};}
function requireLogin(){if(!user){wx.reLaunch({url:'/pages/launch/launch'});return false;}return true;}
function enterDemo(){
 api.clear();demo=true;skipAutoLogin=true;user={username:'演示成员',role:'owner',roster:[{username:'演示成员',role:'owner'},{username:'家人',role:'editor'}]};
 data=c.empty(user.username);data.members.push('家人');
 const month=c.today().slice(0,7),prev=c.shifted(month,-1),prior=String(Number(month.slice(0,4))-1)+month.slice(4);
 data.entries=[['demo_salary','工资',1500000,'工资','income',month+'-01'],['demo_food','社区生鲜',8600,'餐饮','expense',c.today()],['demo_toy','宝宝小熊',5900,'养娃','expense',c.today()],['demo_prev','上月生鲜',11000,'餐饮','expense',prev+'-01'],['demo_prior','去年生鲜',9000,'餐饮','expense',prior+'-01']].map(([id,name,cents,category,type,date])=>({id,name,cents,category,type,date,status:'posted',subcategory:category==='养娃'?'玩具':'',member:user.username,scope:'家庭',source:'微信支付',paymentChannel:'微信',currency:'CNY'}));
 base=c.clone(data);revision=0;pending=null;busy=false;
}
function exitDemo(){if(!demo)return;api.clear();demo=false;user=null;data=c.empty();base={};pending=null;busy=false;}
async function refresh(knownUser=null,redirectOnExpiry=true){if(!user||demo||busy||pending)return;busy=true;try{const me=knownUser||await api.request('me');api.setCSRF(me.csrf);const remote=await api.request('ledger');user=me;revision=remote.revision;base=c.clone(remote.data||{});data=remote.data||c.empty(user.username);}catch(e){if(e.status===401){api.clear();user=null;data=c.empty();if(redirectOnExpiry)wx.reLaunch({url:'/pages/launch/launch'});}throw e;}finally{busy=false;}}
async function login(url,username,password,invite,register=false){
 if(busy||pending)throw Error('请先处理当前同步状态');api.configure(url);baseUrl=api.validateBase(url);skipAutoLogin=false;api.clear();demo=false;
 await api.request(register?'register':'login','POST',{username,password,...(invite?{invite,joinFamily:true}:{})});
 user=await api.request('me');api.setCSRF(user.csrf);try{await refresh(user,false);}catch(e){user=null;api.clear();throw e;}
 wx.setStorageSync('family-ledger-service-url',baseUrl);
}
function canEdit(){if(!user)throw Error('请先登录');if(user.role==='viewer')throw Error('当前为只读成员');if(busy)throw Error('正在同步，请稍候');if(pending)throw Error('有未确认同步的修改，请到数据页面重试或导出副本');}
async function save(next){canEdit();next=c.clone(next);next.members=c.members(next,user);const operations=c.diff(base,next);if(!operations.length)return;busy=true;if(demo){data=next;base=c.clone(next);revision++;busy=false;return;}pending={requestId:c.id(),operations,data:next};try{const result=await api.request('ledger','PATCH',{requestId:pending.requestId,operations:pending.operations});data=result.data;base=c.clone(data);revision=result.revision;pending=null;}finally{busy=false;}}
async function retry(){if(!pending||busy)return;busy=true;try{const result=await api.request('ledger','PATCH',{requestId:pending.requestId,operations:pending.operations});data=result.data;base=c.clone(data);revision=result.revision;pending=null;}finally{busy=false;}}
async function discardPending(){if(busy)throw Error('同步进行中');pending=null;await refresh();}
async function logout(){if(pending||busy)throw Error('请先处理未同步修改');if(!demo)await api.request('logout','POST',{});skipAutoLogin=true;api.clear();demo=false;user=null;data=c.empty();base={};wx.reLaunch({url:'/pages/login/login'});}
function startPolling(){stopPolling();timer=setInterval(async()=>{if(typeof getCurrentPages!=='function')return;const route=getCurrentPages().slice(-1)[0]?.route;if(!['pages/book/book','pages/profile/profile','pages/stats/stats','pages/review/review'].includes(route))return;try{await refresh();const page=getCurrentPages().slice(-1)[0];if(page?.render&&!page.data.busy)page.render();}catch{}},10000);}
function stopPolling(){if(timer)clearInterval(timer);timer=null;}
async function model(){if(demo)return {endpoint:'https://api.kimi.com/coding/v1/chat/completions',model:'k3.1-pro',hasKey:false,canConfigure:true};return api.request('vision/config');}
async function recognize(images){canEdit();if(images.length<1||images.length>15)throw Error('每次导入 1–15 张截图');if(demo)return {transactions:images.map((_,i)=>({imageIndex:i,name:'演示账单 '+(i+1),date:c.today(),dateDefaulted:true,cents:1000+i*100,category:'餐饮',subcategory:'买菜',type:'expense',documentType:'payment',currency:'CNY',confidence:.7,source:'微信支付'})),unreadableImages:[]};return api.request('vision/extract','POST',{images});}
function wechatCode(){return new Promise((resolve,reject)=>wx.login({timeout:10000,success:r=>r.code?resolve(r.code):reject(Error('未获取微信登录凭证，请重试')),fail:()=>reject(Error('微信登录失败，请重试或使用账号登录'))}));}
async function wechatStatus(){return api.request('wechat/status');}
async function wechatLogin(){
 if(demo)throw Error('演示模式无需登录，请先进入真实账本');
 if(busy||pending)throw Error('请先处理当前同步状态');
 const code=await wechatCode();
 api.clear();const result=await api.request('wechat/login','POST',{code});
 if(result.needsBinding)return false;
 user=await api.request('me');api.setCSRF(user.csrf);
 try{await refresh(user,false);}catch(e){user=null;api.clear();throw e;}
 skipAutoLogin=false;return true;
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
 api.clear();user=null;data=c.empty();base={};skipAutoLogin=true;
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
function canAutoLogin(){return !skipAutoLogin;}
module.exports={init,snapshot,requireLogin,enterDemo,exitDemo,refresh,login,save,retry,discardPending,logout,startPolling,stopPolling,canEdit,model,recognize,wechatStatus,wechatLogin,resumeSession,bindWeChat,unbindWeChat,canAutoLogin,request:api.request};
