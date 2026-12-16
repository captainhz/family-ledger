const store=require('./store'),core=require('./core');
function error(page,e){page.setData({error:e.message||e.errMsg||'操作失败，请重试'});}
async function run(page,fn){if(page.data.busy)return;page.setData({busy:true,error:''});try{await fn();}catch(e){error(page,e);}finally{page.setData({busy:false});flushView(page);}}
function flushView(page){const s=store.snapshot();if(s.user&&typeof getCurrentPages==='function'&&getCurrentPages().slice(-1)[0]===page&&page.render&&!page.data.busy&&!page.data.interacting&&(page._ledgerNeedsRender||page._ledgerViewVersion!==s.viewVersion)){page.render();page._ledgerNeedsRender=false;page._ledgerViewVersion=s.viewVersion;}}
async function refreshView(page){
 // Background reads are quiet; explicit refreshes and writes still report their errors.
 try{if(await store.refresh())page._ledgerNeedsRender=true;flushView(page);}catch{}
}
function open(event){const page=event.currentTarget.dataset.page;wx.navigateTo({url:'/pages/'+page+'/'+page});}
function toast(title){wx.showToast({title,icon:'none'});}
function confirm(content,title='请确认'){return new Promise(resolve=>wx.showModal({title,content,success:r=>resolve(r.confirm),fail:()=>resolve(false)}));}
function prompt(title,placeholder='',value=''){return new Promise(resolve=>wx.showModal({title,editable:true,placeholderText:placeholder,content:value,success:r=>resolve(r.confirm?r.content:null),fail:()=>resolve(null)}));}
function guard(page,allowNoFamily=false){if(!store.requireLogin(allowNoFamily))return false;const s=store.snapshot();page.setData({readonly:s.user.role==='viewer',username:s.user.username,error:'',pending:!!s.pending});return true;}
function years(data){const ys=new Set([core.today().slice(0,4),...data.entries.map(t=>t.date.slice(0,4)),...core.orders(data).map(t=>t.date.slice(0,4))]);return [...ys].sort().reverse();}
module.exports={store,core,run,refreshView,flushView,error,open,toast,confirm,prompt,guard,years};
