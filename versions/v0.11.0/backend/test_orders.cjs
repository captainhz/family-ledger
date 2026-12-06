const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const nodes={},storage=new Map();
const context=vm.createContext({assert,crypto,structuredClone,URL,console,location:{protocol:'file:'},setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},confirm:()=>true,
 document:{body:{classList:{toggle(){}}},getElementById:id=>nodes[id]??={style:{},open:false,showModal(){this.open=true},close(){this.open=false}}},window:{addEventListener(){},scrollTo(){}},localStorage:{getItem:key=>storage.get(key),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
 FormData:class{constructor(data){this.data=data}get(k){return this.data.get(k)??''}has(k){return this.data.has(k)}[Symbol.iterator](){return this.data[Symbol.iterator]()}}});
vm.runInContext(['ledger.js','adapters.js','features.js','reconcile.js','orders.js','annual.js','sync.js','mobile.js','phone-ui.js','app.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n')+`
 cloud.user={username:'我',role:'owner',roster:[]};cloud.ready=true;cloud.loading=false;page='import';importMember='我';
 state.members=['我','家人'];state.batches=[];state.entries=[];state.taxonomy=[{name:'其他',active:true,children:[]},{name:'养娃',active:true,children:[{name:'玩具',active:true}]}];
 save=next=>{state=structuredClone(next);return true;};
 const order={documentType:'order',imageIndex:0,name:'宝宝玩具订单',platform:'淘宝',orderId:'order-123',items:['宝宝玩具'],date:'2026-12-06',cents:3900,currency:'CNY',type:'expense',category:'养娃',subcategory:'玩具',confidence:.98};
 shots=[{data:'img',evidence:''}];shotResults={transactions:[order],unreadableImages:[]};saveScreenshots();
 assert.equal(state.entries.length,0);assert.equal(orderRecords().length,1);assert.equal(pendingReviewCount(),1);assert.equal(page,'review');assert.ok(orderReviewPanel().includes('暂无同金额支出'));
 const originalOrder=orderRecords()[0];
 state.entries=[{id:'payment',name:'淘宝支付',date:'2026-12-05',member:'我',cents:3900,currency:'CNY',type:'expense',status:'posted',source:'支付宝',category:'其他',subcategory:''},
 {id:'same-amount',name:'另笔支付',date:'2026-12-04',member:'我',cents:3900,currency:'CNY',type:'expense',status:'posted',source:'微信支付',category:'其他'},
 {id:'different-member',name:'家人的支付',date:'2026-12-06',member:'家人',cents:3900,currency:'CNY',type:'expense',status:'posted',source:'支付宝',category:'其他'},
 {id:'different-amount',name:'优惠前价格',date:'2026-12-06',member:'我',cents:4900,currency:'CNY',type:'expense',status:'posted',source:'支付宝',category:'其他'}];
 assert.equal(orderCandidates(originalOrder).length,2);assert.equal(orderRecords()[0].status,'unmatched');
 const id=originalOrder.id;function fields(target){$('order-payment-'+id).value=target;$('order-category-'+id).value='养娃';$('order-child-'+id).value='玩具';}
 fields('different-amount');linkOrder(id);assert.equal(orderRecords()[0].status,'unmatched');
 fields('different-member');linkOrder(id);assert.equal(orderRecords()[0].status,'unmatched');
 const sum=state.entries.reduce((n,t)=>n+t.cents,0);fields('payment');linkOrder(id);
 assert.equal(state.entries.length,4);assert.equal(state.entries.reduce((n,t)=>n+t.cents,0),sum);assert.equal(orderRecords()[0].status,'linked');assert.equal(state.entries[0].category,'养娃');assert.equal(state.entries[0].subcategory,'玩具');assert.equal(state.entries[0].status,'posted');assert.equal(state.entries[0].source,'支付宝');assert.equal(state.entries[0].orderEvidence.length,1);
 assert.ok(orderEvidenceView(state.entries[0]).includes('宝宝玩具'));assert.equal(pendingReviewCount(),0);
 // Same stable order ID does not create a duplicate order or a second expense.
 shots=[{data:'img',evidence:''}];shotResults={transactions:[order],unreadableImages:[]};saveScreenshots();assert.equal(orderRecords().length,1);assert.equal(state.entries.length,4);
 unlinkOrder(id);assert.equal(orderRecords()[0].status,'unmatched');assert.equal(state.entries[0].category,'其他');assert.equal(state.entries[0].orderEvidence.length,0);assert.equal(state.entries.reduce((n,t)=>n+t.cents,0),sum);
 cloud.user.role='viewer';fields('payment');linkOrder(id);assert.equal(orderRecords()[0].status,'unmatched');cloud.user.role='owner';
 // Mixed screenshots create exactly one payment; order association remains manual.
 state.entries=[];state.batches=[];shots=[{data:'img',evidence:''},{data:'img2',evidence:''}];shotResults={transactions:[order,{...order,documentType:'payment',imageIndex:1,name:'淘宝支付',platform:'',orderId:'',source:'支付宝',category:'其他',items:[]}],unreadableImages:[]};
 saveScreenshots();assert.equal(state.entries.length,1);assert.equal(orderRecords().length,1);assert.equal(orderRecords()[0].status,'unmatched');assert.equal(orderCandidates(orderRecords()[0]).length,1);
 assert.equal(validOrderRecord({...orderRecords()[0],id:'bad-id\"onclick'},state.members),false);
`,context);
console.log('PASS · 订单单独保存不计支出、金额与成员校验、同额人工确认、商品分类关联、重复订单、混合导入、解除关联与只读权限');
