const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const nodes={},storage=new Map();
const context=vm.createContext({assert,crypto,structuredClone,URL,console,location:{protocol:'file:'},setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},confirm:()=>true,
 document:{body:{classList:{toggle(){}}},getElementById:id=>nodes[id]??={style:{},open:false,showModal(){this.open=true},close(){this.open=false}}},window:{addEventListener(){},scrollTo(){}},localStorage:{getItem:key=>storage.get(key),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
 FormData:class{constructor(data){this.data=data}get(k){return this.data.get(k)??''}has(k){return this.data.has(k)}[Symbol.iterator](){return this.data[Symbol.iterator]()}}});
vm.runInContext(['ledger.js','adapters.js','features.js','reconcile.js','orders.js','annual.js','sync.js','mobile.js','phone-ui.js','app.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n')+`
 cloud.user={username:'我',role:'owner',roster:[]};cloud.ready=true;page='review';
 const base={member:'我',scope:'家庭',date:'2026-12-05',cents:1200,type:'expense',status:'pending',source:'截图',category:'餐饮',subcategory:'饮料咖啡',currency:'CNY'};
 state.taxonomy=[{name:'餐饮',active:true,children:[{name:'饮料咖啡',active:true}]}];
 state.entries=[{...base,id:'a',name:'咖啡'},{...base,id:'b',name:'午餐',type:'income',cents:3000},{...base,id:'c',name:'重复',duplicateReview:true},{...base,id:'d',name:'缺金额',cents:0},{...base,id:'e',name:'转账',type:'transfer'},{...base,id:'f',name:'外币',currency:'USD'},{...base,id:'g',name:'同一消费'},{...base,id:'h',name:'同一消费'}];
 let saved=0;save=next=>{saved++;state=structuredClone(next);return true;};
 selectReviewAll(true);assert.equal(reviewSelected.size,2);
 let html=reviewView();assert.ok(html.includes('确认所选 · 2 笔'));assert.ok(html.includes('餐饮 / 饮料咖啡'));
 confirm=()=>false;confirmReviewBatch();assert.equal(saved,0);assert.equal(reviewSelected.size,2);
 confirm=()=>true;confirmReviewBatch();assert.equal(saved,1);assert.equal(state.entries.filter(t=>t.status==='posted').length,2);assert.equal(reviewSelected.size,0);
 assert.equal(state.entries[0].subcategory,'饮料咖啡');assert.equal(state.entries[2].status,'pending');
 state.entries.push({...base,id:'i',name:'新增'});selectReviewAll(true);save=()=>false;confirmReviewBatch();assert.equal(reviewSelected.size,1);assert.equal(state.entries.at(-1).status,'pending');
 cloud.user.role='viewer';confirmReviewBatch();assert.equal(state.entries.at(-1).status,'pending');cloud.user.role='owner';
 cloud.inflight=true;confirmReviewBatch();assert.equal(state.entries.at(-1).status,'pending');cloud.inflight=false;
 confirm=()=>{state.entries.at(-1).duplicateReview=true;return true;};confirmReviewBatch();assert.equal(state.entries.at(-1).status,'pending');
 assert.ok(batchReviewBlock({...base,name:'日期错误',date:'2026-02-30'}));
 edit('a');html=$('dialog').innerHTML;assert.ok(html.indexOf('确认保存')<0);assert.ok(html.indexOf('class="primary">保存')<html.indexOf('name="amount"'));
 assert.ok(html.indexOf('二级分类')<html.indexOf('<details>'));assert.ok(html.includes('饮料咖啡'));assert.equal((html.match(/name="subcategory"/g)||[]).length,1);
 edit('b');html=$('dialog').innerHTML;assert.ok(!html.includes('二级分类'));assert.ok(html.includes('type="hidden" name="subcategory" value="饮料咖啡"'));
 edit('c');html=$('dialog').innerHTML;assert.ok(html.indexOf('确认保存')<html.indexOf('name="amount"'));
 setReviewFilter('category');assert.equal(reviewSelected.size,0);
`,context);
console.log('PASS · 批量选择确认、取消、重复拦截、过期选择、只读和同步保护、二级分类与顶部保存');
