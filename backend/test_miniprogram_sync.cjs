const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),c=require('../miniprogram/utils/core');
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
let remote={revision:1,data:c.empty('owner')},hold=null,lose=false,poll,pages=[],renders=0;const writes=[],routes=[];
const api={configure(){},validateBase:x=>x,clear(){},setCSRF(){},async request(path,method,body){
 if(path==='me')return {username:'owner',role:'owner',csrf:'csrf'};
 if(path==='ledger'&&method==='PATCH'){writes.push(body);if(lose){lose=false;throw Error('response lost');}remote={revision:remote.revision+1,data:c.clone(store.snapshot().pending.data)};return c.clone(remote);}
 if(path==='ledger'){if(hold){const x=hold;hold=null;return x.promise;}return c.clone(remote);}return {ok:true};
}};
const box={exports:{}};vm.runInNewContext(fs.readFileSync('miniprogram/utils/store.js','utf8'),{module:box,require:n=>n==='./api'?api:c,wx:{setStorageSync(){},reLaunch:x=>routes.push(x)},setInterval:fn=>(poll=fn,1),clearInterval(){},getCurrentPages:()=>pages});const store=box.exports;
const tick=()=>new Promise(r=>setImmediate(r));
(async()=>{
 await store.login('https://example.com','owner','password');
 const stale=deferred();hold=stale;const first=store.refresh();assert.equal(first,store.refresh());await tick();assert.equal(store.snapshot().busy,false);assert.equal(store.snapshot().refreshing,true);store.canEdit();
 const next=c.clone(store.snapshot().data);next.preferences.familyName='saved';await store.save(next);stale.resolve({revision:1,data:c.empty('owner')});assert.equal(await first,false);assert.equal(store.snapshot().data.preferences.familyName,'saved');assert.equal(store.snapshot().revision,2);
 const expired=deferred();hold=expired;const old=store.refresh();await tick();await store.save({...c.clone(store.snapshot().data),preferences:{familyName:'newer'}});expired.reject(Object.assign(Error('old 401'),{status:401}));assert.equal(await old,false);assert.equal(store.snapshot().user.username,'owner');assert.equal(routes.length,0);
 lose=true;await assert.rejects(store.save({...c.clone(store.snapshot().data),preferences:{familyName:'retry'}}),/lost/);assert.ok(store.snapshot().pending);assert.equal(store.snapshot().busy,false);assert.equal(await store.refresh(),false);assert.throws(()=>store.canEdit(),/未确认同步/);await store.retry();assert.equal(writes.at(-1).requestId,writes.at(-2).requestId);assert.equal(store.snapshot().pending,null);
 const page={route:'pages/manage/manage',data:{busy:false},render(){renders++;}};pages=[page];store.startPolling();await poll();renders=0;await poll();assert.equal(renders,0,'unchanged revision must not repaint');
 page.data.interacting=true;remote.revision++;await poll();assert.equal(renders,0);page.data.interacting=false;await poll();assert.equal(renders,1);
 const navigated=deferred();hold=navigated;const polling=poll();await tick();pages=[{...page,render(){throw Error('wrong page rendered');}}];navigated.resolve({...c.clone(remote),revision:remote.revision+1});await polling;assert.equal(renders,1);
 const late=deferred();hold=late;const flight=store.refresh();await tick();await store.logout();await store.login('https://example.com','owner','password');late.reject(Object.assign(Error('expired old session'),{status:401}));await flight;assert.equal(store.snapshot().user.username,'owner');assert.equal(routes.length,1);
 console.log('PASS · 后台读取不锁编辑、合并刷新、旧响应与旧401隔离、保存失败同ID重试、聚焦/导航/无变化不重绘');
})().catch(e=>{console.error(e);process.exitCode=1;});
