const clone=x=>JSON.parse(JSON.stringify(x));
const pad=n=>String(n).padStart(2,'0');
const today=()=>{const d=new Date();return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;};
const id=()=>`mp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,12)}`;
const money=c=>'¥'+(Number(c||0)/100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g,',');
const channels=['支付宝','微信','银行卡'];
const kind=c=>c.kind||(/工资|薪资|奖金|利息|收入|红包/.test(c.name)?'income':'expense');
const ordered=rows=>(rows||[]).map((v,i)=>({...v,_index:i})).filter(v=>!v.deleted).sort((a,b)=>Number(b.active)-Number(a.active)||(a.order||a._index+1)-(b.order||b._index+1));
function empty(username='我'){return {schemaVersion:2,entries:[],members:[username],accounts:[],batches:[],recurring:[],rules:{},budgets:{},preferences:{},accountAliases:{},merchantAliases:{},taxonomy:[...Object.entries({'餐饮':['买菜','外卖','饮料咖啡'],'日用购物':['日用品','家居'],'交通':['公交地铁','打车','停车费'],'居住':['水电','物业'],'养娃':['玩具','奶粉','用品'],'医疗':['药品'],'娱乐':['电影'],'其他':[],'工资':[]}).map(([name,children])=>({name,kind:name==='工资'?'income':'expense',active:true,children:children.map(name=>({name,active:true}))})),{name:'资金转移',active:true,children:[]}]};}
function payment(t,data){if(channels.includes(t.paymentChannel))return t.paymentChannel;const hint=(t.source||'')+(t.payment||'')+(data.accounts.find(a=>a.id===t.accountId)?.type||'');return /支付宝/.test(hint)?'支付宝':/微信/.test(hint)?'微信':/银行|信用卡|储蓄|借记/.test(hint)?'银行卡':'';}
function members(data,user){return [...new Set([...data.members,...(user?.roster||[]).map(u=>u.username),...(user?[user.username]:[])])];}
function categories(data,type){return ordered(data.taxonomy).filter(c=>c.active&&c.name!=='资金转移'&&kind(c)===type);}
function validCategory(data,t){const c=categories(data,t.type==='income'?'income':'expense').find(c=>c.name===t.category);return !!c&&(!t.subcategory||(c.children||[]).some(x=>x.active&&!x.deleted&&x.name===t.subcategory));}
const realDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
function cents(value){if(!/^\d+(\.\d{1,2})?$/.test(String(value)))throw Error('金额请输入正数，最多两位小数');const v=Math.round(Number(value)*100);if(v<=0||v>99999999900||!Number.isSafeInteger(v))throw Error('金额超出范围');return v;}
function validateEntry(data,t){if(!realDate(t.date))throw Error('请选择有效日期');if(!data.members.includes(t.member))throw Error('请选择家庭成员');if(!Number.isSafeInteger(t.cents)||t.cents<=0||t.cents>99999999900)throw Error('金额无效');if(!['income','expense','refund','transfer'].includes(t.type))throw Error('请确认收支类型');if(!String(t.name||'').trim())throw Error('请填写摘要');if(t.type!=='transfer'&&!validCategory(data,t))throw Error('请选择有效的一级和二级分类');if((t.currency||'CNY')!=='CNY')throw Error('外币请先核对人民币换算金额');}
function duplicateCandidates(t,entries){return entries.filter(x=>x.id!==t.id&&x.member===t.member&&x.cents===t.cents&&x.type===t.type&&(x.currency||'CNY')===(t.currency||'CNY')&&(x.date===t.date||(x.source!==t.source&&/招商银行信用卡/.test((x.source||'')+(t.source||''))&&Math.abs(Date.parse(x.date)-Date.parse(t.date))<=3*86400000)));}
function totals(rows){const sum=type=>rows.filter(t=>t.type===type).reduce((n,t)=>n+t.cents,0),income=sum('income'),expense=sum('expense')-sum('refund');return {income,expense,balance:income-expense,count:rows.length};}
function financial(data,start,end,filter={}){return data.entries.filter(t=>t.status==='posted'&&['income','expense','refund'].includes(t.type)&&t.date>=start&&t.date<=end&&(!filter.member||t.member===filter.member)&&(!filter.channel||payment(t,data)===filter.channel)&&(!filter.category||t.category===filter.category)&&(!filter.subcategory||t.subcategory===filter.subcategory)&&(!filter.type||t.type===filter.type||filter.type==='expense'&&t.type==='refund'));}
function endOnDay(key,day){return key+'-'+pad(Math.min(day,new Date(Date.UTC(Number(key.slice(0,4)),Number(key.slice(5,7)),0)).getUTCDate()));}
function shifted(key,n){const d=new Date(Date.UTC(Number(key.slice(0,4)),Number(key.slice(5,7))-1+n,1));return `${d.getUTCFullYear()}-${pad(d.getUTCMonth()+1)}`;}
function periods(key,now=today()){const partial=key===now.slice(0,7),range=k=>({start:k+'-01',end:endOnDay(k,partial?Number(now.slice(8)):31)});return {current:range(key),previous:range(shifted(key,-1)),prior:range(String(Number(key.slice(0,4))-1)+key.slice(4)),partial};}
function compare(data,a,b,metric='expense',filter={}){const one=r=>{const rows=financial(data,r.start,r.end,filter).filter(t=>metric==='income'?t.type==='income':t.type!=='income');return {value:totals(rows)[metric],count:rows.length,...r};};const current=one(a),base=one(b),delta=current.count&&base.count?current.value-base.value:null;const low=Math.min(0,current.value,base.value),high=Math.max(0,current.value,base.value),span=high-low||1,zero=-low/span*100;for(const item of [current,base]){item.left=Math.min(zero,(item.value-low)/span*100);item.width=Math.abs(item.value/span*100);item.money=item.count?money(item.value):'暂无记录';}return {current,base,zero,change:delta===null?(!current.count?'暂无本期记录':'暂无基期记录'):delta===0?'持平':`${delta>0?'↑ 增加':'↓ 减少'} ${money(Math.abs(delta))}${base.value>0?' · '+(Math.abs(delta)/base.value*100).toFixed(1)+'%':''}`};}
const categoryIcons=require('./category-icons');
const icon=(t,data)=>categoryIcons.icon(t,data);
const categoryVisual=(t,data)=>categoryIcons.presentation(t,data);

function reviewReasons(t){
 const reasons=[];
 if(t.dateDefaulted)reasons.push('日期需要核对');
 if(t.currencyUncertain)reasons.push('币种尚未确认');
 if(!t.reviewAcknowledged&&typeof t.confidence==='number'&&t.confidence<0.8)reasons.push('识别把握较低');
 if(!t.reviewAcknowledged&&t.classificationWarning)reasons.push('分类需要核对');
 return reasons;
}
// Only display fields cross the native view bridge. Never spread a raw ledger row.
function decorate(t,data){return {id:t.id,name:String(t.name||'').slice(0,100),date:t.date,type:t.type,status:t.status,member:t.member,cents:t.cents,category:t.category,subcategory:t.subcategory||'',amount:money(t.cents),sign:t.type==='income'||t.type==='refund'?'+':'−',...categoryVisual(t,data),channel:payment(t,data),categoryLabel:t.category+(t.subcategory?' / '+t.subcategory:''),riskLabel:reviewReasons(t).join(' · ')};}
function entryView(t){const result={};for(const field of ['id','type','name','cents','date','member','scope','category','subcategory','source','currency','status','note','paymentChannel','refundOf','refundUnlinked','dateDefaulted','currencyUncertain'])if(t[field]!==undefined)result[field]=t[field];result.hasEvidence=!!t.evidence;result.orderSummary=String(t.orderSummary||'').slice(0,500);result.riskLabel=reviewReasons(t).join(' · ');return result;}
function sourceIdentity(t){return t.external?JSON.stringify([t.source,t.member,t.source==='招商银行信用卡'?(t.card||t.accountId||''):'',t.external,t.sourceType==='refund'||t.type==='refund'?'refund':'payment']):null;}
function mergeEntries(data,source,target){
 if(!source||!target||source.id===target.id)throw Error('合并账目无效');
 if(!duplicateCandidates(source,data.entries).some(x=>x.id===target.id))throw Error('重复候选已变化，请重新确认');
 if([source,target].some(t=>(t.orderEvidence||[]).length||t.refundOf)||data.entries.some(x=>[source.id,target.id].includes(x.refundOf)))throw Error('账目有关联订单或退款，请先解除关联');
 const links=[],seen=new Map();
 const add=(row,primary=false,depth=0)=>{
  if(depth>12||links.length>2000)throw Error('来源关联过多，请先核对');
  const record={...clone(row)};delete record.linked;delete record.orderEvidence;
  if(primary){record.sourceEntryId=row.sourceEntryId||row.id;delete record.id;}
  const identity=sourceIdentity(record)||record.sourceEntryId&&'row:'+record.sourceEntryId||JSON.stringify(record);
  const old=seen.get(identity);
  if(old){
   if(old.cents!==record.cents||old.type!==record.type)throw Error('相同来源的金额或方向不一致，请先核对');
   if(old.evidence&&record.evidence&&old.evidence!==record.evidence)throw Error('相同来源包含不同截图，请先核对并保留原记录');
   for(const field of ['evidence','external','paidAt','payment','card','accountId','sourceEntryId','sourceType','sourceCents','originalCents'])if(!old[field]&&record[field])old[field]=clone(record[field]);
   if(record.rawFields)old.rawFields={...record.rawFields,...old.rawFields};
  }
  else {seen.set(identity,record);links.push(record);}
  for(const child of row.linked||[])add(child,false,depth+1);
 };
 // Reserve the surviving record, without adding its primary source twice.
 seen.set(sourceIdentity(target)||'row:'+target.id,target);
 for(const row of target.linked||[])add(row);
 add(source,true);
 target.linked=links;
 data.entries=data.entries.filter(x=>x.id!==source.id);
 return data;
}
function orders(data){return data.batches.flatMap(b=>(b.orders||[]).map(o=>({...o,batchId:b.id})));}
function orderCandidates(data,o){return data.entries.filter(t=>t.type==='expense'&&t.cents===o.cents&&t.member===o.member&&(t.currency||'CNY')===(o.currency||'CNY')&&!(t.orderEvidence||[]).length).sort((a,b)=>Math.abs(Date.parse(a.date)-Date.parse(o.date))-Math.abs(Date.parse(b.date)-Date.parse(o.date)));}
function linkOrder(data,orderId,paymentId,category,subcategory){const o=orders(data).find(o=>o.id===orderId&&o.status!=='linked'),t=o&&orderCandidates(data,o).find(t=>t.id===paymentId);if(!t)throw Error('请选择同成员、同币种、同金额且尚未关联的支出');if(!validCategory(data,{type:'expense',category,subcategory}))throw Error('请选择有效支出分类');const next=clone(data),target=next.entries.find(x=>x.id===paymentId);target.orderEvidence=[{id:o.id,batchId:o.batchId,name:o.name,items:o.items,platform:o.platform,orderId:o.orderId,evidence:o.evidence||'',cents:o.cents}];Object.assign(target,{category,subcategory,categoryFromOrderId:o.id,orderSummary:o.items.join('、')});const order=next.batches.find(b=>b.id===o.batchId).orders.find(x=>x.id===o.id);Object.assign(order,{status:'linked',paymentId,category,subcategory,previousCategory:t.category,previousSubcategory:t.subcategory||''});return next;}
const equal=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
function diff(before,after){const result=[];for(const key of ['entries','accounts','batches','recurring']){const a=new Map((before[key]||[]).map(x=>[x.id,x])),b=new Map((after[key]||[]).map(x=>[x.id,x]));for(const id of new Set([...a.keys(),...b.keys()]))if(!equal(a.get(id),b.get(id)))result.push({collection:key,id,before:a.get(id)||null,after:b.get(id)||null});}for(const key of ['members','taxonomy','rules','budgets','preferences','accountAliases','merchantAliases','schemaVersion'])if(!equal(before[key],after[key]))result.push({collection:'settings',id:key,before:before[key]??null,after:after[key]??null});return result;}
function confirmable(data,t){return !reviewReasons(t).length&&t.type!=='transfer'&&t.type!=='refund'&&!t.duplicateReview&&!t.dateDefaulted&&!duplicateCandidates(t,data.entries).length&&(t.currency||'CNY')==='CNY'&&['income','expense'].includes(t.type)&&validCategory(data,t);}
module.exports={clone,today,id,money,channels,empty,kind,ordered,payment,members,categories,validCategory,realDate,cents,validateEntry,duplicateCandidates,totals,financial,endOnDay,shifted,periods,compare,icon,categoryVisual,reviewReasons,entryView,mergeEntries,decorate,orders,orderCandidates,linkOrder,diff,confirmable};
