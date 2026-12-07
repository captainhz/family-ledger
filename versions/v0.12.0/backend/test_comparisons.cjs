const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const nodes={};const context=vm.createContext({assert,crypto,structuredClone,URL,console,location:{protocol:'file:'},setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},confirm:()=>true,
 document:{body:{classList:{toggle(){}}},getElementById:id=>nodes[id]??={style:{},open:false,showModal(){this.open=true},close(){this.open=false}}},window:{addEventListener(){},scrollTo(){}},localStorage:{getItem(){return null},setItem(){},removeItem(){}}});
vm.runInContext(['ledger.js','adapters.js','features.js','reconcile.js','orders.js','annual.js','sync.js','mobile.js','phone-ui.js','app.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n')+`
 today=()=> '2026-12-07';month='2026-12';cloud.user={username:'owner',role:'owner',roster:[]};cloud.ready=true;
 const e=(id,date,cents,type='expense',extra={})=>({id,name:id,date,cents,type,status:'posted',member:'owner',category:'餐饮',source:'微信支付',scope:'家庭',...extra});
 state.entries=[e('now','2026-12-03',10000),e('refund','2026-12-04',2000,'refund'),e('base','2026-11-02',4000),e('later','2026-11-20',80000),e('prior','2025-12-02',10000),e('income','2026-12-01',15000,'income'),e('base-income','2026-11-01',10000,'income'),e('pending','2026-12-01',90000,'expense',{status:'pending'}),e('transfer','2026-12-01',70000,'transfer')];
 const before=JSON.stringify(state);let html=monthlyComparisonView();assert.ok(html.includes('+100.0%'));assert.ok(html.includes('-20.0%'));assert.ok(html.includes('2026-11-01 至 2026-11-07'));assert.ok(html.includes('role="img"'));assert.ok(html.includes('¥80.00'));assert.ok(!html.includes('¥800.00'));assert.ok(!analysisDetails().includes('预算'));assert.ok(!phoneHome().includes('预算'));
 selectComparisonMetric('income');html=monthlyComparisonView();assert.ok(html.includes('+50.0%'));assert.ok(html.includes('¥150.00'));assert.equal(JSON.stringify(state),before);
 let change=comparisonChange({value:0,count:1},{value:100,count:1});assert.equal(change.percent,-100);assert.equal(change.direction,'down');
 change=comparisonChange({value:100,count:1},{value:0,count:1});assert.equal(change.percent,null);assert.equal(change.delta,100);
 change=comparisonChange({value:100,count:1},{value:0,count:0});assert.equal(change.delta,null);assert.equal(change.label,'暂无基期记录');
 change=comparisonChange({value:0,count:1},{value:0,count:1});assert.equal(change.direction,'equal');
 let g=comparisonGeometry({value:100},{value:50});assert.equal(g.current.width,300);assert.equal(g.base.width,150);assert.equal(g.zero,10);
 g=comparisonGeometry({value:-2000},{value:1000});assert.equal(g.zero,210);assert.equal(g.current.x,10);assert.equal(g.current.width,200);assert.equal(g.base.x,210);assert.equal(g.base.width,100);
 for(const [a,b]of [[0,0],[-100,-200],[100,0],[0,-100]]){g=comparisonGeometry({value:a},{value:b});for(const key of ['current','base']){assert.ok(Number.isFinite(g[key].x));assert.ok(Number.isFinite(g[key].width));assert.ok(g[key].x>=10&&g[key].x+g[key].width<=310.00001);}}
 flow='expense';assert.equal(activeComparisonMetric(),'expense');flow='';comparisonMetric='expense';
 html=annualReportContent();assert.ok(html.includes('年度同比'));assert.ok(html.includes('comparison-chart'));assert.equal(JSON.stringify(state),before);
 month='2026-01';assert.equal(monthlyPeriods().previous.start,'2025-12-01');today=()=> '2024-02-29';month='2024-02';assert.equal(monthlyPeriods().priorYear.end,'2023-02-28');
`,context);
console.log('PASS · 同比环比图、同天数比较、退款与待确认排除、收入切换、缺失/零/负基期、共享比例尺和不修改账本');
