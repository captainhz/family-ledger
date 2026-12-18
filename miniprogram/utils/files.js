const c=require('./core');
function exportFile(content,name){return new Promise((resolve,reject)=>{const path=wx.env.USER_DATA_PATH+'/'+name;wx.getFileSystemManager().writeFile({filePath:path,data:content,encoding:'utf8',success(){wx.shareFileMessage({filePath:path,fileName:name,success:resolve,fail:e=>{/cancel/.test(e.errMsg||'')?resolve():reject(Error('导出文件已生成；当前环境不支持分享，请在真机重试'))},complete:()=>wx.getFileSystemManager().unlink({filePath:path,fail(){}})});},fail:()=>reject(Error('无法生成导出文件'))});});}
async function backup(data){data=await require('./evidence').hydrate(data);return exportFile(JSON.stringify({format:'family-ledger',version:2,data},null,2),'家庭记账-'+c.today()+'.json');}
module.exports={exportFile,backup};
