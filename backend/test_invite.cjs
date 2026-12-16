const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const nodes={},storage=new Map();
const context=vm.createContext({assert,crypto,structuredClone,URL,console,location:{protocol:'file:',href:'https://ledger.example/mobile.html',pathname:'/mobile.html',search:'',hash:'#join=test-invite-01234567890123456789'},setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},confirm:()=>true,
 document:{body:{classList:{toggle(){}}},getElementById:id=>nodes[id]??={style:{},open:false,showModal(){this.open=true},close(){this.open=false}}},window:{addEventListener(){},scrollTo(){}},localStorage:{getItem:key=>storage.get(key),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
 FormData:class{constructor(data){this.data=data}get(k){return this.data.get(k)??''}has(k){return this.data.has(k)}[Symbol.iterator](){return this.data[Symbol.iterator]()}}});
(async()=>{await vm.runInContext(['ledger.js','adapters.js','features.js','reconcile.js','orders.js','annual.js','sync.js','mobile.js','phone-ui.js','app.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n')+`
 (async()=>{
  assert.equal(loginJoin,true);assert.equal(joinCode,'test-invite-01234567890123456789');
  let html=loginView();assert.ok(html.includes('邀请码注册'));assert.ok(html.includes('value="'+joinCode+'"'));assert.ok(html.includes('注册并加入家庭'));
  cloud.user={householdId:'family',username:'owner',role:'owner',roster:[]};let sent;
  api=async(path,method,body)=>{sent={path,body};return {code:'test-invite-01234567890123456789'};};
  const button={disabled:false},form=new Map([['role','editor']]);form.querySelector=()=>button;
  await createInvite({preventDefault(){},target:form});assert.equal(sent.path,'invites');assert.equal(sent.body.role,'editor');assert.equal(button.disabled,false);
  assert.ok(familyInvitation.url.includes('/mobile.html#join='));assert.ok($('invitation').innerHTML.includes('复制注册链接'));assert.ok($('invitation').innerHTML.includes('24 小时'));
  let copied='';navigator={clipboard:{writeText:async text=>{copied=text}}};await copyInviteLink();assert.equal(copied,familyInvitation.url);
  cloud.user=null;let cleared=false;history={replaceState(){cleared=true}};
  connectSession=async()=>{};const signup=new Map([['privacyAccepted','on'],['username','new-member'],['password','Test-pass-12345'],['invite',joinCode]]);signup.reset=()=>{};
  await authenticate({preventDefault(){},target:signup,submitter:{value:'register',disabled:false}});assert.equal(sent.path,'register');assert.equal(sent.body.joinFamily,true);assert.equal(sent.body.invite,'test-invite-01234567890123456789');assert.equal(loginJoin,false);assert.equal(joinCode,'');assert.ok(cleared);
  console.log('PASS · 邀请链接生成、复制、自动填码、明确注册入口与注册意图');
 })()
`,context);})().catch(e=>{console.error(e);process.exitCode=1;});
