const assert=require('node:assert/strict'),c=require('../miniprogram/utils/core'),icons=require('../miniprogram/utils/category-icons');
const d=c.empty();d.preferences.categoryIconScheme='classic';d.taxonomy.push({name:'餐厅',active:false,children:[{name:'其他',active:true}]},{name:'家居',active:true,children:[{name:'沙发',active:true},{name:'其他',active:true}]},{name:'自定义类目',active:true,children:[{name:'自定义项目',active:true},{name:'自定义项目二',active:true}]});
d.entries.push({category:'旧分类',subcategory:'自定义项目',type:'expense'});
const map=icons.build(d);assert.equal(map.size,new Set(map.values()).size,'所有一级、二级及历史分类的图形图标应全局唯一');
assert.equal(c.icon({category:'养娃',subcategory:'玩具'},d),'🧸');assert.equal(c.icon({category:'餐饮',subcategory:'买菜'},d),'🥬');assert.equal(c.icon({category:'餐饮',subcategory:'外卖'},d),'🥡');assert.equal(c.icon({category:'交通',subcategory:'停车费'},d),'🅿️');
assert.notEqual(c.icon({category:'医疗'},d),c.icon({category:'医疗',subcategory:'药品'},d));
assert.notEqual(c.icon({category:'餐厅',subcategory:'其他'},d),c.icon({category:'家居',subcategory:'其他'},d));
for(const value of map.values())assert.ok(!/[\u3400-\u9fffA-Za-z0-9]/.test(value),'不能返回名称、字母或数字徽标');
const reordered=c.clone(d);reordered.taxonomy.reverse();reordered.entries.reverse();for(const x of reordered.taxonomy){x.children.reverse();x.active=!x.active;}assert.deepEqual([...icons.build(reordered)],[...map],'排序与停用不改变图标');
const row=c.decorate({category:'养娃',subcategory:'玩具',type:'expense',cents:100},d);assert.equal(row.icon,c.icon({category:'养娃',subcategory:'玩具'},d));
const selected=icons.choices(d,{category:'自定义类目'})[0].value;icons.setIcon(d,{category:'自定义类目'},selected);assert.equal(c.icon({category:'自定义类目'},d),selected);assert.equal(icons.build(d).size,new Set(icons.build(d).values()).size);assert.throws(()=>icons.setIcon(d,{category:'自定义类目'},c.icon({category:'养娃',subcategory:'玩具'},d)),/已被其他/);assert.throws(()=>icons.setIcon(d,{category:'自定义类目'},'自定义'),/图标库/);
console.log('PASS · 一级二级全局唯一、同名子类区分、具体语义、纯图形回退与手动指定、拒绝重复及文字、排序停用稳定及流水一致');
// Saved choices are persisted in shared preferences and cannot use another path's graphic.
let managed=c.empty('owner'),page,writes=0,tasks=[];managed.preferences.categoryIconScheme='classic';const p={core:c,store:{snapshot:()=>({data:managed,user:{username:'owner',role:'owner'}}),canEdit(){},async save(next){managed=next;writes++;}},run(page,fn){const task=fn();tasks.push(task);return task;},toast(){}};
require('node:vm').runInNewContext(require('node:fs').readFileSync('miniprogram/pages/manage/manage.js','utf8'),{Page:x=>page=x,require:n=>n==='../../utils/page'?p:n==='../../utils/category-icons'?icons:{},wx:{}});
page.data=c.clone(page.data);page.setData=function(x){Object.assign(this.data,x);};
(async()=>{page.render();page.chooseIcon({currentTarget:{dataset:{index:0,child:0}}});assert.equal(page.data.iconEditing,true);const selected=page.data.iconChoices[0].value;page.saveIcon({currentTarget:{dataset:{value:selected}}});await tasks.at(-1);assert.equal(writes,1);assert.equal(page.data.iconEditing,false);assert.equal(c.icon({category:'餐饮',subcategory:'买菜'},managed),selected);page.setData({readonly:true});page.chooseIcon({currentTarget:{dataset:{index:0}}});assert.equal(page.data.iconEditing,false);console.log('PASS · 自定义选图保存共享配置、关闭弹层及只读成员不打开编辑');})().catch(e=>{console.error(e);process.exitCode=1;});
