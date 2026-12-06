const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const nodes={};const storage=new Map();
const context=vm.createContext({assert,crypto,structuredClone,URL,AbortController,console,
 location:{protocol:'file:'},setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},confirm:()=>true,
 window:{addEventListener(){},scrollTo(){}},document:{body:{classList:{toggle(){}}},getElementById:id=>nodes[id]??={style:{},open:false,showModal(){this.open=true},close(){this.open=false}}},
 localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
 FormData:class{constructor(values){this.values=values}get(key){return this.values.get(key)??''}has(key){return this.values.has(key)}}});
vm.runInContext(['ledger.js','adapters.js','features.js','reconcile.js','orders.js','annual.js','sync.js','mobile.js','phone-ui.js','app.js'].map(file=>fs.readFileSync(file,'utf8')).join('\n')+`
 assert.equal(Object.keys(mainPages).length,3);
 const cmb=parseBill('招商银行账单\\n交易日,记账日,交易摘要,人民币金额,卡号末四位\\n12/31,01/02,超市,368.00,1234',channels[0],'我','家庭',{}, {statementMonth:'2027-01'});
 assert.equal(cmb.entries[0].date,'2026-12-31');assert.equal(cmb.entries[0].postedDate,'2027-01-02');
 const failed=parseBill('交易时间,交易对方,收/支,金额(元),交易状态\\n2026-11-14 09:00:00,商户,支出,38,支付失败',channels[1],'我','家庭',{});
 assert.equal(failed.entries.length,0);assert.equal(failed.issues.length,1);
 const refunded=parseBill('交易时间,交易对方,收/支,金额(元),交易状态\\n2026-11-14 09:00:00,商户,支出,38,已退款',channels[1],'我','家庭',{});assert.equal(refunded.entries[0].type,'expense');
 const unknown=parseBill('交易时间,交易对方,收/支,金额(元)\\n2026-11-14 09:00:00,朋友,不计收支,38',channels[1],'我','家庭',{});assert.equal(unknown.entries[0].status,'pending');
 const mapped=parseBill('D,P,A,K\\n2026-11-14,星巴克,38,支出',channels[1],'我','家庭',{}, {mapping:{separator:0,header:0,date:0,name:1,amount:2,direction:3}});assert.equal(mapped.entries[0].cents,3800);
 const original=parseBill(samples[0],channels[0],'我','家庭',{}).entries.map(t=>({...attachAccount(t),batch:'cmb'}));
 const incoming=parseBill(samples[1],channels[1],'我','家庭',{}).entries.map(t=>({...attachAccount(t),batch:'wx'}));
 state.entries=reconcile(incoming,reconcile(original,[])).concat(reconcile(original,[]));
 state.batches=[{id:'cmb'},{id:'wx'}];
 const duplicate=state.entries.find(t=>t.duplicateReview),target=duplicateCandidates(duplicate,state.entries)[0];assert.ok(target);
 const values={merchant:duplicate.name,kind:'expense',amount:'38',day:duplicate.date,paidAt:duplicate.paidAt,category:'餐饮',subcategory:'饮料咖啡',account:target.accountId,payer:'我',scope:'家庭',duplicate:target.id,note:''};
 finishEdit({preventDefault(){},target:new Map(Object.entries(values))},duplicate.id);
 assert.equal(state.entries.find(t=>t.id===target.id).linked.length,1);
 undoBatch('cmb');const surviving=state.entries.find(t=>t.id===target.id);assert.equal(surviving.source,channels[1]);assert.equal(surviving.batch,'wx');
 assert.equal(reconcile(incoming,state.entries).filter(t=>t.match).length,2);
 const collision={id:'collision',name:'同尾号卡',owner:'我',card:'1234',type:'信用卡',active:true};state.accounts.push(collision);
 assert.equal(matchAccount({member:'我',source:channels[0],card:'1234'}).length,2);
 assert.equal(attachAccount({member:'我',source:channels[0],card:'1234',type:'expense',reviewReasons:[]}).status,'pending');
 for(const next of ['home','import','review','stats','accounts','rules']){go(next);assert.ok($('view').innerHTML.length>10);}
 const before=structuredClone(state),after=structuredClone(state);after.entries[0].note='修改';const ops=diffState(before,after);assert.equal(ops.length,1);assert.equal(ops[0].collection,'entries');
 const remote=structuredClone(before);remote.entries[1].note='其他成员修改';const rebased=rebaseState(before,after,remote);assert.equal(rebased.entries.find(t=>t.id===after.entries[0].id).note,'修改');assert.equal(rebased.entries.find(t=>t.id===remote.entries[1].id).note,'其他成员修改');
`,context);
console.log('PASS · 三渠道解析、跨年、退款状态、字段映射、重复确认、来源安全撤销、尾号冲突、逐笔重放');
