const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const nodes={}, storage=new Map();let apiMode='ok', written=null,remote={entries:[],accounts:[],batches:[],recurring:[]},revision=0;
const ctx=vm.createContext({
 assert,console,crypto,structuredClone,URL,AbortController,
 location:{protocol:'file:'},
 setTimeout(){},clearTimeout(){},setInterval(){return 1},clearInterval(){},
 confirm:()=>true,
 document:{body:{classList:{toggle(){}}},getElementById:id=>nodes[id]??={style:{},open:false,showModal(){this.open=true},close(){this.open=false}}},
 window:{addEventListener(){},scrollTo(){}},
 localStorage:{getItem:key=>storage.get(key),setItem:(key,val)=>storage.set(key,val),removeItem:key=>storage.delete(key)},
 fetch:async(path,options)=>{
  if(path==='/api/ledger'&&options.method==='PATCH'){
   written=JSON.parse(options.body);
   if(apiMode==='conflict')return {ok:false,status:409,json:async()=>({error:'其他成员已更新账本，请先处理同步冲突'})};
   for(const op of written.operations){
    if(op.collection==='settings')remote[op.id]=op.after;
    else{remote[op.collection]=(remote[op.collection]||[]).filter(t=>t.id!==op.id);if(op.after)remote[op.collection].push(op.after);}
   }
   revision++;return {ok:true,json:async()=>({revision,data:structuredClone(remote)})};
  }
  throw Error('unexpected call');
 },
 FormData:class {constructor(data){this.data=data||new Map()}get(k){return this.data.get(k)??''}has(k){return this.data.has(k)}}
});
const source=['ledger.js','adapters.js','features.js','reconcile.js','orders.js','annual.js','sync.js','mobile.js','phone-ui.js','app.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n');
(async()=>{
 await vm.runInContext(source+`
 (async()=>{
 assert.equal(Object.keys(mainPages).length,3);
 cloud.user={username:'tester',role:'editor',householdId:'house-test',csrf:'test',roster:[]};
 assert.equal(save({...state,members:['我','家人','测试成员']}),true);
 for(let i=0;i<20&&cloud.inflight;i++)await Promise.resolve();
 assert.equal(cloud.revision,1);
 assert.ok(state.members.includes('测试成员'));
 assert.equal(localStorage.getItem(key),undefined);
 cloud.user.role='viewer';
 assert.equal(save({...state,members:['changed']}),false);
 assert.ok(!state.members.includes('changed'));
 cloud.user.role='editor';
 })()
 `,ctx);
 apiMode='conflict';
 await vm.runInContext(`(async()=>{
  save({...state,members:['我','家人','未同步']});
  for(let i=0;i<20&&cloud.inflight;i++)await Promise.resolve();
  assert.equal(cloud.blocked,true);
  assert.ok(cloud.pending.members.includes('未同步'));
  assert.equal(cloud.revision,1);
  assert.equal(save({...state,members:['覆盖']}),false);
  go('connection');assert.ok($('view').innerHTML.includes('下载当前副本'));
 })()`,ctx);
 assert.ok(written.operations.some(op=>op.id==='members'));
 console.log('PASS · 共享保存、只读限制、旧本机数据隔离、冲突副本保留');
})().catch(e=>{console.error(e);process.exitCode=1;});
