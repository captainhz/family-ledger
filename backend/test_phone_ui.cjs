const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const nodes={};
const context=vm.createContext({assert,crypto,structuredClone,URL,console,location:{protocol:'file:'},setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},confirm:()=>true,
 document:{body:{classList:{toggle(){}}},getElementById:id=>nodes[id]??={style:{},open:false,showModal(){this.open=true},close(){this.open=false}}},window:{addEventListener(){},scrollTo(){}},localStorage:{getItem(){return null},setItem(){},removeItem(){}},
 FormData:class{constructor(form){this.data=form}get(k){return this.data[k]??''}}});
vm.runInContext(['ledger.js','adapters.js','features.js','reconcile.js','orders.js','annual.js','sync.js','mobile.js','phone-ui.js','app.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n')+`
 assert.equal(uiCategory('交通','车子保养'),'repair');assert.equal(uiCategory('休闲娱乐','电子榨菜'),'video');assert.equal(uiCategory('医疗健康','眼镜'),'glasses');assert.equal(uiCategory('养娃','玩具'),'toy');assert.equal(uiCategory('家人','其他'),'family');for(const pair of Object.values(secondaryIconStyles))assert.ok(uiIconPaths[pair[0]]);
 cloud.user={username:'owner',role:'owner',roster:[]};cloud.ready=true;today=()=> '2026-12-06';month='2026-12';
 const e=(id,type,cents,extra={})=>({id,name:id,type,cents,date:'2026-12-05',status:'posted',member:'owner',category:'餐饮',subcategory:'买菜',source:'微信支付',scope:'家庭',...extra});
 state.entries=[e('spend','expense',10000),e('refund','refund',2000),e('income','income',20000),e('other','expense',4000,{member:'家人'}),e('pending','expense',3000,{status:'pending'}),e('transfer','transfer',9000)];state.budgets[month]=20000;
 let html=phoneHome();assert.ok(html.includes('¥120.00'));assert.ok(html.includes('共 5 笔'));assert.ok(!html.includes('核对 pending'));assert.ok(html.includes('待核对'));assert.ok(!html.includes('type="month"'));
 member='owner';flow='expense';assert.deepEqual(filtered().map(x=>x.id),['spend','refund','pending']);assert.equal(financialTotals(financialRows('2026-12-01','2026-12-31')).expense,8000);
 assert.ok(!phoneHome().includes('预算'));assert.ok(!analysisDetails().includes('预算'));assert.equal(state.budgets[month],20000);assert.ok(phoneStats().includes('¥80.00'));assert.equal(annualReportData().totals.expense,8000);
 html=phoneAnnualContent();assert.ok(!html.includes('<table'));assert.equal((html.match(/class="month-row"/g)||[]).length,12);assert.ok(html.includes('相同天数'));
 member=flow='';const before=JSON.stringify(state);openPhoneFilters();assert.ok($('dialog').innerHTML.includes('二级分类'));assert.ok($('dialog').innerHTML.indexOf('>应用<')<$('dialog').innerHTML.indexOf('name="channel"'));
 applyPhoneFilters({preventDefault(){},target:{channel:'微信',category:'餐饮',subcategory:'买菜',flow:'expense',scope:'家庭'}});assert.equal(paymentFilter,'微信');assert.equal(flow,'expense');assert.equal(JSON.stringify(state),before);resetPhoneFilters();assert.equal(flow,'');
 html=myView().split('class="settings-list"')[1];const labels=['分类管理','模型管理','数据与备份','付款账户','家庭共享'];assert.deepEqual([...labels].sort((a,b)=>html.indexOf(a)-html.indexOf(b)),labels);assert.ok(!html.includes('memberName'));assert.ok(connectionView().includes('memberName'));
 const originalSave=save;save=next=>{state=structuredClone(next);return true;};
 state.preferences={accountId:'wx'};assert.equal(familyName(),'我们的小家');editFamilyName();assert.ok($('dialog').innerHTML.includes('编辑家庭名称'));
 const rename=name=>saveFamilyName({preventDefault(){},target:{elements:{familyName:{value:name}}}});
 rename('  幸福一家  ');assert.equal(familyName(),'幸福一家');assert.equal(state.preferences.accountId,'wx');assert.equal($('header-title').textContent,'幸福一家');assert.equal($('dialog').open,false);
 const unchanged=JSON.stringify(state);rename('  ');rename('家'.repeat(21));assert.equal(JSON.stringify(state),unchanged);
 cloud.user.role='viewer';rename('不能改');assert.equal(JSON.stringify(state),unchanged);render();assert.equal($('header-name').disabled,true);
 cloud.user.role='editor';rename('<幸福的小家>');assert.equal(familyName(),'<幸福的小家>');assert.ok(connectionView().includes('&lt;幸福的小家&gt;'));editFamilyName();assert.ok($('dialog').innerHTML.includes('&lt;幸福的小家&gt;'));
 cloud.user.role='owner';save=originalSave;
 html=phoneRow(e('x','expense',100,{name:'<img src=x onerror=alert(1)>',category:'恶意分类'}));assert.ok(!html.includes('<img'));assert.ok(html.includes('&lt;img'));assert.ok(html.startsWith('<button'));
 state.entries=[e('quote','expense',100,{category:"a' onclick='alert(1)"})];html=phoneStats();assert.ok(html.includes('onclick="showCategoryFlow(this.dataset.category)"'));assert.ok(!html.includes("showCategoryFlow('a'"));
 shotResults={transactions:[{imageIndex:0,name:'测试',cents:1000,type:'expense',documentType:'payment',date:today(),category:'餐饮',subcategory:'买菜',confidence:.99}],unreadableImages:[]};
 html=importView();assert.ok(html.indexOf('保存并核对')<html.indexOf('recognized-entry'));assert.ok(html.includes('<details class="recognized-entry"'));assert.ok(html.includes('二级分类'));
 cloud.needsSetup=false;loginJoin=false;assert.ok(!loginView().includes('pattern="[A-Za-z'));loginJoin=true;assert.ok(loginView().includes('[A-Za-z0-9_.\\\\-]'));
`,context);
console.log('PASS · 手机流水、退款筛选、预算界面移除、年度折叠、筛选不改数据、设置顺序与转义、真实导入结果顶部保存');
