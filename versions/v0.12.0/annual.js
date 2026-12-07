/* Annual books are date-based views of the shared ledger, never copied expenses. */
let calendarBookYear=today().slice(0,4);
function bookYear(){return (month||today().slice(0,7)).slice(0,4);}
function inBookYear(t){return typeof t.date==='string'&&t.date.slice(0,4)===bookYear();}
function bookYears(){
 const years=new Set([today().slice(0,4),bookYear()]);
 for(const t of [...state.entries,...orderRecords()])if(/^\d{4}-/.test(t.date||''))years.add(t.date.slice(0,4));
 const current=Number(today().slice(0,4)),earliest=Math.min(current,...[...years].map(Number).filter(y=>y>=1900));
 for(let y=earliest;y<=current;y++)years.add(String(y));
 return [...years].sort((a,b)=>Number(b)-Number(a));
}
function yearBookPicker(){return `<div class="year-book-bar"><label><select aria-label="年度账本" onchange="selectYearBook(this.value)">${bookYears().map(year=>`<option value="${year}" ${year===bookYear()?'selected':''}>${year} 年账本${year===today().slice(0,4)?' · 本年':''}</option>`).join('')}</select></label><small>按日期自动归档</small></div>`;}
function selectYearBook(year){if(!/^\d{4}$/.test(year))return;month=year+'-'+(month?.slice(5,7)||today().slice(5,7));reviewFilter='all';reviewSelected.clear();render();}
function selectBookMonth(value){if(!/^(0[1-9]|1[0-2])$/.test(value))return;month=bookYear()+'-'+value;render();}
function syncCalendarBook(){const year=today().slice(0,4);if(year===calendarBookYear)return false;if(bookYear()===calendarBookYear)month=today().slice(0,7);calendarBookYear=year;return true;}
function matchesLedgerFilters(t){return (!paymentFilter||paymentChannel(t)===paymentFilter)&&(!member||t.member===member)&&(!accountFilter||t.accountId===accountFilter||t.toAccountId===accountFilter)&&(!categoryFilter||t.category===categoryFilter)&&(!subcategoryFilter||t.subcategory===subcategoryFilter)&&(!scopeFilter||t.scope===scopeFilter)&&(!flow||t.type===flow||(flow==='expense'&&t.type==='refund'));}
function financialRows(start,end){return state.entries.filter(t=>t.status==='posted'&&['income','expense','refund'].includes(t.type)&&t.date>=start&&t.date<=end&&matchesLedgerFilters(t));}
function financialTotals(rows){const sum=kind=>rows.filter(t=>t.type===kind).reduce((n,t)=>n+t.cents,0);const income=sum('income'),gross=sum('expense'),refund=sum('refund');return {income,gross,refund,expense:gross-refund,balance:income-gross+refund,count:rows.length};}
function lastMonthDay(year,mon){return new Date(Date.UTC(Number(year),Number(mon),0)).getUTCDate();}
function endOnDay(year,mon,day){return String(year).padStart(4,'0')+'-'+String(mon).padStart(2,'0')+'-'+String(Math.min(day,lastMonthDay(year,mon))).padStart(2,'0');}
function shiftedMonth(key,offset){const index=Number(key.slice(0,4))*12+Number(key.slice(5,7))-1+offset;return String(Math.floor(index/12)).padStart(4,'0')+'-'+String(index%12+1).padStart(2,'0');}
function monthlyPeriods(key=month){
 const current=key===today().slice(0,7),day=current?Number(today().slice(8)):31,previous=shiftedMonth(key,-1),priorYear=String(Number(key.slice(0,4))-1).padStart(4,'0')+key.slice(4);
 const range=k=>({start:k+'-01',end:endOnDay(k.slice(0,4),k.slice(5,7),current?day:lastMonthDay(k.slice(0,4),k.slice(5,7)))});
 return {current:range(key),previous:range(previous),priorYear:range(priorYear),partial:current};
}
function compareValue(current,base,baseCount){
 if(!baseCount)return '暂无基期记录';
 const delta=current-base,amount=(delta>0?'+':'')+money(delta);
 if(base<=0)return amount+'（基期不大于 0，不算百分比）';
 const percent=delta/base*100;return amount+' · '+(percent>0?'+':'')+percent.toFixed(1)+'%';
}
let comparisonMetric='expense';
function activeComparisonMetric(){return flow==='income'?'income':flow==='expense'?'expense':comparisonMetric;}
function selectComparisonMetric(metric){if(!['expense','income'].includes(metric))return;comparisonMetric=metric;render();}
function comparisonMetricPicker(){const selected=activeComparisonMetric();return `<div class="comparison-picker" role="group" aria-label="对比指标">${[['expense','净支出'],['income','收入']].map(([key,label])=>`<button aria-pressed="${selected===key}" class="${selected===key?'selected':''}" ${flow&&flow!==key?'disabled':''} onclick="selectComparisonMetric('${key}')">${label}</button>`).join('')}</div>`;}
function comparisonMetricData(rows,metric){const records=rows.filter(t=>metric==='income'?t.type==='income':['expense','refund'].includes(t.type));return {value:financialTotals(records)[metric],count:records.length};}
function comparisonChange(current,base){
 if(!current.count||!base.count)return {label:!current.count?'暂无本期记录':'暂无基期记录',direction:'none',delta:null,percent:null};
 const delta=current.value-base.value,percent=base.value>0?delta/base.value*100:null;
 return {label:delta===0?'持平':delta>0?'增加':'减少',direction:delta===0?'equal':delta>0?'up':'down',delta,percent};
}
function comparisonGeometry(current,base){
 const low=Math.min(0,current.value,base.value),high=Math.max(0,current.value,base.value),range=high-low||1;
 const x=value=>10+(value-low)/range*300,zero=x(0);
 const bar=item=>({x:Math.min(zero,x(item.value)),width:Math.abs(x(item.value)-zero)});
 return {zero,current:bar(current),base:bar(base)};
}
function comparisonCard(title,currentRows,baseRows,currentPeriod,basePeriod,currentLabel='本期',baseLabel='基期'){
 const metric=activeComparisonMetric(),label=metric==='income'?'收入':'净支出',current=comparisonMetricData(currentRows,metric),base=comparisonMetricData(baseRows,metric),change=comparisonChange(current,base),geometry=comparisonGeometry(current,base);
 const arrow={up:'↗',down:'↘',equal:'＝',none:'—'}[change.direction],tone=change.direction==='none'||change.direction==='equal'?'neutral':((metric==='income')===(change.direction==='up')?'green':'amber');
 const summary=change.delta===null?change.label:change.direction==='equal'?'金额持平':change.label+' '+money(Math.abs(change.delta));
 const percent=change.percent===null?'':(change.percent>0?'+':'')+change.percent.toFixed(1)+'%';
 const periodText=p=>p.start+' 至 '+p.end;
 const chartLabel=label+'：'+currentLabel+(current.count?money(current.value):'暂无记录')+'，'+baseLabel+(base.count?money(base.value):'暂无记录')+'。'+summary+(percent?'，'+percent:'');
 const bar=(key,y,color)=>{const item=key==='current'?current:base,g=geometry[key];return !item.count?`<text x="10" y="${y+13}" fill="#7b8580" font-size="11">暂无该指标记录</text>`:g.width===0?`<circle cx="${geometry.zero}" cy="${y+9}" r="3" fill="${color}"/>`:`<rect x="${g.x}" y="${y}" width="${g.width}" height="18" rx="4" fill="${color}"/>`;};
 return `<article class="comparison-card"><div class="comparison-title"><h3>${esc(title)}</h3><span class="change-badge ${tone}"><span aria-hidden="true">${arrow}</span> ${percent||esc(change.label)}</span></div><div class="comparison-key"><span><i class="comparison-dot current"></i>${esc(currentLabel)} · ${label}<small>${esc(periodText(currentPeriod))}</small></span><strong>${current.count?money(current.value):'—'}</strong></div><div class="comparison-key"><span><i class="comparison-dot base"></i>${esc(baseLabel)} · ${label}<small>${esc(periodText(basePeriod))}</small></span><strong>${base.count?money(base.value):'—'}</strong></div><svg class="comparison-chart" width="100%" height="72" viewBox="0 0 320 72" role="img" aria-label="${esc(chartLabel)}"><title>${esc(chartLabel)}</title><line x1="${geometry.zero}" x2="${geometry.zero}" y1="2" y2="70" stroke="#d0d9d3" stroke-width="1"/>${bar('current',8,'#2f6b57')}${bar('base',44,'#a9b9c8')}</svg><div class="comparison-caption">${esc(summary)}${change.delta!==null&&base.value<=0?' · 基期不大于 0，仅比较金额':''}${current.value<0||base.value<0?' · 负值表示退款超过支出':''}</div></article>`;
}
function monthComparisonCharts(key=month){const p=monthlyPeriods(key),current=financialRows(p.current.start,p.current.end);return `<div class="comparison-grid">${[['previous','较上月 · 环比','上月'],['priorYear','较去年同月 · 同比','去年同月']].map(([id,title,label])=>comparisonCard(title,current,financialRows(p[id].start,p[id].end),p.current,p[id],'本月',label)).join('')}</div><small class="comparison-note">${p.partial?'比较截至今天的相同天数。':'按完整月份比较。'}退款冲减发生月份支出；无记录不代表账单完整。</small>`;}
function monthlyComparisonView(){return `<section class="box spaced"><h2>本月环比与同比</h2>${comparisonMetricPicker()}${monthComparisonCharts()}</section>`;}
function annualComparisonView(){const d=annualReportData(),basePeriod={start:String(Number(d.year)-1)+'-01-01',end:d.priorEnd};return `<section class="box spaced"><h2>年度同比</h2>${comparisonMetricPicker()}${comparisonCard('较去年'+(d.period.partial?'同期':'全年'),d.rows,financialRows(basePeriod.start,basePeriod.end),d.period,basePeriod,'本年','去年')}<small class="comparison-note">${d.period.partial?'本年与去年按相同截止日期比较。':'比较完整年度。'}沿用当前筛选。</small></section>`;}
function annualPeriod(year=bookYear()){
 const current=year===today().slice(0,4);return {start:year+'-01-01',end:current?today():year+'-12-31',partial:current,future:year>today().slice(0,4)};
}
function annualReportData(){
 const year=bookYear(),period=annualPeriod(year),rows=period.future?[]:financialRows(period.start,period.end),totals=financialTotals(rows),lastYear=String(Number(year)-1).padStart(4,'0');
 const priorEnd=endOnDay(lastYear,period.end.slice(5,7),Number(period.end.slice(8))),priorRows=period.future?[]:financialRows(lastYear+'-01-01',priorEnd);
 const months=Array.from({length:12},(_,index)=>{
  const key=year+'-'+String(index+1).padStart(2,'0'),ranges=monthlyPeriods(key),end=ranges.current.end;
  const monthRows=key>period.end.slice(0,7)?[]:financialRows(key+'-01',end),result=financialTotals(monthRows),previousRows=financialRows(ranges.previous.start,ranges.previous.end),yearRows=financialRows(ranges.priorYear.start,ranges.priorYear.end);
  return {key,...result,mom:compareValue(result.expense,financialTotals(previousRows).expense,previousRows.length),yoy:compareValue(result.expense,financialTotals(yearRows).expense,yearRows.length),future:key>today().slice(0,7)};
 });
 const groups=[...new Set(rows.filter(t=>t.type!=='income').map(t=>t.category))].map(category=>({category,...financialTotals(rows.filter(t=>t.category===category&&t.type!=='income'))})).sort((a,b)=>b.expense-a.expense);
 return {year,period,rows,totals,priorEnd,prior:financialTotals(priorRows),months,groups};
}
function annualReportContent(){return phoneAnnualContent();}
function annualView(){return bookTabs()+filters(true)+annualReportContent()+'<button class="full-width spaced" onclick="exportAnnualReport()">下载年度总结</button>';}
function openAnnualMonth(key){month=key;go('home');}
function exportAnnualReport(){
 const content=annualReportContent().replace(/<button[^>]*>(.*?)<\/button>/g,'$1').replace(/<details class="(month-row|history-year)"[^>]*>/g,'<details class="$1" open>').replace(/<div class="comparison-picker"[\s\S]*?<\/div>/g,'');
 const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+bookYear()+' 年家庭账本总结</title><style>body{font:15px system-ui,sans-serif;max-width:900px;margin:24px auto;padding:16px;color:#193c34}section{margin:20px 0;padding:16px;border:1px solid #ddd;border-radius:12px}.cards{display:flex;gap:12px;flex-wrap:wrap}.cards>div{padding:16px;border:1px solid #ddd;border-radius:10px}.metric{font-size:24px;margin:12px 0}small{display:block;color:#657878;margin:6px 0}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:10px;border-bottom:1px solid #ddd}.annual-table-wrap{overflow:auto}.setting-row{display:flex;justify-content:space-between;border-bottom:1px solid #eee;padding:12px 0}.year-hero{background:#2f6b57;color:white;padding:20px;border-radius:16px}.year-hero small{color:#e0ece3}.big{font-size:30px;font-weight:700;margin:8px 0 16px}.year-values{display:flex;justify-content:space-between;gap:12px}.year-values strong{display:block;margin-top:5px}.month-row{border:1px solid #ddd;border-radius:12px;padding:14px;margin:8px 0}.month-row summary strong{display:block}.month-body{font-size:13px;line-height:1.7}.annual-compare{border-top:1px solid #ddd;padding:14px 0}.comparison-title,.comparison-key{display:flex;justify-content:space-between;gap:12px;align-items:center}.comparison-card{margin:12px 0;padding:14px;border:1px solid #e3e8e1;border-radius:12px}.comparison-title h3{margin:0}.comparison-key{margin-top:12px;font-size:12px}.comparison-key strong{white-space:nowrap}.comparison-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;background:#2f6b57}.comparison-dot.base{background:#a9b9c8}.comparison-chart{display:block;max-width:100%}.change-badge{font-size:12px}.comparison-caption,.comparison-note{font-size:12px;color:#657878}</style><h1>'+bookYear()+' 年家庭账本总结</h1>'+content+'</html>';
 const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download=bookYear()+'年家庭账本总结.html';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function annualHistoryView(){
 const selected=Number(bookYear()),period=annualPeriod(),years=bookYears().filter(y=>Number(y)<=selected).slice(0,5);
 return `<section class="box spaced"><h2>历年收支对比</h2><p>${period.partial?'各年均按相同月日截止。':'比较各完整年度。'}点击年份查看同比图。</p>${years.map(year=>{const currentPeriod={start:year+'-01-01',end:endOnDay(year,period.end.slice(5,7),Number(period.end.slice(8)))},previous=String(Number(year)-1),basePeriod={start:previous+'-01-01',end:endOnDay(previous,period.end.slice(5,7),Number(period.end.slice(8)))},rows=financialRows(currentPeriod.start,currentPeriod.end),total=financialTotals(rows);return `<details class="history-year"><summary><strong>${year} 年</strong><small>收入 ${money(total.income)} · 净支出 ${money(total.expense)}</small></summary>${comparisonCard(year+' 年同比',rows,financialRows(basePeriod.start,basePeriod.end),currentPeriod,basePeriod,year+' 年',previous+' 年')}</details>`;}).join('')}</section>`;
}
