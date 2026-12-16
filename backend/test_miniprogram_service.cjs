// Real SQLite/HTTP integration through a wx.request adapter, no production data.
const assert=require('node:assert/strict');
if(!process.argv[2]){console.log('SKIP · 由 test_miniprogram.py 启动临时接口联调');process.exit(0);}
const origin=process.argv[2],saved=new Map();let loseNextPatch=false,wxCode=0;const requestPaths=[];
global.wx={login:options=>options.success({code:"wx-code-"+(++wxCode)}),getStorageSync:k=>saved.get(k),setStorageSync:(k,v)=>saved.set(k,v),reLaunch(){},request(options){requestPaths.push(new URL(options.url).pathname);(async()=>{const r=await fetch(options.url,{method:options.method,headers:options.header,body:options.data?JSON.stringify(options.data):undefined});const data=await r.json();if(loseNextPatch&&options.method==='PATCH'){loseNextPatch=false;options.fail({errMsg:'simulated lost response'});return;}options.success({statusCode:r.status,data,cookies:r.headers.get('set-cookie')?[r.headers.get('set-cookie')]:[],header:Object.fromEntries(r.headers)});})().catch(options.fail);}};
const store=require('../miniprogram/utils/store'),c=require('../miniprogram/utils/core'),api=require('../miniprogram/utils/api'),importer=require('../miniprogram/utils/importer');
(async()=>{
 assert.throws(()=>api.validateBase('https://example.com/path'));assert.throws(()=>api.validateBase('https://secret@example.com'));assert.throws(()=>api.validateBase('http://example.com'));assert.equal(api.validateBase(origin+'/'),origin);
 store.init();await store.login(origin,'native_owner','Aa123456','',true,true);assert.equal(store.snapshot().user.role,'owner');assert.equal(store.snapshot().data.entries.length,0);
 let next=c.clone(store.snapshot().data);next.preferences={familyName:'原生小程序家庭'};next.entries=[{id:'native_one',name:'小熊玩具',type:'expense',status:'posted',cents:5900,date:c.today(),member:'native_owner',category:'养娃',subcategory:'玩具',scope:'家庭',source:'手动记账',currency:'CNY'}];await store.save(next);assert.equal(store.snapshot().revision,1);await store.refresh();assert.equal(store.snapshot().data.preferences.familyName,'原生小程序家庭');assert.equal(store.snapshot().data.entries[0].subcategory,'玩具');
 next=c.clone(store.snapshot().data);next.entries.push({...next.entries[0],id:'native_lost',name:'响应丢失用例'});loseNextPatch=true;await assert.rejects(store.save(next));assert.ok(store.snapshot().pending);assert.equal(store.snapshot().busy,false);await assert.rejects(store.save(next),/未确认同步/);await store.retry();assert.equal(store.snapshot().pending,null);await store.refresh();assert.equal(store.snapshot().data.entries.filter(x=>x.id==='native_lost').length,1);assert.equal(store.snapshot().revision,2);
 const imported=importer.build(store.snapshot().data,[{imageIndex:0,name:'订单小熊',cents:5900,date:c.today(),type:'expense',documentType:'order',category:'养娃',subcategory:'玩具',platform:'淘宝',orderId:'native-order',items:['小熊玩具'],currency:'CNY'}],[{evidence:''}],'native_owner');await store.save(imported.data);assert.equal(c.orders(store.snapshot().data).length,1);
 await store.request('vision/config','PUT',{endpoint:'https://api.moonshot.cn/v1/chat/completions',model:'kimi-k3.1-pro',apiKey:'test-model-secret'});const model=await store.model();assert.equal(model.hasKey,true);assert.ok(!JSON.stringify(model).includes('test-model-secret'));
 const recognized=await store.recognize(['data:image/jpeg;base64,/9j/AA==']);assert.equal(recognized.transactions[0].cents,1234);assert.equal(recognized.transactions[0].subcategory,'买菜');
 const invite=await store.request('invites','POST',{role:'viewer'});await store.logout();await store.login(origin,'native_viewer','Aa123456',invite.code,true,true);assert.equal(store.snapshot().user.role,'viewer');assert.equal(store.snapshot().data.preferences.familyName,'原生小程序家庭');await assert.rejects(store.save(store.snapshot().data),/只读/);await store.logout();
 assert.equal(saved.size,1);assert.equal(saved.get('family-ledger-service-url'),origin);assert.ok(!JSON.stringify([...saved]).includes('Aa123456'));
 await store.login(origin,'native_owner','Aa123456','',false);assert.equal(store.snapshot().data.entries.length,2);assert.equal(store.snapshot().data.preferences.familyName,'原生小程序家庭');
 assert.equal((await store.wechatStatus()).enabled,true);
 await store.bindWeChat('Aa123456');assert.equal(store.snapshot().user.wechatBound,true);
 await store.logout();assert.equal(store.canAutoLogin(),false);
 const beforeWechatLogin=requestPaths.length;
 assert.equal(await store.wechatLogin(),true);assert.equal(store.canAutoLogin(),true);
 assert.deepEqual(requestPaths.slice(beforeWechatLogin),['/api/wechat/login','/api/me','/api/ledger']);
 assert.equal(store.snapshot().user.username,'native_owner');assert.equal(store.snapshot().data.entries.length,2);
 await store.unbindWeChat('Aa123456');assert.equal(store.snapshot().user,null);assert.equal(store.canAutoLogin(),false);
 assert.equal(await store.wechatLogin(),false);assert.equal(store.snapshot().user,null);
 console.log('PASS · 原生网络客户端接通真实临时 SQLite：注册登录、Cookie/CSRF、模型截图识别接口、订单持久化、跨成员读取、只读隔离、丢失响应幂等重试、微信绑定/快捷登录/解绑与凭据不落盘');
})().catch(e=>{console.error(e);process.exitCode=1;});
