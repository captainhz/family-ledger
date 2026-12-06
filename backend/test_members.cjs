const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const nodes={},storage=new Map();
const context=vm.createContext({assert,crypto,structuredClone,URL,console,location:{protocol:'file:'},setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},confirm:()=>true,
 document:{body:{classList:{toggle(){}}},getElementById:id=>nodes[id]??={style:{},open:false,showModal(){this.open=true},close(){this.open=false}}},window:{addEventListener(){},scrollTo(){}},localStorage:{getItem:key=>storage.get(key),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
 FormData:class{constructor(data){this.data=data}get(k){return this.data.get(k)??''}has(k){return this.data.has(k)}[Symbol.iterator](){return this.data[Symbol.iterator]()}}});
vm.runInContext(['ledger.js','adapters.js','features.js','reconcile.js','orders.js','annual.js','sync.js','mobile.js','phone-ui.js','app.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n')+`
 cloud.user={username:'jing',role:'editor',householdId:'family',roster:[{username:'Captain',role:'owner'},{username:'jing',role:'editor'}]};cloud.ready=true;
 state.members=['Captain'];state.entries=[];state.preferences={accountId:'owner-account'};state.accounts=[{id:'owner-account',name:'主卡',owner:'Captain',active:true,type:'信用卡'}];
 assert.deepEqual(familyMembers(),['Captain','jing']);assert.equal(defaultPayer(),'jing');assert.equal(defaultEntryAccount(),'');
 assert.ok(filters().includes('<option >jing</option>'));assert.ok(myView().includes('jing'));assert.ok(myView().includes('可编辑'));
 edit();assert.ok($('dialog').innerHTML.includes('<option selected>jing</option>'));$('dialog').close();
 let queued;queueCloudSave=next=>{queued=next;state=structuredClone(next);return true;};
 importMember='jing';shots=[{data:'img',evidence:''}];shotResults={transactions:[{imageIndex:0,name:'新成员咖啡',date:'2026-12-05',cents:1800,type:'expense',source:'微信支付',category:'餐饮',subcategory:'饮料咖啡',currency:'CNY',confidence:.95}],unreadableImages:[]};
 saveScreenshots();assert.equal(queued.entries[0].member,'jing');assert.ok(queued.members.includes('jing'));assert.equal(queued.entries[0].category,'餐饮');assert.equal(queued.entries[0].subcategory,'饮料咖啡');
 assert.equal(queued.entries[0].accountId,'');assert.equal(queued.entries[0].status,'posted');
`,context);
console.log('PASS · 新成员显示、筛选、默认付款人、导入归属、名单持久化与账户隔离');

(async()=>{await vm.runInContext(`(async()=>{
 cloud.pending=null;cloud.blocked=false;cloud.inflight=false;cloud.loading=false;cloud.revision=5;cloud.user.roster=[{username:'Captain',role:'owner'}];
 let renders=0;render=()=>{assert.equal(cloud.loading,false);renders++;};
 api=async path=>path==='me'?{...cloud.user,roster:[{username:'Captain',role:'owner'},{username:'jing',role:'editor'}]}:{revision:5,changes:[]};
 await pollCloud();assert.equal(renders,1);assert.ok(familyMembers().includes('jing'));assert.equal(cloud.revision,5);
 })()`,context);console.log('PASS · 账本版本不变时成员变化仍自动刷新');})().catch(e=>{console.error(e);process.exitCode=1;});
