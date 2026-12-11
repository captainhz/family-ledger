const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),core=require('../miniprogram/utils/core');
let loginCallback,codeRequests=0;const paths=[],routes=[],saved=[];
const api={defaultBase:'https://example.com',configure(){},clear(){},validateBase:x=>x,setCSRF(){},async request(path){paths.push(path);if(path==='me')return {username:'owner',role:'owner',csrf:'test-csrf'};if(path==='ledger')return {revision:2,data:core.empty('owner')};return {ok:true};}};
const moduleBox={exports:{}};
vm.runInNewContext(fs.readFileSync('miniprogram/utils/store.js','utf8'),{module:moduleBox,require:name=>name==='./api'?api:core,wx:{login:callback=>{codeRequests++;loginCallback=callback;},getStorageSync(){},setStorageSync:(key,value)=>saved.push([key,value]),reLaunch:route=>routes.push(route.url)}});
const store=moduleBox.exports;
(async()=>{
 store.init();const first=store.resumeSession(),second=store.resumeSession();assert.equal(first,second);assert.equal(codeRequests,1);
 assert.equal(store.snapshot().user,null);assert.deepEqual(paths,[]);
 loginCallback.success({code:'temporary-code'});assert.equal(await first,true);
 assert.deepEqual(paths,['wechat/login','me','ledger']);assert.equal(store.snapshot().user.username,'owner');assert.equal(store.snapshot().revision,2);
 await store.resumeSession();assert.equal(paths.length,3);assert.equal(codeRequests,1);assert.deepEqual(saved,[]);
 await store.logout();assert.equal(await store.resumeSession(),false);assert.equal(codeRequests,1);assert.equal(store.snapshot().user,null);
 assert.deepEqual(routes,['/pages/login/login']);
 console.log('PASS · 自动登录单次并发凭证、账本加载后放行、仅三次接口调用、不持久化会话与退出后暂停恢复');
})().catch(e=>{console.error(e);process.exitCode=1;});
