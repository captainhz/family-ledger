const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const nodes={},storage=new Map();
const context=vm.createContext({assert,crypto,structuredClone,URL,console,location:{protocol:'file:'},setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},confirm:()=>true,
 document:{body:{classList:{toggle(){}}},getElementById:id=>nodes[id]??={style:{},open:false,showModal(){this.open=true},close(){this.open=false}}},window:{addEventListener(){},scrollTo(){}},localStorage:{getItem:key=>storage.get(key),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
 FormData:class{constructor(data){this.data=data}get(k){return this.data.get(k)??''}has(k){return this.data.has(k)}[Symbol.iterator](){return this.data[Symbol.iterator]()}}});
vm.runInContext(['ledger.js','adapters.js','features.js','reconcile.js','orders.js','annual.js','sync.js','mobile.js','phone-ui.js','app.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n')+`
 cloud.user={username:'我',role:'owner',roster:[]};cloud.ready=true;save=next=>{state=structuredClone(next);return true;};
 assert.deepEqual(Object.keys(entryTypes),['expense','income']);
 page='home';render();assert.ok(!$('view').innerHTML.includes('搜索'));assert.ok(!$('view').innerHTML.includes('value="transfer"'));
 state.taxonomy=[{name:'餐饮',active:true,children:[{name:'午餐',active:true},{name:'旧子类',active:false},{name:'晚餐',active:true}]},{name:'旧类',active:false,children:[]},{name:'交通',active:true,children:[]},{name:'工资',active:true,children:[]},{name:'资金转移',active:true,children:[]}];
 let html=categoriesView();assert.ok(html.indexOf('使用中')<html.indexOf('已停用'));assert.ok(html.includes('排序序号'));assert.ok(html.includes('deleteCategory('));
 setCategoryOrder(2,1);assert.equal(orderedCategories(state.taxonomy)[0].item.name,'交通');
 setCategoryOrder(0,1,2);assert.equal(orderedCategories(state.taxonomy[0].children)[0].item.name,'晚餐');
 const snapshot=JSON.stringify(state.taxonomy);setCategoryOrder(0,0);assert.equal(JSON.stringify(state.taxonomy),snapshot);
 toggleCategory(2);assert.equal(orderedCategories(state.taxonomy).filter(x=>x.item.name!=='资金转移').at(-1).item.name,'交通');
 state.entries=[{id:'old',name:'午餐',category:'餐饮',subcategory:'午餐',date:'2026-12-04',member:'我',scope:'家庭',cents:2000,type:'expense',status:'posted',source:'手动'}];
 const old=JSON.stringify(state.entries);deleteCategory(0);assert.equal(JSON.stringify(state.entries),old);assert.ok(!categoriesView().includes('<strong>餐饮</strong>'));assert.ok(categoryOptions('餐饮').includes('已删除'));
 deleteCategory(3);assert.ok(state.taxonomy[3].deleted);
 edit();html=$('dialog').innerHTML;assert.ok(html.includes('type="hidden" value="income"'));assert.ok(!html.includes('二级分类'));assert.ok(html.includes('收入分类'));assert.ok(!html.includes('name="paymentChannel"'));assert.ok(html.includes('entry-editor'));
 edit(undefined,'expense');assert.ok($('dialog').innerHTML.includes('二级分类'));assert.ok($('dialog').innerHTML.includes('name="paymentChannel"'));
 edit(undefined,'income');html=$('dialog').innerHTML;
 assert.ok(html.includes('收入金额'));assert.ok(html.includes('更多'));assert.ok(!html.includes('name="kind" required'));assert.ok(!html.includes('消费归属'));
 assert.ok(html.indexOf('到账账户')>html.indexOf('<details>'));
 finishEdit({preventDefault(){},target:new Map(Object.entries({kind:'income',amount:'1000',category:'收入',day:'2026-12-04',merchant:'',note:'工资入账',account:'',payer:'我',scope:'家庭',subcategory:''}))});
 assert.equal(state.entries.at(-1).type,'income');assert.equal(state.entries.at(-1).name,'收入');assert.equal(state.entries.at(-1).cents,100000);assert.ok(state.taxonomy.some(c=>c.name==='收入'&&c.kind==='income'));
 state.entries.at(-1).paymentChannel='银行卡';const incomeId=state.entries.at(-1).id;
 finishEdit({preventDefault(){},target:new Map(Object.entries({kind:'income',amount:'1000',category:'收入',day:'2026-12-04',merchant:'',note:'更新备注',account:'',payer:'我',scope:'家庭',subcategory:''}))},incomeId);
 assert.equal(state.entries.find(t=>t.id===incomeId).paymentChannel,'银行卡');
 state.entries.push({id:'repay',type:'transfer',name:'信用卡还款',date:'2026-12-04',cents:10000,member:'我',scope:'家庭',category:'资金转移',source:'支付宝',status:'pending'});
 edit('repay');assert.ok($('dialog').innerHTML.includes('type="hidden" value="transfer"'));assert.ok(!$('dialog').innerHTML.includes('<option value="transfer"'));
`,context);
console.log('PASS · 两类收支、无搜索、收入精简、分类直接排序、停用靠后、删除保留历史、还款兼容');
