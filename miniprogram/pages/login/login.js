const {store,run}=require('../../utils/page');
const config=require('../../config');
Page({
 data:{url:'',showServiceAddress:!config.baseUrl,username:'',password:'',invite:'',mode:'login',busy:false,error:'',wechatEnabled:false,bindWechat:false,note:''},
 async onLoad(options){
  if(store.snapshot().user){wx.switchTab({url:'/pages/book/book'});return;}
  this.setData({url:config.baseUrl||store.snapshot().baseUrl,invite:options.invite||'',mode:options.invite?'join':'login',busy:true,note:'正在连接账本服务…'});
  try{
   const status=await store.wechatStatus();this.setData({wechatEnabled:status.enabled,note:status.enabled?'首次使用请登录账本账号并绑定微信。':'使用现有账号登录；微信快捷登录待管理员启用。'});
   if(status.enabled&&!options.invite&&store.canAutoLogin())await this.loginWithWechat();
  }catch(e){this.setData({note:'暂时无法检查微信登录，可使用账号登录。'});}
  finally{this.setData({busy:false});}
 },
 input(e){this.setData({[e.currentTarget.dataset.field]:e.detail.value});},
 mode(e){this.setData({mode:e.currentTarget.dataset.mode,error:''});},
 toggleBinding(e){this.setData({bindWechat:e.detail.value.includes('bind')});},
 async loginWithWechat(){
  if(await store.wechatLogin()){wx.switchTab({url:'/pages/book/book'});return;}
  this.setData({note:'当前微信尚未绑定，请登录你的账本账号并勾选绑定。'});
 },
 wechat(){run(this,async()=>this.loginWithWechat());},
 submit(){run(this,async()=>{
  const d=this.data;
  if(!/^[A-Za-z0-9_.-]{3,40}$/.test(d.username))throw Error('用户名为 3–40 位字母、数字或 ._-');
  if(!d.password)throw Error('请输入密码');
  if(d.mode!=='login'&&!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,128}$/.test(d.password))throw Error('密码至少 8 位，含大小写字母和数字');
  if(d.mode==='join'&&!d.invite.trim())throw Error('请输入家庭邀请码');
  try{
   await store.login(d.url,d.username,d.password,d.mode==='join'?d.invite.trim():'',d.mode!=='login');
   if(d.bindWechat){
    try{await store.bindWeChat(d.password);}catch(e){wx.showModal({title:'账号已登录，微信未绑定',content:e.message+'。可稍后在“我的”中绑定。',showCancel:false});}
   }
   wx.switchTab({url:'/pages/book/book'});
  }finally{this.setData({password:''});}
 });}
});
