const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const nodes={},storage=new Map();
const context=vm.createContext({assert,crypto,structuredClone,URL,console,location:{protocol:'file:'},setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},confirm:()=>true,
 document:{body:{classList:{toggle(){}}},getElementById:id=>nodes[id]??={style:{},open:false,showModal(){this.open=true},close(){this.open=false}}},window:{addEventListener(){},scrollTo(){}},localStorage:{getItem:key=>storage.get(key),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
 FormData:class{constructor(data){this.data=data}get(k){return this.data.get(k)??''}has(k){return this.data.has(k)}[Symbol.iterator](){return this.data[Symbol.iterator]()}}});
vm.runInContext(['ledger.js','adapters.js','features.js','reconcile.js','orders.js','annual.js','sync.js','mobile.js','phone-ui.js','app.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n')+`
 cloud.user={username:'我',role:'owner',roster:[]};cloud.ready=true;
 let html=myView();assert.ok(!html.includes('固定支出'));assert.ok(!html.includes('分类与商户规则'));go('rules');assert.equal(page,'members');go('recurring');assert.equal(page,'members');
 assert.deepEqual(paymentChannels,['支付宝','微信','银行卡']);
 assert.equal(paymentChannel({source:'支付宝'}),'支付宝');assert.equal(paymentChannel({source:'微信支付'}),'微信');assert.equal(paymentChannel({source:'招商银行信用卡'}),'银行卡');assert.equal(paymentChannel({source:'手动'}),'');
 assert.equal(paymentChannel({source:'其他截图',payment:'储蓄卡'}),'银行卡');
 const item={id:'a',name:'午餐',source:'微信支付',member:'我',scope:'家庭',date:today(),cents:1800,type:'expense',status:'posted',category:'餐饮',accountId:''};
 html=row(item);assert.ok(html.includes('微信'));assert.ok(!html.includes('微信支付'));assert.ok(!html.includes('账户待补充'));
 html=candidateCard({...item,source:'招商银行信用卡'});assert.ok(html.includes('银行卡'));assert.ok(!html.includes('招商银行信用卡'));assert.ok(!html.includes('账户待补充'));
 state.entries=[item,{...item,id:'b',source:'支付宝'}];month=today().slice(0,7);paymentFilter='微信';assert.equal(filtered().length,1);paymentFilter='';
 assert.equal(attachAccount({...item,reviewReasons:[]}).status,'posted');
 edit('a');html=$('dialog').innerHTML;assert.ok(html.includes('支付渠道'));assert.ok(!html.includes('记住此商户'));assert.ok(!html.includes('账户待补充'));assert.equal(state.entries[0].source,'微信支付');
 save=next=>{state=structuredClone(next);return true;};finishEdit({preventDefault(){},target:new Map(Object.entries({kind:'expense',amount:'18',category:'餐饮',day:today(),merchant:'午餐',account:'',payer:'我',scope:'家庭',paymentChannel:'银行卡'}))},'a');
 const edited=state.entries.find(t=>t.id==='a');assert.equal(edited.paymentChannel,'银行卡');assert.equal(edited.source,'微信支付');assert.equal(paymentChannel(edited),'银行卡');
`,context);
console.log('PASS · 精简菜单、三种渠道、渠道筛选、来源保留、不要求补账户');
