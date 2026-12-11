const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const c=require('../miniprogram/utils/core'),importer=require('../miniprogram/utils/importer');
const d=c.empty('owner');d.members.push('family');
const entry=(id,cents,extra={})=>({id,cents,type:'expense',status:'posted',date:'2026-12-08',name:id,category:'餐饮',subcategory:'买菜',source:'微信支付',currency:'CNY',member:'owner',...extra});
d.entries=[entry('pay',10000),entry('refund',2000,{type:'refund'}),entry('income',30000,{type:'income',category:'工资',subcategory:''}),entry('pending',9999,{status:'pending'}),entry('repay',10000,{type:'transfer',category:'资金转移'}),entry('prev',15000,{date:'2026-11-01'}),entry('late',90000,{date:'2026-11-30'})];
const periods=c.periods('2026-12','2026-12-08');
assert.equal(periods.previous.end,'2026-11-08');assert.equal(c.periods('2024-03','2024-03-31').previous.end,'2024-02-29');assert.equal(c.periods('2026-01','2026-01-08').previous.start,'2025-12-01');
assert.deepEqual(c.totals(c.financial(d,'2026-12-01','2026-12-08')),{income:30000,expense:8000,balance:22000,count:3});
const cmp=c.compare(d,periods.current,periods.previous);assert.equal(cmp.current.value,8000);assert.equal(cmp.base.value,15000);assert.match(cmp.change,/减少/);assert.match(cmp.change,/46.7%/);
const negative=c.clone(d);negative.entries=[entry('r',3000,{type:'refund'}),entry('last',5000,{date:'2026-11-01'})];let graph=c.compare(negative,periods.current,periods.previous);assert.ok(graph.current.width>0);assert.equal(graph.current.left,0);assert.ok(graph.zero>0&&graph.zero<100);for(const row of [graph.current,graph.base])assert.ok(row.left>=0&&row.left+row.width<=100.00001);graph=c.compare(d,periods.current,{start:'2020-01-01',end:'2020-01-08'});assert.match(graph.change,/暂无基期/);
assert.equal(c.cents('0.01'),1);for(const value of ['0','-1','1.001','abc','1e3',''])assert.throws(()=>c.cents(value));assert.equal(c.realDate('2026-02-30'),false);
const raw={imageIndex:0,name:'超市',cents:10000,date:'2026-12-08',type:'expense',documentType:'payment',category:'餐饮',subcategory:'买菜',source:'支付宝',currency:'CNY',confidence:.99};
let result=importer.build(d,[raw],[{evidence:''}],'owner');let added=result.data.entries.at(-1);assert.equal(added.status,'pending');assert.equal(added.duplicateReview,true);assert.equal(c.confirmable(result.data,added),false);assert.equal(c.totals(c.financial(result.data,'2026-12-01','2026-12-08')).expense,8000);
const order={...raw,documentType:'order',platform:'淘宝',orderId:'order-test',items:['宝宝积木'],category:'养娃',subcategory:'玩具'};
result=importer.build(d,[order],[{evidence:''}],'owner');assert.equal(result.entries,0);assert.equal(result.orders,1);const o=c.orders(result.data)[0];assert.deepEqual(c.orderCandidates(result.data,o).map(t=>t.id),['pay']);let linked=c.linkOrder(result.data,o.id,'pay','养娃','玩具');assert.equal(c.orders(linked)[0].status,'linked');assert.equal(linked.entries.find(x=>x.id==='pay').subcategory,'玩具');assert.equal(c.totals(c.financial(linked,'2026-12-01','2026-12-08')).expense,8000);assert.throws(()=>c.linkOrder(result.data,o.id,'income','养娃','玩具'));
assert.throws(()=>importer.build(linked,[order],[{evidence:''}],'owner'),/重复订单/);assert.throws(()=>importer.build(d,[{...raw,documentType:'unknown'}],[{}],'owner'));
const before=c.clone(d),after=c.clone(d);after.preferences={familyName:'幸福一家'};after.entries[0].note='编辑';const operations=c.diff(before,after);assert.equal(operations.length,2);assert.ok(operations.some(o=>o.collection==='settings'&&o.id==='preferences'));assert.equal(before.entries[0].note,undefined);
const app=JSON.parse(fs.readFileSync('miniprogram/app.json'));for(const page of app.pages){for(const ext of ['js','json','wxml','wxss'])assert.ok(fs.existsSync('miniprogram/'+page+'.'+ext),page+'.'+ext);}assert.equal(app.tabBar.list.length,3);
for(const page of app.pages){let definition;vm.runInNewContext(fs.readFileSync('miniprogram/'+page+'.js','utf8'),{Page:x=>definition=x,require:module=>require(path.resolve('miniprogram',path.dirname(page),module)),wx:{},getApp:()=>({})},{filename:page});const wxml=fs.readFileSync('miniprogram/'+page+'.wxml','utf8');for(const [,handler] of wxml.matchAll(/(?:bind|catch)(?::)?(?:tap|input|change|blur|agreeprivacyauthorization)="([A-Za-z]\w*)"/g))assert.equal(typeof definition[handler],'function',page+' handler '+handler);}
assert.ok(!fs.readFileSync('miniprogram/project.config.json','utf8').includes('"urlCheck":false'));
// A previous service URL must not redirect credentials away from the release service.
let loginPage;
const loginStore={snapshot:()=>({baseUrl:'https://obsolete.example.com',user:null})};
vm.runInNewContext(fs.readFileSync('miniprogram/pages/login/login.js','utf8'),{
 Page:definition=>loginPage=definition,
 require:name=>name==='../../utils/page'?{store:loginStore,run:()=>{}}:require('../miniprogram/config'),
 wx:{},getApp:()=>({})
});
loginPage.setData=function(update){Object.assign(this.data,update);};
loginPage.onLoad({invite:'FAMILY-INVITE'});
assert.equal(loginPage.data.url,'https://mini-program.hzmsph.com');
assert.equal(loginPage.data.showServiceAddress,false);
assert.equal(loginPage.data.mode,'join');
assert.equal(loginPage.data.invite,'FAMILY-INVITE');
assert.equal(typeof loginPage.demo,'undefined');
assert.equal(typeof require('../miniprogram/utils/store').enterDemo,'function');
assert.equal(typeof require('../miniprogram/utils/store').exitDemo,'function');
assert.equal(JSON.parse(fs.readFileSync('miniprogram/project.config.json')).appid,'wxc03b03548b45ad81');
assert.ok(!fs.readFileSync('miniprogram/pages/login/login.wxml','utf8').includes('本地演示'));

console.log('PASS · 小程序结构与事件、同期及负值图、退款还款排除、重复人工确认、订单仅补分类、金额日期校验与增量同步');
