const policy=require('../../utils/privacy');
Page({data:policy,platform(){wx.openPrivacyContract({fail:()=>wx.showToast({title:'平台隐私指引暂不可用，请稍后重试',icon:'none'})});}});
