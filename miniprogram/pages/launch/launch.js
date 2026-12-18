const store=require('../../utils/store');
Page({
 data:{error:'',message:'正在打开账本…'},
 async onLoad(options={}){
  this.closed=false;
  const update=()=>{const message=store.startupStatus?.()||'正在打开账本…';if(!this.closed&&message!==this.data.message)this.setData({message});};
  update();if(typeof setInterval==='function')this.progressTimer=setInterval(update,500);
  if(options.invite){wx.reLaunch({url:'/pages/login/login?invite='+encodeURIComponent(options.invite)});return;}
  const app=getApp(),result=await app.takeStartupSession();
  if(this.closed)return;
  if(result.authenticated&&store.snapshot().user?.needsFamily){wx.reLaunch({url:'/pages/login/login?manual=1'});return;}
  if(result.authenticated&&store.snapshot().user){
   wx.switchTab({url:'/pages/book/book',fail:()=>{if(!this.closed)this.setData({error:'暂时无法打开账本，请重试。'});}});
   return;
  }
  if(require('../../utils/preview').localCard()){
   store.enterDemo();
   wx.switchTab({url:'/pages/book/book',fail:()=>{if(!this.closed)this.setData({error:'暂时无法打开账本，请重试。'});}});
   return;
  }
  app.loginNotice=result.error||(store.canAutoLogin()?'当前微信尚未绑定，请登录你的账本账号并勾选绑定。':'已退出登录，可使用账号或微信快捷登录。');
  wx.reLaunch({url:'/pages/login/login?manual=1'});
 },
 onUnload(){this.closed=true;if(this.progressTimer&&typeof clearInterval==='function')clearInterval(this.progressTimer);},
 retry(){wx.reLaunch({url:'/pages/launch/launch'});}
});
