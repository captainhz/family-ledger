const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function load(file,extras){const box={exports:{}};vm.runInNewContext(fs.readFileSync(file,'utf8'),{module:box,...extras});return box.exports;}
const jobs=[];let expired=0;
const api=load('miniprogram/utils/api.js',{require:()=>({baseUrl:'https://example.com'}),wx:{request:o=>jobs.push(o)}});
api.configure('https://example.com');api.onSessionExpired(()=>expired++);
(async()=>{
 let task=api.request('members/role','POST',{});jobs.shift().success({statusCode:401,data:{error:'wrong password'}});await assert.rejects(task);assert.equal(expired,0);
 task=api.request('vision/config');jobs.shift().success({statusCode:401,data:{error:'expired',code:'session_expired'}});await assert.rejects(task);assert.equal(expired,1);
 task=api.request('vision/config');const stale=jobs.shift();api.clear();stale.success({statusCode:401,data:{code:'session_expired'},cookies:['ledger_session=stale; Path=/']});await assert.rejects(task);assert.equal(expired,1);
 task=api.request('health');const next=jobs.shift();assert.equal(next.header.Cookie,undefined);next.success({statusCode:200,data:{ok:true}});await task;
 const c=require('../miniprogram/utils/core');let failLogout=false,requests=[],redirects=[];
 const mock={defaultBase:'https://example.com',configure(){},clear(){},setCSRF(){},validateBase:x=>x,onSessionExpired(){},async request(path,method,body){requests.push({path,body});if(path==='me')return {username:'removed',needsFamily:true,role:'unassigned',roster:[],userId:'removed',householdId:null};if(path==='logout'&&failLogout)throw Error('offline');return {};}};
 const store=load('miniprogram/utils/store.js',{require:n=>n==='./api'?mock:n==='./privacy'?{version:'2026-12-16'}:c,wx:{setStorageSync(){},reLaunch:o=>redirects.push(o.url)},setInterval(){},clearInterval(){}});
 await store.login('https://example.com','removed','Aa123456','',true,true);
 assert.equal(requests[0].body.privacyAccepted,true);assert.equal(requests[0].body.privacyVersion,'2026-12-16');assert.equal(store.requireLogin(true),true);assert.equal(store.requireLogin(),false);assert.ok(!requests.some(x=>x.path==='ledger'));
 failLogout=true;await assert.rejects(store.logout(),e=>e.allowLocalLogout);assert.ok(store.snapshot().user);await store.logout(true);assert.equal(store.snapshot().user,null);assert.equal(store.canAutoLogin(),false);
 for(const [file,fields] of [['profile',['bindingPassword']],['manage',['apiKey','accountPassword']],['security',['password','newPassword','confirmation']],['login',['password','newPassword']]]){
  let page;vm.runInNewContext(fs.readFileSync('miniprogram/pages/'+file+'/'+file+'.js','utf8'),{Page:x=>page=x,require:n=>n.endsWith('config')?{}:n.endsWith('page')?{store:{}}:{},wx:{}});page.setData=function(x){Object.assign(this.data,x);};fields.forEach(x=>page.data[x]='private');page.onHide();fields.forEach(x=>assert.equal(page.data[x],''));
 }
 console.log('PASS · 明确会话过期集中恢复、旧Cookie/401隔离、隐私同意、离开家庭仍可管理账号、断网退出、页面隐藏清除敏感输入');
})().catch(e=>{console.error(e);process.exitCode=1;});
