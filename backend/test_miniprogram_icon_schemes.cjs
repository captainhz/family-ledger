const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const core=require('../miniprogram/utils/core'),icons=require('../miniprogram/utils/category-icons'),kimi=require('../miniprogram/utils/kimi-category-icons');
let data=core.empty('owner');data.taxonomy.push({name:'学习成长',active:true,children:[{name:'买书',active:true},{name:'买课',active:true},{name:'文具',active:true},{name:'自定义学习',active:true}]});
const toy={category:'养娃',subcategory:'玩具'},book={category:'学习成长',subcategory:'买书'};
assert.equal(icons.scheme(data),'kimi');assert.equal(icons.icon(toy,data),'toy');assert.equal(icons.icon(book,data),'book');
assert.equal(icons.icon({category:'学习成长',subcategory:'自定义学习'},data),'book');
const before=JSON.stringify(data);icons.build(data);assert.equal(JSON.stringify(data),before,'读取方案不能修改账本或旧图标');
icons.setIcon(data,toy,'book');icons.setStyle(data,'solid');const kimiVisual=icons.presentation(toy,data);assert.match(kimiVisual.iconSrc,/solid\/.*\/book\.png$/);
icons.setScheme(data,'classic');icons.setIcon(data,toy,'🪁');assert.equal(icons.icon(toy,data),'🪁');assert.equal(icons.presentation(toy,data).iconSrc,'');
icons.setScheme(data,'kimi');assert.equal(icons.icon(toy,data),'book');assert.equal(data.preferences.categoryIcons[icons.key(toy)],'🪁');assert.equal(data.preferences.kimiCategoryIcons[icons.key(toy)],'book');
const decoded=JSON.parse(JSON.stringify(data));assert.equal(icons.icon(toy,decoded),'book');icons.setScheme(decoded,'classic');assert.equal(icons.icon(toy,decoded),'🪁');
assert.throws(()=>icons.setScheme(data,'unknown'));assert.throws(()=>icons.setStyle(data,'unknown'));assert.throws(()=>icons.setIcon(data,toy,'../../private'));
const legacy=core.empty();legacy.preferences.categoryIcons={[icons.key(toy)]:'🧸'};assert.equal(icons.icon(toy,legacy),'toy');assert.equal(legacy.preferences.kimiCategoryIcons,undefined,'旧偏好转换不破坏原方案');
// Kimi intentionally permits a meaningful graphic to be shared, without decorative fallback.
icons.setIcon(data,{category:'餐饮'},'book');assert.equal(icons.icon({category:'餐饮'},data),icons.icon(toy,data));
const manifest=require('../miniprogram/utils/kimi-asset-manifest.js');for(const pair of Object.keys(manifest))for(const style of ['line','solid']){const [id,tone]=pair.split('-'),filename=path.resolve('miniprogram/assets/category-kimi',style,tone,id+'.png'),bytes=fs.readFileSync(filename);assert.equal(bytes.subarray(1,4).toString(),'PNG');assert.equal(bytes.readUInt32BE(16),96);assert.equal(bytes.readUInt32BE(20),96);}
for(const item of kimi.catalog){const options=icons.choices(data,toy).find(x=>x.value===item.value);assert.ok(options&&fs.existsSync('miniprogram'+options.iconSrc));}
const line=fs.readFileSync('miniprogram/assets/category-kimi/line/green/book.png'),solid=fs.readFileSync('miniprogram/assets/category-kimi/solid/green/book.png');assert.notDeepEqual(line,solid,'线性和面性不是相同图片');
let page,writes=0,tasks=[],role='owner';const p={core,store:{snapshot:()=>({data,user:{username:'owner',role}}),canEdit(){if(role==='viewer')throw Error('只读');},async save(next){data=next;writes++;}},run(page,fn){const task=fn();tasks.push(task);return task;},toast(){}};
vm.runInNewContext(fs.readFileSync('miniprogram/pages/manage/manage.js','utf8'),{Page:x=>page=x,require:n=>n==='../../utils/page'?p:n==='../../utils/category-icons'?icons:{},wx:{}});page.data=core.clone(page.data);page.setData=function(x){Object.assign(this.data,x);};
(async()=>{page.render();page.changeIconScheme({detail:{value:1}});await tasks.at(-1);assert.equal(icons.scheme(data),'classic');assert.equal(page.data.iconEditing,false);page.changeIconScheme({detail:{value:0}});await tasks.at(-1);assert.equal(icons.scheme(data),'kimi');page.changeIconStyle({detail:{value:0}});await tasks.at(-1);assert.equal(data.preferences.categoryIconStyle,'line');const previous=writes;role='viewer';page.changeIconScheme({detail:{value:1}});await assert.rejects(tasks.at(-1),/只读/);assert.equal(writes,previous);console.log('PASS · Kimi默认、双方案独立偏好、往返切换、旧偏好只读转换、两种本地96px资源、共享保存与只读保护');})().catch(e=>{console.error(e);process.exitCode=1;});
