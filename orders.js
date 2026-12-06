/* Order evidence enriches payments; it never creates a second expense. */
function orderRecords(){return state.batches.flatMap(batch=>(batch.orders||[]).map(order=>({...order,batchId:batch.id})));}
function orderNeedsReview(order){return order.status!=='linked'||!state.entries.some(t=>t.id===order.paymentId);}
function pendingReviewCount(){return state.entries.filter(t=>t.status==='pending'&&inBookYear(t)).length+orderRecords().filter(o=>inBookYear(o)&&orderNeedsReview(o)).length;}
function orderCandidates(order){
 return state.entries.filter(t=>t.type==='expense'&&t.member===order.member&&t.cents===order.cents&&(t.currency||'CNY')===(order.currency||'CNY')&&!(t.orderEvidence||[]).length)
  .sort((a,b)=>Math.abs(Date.parse(a.date)-Date.parse(order.date))-Math.abs(Date.parse(b.date)-Date.parse(order.date)));
}
function orderCategoryFields(order){
 return `<div class="form-grid"><label>一级分类<select id="order-category-${order.id}" onchange="document.getElementById('order-child-${order.id}').innerHTML=childOptions(this.value,'')"><option value="">请选择</option>${categoryOptions(order.category,'expense')}</select></label><label>二级分类<select id="order-child-${order.id}">${childOptions(order.category,order.subcategory||'')}</select></label></div>`;
}
function orderReviewPanel(){
 const records=orderRecords().filter(inBookYear),pending=records.filter(orderNeedsReview),linked=records.filter(o=>!orderNeedsReview(o));
 if(!records.length)return '';
 return `<section class="box spaced"><h2>订单核对 · ${pending.length} 笔</h2><p>按实付金额寻找同一成员的支出。订单只补充商品和分类，不增加支出；同金额也请核对商户和日期。</p>${pending.map(order=>{
  const candidates=orderCandidates(order),readonly=cloud.user?.role==='viewer';
  return `<article class="order-card"><div class="between"><strong>${esc(order.platform||'平台订单')} · ${money(order.cents)}</strong><span class="pill">不计入收支</span></div><p>${esc(order.name)}<br>${esc(order.items?.join('、')||'商品内容未识别，请查看原图')}<br>${esc(order.member)} · ${esc(order.date)}${order.dateDefaulted?'（默认日期，请核对）':''}${order.orderId?'<br>订单号 '+esc(order.orderId):''}</p>${order.evidence?`<details><summary>查看订单截图</summary><img class="evidence" src="${esc(order.evidence)}" alt="订单截图"></details>`:''}<div class="stack">${orderCategoryFields(order)}<label>关联支付账单<select id="order-payment-${order.id}" ${readonly?'disabled':''}><option value="">${candidates.length?'请选择对应支付账单':'暂无同金额支出，请先导入支付账单'}</option>${candidates.slice(0,50).map(t=>`<option value="${t.id}">${esc(t.date)} · ${esc(t.name)} · ${money(t.cents)} · ${esc(t.category)}${t.subcategory?' / '+esc(t.subcategory):''}${paymentChannel(t)?' · '+esc(paymentChannel(t)):''}</option>`).join('')}</select></label>${candidates.length?`<button type="button" onclick="viewOrderPayment('${order.id}')">查看所选支付账单与原图</button>`:''}${candidates.length?`<small>找到 ${candidates.length} 笔同金额支出，当前分类将被上方选择替换。请核对原始支付账单。</small>`:'<small>合并付款、分期、部分退款或金额不同不自动关联。订单会保留，导入支付账单后可再核对。</small>'}<button class="primary" ${!candidates.length||readonly||cloud.inflight||cloud.blocked?'disabled':''} onclick="linkOrder('${order.id}')">确认关联并补充分类</button></div></article>`;
 }).join('')||'<p>订单均已关联支付账单。</p>'}${linked.length?`<details><summary>已关联订单 · ${linked.length} 笔</summary>${linked.map(order=>`<div class="setting-row"><div><strong>${esc(order.name)} · ${money(order.cents)}</strong><small>${esc(order.category)}${order.subcategory?' / '+esc(order.subcategory):''}</small></div><button ${cloud.user?.role==='viewer'?'disabled':''} onclick="unlinkOrder('${order.id}')">解除关联</button></div>`).join('')}</details>`:''}</section>`;
}
function orderMutationReady(){
 if(cloud.user?.role==='viewer'){toast('当前为只读成员。');return false;}
 if(cloud.loading||cloud.inflight||cloud.pending||cloud.blocked){toast('请等待同步完成后再核对。');return false;}return true;
}
function linkOrder(id){
 if(!orderMutationReady())return;
 const order=orderRecords().find(o=>o.id===id),paymentId=$('order-payment-'+id)?.value;
 if(!order||!orderNeedsReview(order)){toast('订单状态已变化，请刷新后核对。');return;}
 const target=orderCandidates(order).find(t=>t.id===paymentId);
 if(!target){toast('请选择实付金额一致、属于同一成员的支付账单。');return;}
 const category=$('order-category-'+id).value,subcategory=$('order-child-'+id).value;
 const parent=state.taxonomy.find(c=>c.name===category&&c.active&&!c.deleted&&categoryKind(c)==='expense');
 if(!parent||subcategory&&!parent.children.some(c=>c.name===subcategory&&c.active&&!c.deleted)){toast('请选择有效的支出分类。');return;}
 const evidence={id:order.id,batchId:order.batchId,name:order.name,platform:order.platform,orderId:order.orderId,items:order.items,evidence:order.evidence,cents:order.cents};
 const entries=state.entries.map(t=>t.id===target.id?{...t,category,subcategory,categoryFromOrderId:id,orderSummary:(order.items||[]).join('、')||order.name,orderEvidence:[evidence]}:t);
 const batches=state.batches.map(b=>b.id===order.batchId?{...b,orders:b.orders.map(o=>o.id===id?{...o,status:'linked',paymentId,category,subcategory,previousCategory:target.category,previousSubcategory:target.subcategory||''}:o)}:b);
 if(save({...state,entries,batches})){render();toast('已关联订单并补充分类，支出金额未增加');}
}
function unlinkOrder(id){
 if(!orderMutationReady())return;
 const order=orderRecords().find(o=>o.id===id);if(!order)return;
 const entries=state.entries.map(t=>{
  if(t.id!==order.paymentId)return t;
  const next={...t,orderEvidence:(t.orderEvidence||[]).filter(o=>o.id!==id)};
  if(t.categoryFromOrderId===id){
   if(t.category===order.category&&(t.subcategory||'')===(order.subcategory||'')){next.category=order.previousCategory||'';next.subcategory=order.previousSubcategory||'';}
   delete next.categoryFromOrderId;delete next.orderSummary;
  }return next;
 });
 const batches=state.batches.map(b=>(b.orders?{...b,orders:b.orders.map(o=>o.id===id?{...o,status:'unmatched',paymentId:''}:o)}:b));
 if(save({...state,entries,batches})){render();toast('已解除关联，支付账单保留');}
}

function orderEvidenceView(t){return t?.orderEvidence?.length?`<details><summary>查看关联订单和商品</summary>${t.orderEvidence.map(o=>`<p>${esc(o.platform||'平台订单')} · ${esc(o.name)}<br>${esc((o.items||[]).join('、'))}</p>${o.evidence?`<img class="evidence" src="${esc(o.evidence)}" alt="关联订单截图">`:''}`).join('')}</details>`:'';}

function viewOrderPayment(id){const order=orderRecords().find(o=>o.id===id),target=order&&orderCandidates(order).find(t=>t.id===$('order-payment-'+id).value);if(target)edit(target.id);else toast('请先选择要查看的支付账单。');}
function validOrderRecord(o,members){
 return o&&typeof o.id==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(o.id)&&typeof o.name==='string'&&o.name.length<=150&&typeof o.platform==='string'&&o.platform.length<=50&&typeof o.orderId==='string'&&o.orderId.length<=100&&Number.isSafeInteger(o.cents)&&o.cents>0&&o.cents<=99999999900&&typeof o.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(o.date)&&Number.isFinite(Date.parse(o.date))&&new Date(o.date).toISOString().slice(0,10)===o.date&&members.includes(o.member)&&['unmatched','linked'].includes(o.status)&&(!o.paymentId||/^[A-Za-z0-9_-]{1,100}$/.test(o.paymentId))&&typeof o.category==='string'&&typeof (o.subcategory||'')==='string'&&Array.isArray(o.items)&&o.items.length<=20&&o.items.every(x=>typeof x==='string'&&x.length<=150)&&(!o.evidence||typeof o.evidence==='string'&&o.evidence.length<=65000&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(o.evidence));
}
