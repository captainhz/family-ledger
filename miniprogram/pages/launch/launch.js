const store=require('../../utils/store');
Page({
 data:{error:''},
 async onLoad(options={}){
  this.closed=false;
  if(options.invite){wx.reLaunch({url:'/pages/login/login?invite='+encodeURIComponent(options.invite)});return;}
  const app=getApp(),result=await app.takeStartupSession();
  if(this.closed)return;
  if(result.authenticated&&store.snapshot().user){
   wx.switchTab({url:'/pages/book/book',fail:()=>{if(!this.closed)this.setData({error:'暂时无法打开账本，请重试。'});}});
   return;
  }
  store.enterDemo();
  wx.switchTab({url:'/pages/book/book',fail:()=>{if(!this.closed)this.setData({error:'暂时无法打开账本，请重试。'});}});
 },
 onUnload(){this.closed=true;},
 retry(){wx.reLaunch({url:'/pages/launch/launch'});}
});
