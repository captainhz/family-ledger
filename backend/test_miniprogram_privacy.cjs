const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const privacy=require('../miniprogram/utils/media-privacy');
let task;let page,requireFailure=null,chooseFailure=null,selectedCount=0,prepared=0;
const existing={path:'existing',data:'private-existing'},originalResult={name:'保留的识别结果'};
const p={store:{canEdit(){}},core:{},confirm:async()=>true,run(page,fn){task=fn().catch(e=>page.setData({error:e.message}));return task;}};
const wx={requirePrivacyAuthorize:options=>requireFailure?options.fail(requireFailure):options.success({}),chooseMedia:options=>{assert.deepEqual(Array.from(options.sourceType),['album']);assert.deepEqual(Array.from(options.mediaType),['image']);selectedCount++;if(chooseFailure)options.fail(chooseFailure);else options.success({tempFiles:[{size:12,tempFilePath:'new'}]});}};
vm.runInNewContext(fs.readFileSync('miniprogram/pages/import/import.js','utf8'),{
 Page:x=>page=x,require:name=>name==='../../utils/page'?p:name==='../../utils/images'?{prepare:async path=>{prepared++;return {path};}}:name==='../../utils/media-privacy'?privacy:{},wx
});
page.setData=function(x){Object.assign(this.data,x);};page.render=()=>{};
async function choose(){page.shots=[existing];page.results=[originalResult];page.data.error='';page.choose();await task;}
(async()=>{
 requireFailure={errMsg:'requirePrivacyAuthorize:fail api scope is not declared in the privacy agreement'};
 await choose();assert.equal(selectedCount,0);assert.equal(page.data.privacyConfigMissing,true);assert.match(page.data.error,/后台/);assert.equal(page.shots.length,1);
 requireFailure=null;chooseFailure={errMsg:'chooseMedia:fail api scope is not declared in the privacy agreement'};
 await choose();assert.equal(page.data.privacyConfigMissing,true);assert.ok(!page.data.error.includes('chooseMedia'));assert.equal(prepared,0);assert.equal(page.results[0],originalResult);
 chooseFailure={errMsg:'chooseMedia:fail cancel'};await choose();assert.equal(page.data.error,'');assert.equal(page.data.privacyConfigMissing,false);assert.equal(page.shots.length,1);
 requireFailure={errMsg:'requirePrivacyAuthorize:fail privacy permission is not authorized'};chooseFailure=null;
 await choose();assert.equal(page.data.privacyConfigMissing,false);assert.match(page.data.error,/同意/);
 requireFailure=null;await choose();assert.equal(page.shots.length,2);assert.equal(page.results.length,0);assert.equal(prepared,1);
 console.log('PASS · 隐私漏配与用户拒绝分离、两阶段错误中文提示、取消不报错且保留已选截图及结果');
})().catch(e=>{console.error(e);process.exitCode=1;});
