const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const manifest=JSON.parse(fs.readFileSync('miniprogram/app.json'));
assert.equal(manifest.pages[0],'pages/launch/launch');
let app,launch,login,resolveAuth,rejectAuth,attempts=0,user=null,allowed=true;
const routes=[];
const store={init(){},startPolling(){},stopPolling(){},canAutoLogin:()=>allowed,snapshot:()=>({user,baseUrl:'https://old.example.com'}),resumeSession(){attempts++;return new Promise((r,j)=>{resolveAuth=r;rejectAuth=j;});},wechatStatus:async()=>({enabled:true})};
const wx={switchTab:r=>routes.push(r.url),reLaunch:r=>routes.push(r.url)};
vm.runInNewContext(fs.readFileSync('miniprogram/app.js','utf8'),{App:x=>app=x,require:()=>store});
function makeLaunch(){vm.runInNewContext(fs.readFileSync('miniprogram/pages/launch/launch.js','utf8'),{Page:x=>launch=x,require:name=>name==='../../utils/preview'?require('../miniprogram/utils/preview'):store,getApp:()=>app,wx});launch.setData=function(x){Object.assign(this.data,x);};return launch;}
(async()=>{
 app.onLaunch({path:'pages/launch/launch',query:{}});assert.equal(attempts,1);
 let page=makeLaunch(),ready=page.onLoad({});assert.equal(attempts,1);assert.deepEqual(routes,[]);
 user={username:'bound'};resolveAuth(true);await ready;
 assert.deepEqual(routes,['/pages/book/book']);assert.ok(!routes.some(x=>x.includes('/login/')));
 // Unbound or rejected identity goes to the form exactly once, without a second auto attempt.
 routes.length=0;user=null;app.onLaunch({path:'pages/launch/launch',query:{}});page=makeLaunch();ready=page.onLoad({});resolveAuth(false);await ready;
 assert.deepEqual(routes,['/pages/login/login?manual=1']);assert.match(app.loginNotice,/尚未绑定/);
 // Transport errors are handled by the app and only then reveal the login form.
 routes.length=0;app.onLaunch({});page=makeLaunch();ready=page.onLoad({});rejectAuth(Error('连接超时'));await ready;
 assert.deepEqual(routes,['/pages/login/login?manual=1']);assert.equal(app.loginNotice,'连接超时');
 // A disposed startup page must not navigate over a newer user-selected route.
 routes.length=0;app.onLaunch({});page=makeLaunch();ready=page.onLoad({});page.onUnload();resolveAuth(true);await ready;assert.deepEqual(routes,[]);
 // Invitation links skip automatic authentication and keep the invitation.
 const previous=attempts;app.onLaunch({path:'pages/login/login',query:{invite:'FAMILY'}});assert.equal(attempts,previous);
 page=makeLaunch();await page.onLoad({invite:'FAMILY'});assert.equal(routes.at(-1),'/pages/login/login?invite=FAMILY');
 // A login bookmark is initially blank and routes through the neutral launch page.
 vm.runInNewContext(fs.readFileSync('miniprogram/pages/login/login.js','utf8'),{Page:x=>login=x,require:name=>name==='../../utils/page'?{store,run(){}}:require('../miniprogram/config'),getApp:()=>app,wx});
 login.setData=function(x){Object.assign(this.data,x);};assert.equal(login.data.showForm,false);
 routes.length=0;await login.onLoad({});assert.equal(login.data.showForm,false);assert.deepEqual(routes,['/pages/launch/launch']);
 allowed=false;routes.length=0;await login.onLoad({});assert.equal(login.data.showForm,true);assert.deepEqual(routes,[]);
 console.log('PASS · 启动预验证复用、绑定用户不经过登录页、未绑定回退、邀请保留、页面退出不晚跳转与主动退出不自动登回');
})().catch(e=>{console.error(e);process.exitCode=1;});
