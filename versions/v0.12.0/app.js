const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=cents=>'¥'+(cents/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const entryTypes={expense:'支出',income:'收入'};
const types={expense:'支出',income:'收入',refund:'退款',transfer:'转移',unknown:'待确认'};
const mainPages={home:['▦','账本'],import:['⇧','导入'],members:['◎','我的']};
const pages={home:['▦','总览'],transactions:['☷','交易流水'],import:['⇧','账单导入'],review:['◇','待确认'],stats:['▥','统计分析'],members:['◎','家庭成员']};
const key='family-ledger-v0.12.0';
const initial=()=>({entries:[],members:['我','家人'],rules:{},batches:[]});
let state=initial();
try {state=JSON.parse(localStorage.getItem(key))||state;} catch {}
state=upgradeState(state);
let paymentFilter='', accountFilter='', categoryFilter='', subcategoryFilter='', scopeFilter='';
let page='home', month=today().slice(0,7), member='', flow='', source=0, preview=null, fileError='', importMember='我', scope='家庭', timer;
function save(next=state){if(cloud.user)return queueCloudSave({...next,members:familyMembers(next)});if(cloud.loading){toast('请等待共享账本连接完成。');return false;}try{localStorage.setItem(key,JSON.stringify(next));state=next;return true;}catch{toast('浏览器无法保存，请检查存储权限或空间。');return false;}}
function toast(message){$('toast').textContent=message;$('toast').style.display='block';clearTimeout(timer);timer=setTimeout(()=>$('toast').style.display='none',3000);}
function go(next){page=next;render();window.scrollTo(0,0);}
const opt=(values,selected)=>values.map(v=>`<option ${v===selected?'selected':''}>${esc(v)}</option>`).join('');
const typeOptions=selected=>Object.entries(entryTypes).map(([k,v])=>`<option value="${k}" ${k===selected?'selected':''}>${v}</option>`).join('');
const filtered=()=>state.entries.filter(t=>(!month||t.date.startsWith(month))&&(!paymentFilter||paymentChannel(t)===paymentFilter)&&(!member||t.member===member)&&(!accountFilter||t.accountId===accountFilter||t.toAccountId===accountFilter)&&(!categoryFilter||t.category===categoryFilter)&&(!subcategoryFilter||t.subcategory===subcategoryFilter)&&(!scopeFilter||t.scope===scopeFilter)&&(!flow||t.type===flow||(flow==='expense'&&t.type==='refund')));
const sort=entries=>[...entries].sort((a,b)=>(b.date+(b.paidAt||'')).localeCompare(a.date+(a.paidAt||'')));
function title(name,sub,buttons=''){return `<div class="head"><div><h1>${name}</h1><p>${sub}</p></div><div class="actions">${buttons}</div></div>`;}
const add='<button onclick="edit()">＋ 记一笔</button>';
const upload='<button class="primary" onclick="go(\'import\')">⇧ 导入账单</button>';
function row(t,review=false){return phoneRow(t,review);}
const list=(rows,review=false)=>`<div class="list">${rows.map(t=>row(t,review)).join('')||'<p>当前筛选下没有记录。</p>'}</div>`;
function analytics(full){return phoneStats();}
function addMember(event){event.preventDefault();const name=event.target.memberName.value.trim();if(!name||familyMembers().includes(name)){toast('请输入未使用的成员昵称。');return;}if(save({...state,members:[...state.members,name]}))render();}
function clearPreview(){preview=null;fileError='';render();}
function undoBatch(id){
 if(!confirm('撤销此批次的来源。仍有其他来源支持的消费会保留，已人工修改的分类会沿用。'))return;
 const entries=state.entries.flatMap(entry=>{
  const remaining=(entry.linked||[]).filter(link=>link.batch!==id);
  if(entry.batch!==id)return [{...entry,linked:remaining}];
  if(!remaining.length)return [];
  const [promoted,...linked]=remaining;
  return [{...entry,source:promoted.source,external:promoted.external||'',batch:promoted.batch,rawFields:promoted.rawFields||{},sourceLine:promoted.sourceLine,adapter:promoted.adapter,linked}];
 });
 const removed=new Set(state.entries.filter(t=>!entries.some(x=>x.id===t.id)).map(t=>t.id));
 if(entries.some(t=>t.refundOf&&removed.has(t.refundOf))){toast('该批次消费已关联退款，请先处理退款关联后撤销。');return;}
 if(save({...state,entries,batches:state.batches.filter(b=>b.id!==id)})){clearPreview();toast('已撤销批次来源，保留仍有来源的交易');}
}
function removeEntry(id){if(confirm('删除这笔交易？')&&save({...state,entries:state.entries.filter(t=>t.id!==id)})){$('dialog').close();preview=null;render();}}
render();

if(location.protocol!=='file:')connectSession();else {cloud.ready=true;cloud.error='请通过记账服务网址打开';render();}
