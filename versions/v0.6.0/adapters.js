// Versioned field dictionaries. Missing identifiers are never used to discard a row.
const billAdapters={
 '招商银行信用卡':{version:'cmb-csv-1',date:['交易日期','交易日','交易时间','日期'],posted:['记账日期','记账日','入账日期'],name:['交易摘要','交易描述','商户名称','摘要'],amount:['人民币金额','交易金额','记账金额','金额'],direction:['交易类型','收支类型','收/支']},
 '微信支付':{version:'wechat-csv-1',date:['交易时间','交易日期','日期'],posted:[],name:['交易对方','商户名称','交易摘要'],amount:['金额(元)','金额（元）','金额'],direction:['收/支','收支','交易类型']},
 '支付宝':{version:'alipay-csv-1',date:['交易时间','交易创建时间','创建时间','交易日期','日期'],posted:[],name:['交易对方','对方名称','商户名称','交易摘要'],amount:['金额','金额(元)','金额（元）','交易金额'],direction:['收/支','收支','资金状态','交易类型']}
};
function billDate(value,statementMonth=''){
 let raw=value.trim().replace(/^([0-9]{4})([0-9]{2})([0-9]{2})$/, '$1-$2-$3').replace(/[年月/.]/g,'-').replace('日','');
 if(/^\d{1,2}-\d{1,2}(?:$|\s)/.test(raw)&&/^\d{4}-\d{2}$/.test(statementMonth)){
  const m=Number(raw.split('-')[0]), cutoff=Number(statementMonth.slice(5));
  raw=(Number(statementMonth.slice(0,4))-(m>cutoff?1:0))+'-'+raw;
 }
 const match=raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
 if(!match)return null;
 const day=match[1]+'-'+match[2].padStart(2,'0')+'-'+match[3].padStart(2,'0');
 if(!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day)return null;
 if(match[4]&&(Number(match[4])>23||Number(match[5])>59||Number(match[6]||0)>59))return null;
 return {day,time:match[4]?match[4].padStart(2,'0')+':'+match[5]+(match[6]?':'+match[6]:''):''};
}
function detectBillTable(text,source,mapping){
 const adapter=billAdapters[source];
 const normalize=cell=>cell.trim().replace(/^\uFEFF/,'').replace(/\s/g,'').replace('（','(').replace('）',')');
 const rowsBySeparator=[',','\t',';'].map(separator=>splitCSV(text.replace(/^\uFEFF/,''),separator));
 if(mapping){
  const rows=rowsBySeparator[mapping.separator||0];
  return {rows,index:mapping.header,header:rows[mapping.header],adapter,mapping};
 }
 for(const rows of rowsBySeparator){
  const index=rows.findIndex(row=>[adapter.date,adapter.name,adapter.amount].every(group=>row.some(cell=>group.map(normalize).includes(normalize(cell)))));
  if(index>=0)return {rows,index,header:rows[index],adapter};
 }
 throw Error('未识别到表头，请使用下方字段映射，或下载本渠道样例。');
}
function parseBill(text,source,member,scope,rules,options={}){
 const {rows,index,header,adapter,mapping}=detectBillTable(text,source,options.mapping);
 const normalize=cell=>cell.trim().replace(/\s/g,'').replace('（','(').replace('）',')');
 const entries=[],issues=[];
 for(const [offset,row] of rows.slice(index+1).entries()){
  const line=index+offset+2;
  if(!row.some(Boolean)||/^[-＝=]{3,}|^合计|^共\s*\d|^导出时间|^温馨提示/.test(row[0]))continue;
  const get=keys=>row[header.findIndex(c=>keys.map(normalize).includes(normalize(c)))]?.trim()||'';
  const mapped=(key,keys)=>mapping&&Number.isInteger(mapping[key])?row[mapping[key]]?.trim()||'':get(keys);
  const rawDate=mapped('date',adapter.date), date=billDate(rawDate,options.statementMonth);
  const name=mapped('name',adapter.name);
  const raw=mapped('amount',adapter.amount).replace(/[¥￥,元\s]/g,'');
  const cents=Math.round(Math.abs(Number(raw))*100);
  const status=get(['交易状态','当前状态','状态']);
  if(/失败|关闭|撤销|待支付|未支付|处理中/.test(status)){issues.push('第 '+line+' 行 · 已跳过 '+status);continue;}
  if(!date||!name||!/^[-+]?\d+(\.\d{1,2})?$/.test(raw)||!Number.isSafeInteger(cents)||!cents){
   issues.push('第 '+line+' 行 · 日期、收款方或金额无效'+(!date&&/^\d{1,2}[/-]/.test(rawDate)?'，月日格式需选择账单月份':''));continue;
  }
  const direction=mapped('direction',adapter.direction), product=get(['商品','商品说明','交易备注','备注']);
  const payment=get(['支付方式','收/付款方式','付款方式','收付款方式']);
  const card=(get(['卡号后四位','卡号末四位','卡号','信用卡卡号'])||payment).match(/(\d{4})\D*$/)?.[1]||'';
  const posted=billDate(get(adapter.posted),options.statementMonth)?.day||'';
  let type='unknown';
  if(/信用卡还款|自动还款|还款入账/.test(name+' '+product)||/^还款$/.test(direction))type='transfer';
  else if(/退款|退货|退回/.test(name+' '+direction+' '+product))type='refund';
  else if(/支出|消费|扣款/.test(direction))type='expense';
  else if(/收入|收款|工资/.test(direction+' '+name))type='income';
  else if(source===channels[0]&&Number(raw)>0)type='expense';
  // Bank credits, third-party transfers and non-counted records need an explicit decision.
  if(/不计收支|不计收\/支/.test(direction)&&type!=='transfer'&&type!=='refund')type='unknown';
  const [category,confidence]=suggest(name,type,rules);
  const currency=get(['人民币金额'])?'CNY':get(['币种','交易币种','货币'])||'CNY';
  const reasons=[];
  if(type==='unknown')reasons.push('收支方向待确认');
  if(!['CNY','人民币','RMB','156'].includes(currency))reasons.push('外币待换算');
  if(/分期/.test(name+' '+product))reasons.push('分期本金与手续费待核对');
  if(type==='refund')reasons.push('退款待关联原消费');
  if(type==='transfer')reasons.push('还款账户待配对');
  entries.push({sourceType:type,sourceCents:cents,date:date.day,paidAt:date.time,postedDate:posted,name,cents,category,
   subcategory:typeof rules[name]==='object'?rules[name].subcategory||'':'',confidence,member,scope,type,source,card,payment,
   currency:['人民币','RMB','156'].includes(currency)?'CNY':currency,
   external:get(['交易单号','交易订单号','订单号','交易流水号','交易号']),
   originalExternal:get(['原交易单号','原订单号','原交易号']),note:product,
   adapter:adapter.version,sourceLine:line,rawFields:Object.fromEntries(header.map((key,i)=>[key,row[i]||''])),
   reviewReasons:reasons,status:confidence>=.9&&!reasons.length?'posted':'pending'});
 }
 return {entries,issues,adapter:adapter.version,total:rows.length-index-1,header};
}
function sourceIdentity(t){
 return t.external?[t.source,t.member,t.source===channels[0]?t.card||t.accountId||'':'',t.external,(t.sourceType||t.type)==='refund'?'refund':'payment'].join('|'):'';
}
