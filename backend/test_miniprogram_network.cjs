const assert=require('node:assert/strict');
const api=require('../miniprogram/utils/api');
api.configure('https://mini-program.hzmsph.com');
(async()=>{
 for(const [errMsg,reason,fragment] of [
  ['request:fail url not in domain list','domain_not_allowed','request 合法域名'],
  ['request:fail ssl hand shake error','tls_failed','HTTPS'],
  ['request:fail timeout','timeout','超时'],
  ['request:fail ERR_NAME_NOT_RESOLVED','dns_failed','解析'],
  ['request:fail ERR_INTERNET_DISCONNECTED','offline','网络不可用'],
  ['request:fail interrupted','interrupted','中断'],
  ['request:fail unexpected platform error','connection_failed','连接账本服务失败']
 ]){
  global.wx={request:options=>options.fail({errMsg,errno:600001,data:{password:'never-display-password'},header:{Cookie:'never-display-cookie'}})};
  await assert.rejects(api.request('wechat/status'),e=>{
   assert.equal(e.networkReason,reason);assert.match(e.message,new RegExp(fragment));
   assert.equal(e.networkCode,600001);assert.ok(!e.message.includes('never-display'));
   return true;
  });
 }
 global.wx={request:options=>options.success({statusCode:401,data:{error:'用户名或密码错误'},header:{}})};
 await assert.rejects(api.request('login','POST',{password:'private'}),e=>e.status===401&&!e.networkReason);
 global.wx={request:options=>options.success({statusCode:200,data:{enabled:true},header:{}})};
 assert.equal((await api.request('wechat/status')).enabled,true);
 console.log('PASS · 真机网络错误分类、平台错误码、隐私保护与登录错误区分');
})().catch(e=>{console.error(e);process.exitCode=1;});
