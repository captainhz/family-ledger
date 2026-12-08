const store=require('./utils/store');
App({onLaunch(){store.init();},onHide(){store.stopPolling();},onShow(){store.startPolling();}});
