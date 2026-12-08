const config=require('../config');
let base='',cookie='',csrf='';
function validateBase(value){
 const v=String(value||'').trim().replace(/\/+$/,'');
 if(!/^https?:\/\/[^/?#@\s]+(?::\d+)?$/.test(v))throw Error('请填写服务根地址，例如 https://ledger.example.com，不带路径');
 if(v.startsWith('http://')&&!/^http:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(v))throw Error('正式服务必须使用 HTTPS，HTTP 仅限本地联调');
 return v;
}
function configure(value){base=validateBase(value);cookie='';csrf='';}
function clear(){cookie='';csrf='';}
function setCSRF(value){csrf=value||'';}
function request(path,method='GET',data){
 if(!base)return Promise.reject(Error('请先配置账本服务地址'));
 return new Promise((resolve,reject)=>wx.request({url:base+'/api/'+path,method,data,timeout:120000,
  header:{'Content-Type':'application/json','Origin':base,...(cookie?{'Cookie':cookie}:{}),...(csrf?{'X-CSRF-Token':csrf}:{})},
  success(res){
   const incoming=res.cookies||[];const header=res.header||{};
   const candidates=incoming.concat(header['Set-Cookie']||header['set-cookie']||[]);
   const session=candidates.map(String).find(c=>/^ledger_session=/.test(c));
   if(session)cookie=session.split(';')[0];
   if(res.statusCode>=200&&res.statusCode<300&&res.data&&typeof res.data==='object')resolve(res.data);
   else {const e=Error(res.data?.error||'服务返回异常（'+res.statusCode+'）');e.status=res.statusCode;reject(e);}
  },fail(){reject(Error('连接失败，请检查服务地址、HTTPS 和小程序合法域名配置'));}
 }));
}
module.exports={configure,validateBase,request,clear,setCSRF,defaultBase:config.baseUrl};
