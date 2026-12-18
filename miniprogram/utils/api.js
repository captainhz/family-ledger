const config=require('../config');
let base='',cookie='',csrf='',sessionEpoch=0,expiredHandler=null;
function validateBase(value){
 const v=String(value||'').trim().replace(/\/+$/,'');
 if(!/^https?:\/\/[^/?#@\s]+(?::\d+)?$/.test(v))throw Error('请填写服务根地址，例如 https://ledger.example.com，不带路径');
 if(v.startsWith('http://')&&!/^http:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(v))throw Error('正式服务必须使用 HTTPS，HTTP 仅限本地联调');
 return v;
}
function configure(value){base=validateBase(value);clear();}
function clear(){sessionEpoch++;cookie='';csrf='';}
function onSessionExpired(handler){expiredHandler=handler;}
function setCSRF(value){csrf=value||'';}
function networkError(failure={}){
 const detail=String(failure.errMsg||'').toLowerCase();
 let reason='connection_failed',message='连接账本服务失败，请切换 Wi-Fi／移动网络后重试；若仍失败，请检查小程序 request 合法域名。';
 if(/url not in domain list|domain.*not.*(?:allow|list)|不在.*合法域名|合法域名.*校验/.test(detail)){
  reason='domain_not_allowed';message='微信未允许连接账本域名。请在小程序后台的 request 合法域名中添加 '+(base||config.baseUrl)+'，保存后重新打开小程序。';
 }else if(/ssl|tls|certificate|hand.?shake|-120[02]/.test(detail)){
  reason='tls_failed';message='微信与账本服务的 HTTPS 验证失败，请确认手机日期正确，并请管理员检查完整证书链。';
 }else if(/timeout|timed out|超时/.test(detail)){
  reason='timeout';message='账本服务连接超时，请切换网络后重试。';
 }else if(/name.*not.*resolved|dns|resolve.*host|nodename/.test(detail)){
  reason='dns_failed';message='手机无法解析账本域名，请切换网络后重试。';
 }else if(/disconnected|network is unavailable|not connected|无网络/.test(detail)){
  reason='offline';message='当前网络不可用，请检查微信的无线数据权限或切换网络。';
 }else if(/interrupted|cancel|background/.test(detail)){
  reason='interrupted';message='请求被中断，请回到小程序前台后重试。';
 }
 // Report numeric platform codes only; never echo request bodies, cookies or keys.
 const code=typeof failure.errno==='number'?failure.errno:typeof failure.errCode==='number'?failure.errCode:undefined;
 const error=Error(message+(code===undefined?'':'（网络错误码 '+code+'）'));
 error.networkReason=reason;if(code!==undefined)error.networkCode=code;return error;
}
function request(path,method='GET',data,options={}){
 if(!base)return Promise.reject(Error('请先配置账本服务地址'));
 const requestEpoch=sessionEpoch;
 const query=Number.isInteger(options.since)?'?since='+options.since:'';
 const timeout=options.timeout||(method==='GET'?15000:['login','register','wechat/login'].includes(path)?12000:120000);
 return new Promise((resolve,reject)=>wx.request({url:base+'/api/'+path+query,method,data,timeout,
  header:{'Content-Type':'application/json','X-Ledger-Transport':'compact-v1','Origin':base,...(cookie?{'Cookie':cookie}:{}),...(csrf?{'X-CSRF-Token':csrf}:{})},
  success(res){
   const incoming=res.cookies||[];const header=res.header||{};
   const candidates=incoming.concat(header['Set-Cookie']||header['set-cookie']||[]);
   const session=candidates.map(String).find(c=>/^ledger_session=/.test(c));
   if(session&&requestEpoch===sessionEpoch)cookie=session.split(';')[0];
   if(res.statusCode>=200&&res.statusCode<300&&res.data&&typeof res.data==='object')resolve(res.data);
   else {const e=Error(res.data?.error||'服务返回异常（'+res.statusCode+'）');e.status=res.statusCode;e.code=res.data?.code||'';if(e.code==='session_expired'&&requestEpoch===sessionEpoch&&expiredHandler&&!(method==='GET'&&['me','ledger'].includes(path)))expiredHandler();reject(e);}
  },fail(failure){reject(networkError(failure));}
 }));
}
module.exports={configure,validateBase,request,clear,setCSRF,onSessionExpired,networkError,defaultBase:config.baseUrl};
