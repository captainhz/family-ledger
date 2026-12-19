const {store,run}=require('../../utils/page');
const config=require('../../config');
Page({
 data:{showForm:false,version:config.version,connectionResult:'',url:'',showServiceAddress:!config.baseUrl,username:'',password:'',invite:'',mode:'login',busy:false,error:'',wechatEnabled:false,bindWechat:false,note:'',privacyAccepted:false,needsFamily:false,familyName:'',newPassword:'',nickname:'',avatar:'',avatarPath:''},
 async onLoad(options={}){
  if(store.snapshot().user?.needsFamily){this.setData({showForm:true,needsFamily:true,invite:options.invite||'',url:config.baseUrl||store.snapshot().baseUrl});return;}
  if(store.snapshot().user){wx.switchTab({url:'/pages/book/book'});return;}
  if(!options.invite&&options.manual!=='1'&&store.canAutoLogin()){
   wx.reLaunch({url:'/pages/launch/launch'});return;
  }
  const app=getApp(),notice=app.loginNotice||'';app.loginNotice='';
  this.setData({showForm:true,url:config.baseUrl||store.snapshot().baseUrl,invite:options.invite||'',mode:options.invite?'join':'login',busy:true,note:'正在连接账本服务…'});
  try{
   const status=await store.wechatStatus();this.setData({wechatEnabled:status.enabled,note:notice||(status.enabled?(options.invite?'家人邀请你加入共享账本。':'首次使用请登录账本账号并绑定微信。'):'使用现有账号登录；微信快捷登录待管理员启用。')});
  }catch(e){this.setData({note:e.message||'暂时无法连接账本服务，请检测连接后重试。'});}
  finally{this.setData({busy:false});}
 },
 diagnose(){run(this,async()=>{
  this.setData({connectionResult:'正在检测连接…'});
  try{
   const health=await store.request('health');
   if(!health.ok)throw Error('账本服务状态异常，请联系管理员');
   const status=await store.wechatStatus();
   this.setData({wechatEnabled:!!status.enabled,connectionResult:status.enabled?'连接正常，微信登录已启用。':'连接正常，微信登录尚未启用。',note:status.enabled?'首次使用请登录账本账号并绑定微信。':'可使用账本账号登录。'});
  }catch(e){this.setData({connectionResult:'',wechatEnabled:false});throw e;}
 });},
 onHide(){this.setData({password:'',newPassword:''});},onUnload(){this.onHide();},
 input(e){this.setData({[e.currentTarget.dataset.field]:e.detail.value});},
 chooseAvatar(e){run(this,async()=>{
  const path=e.detail.avatarUrl;
  if(!path)return;
  const avatar=await require('../../utils/images').compress(path,128,16000);
  if(!/^data:image\/(png|jpeg);base64,/.test(avatar))throw Error('请选择 PNG 或 JPEG 头像');
  this.setData({avatar,avatarPath:path});
 });},
 joinWechat(){run(this,async()=>{
  const d=this.data;
  if(!d.invite.trim())throw Error('请输入家人提供的邀请码');
  if(!d.privacyAccepted)throw Error('请先阅读并同意隐私与数据说明');
  if(!await store.wechatLogin({invite:d.invite.trim(),nickname:d.nickname,avatar:d.avatar,privacyAccepted:true,privacyVersion:require('../../utils/privacy').version}))throw Error('微信加入未完成，请重试');
  this.setData({avatar:'',avatarPath:''});
  this.afterLogin();
 });},
 mode(e){this.setData({mode:e.currentTarget.dataset.mode,error:''});},
 toggleBinding(e){this.setData({bindWechat:e.detail.value.includes('bind')});},
 logoutDetached(){run(this,async()=>{try{await store.logout();}catch(e){if(e.allowLocalLogout){await store.logout(true);}else throw e;}});},security(){wx.navigateTo({url:'/pages/security/security'});},privacy(){wx.navigateTo({url:'/pages/privacy/privacy'});},agree(e){this.setData({privacyAccepted:e.detail.value.includes('agree')});},recovery(){this.setData({mode:'recover',error:''});},recover(){run(this,async()=>{try{if(!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,128}$/.test(this.data.newPassword))throw Error('新密码至少8位，含大小写和数字');await store.recoverPassword(this.data.newPassword);this.setData({mode:'login',note:'密码已更新，请使用新密码或微信登录'});}finally{this.setData({newPassword:''});}});},chooseFamily(e){run(this,async()=>{await store.chooseFamily(e.currentTarget.dataset.mode,{name:this.data.familyName,invite:this.data.invite});wx.switchTab({url:'/pages/book/book'});});},afterLogin(){if(store.snapshot().user?.needsFamily){this.setData({needsFamily:true});return;}wx.switchTab({url:'/pages/book/book'});},
 async loginWithWechat(){
  if(await store.wechatLogin()){this.afterLogin();return;}
  this.setData({note:'当前微信尚未绑定，请登录你的账本账号并勾选绑定。'});
 },
 wechat(){run(this,async()=>this.loginWithWechat());},
 submit(){run(this,async()=>{
  const d=this.data;if(d.mode!=='login'&&!d.privacyAccepted)throw Error('请先阅读并同意隐私与数据说明');
  if(d.mode==='login'?(!d.username||d.username.length>40):!(/^[A-Za-z0-9_.-]{3,40}$/.test(d.username)))throw Error('用户名为 3–40 位字母、数字或 ._-');
  if(!d.password)throw Error('请输入密码');
  if(d.mode!=='login'&&!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,128}$/.test(d.password))throw Error('密码至少 8 位，含大小写字母和数字');
  if(d.mode==='join'&&!d.invite.trim())throw Error('请输入家庭邀请码');
  try{
   await store.login(d.url,d.username,d.password,d.mode==='join'?d.invite.trim():'',d.mode!=='login',d.privacyAccepted);
   if(d.bindWechat){
    try{await store.bindWeChat(d.password);}catch(e){wx.showModal({title:'账号已登录，微信未绑定',content:e.message+'。可稍后在“我的”中绑定。',showCancel:false});}
   }
   this.afterLogin();
  }finally{this.setData({password:''});}
 });}
});
