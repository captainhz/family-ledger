const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const nodes={},storage=new Map();
const context=vm.createContext({FormData:class {constructor(form){return Object.entries(form.testValues);}},assert,crypto,structuredClone,URL,console,location:{protocol:'file:'},setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},confirm:()=>true,
 document:{body:{classList:{toggle(){}}},getElementById:id=>nodes[id]??={style:{},open:false,showModal(){this.open=true},close(){this.open=false}}},window:{addEventListener(){},scrollTo(){}},localStorage:{getItem:key=>storage.get(key),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
(async()=>{
 await vm.runInContext(['ledger.js','adapters.js','features.js','reconcile.js','orders.js','annual.js','sync.js','mobile.js','phone-ui.js','app.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n')+`
 (async()=>{
  assert.ok($('view').innerHTML.includes('type="password"'));
  assert.ok(!$('view').innerHTML.includes('本月支出'));
  loginJoin=true;let loginHtml=loginView();assert.ok(loginHtml.includes('minlength="8"'));assert.ok(loginHtml.includes('(?=.*[A-Z])'));loginJoin=false;assert.ok(loginView().includes('minlength="1"'));
  await selectScreenshots(Array.from({length:16},()=>({})));
  assert.equal(shots.length,0);assert.ok($('toast').textContent.includes('15'));
  cloud.user={username:'我',role:'owner',roster:[]};cloud.loading=false;cloud.ready=true;
  refreshModelConfig=async()=>{modelConfig={...kimiPreset,hasKey:false,canConfigure:true};};
  await recognitionSettings();assert.ok($('dialog').innerHTML.includes('Kimi API Key'));assert.ok($('dialog').innerHTML.includes(kimiPreset.endpoint));assert.ok(!$('dialog').innerHTML.includes('<details open'));assert.ok($('dialog').innerHTML.includes('测试连接'));assert.ok($('dialog').innerHTML.includes('Kimi Code / Coding Plan'));
  const buttons=[{disabled:false}];let sent;
  const oldApi=api;api=async(path,method,body)=>{sent={path,method,body};return {ok:false,message:'服务商拒绝认证（HTTP 401）',latencyMs:100};};
  await testModelConnection({reportValidity:()=>true,querySelectorAll:()=>buttons,testValues:{apiKey:'current-unsaved-key',endpoint:kimiCodePreset.endpoint,model:kimiCodePreset.model}});
  assert.equal(sent.path,'vision/test');assert.equal(sent.body.apiKey,'current-unsaved-key');assert.equal(buttons[0].disabled,false);
  assert.ok($('model-test-result').textContent.includes('HTTP 401'));assert.ok(!$('model-test-result').textContent.includes('current-unsaved-key'));api=oldApi;$('dialog').close();
  page='import';render();assert.ok($('view').innerHTML.includes('multiple'));assert.ok(!$('view').innerHTML.includes('共享设置'));
  page='members';render();assert.ok(!$('view').innerHTML.includes('共享设置'));assert.ok($('view').innerHTML.includes('家庭共享'));page='connection';render();assert.ok($('view').innerHTML.includes('同步状态'));page='import';render();
  for(const old of ['CSV','ZIP','默认付款账户','账单月份','字段映射'])assert.ok(!$('view').innerHTML.includes(old));
  const sample={imageIndex:0,name:'咖啡',date:'2026-12-04',paidAt:'10:00:00',cents:3800,type:'expense',source:'微信支付',category:'餐饮',subcategory:'饮料咖啡',confidence:.99,payment:'零钱',external:'order-1'};
  state.entries=[{...sample,id:'existing',member:'我',scope:'家庭',status:'posted',accountId:'wx',currency:'CNY'}];
  save=next=>{state=structuredClone(next);return true;};
  shots=[{data:'image',evidence:'thumb'}];shotResults={transactions:[{...sample}],unreadableImages:[]};
  const html=importView();assert.ok(html.indexOf('开始识别')<html.indexOf('upload-target'));
  assert.ok(html.includes('一级分类'));assert.ok(html.includes('二级分类'));assert.ok(!html.includes('type="time"'));
  updateRecognized(0,'category','交通');assert.equal(shotResults.transactions[0].subcategory,'');
  updateRecognized(0,'category','餐饮');updateRecognized(0,'subcategory','饮料咖啡');
  saveScreenshots();assert.equal(state.entries.length,2);const pending=state.entries[1];
  assert.equal(pending.subcategory,'饮料咖啡');assert.equal(pending.status,'pending');assert.equal(pending.duplicateReview,true);assert.equal(pending.external,'');assert.equal(pending.evidence,'thumb');
  assert.equal(page,'review');
  shots=[{data:'image',evidence:'thumb'}];shotResults={transactions:[{...sample,name:'另一笔',date:''}],unreadableImages:[]};
  const originalApi=api;api=async()=>({transactions:[{...sample,name:'新交易',date:'',paidAt:''}],unreadableImages:[]});
  await recognizeScreenshots();assert.equal(shotResults.transactions[0].date,today());assert.equal(shotResults.transactions[0].dateDefaulted,true);
  assert.ok(importView().includes('已默认今天'));updateRecognized(0,'date','2026-11-30');assert.equal(shotResults.transactions[0].dateDefaulted,false);
  api=originalApi;
  saveScreenshots();assert.equal(state.entries.length,3);assert.equal(state.entries[2].date,'2026-11-30');
 })()
 `,context);
 console.log('PASS · 登录屏、15张限制、简化导入、重复强制确认、日期默认与编辑、二级分类保存');
})().catch(e=>{console.error(e);process.exitCode=1;});
