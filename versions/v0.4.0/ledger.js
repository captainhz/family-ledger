const channels = ['招商银行信用卡','微信支付','支付宝'];
const categories = ['餐饮','日用购物','交通','居住','教育','医疗','娱乐','其他','工资','资金转移'];
const demo = [
 ['03','房租',2800,'居住',0],['04','盒马鲜生',376.5,'日用购物',1],['06','工资',12800,'工资',0,'income'],
 ['07','学而思',580,'教育',1],['08','滴滴出行',56,'交通',0],['09','家庭晚餐',326,'餐饮',1],
 ['10','宜家家居',689,'日用购物',0],['11','咖啡馆',48,'餐饮',1],['12','电影票',96,'娱乐',1],
 ['13','社区生鲜',128.6,'日用购物',0],['14','叮咚买菜',86.5,'日用购物',1]
].map(([day,name,yuan,category,member,type='expense'],i)=>({id:'demo-'+i,date:'2026-11-'+day,name,cents:Math.round(yuan*100),category,member:['我','家人'][member],scope:'家庭',type,source:channels[i%3],status:'posted'}));
const samples = [
 ['交易日期,交易摘要,交易金额,交易类型,卡号后四位,交易单号','2026-11-14,星巴克,38.00,消费,1234,CMB-101','2026-11-14,信用卡还款,1200,还款,1234,CMB-102','2026-11-14,联合商贸,69.00,消费,1234,CMB-103'],
 ['交易时间,交易对方,商品,收/支,金额(元),支付方式,交易状态,交易单号','2026-11-14 09:02:00,星巴克,咖啡,支出,¥38.00,招商银行信用卡(1234),支付成功,WX-101','2026-11-14 11:20:00,盒马鲜生,生鲜,支出,¥128.60,零钱,支付成功,WX-102'],
 ['交易时间,交易对方,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号','2026-11-14 12:00:00,滴滴出行,打车,支出,28.20,余额,交易成功,ALI-101','2026-11-14 13:00:00,信用卡还款,还款,不计收支,1200,招商银行信用卡(1234),交易成功,ALI-102']
].map(lines=>lines.join('\n'));
function splitCSV(text, sep) {
 const rows=[]; let row=[], cell='', quoted=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='"' && (quoted || !cell)){if(quoted && text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
  else if(!quoted && c===sep){row.push(cell.trim());cell='';}
  else if(!quoted && /[\r\n]/.test(c)){if(c==='\r' && text[i+1]==='\n')i++;row.push(cell.trim());rows.push(row);row=[];cell='';}
  else cell+=c;
 }
 if(quoted) throw Error('CSV 存在未闭合的引号。');
 if(row.length || cell)rows.push([...row,cell.trim()]);
 return rows;
}
function suggest(name, type, rules) {
 if(type==='transfer')return ['资金转移',1];
 if(Object.hasOwn(rules,name))return [typeof rules[name]==='string'?rules[name]:rules[name].category,1];
 const patterns=[['餐饮',/星巴克|咖啡|餐厅|外卖|麦当劳/],['日用购物',/盒马|超市|买菜|京东|淘宝/],['交通',/滴滴|地铁|公交/],['工资',/工资|薪资/],['居住',/房租|物业|电费/]];
 const match=patterns.find(([,pattern])=>pattern.test(name));
 return match?[match[0],.95]:['其他',.42];
}
function parseBill(text, source, member, scope, rules) {
 const cols=[['交易时间','交易日期','交易创建时间','日期','date'],['交易对方','交易摘要','交易描述','商户名称','商户','摘要','name'],['金额(元)','金额（元）','金额','交易金额','人民币金额','amount']];
 const rows=splitCSV(text.replace(/^\uFEFF/,''),text.split(/\r?\n/).some(line=>line.includes('\t')&&/交易时间|交易日期/.test(line))?'\t':',');
 const index=rows.findIndex(row=>cols.every(group=>row.some(c=>group.includes(c))));
 if(index<0)throw Error('找不到账单表头。需包含日期、商户或摘要、金额三列，可先下载样例。');
 const header=rows[index]; const entries=[], issues=[];
 rows.slice(index+1).forEach((row,i)=>{
  if(!row.some(Boolean)||/^[-＝=]{3,}|^合计|^共\s*\d/.test(row[0]))return;
  const get=(...keys)=>row[header.findIndex(c=>keys.includes(c))]||'';
  const date=get(...cols[0]).replaceAll('/','-').match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const day=date&&[date[1],date[2].padStart(2,'0'),date[3].padStart(2,'0')].join('-');
  const time=get(...cols[0]).match(/(?:T|\s+)([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?/);
  const paidAt=time?time[1].padStart(2,'0')+':'+time[2]+(time[3]?':'+time[3]:''):'';
  const name=get(...cols[1])||get('商品','商品说明');
  const raw=get(...cols[2]).replace(/[¥￥,元\s]/g,'');
  const cents=Math.round(Math.abs(Number(raw))*100);
  const direction=get('收/支','收支','交易类型','type');
  const state=get('交易状态','状态');
  if(/失败|关闭|撤销|待支付|未支付/.test(state)){issues.push(`记录 ${i+1} · 跳过 ${state}`);return;}
  if(!day||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day||!name||!/^[-+]?\d+(\.\d{1,2})?$/.test(raw)||!Number.isSafeInteger(cents)||!cents){issues.push(`记录 ${i+1} · 日期、商户或金额无效`);return;}
  const payment=get('支付方式','收/付款方式','付款方式');
  const card=get('卡号后四位','卡号末四位')||payment.match(/(?:招商|招行).*?(\d{4})(?:\D|$)/)?.[1]||'';
  const type=/信用卡还款|还款|转账|提现|充值|不计收支/.test(name+' '+direction)?'transfer':/退款|退货/.test(name+' '+direction)||state==='已退款'&&/退款/.test(get('商品','商品说明'))?'refund':/收入|工资|income/.test(name+' '+direction)?'income':/支出|消费|expense|分期/.test(direction)?'expense':'unknown';
  const [category,confidence]=suggest(name,type,rules);
  entries.push({date:day,paidAt,name,cents,category,subcategory:typeof rules[name]==='object'?rules[name].subcategory||'':'',confidence,member,scope,type,source,card,payment,external:get('交易单号','交易订单号','订单号','交易流水号'),status:confidence>=.9&&type!=='unknown'?'posted':'pending'});
 });
 return {entries,issues};
}
function duplicateCandidates(entry, entries) {
 const normalize=name=>name.normalize('NFKC').replace(/^(微信支付|支付宝)[-－·\s]*/,'').replace(/\s/g,'').toLowerCase();
 return entries.filter(t=>{
  if(t.id===entry.id||t.member!==entry.member||t.type!==entry.type||t.cents!==entry.cents)return false;
  const sameDay=t.date===entry.date;
  const crossDay=t.source!==entry.source&&[t.source,entry.source].includes(channels[0])&&Math.abs(Date.parse(t.date)-Date.parse(entry.date))<=3*86400000;
  if(!sameDay&&!crossDay)return false;
  const sameName=normalize(t.name)===normalize(entry.name);
  const sameCard=entry.card&&t.card===entry.card;
  if(!sameName&&!sameCard)return false;
  if(!sameDay)return true;
  if(!t.paidAt||!entry.paidAt)return true;
  const seconds=time=>{const [h,m,s=0]=time.split(':').map(Number);return h*3600+m*60+s;};
  return Math.abs(seconds(t.paidAt)-seconds(entry.paidAt))<=120;
 });
}
function reconcile(entries, existing) {
 const known=[...existing];
 return entries.map(entry=>{
  const replay=known.find(t=>entry.external&&[t,...(t.linked||[])].some(link=>link.external===entry.external&&link.source===entry.source)&&t.member===entry.member&&t.type===entry.type&&t.cents===entry.cents);
  const candidates=duplicateCandidates(entry,known);
  const transfer=candidates.filter(t=>entry.type==='transfer'&&t.status==='posted'&&t.scope===entry.scope&&t.source!==entry.source&&[t.source,entry.source].includes(channels[0])&&entry.card&&t.card===entry.card);
  const match=replay||(transfer.length===1?transfer[0]:null);
  const possible=!match&&candidates.length>0;
  const result={...entry,id:crypto.randomUUID(),match:match?.id,
   reason:replay?'相同渠道交易单号':match?'信用卡还款来源关联':possible?'收款方、金额与付款时间相同或接近，请核对':entry.type==='transfer'?'资金流转，收支统计排除':entry.status==='pending'?'需要确认分类或收支方向':'按商户规则识别',
   duplicateReview:possible,status:possible?'pending':entry.status};
  if(!match)known.push(result);
  return result;
 });
}
