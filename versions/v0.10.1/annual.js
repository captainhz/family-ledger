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
function yearBookPicker(){return `<div class="year-book-bar"><label>年度账本<select aria-label="年度账本" onchange="selectYearBook(this.value)">${bookYears().map(year=>`<option value="${year}" ${year===bookYear()?'selected':''}>${year} 年账本${year===today().slice(0,4)?' · 本年':''}</option>`).join('')}</select></label><small>按账目日期自动归档<br>分类与成员全家共用</small></div>`;}
function selectYearBook(year){if(!/^\d{4}$/.test(year))return;month=year+'-'+(month?.slice(5,7)||today().slice(5,7));reviewFilter='all';reviewSelected.clear();render();}
function selectBookMonth(value){if(!/^(0[1-9]|1[0-2])$/.test(value))return;month=bookYear()+'-'+value;render();}
function syncCalendarBook(){const year=today().slice(0,4);if(year===calendarBookYear)return false;if(bookYear()===calendarBookYear)month=today().slice(0,7);calendarBookYear=year;return true;}
function matchesLedgerFilters(t){return (!paymentFilter||paymentChannel(t)===paymentFilter)&&(!member||t.member===member)&&(!accountFilter||t.accountId===accountFilter||t.toAccountId===accountFilter)&&(!categoryFilter||t.category===categoryFilter)&&(!subcategoryFilter||t.subcategory===subcategoryFilter)&&(!scopeFilter||t.scope===scopeFilter);}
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
function monthlyComparisonView(){
 const periods=monthlyPeriods(),current=financialTotals(financialRows(periods.current.start,periods.current.end));
 return `<section class="box spaced"><h2>本月环比与同比</h2><p>${esc(periods.current.start)} 至 ${esc(periods.current.end)}${periods.partial?'，比较上月及去年同月的相同天数。':'，比较完整月份。'}</p>${[['previous','较上月 · 环比'],['priorYear','较去年同月 · 同比']].map(([key,label])=>{const period=periods[key],base=financialTotals(financialRows(period.start,period.end));return `<div class="annual-compare"><strong>${label}</strong><small>基期 ${period.start} 至 ${period.end}</small><div>净支出 ${esc(compareValue(current.expense,base.expense,base.count))}</div><div>收入 ${esc(compareValue(current.income,base.income,base.count))}</div></div>`;}).join('')}<small>按当前成员、渠道及分类筛选，仅统计已确认收支；退款冲减发生月份支出。没有记录不代表账单完整。</small></section>`;
}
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
function annualReportContent(){
 const {year,period,rows,totals,prior,priorEnd,months,groups}=annualReportData();
 const pending=state.entries.filter(t=>inBookYear(t)&&t.status==='pending'&&matchesLedgerFilters(t)).length,future=state.entries.filter(t=>inBookYear(t)&&t.status==='posted'&&t.date>period.end&&matchesLedgerFilters(t)).length;
 const rate=totals.income>0?((totals.balance/totals.income)*100).toFixed(1)+'%':'—';
 return `<p>${period.start} 至 ${period.end}${period.future?' · 未来年度尚未统计':period.partial?' · 本年截至今日':' · 全年记录'}。${member?'成员：'+esc(member):'全部成员'}${paymentFilter?' · '+esc(paymentFilter):''}。沿用当前分类及归属筛选。</p><div class="cards"><div class="box dark">年度结余<div class="metric">${money(totals.balance)}</div><small>结余率 ${rate}</small></div><div class="box">年度净支出<div class="metric">${money(totals.expense)}</div><small>退款冲减 ${money(totals.refund)}</small></div><div class="box">年度收入<div class="metric">${money(totals.income)}</div><small>${totals.count} 笔已确认收支</small></div></div>
 <section class="box spaced"><h2>年度总结</h2><p>本账期已记收入 ${money(totals.income)}，净支出 ${money(totals.expense)}，结余 ${money(totals.balance)}。${groups.length?'净支出最高的分类是“'+esc(groups[0].category)+'”，共 '+money(groups[0].expense)+'。':'尚无支出分类记录。'}</p><small>${pending} 笔待确认尚未计入${future?'；另有 '+future+' 笔未来日期记录未计入本年截至今日的总结':''}。转账、还款和订单凭证不重复计支出。此总结仅反映已录入数据，不代表全年账单完整。</small></section>
 <section class="box spaced"><h2>年度同比</h2><p>对比 ${Number(year)-1}-01-01 至 ${priorEnd}${period.partial?'（去年同期）':'（上一完整年度）'}</p><div class="annual-compare">净支出 ${esc(compareValue(totals.expense,prior.expense,prior.count))}</div><div class="annual-compare">收入 ${esc(compareValue(totals.income,prior.income,prior.count))}</div><div class="annual-compare">结余 ${esc(compareValue(totals.balance,prior.balance,prior.count))}</div></section>
 <section class="box spaced"><h2>每月收支与变化</h2><p>当月按截至今日的相同天数比较；1 月环比衔接上年 12 月。未来月份不计入总结，表格可左右滑动。</p><div class="annual-table-wrap"><table class="annual-table"><thead><tr><th>月份</th><th>收入</th><th>净支出</th><th>结余</th><th>支出环比</th><th>支出同比</th></tr></thead><tbody>${months.map(row=>`<tr><td><button onclick="openAnnualMonth('${row.key}')">${Number(row.key.slice(5))} 月</button>${row.future?'<small>未来月份</small>':''}</td><td>${money(row.income)}</td><td>${money(row.expense)}</td><td>${money(row.balance)}</td><td>${row.future?'—':esc(row.mom)}</td><td>${row.future?'—':esc(row.yoy)}</td></tr>`).join('')}</tbody></table></div></section>
${annualHistoryView()}
 <section class="box spaced"><h2>年度支出分类</h2>${groups.map(group=>`<div class="setting-row"><strong>${esc(group.category||'未分类')}</strong><span>${money(group.expense)}</span></div>`).join('')||'<p>暂无记录。</p>'}</section>
 <section class="box spaced"><h2>成员年度收支</h2>${familyMembers().filter(m=>!member||m===member).map(m=>{const sum=financialTotals(rows.filter(t=>t.member===m));return `<div class="setting-row"><strong>${esc(m)}</strong><div><small>收入 ${money(sum.income)}</small><small>净支出 ${money(sum.expense)}</small></div></div>`;}).join('')}</section>`;
}
function annualView(){return title(bookYear()+' 年度总结','查看全年收支、同期变化和成员消费。','<button onclick="exportAnnualReport()">下载总结</button>')+bookTabs()+filters(true)+annualReportContent();}
function openAnnualMonth(key){month=key;go('home');}
function exportAnnualReport(){
 const content=annualReportContent().replace(/<button[^>]*>(.*?)<\/button>/g,'$1');
 const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+bookYear()+' 年家庭账本总结</title><style>body{font:15px system-ui,sans-serif;max-width:900px;margin:24px auto;padding:16px;color:#193c34}section{margin:20px 0;padding:16px;border:1px solid #ddd;border-radius:12px}.cards{display:flex;gap:12px;flex-wrap:wrap}.cards>div{padding:16px;border:1px solid #ddd;border-radius:10px}.metric{font-size:24px;margin:12px 0}small{display:block;color:#657878;margin:6px 0}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:10px;border-bottom:1px solid #ddd}.annual-table-wrap{overflow:auto}.setting-row{display:flex;justify-content:space-between;border-bottom:1px solid #eee;padding:12px 0}</style><h1>'+bookYear()+' 年家庭账本总结</h1>'+content+'</html>';
 const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download=bookYear()+'年家庭账本总结.html';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function annualHistoryView(){
 const selected=Number(bookYear()),period=annualPeriod(),years=bookYears().filter(y=>Number(y)<=selected).slice(0,5);
 return `<section class="box spaced"><h2>历年收支对比</h2><p>${period.partial?'各年均比较 1 月 1 日至 '+period.end.slice(5).replace('-',' 月 ')+' 日，避免本年与去年全年混比。':'比较各完整年度。'}沿用当前筛选。</p>${years.map(year=>{const end=endOnDay(year,period.end.slice(5,7),Number(period.end.slice(8))),rows=financialRows(year+'-01-01',end),total=financialTotals(rows),previous=Number(year)-1,base=financialTotals(financialRows(previous+'-01-01',endOnDay(previous,period.end.slice(5,7),Number(period.end.slice(8)))));return `<div class="annual-compare"><strong>${year} 年</strong><div>收入 ${money(total.income)} · 净支出 ${money(total.expense)}</div><div>结余 ${money(total.balance)}</div><small>净支出较上年：${esc(compareValue(total.expense,base.expense,base.count))}</small></div>`;}).join('')}</section>`;
}
