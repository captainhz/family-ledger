const store=require('./utils/store');
App({
 onLaunch(options={}){
  store.init();
  // Begin verification before the initial page is drawn. Other entry routes
  // (especially family invitations) keep their original intent.
  this.startupSession=(!options.path||options.path==='pages/launch/launch')&&!options.query?.invite?this.prepareSession():null;
 },
 prepareSession(){return store.resumeSession().then(authenticated=>({authenticated}),error=>({authenticated:false,error:error.message||'自动登录暂不可用，请重试或使用账号登录。'}));},
 takeStartupSession(){const ready=this.startupSession;this.startupSession=null;return ready||this.prepareSession();},
 onHide(){store.stopPolling();},
 onShow(){store.startPolling();}
});
