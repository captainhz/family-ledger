const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),c=require('../miniprogram/utils/core');
let state=c.empty('owner'),revision=1,who='owner',failure=0,hold,interval,page,renders=0;const calls=[];
const api={configure(){},validateBase:x=>x,setCSRF(){},clear(){},async request(path,method,body){
 if(path==='login'){who=body.username;return {};}
 if(path==='me')return {username:who,userId:who,householdId:'home-'+who,role:'owner'};
 if(path==='ledger'&&method==='PATCH'){calls.push(body);if(failure){const e=Error('synthetic rejection');e.status=failure;failure=0;throw e;}state=c.clone(store.snapshot().pending.data);return {revision:++revision,data:state};}
 if(path==='ledger'){if(hold){const p=hold;hold=null;return p;}return {revision,data:c.clone(state)};}
 return {};
}};
const box={exports:{}};vm.runInNewContext(fs.readFileSync('miniprogram/utils/store.js','utf8'),{module:box,require:n=>n==='./api'?api:c,wx:{setStorageSync(){},reLaunch(){}},setInterval:f=>(interval=f,1),clearInterval(){},getCurrentPages:()=>[page]});const store=box.exports;
(async()=>{
 await store.login('https://example.com','owner','test');
 for(const status of [400,403,409]){failure=status;const next=c.clone(state);next.preferences.familyName='unsaved-'+status;await assert.rejects(store.save(next));assert.equal(store.snapshot().pending,null);assert.ok(store.snapshot().draft);store.canEdit();await store.restoreDraft();const corrected=c.clone(store.snapshot().data);corrected.preferences.familyName='corrected';await store.save(corrected);assert.equal(store.snapshot().draft,null);}
 failure=401;await assert.rejects(store.save({...c.clone(state),preferences:{familyName:'keep private'}}));assert.equal(store.snapshot().user,null);
 await store.login('https://example.com','different','test');assert.equal(store.snapshot().draft,null,'another account must not see former account draft');
 await store.logout();await store.login('https://example.com','owner','test');assert.ok(store.snapshot().draft);await store.restoreDraft();assert.equal(store.snapshot().data.preferences.familyName,'keep private');await store.discardDraft();
 page={route:'pages/manage/manage',data:{busy:false},render(){renders++;}};store.startPolling();await interval();const initial=renders;
 let resolve;hold=new Promise(r=>resolve=r);const flight=interval();await new Promise(r=>setImmediate(r));page.data.busy=true;resolve({revision:++revision,data:{...c.clone(state),preferences:{familyName:'remote update'}}});await flight;assert.equal(renders,initial);
 state=c.clone(store.snapshot().data);page.data.busy=false;await interval();assert.equal(renders,initial+1,'missed render must be delivered even if revision unchanged');await interval();assert.equal(renders,initial+1);
 console.log('PASS · 400/403/409可修正恢复、401账号隔离恢复、刷新期间忙碌后补绘且不重复重绘');
})().catch(e=>{console.error(e);process.exitCode=1;});
