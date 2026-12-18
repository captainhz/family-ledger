const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm'),c=require('../miniprogram/utils/core');
function load(path,require,wx){const box={exports:{}};vm.runInNewContext(fs.readFileSync(path,'utf8'),{module:box,require,wx});return box.exports;}
(async()=>{
 let sent=[],result;const api=load('miniprogram/utils/api.js',()=>({}),{request:o=>{sent.push(o);o.success({statusCode:200,data:result||{},header:{}});}});api.configure('https://example.com');
 await api.request('wechat/login','POST',{});assert.equal(sent.at(-1).timeout,12000);assert.equal(sent.at(-1).header['X-Ledger-Transport'],'compact-v1');
 await api.request('ledger','GET',undefined,{since:4});assert.equal(sent.at(-1).url,'https://example.com/api/ledger?since=4');assert.equal(sent.at(-1).timeout,15000);
 await api.request('ledger','PATCH',{});assert.equal(sent.at(-1).timeout,120000);
 let requests=[],rev=2;const ref='ledger-evidence:'+'a'.repeat(64),data=c.empty('owner');data.entries=[{id:'one',name:'Synthetic',date:c.today(),cents:100,type:'expense',status:'posted',member:'owner',category:'餐饮',evidence:ref}];
 const mock={configure(){},clear(){},setCSRF(){},validateBase:x=>x,onSessionExpired(){},async request(path,method,body,options){requests.push({path,method,body,options});if(path==='wechat/login'){assert.equal(body.bootstrap,true);return {user:{username:'owner',userId:'one',householdId:'home',role:'owner',csrf:'test'},ledger:{data:c.clone(data),revision:rev}};}if(path==='me')return {username:'owner',userId:'one',householdId:'home',role:'owner',csrf:'test'};if(path==='ledger')return {revision:++rev,changes:[{collection:'entries',id:'one',after:null},{collection:'settings',id:'preferences',after:{familyName:'Changed'}}]};return {};}};
 const store=load('miniprogram/utils/store.js',n=>n==='./api'?mock:c,{login:o=>o.success({code:'fresh'}),setStorageSync(){}});
 await store.wechatLogin();assert.equal(requests.length,1);assert.equal(store.snapshot().data.entries[0].evidence,ref);await store.refresh();assert.equal(requests.at(-1).options.since,2);assert.equal(store.snapshot().data.entries.length,0);assert.equal(store.snapshot().data.preferences.familyName,'Changed');
 let reads=0;const evidence=load('miniprogram/utils/evidence.js',()=>({request:async()=>{reads++;return {evidence:'data:image/jpeg;base64,AAAA'};}}),{});
 const original={entries:[{evidence:ref,linked:[{evidence:ref}]}]};const hydrated=await evidence.hydrate(original);assert.equal(reads,1);assert.equal(original.entries[0].evidence,ref);assert.equal(hydrated.entries[0].linked[0].evidence,'data:image/jpeg;base64,AAAA');
 console.log('PASS · 单次请求冷启动、读取超时缩短、保存超时保留、增量删除/设置、图片按需读取和完整备份去重');
})().catch(e=>{console.error(e);process.exitCode=1;});
