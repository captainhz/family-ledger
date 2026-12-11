// Keep platform configuration errors distinct from the user's consent decision.
function isCancelled(error){return /cancel/i.test(error?.errMsg||error?.message||'');}
function mediaError(failure={}){
 const raw=String(failure.errMsg||failure.message||'');
 let message,issue;
 if(/api scope is not declared in the privacy agreement|privacy.*(?:scope|declar).*missing|隐私.*未声明/i.test(raw)){
  issue='declaration_missing';message='图片选择暂不可用：小程序后台的图片隐私声明尚未配置完整。';
 }else if(/privacy permission is not authorized|privacy.*(?:disagree|not agreed|not authorized)|隐私.*(?:未同意|拒绝)/i.test(raw)){
  issue='consent_required';message='需要先阅读并同意图片使用说明，才能选择账单截图。';
 }else if(/auth deny|auth denied|permission denied|authorize.*denied/i.test(raw)){
  issue='device_permission';message='图片或拍照权限未开启，请在微信和手机设置中检查相应权限后重试。';
 }else if(/chooseMedia:fail/i.test(raw)){
  issue='selection_failed';message='暂时无法选择图片，请稍后重试。';
 }else return failure instanceof Error?failure:Error(raw||'图片处理失败，请重试');
 const error=Error(message);error.privacyIssue=issue;return error;
}
module.exports={isCancelled,mediaError};
