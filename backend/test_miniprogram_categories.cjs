// Exercise category interactions using reordered, inactive and deleted source rows.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const core=require('../miniprogram/utils/core');
let state=core.empty('owner'),writes=0,sheet,role='owner',page;
state.taxonomy=[
 {name:'停用的大类',active:false,children:[]},
 {name:'餐饮和很长的分类名称',active:true,order:2,children:[{name:'停用子类',active:false},{name:'买菜',active:true},{name:'已删子类',active:false,deleted:true}]},
 {name:'工资',kind:'income',active:true,order:1,children:[]},
 {name:'已删除',active:false,deleted:true,children:[]}
];
const tasks=[];
const store={snapshot:()=>({data:state,user:{username:'owner',role},revision:1}),canEdit(){if(role==='viewer')throw Error('只读');},async save(next){state=next;writes++;}};
const p={store,core,run(page,fn){const task=fn();tasks.push(task);return task;},confirm:async()=>true,toast(){}};
vm.runInNewContext(fs.readFileSync('miniprogram/pages/manage/manage.js','utf8'),{
 Page:definition=>page=definition,require:name=>name==='../../utils/page'?p:name==='../../utils/category-icons'?require('../miniprogram/utils/category-icons'):{},wx:{showActionSheet:options=>sheet=options}
});
page.data=core.clone(page.data);page.setData=function(update){Object.assign(this.data,update);};
const event=(index,child)=>({currentTarget:{dataset:{index,...(child===undefined?{}:{child})}}});
(async()=>{
 page.render();assert.equal(page.data.categories.length,3);
 assert.equal(page.data.categories[0].name,'工资');assert.equal(page.data.categories[0].expanded,true);
 assert.equal(page.data.categories.at(-1).startsInactive,true);
 assert.equal(page.data.activeCategoryCount,2);
 page.expandCategory(event(1));assert.equal(page.data.categories.find(c=>c._index===1).expanded,true);
 page.expandCategory(event(1));assert.ok(page.data.categories.every(c=>!c.expanded));assert.equal(writes,0);
 page.toggleCategoryForm();assert.equal(page.data.showCategoryForm,true);assert.equal(writes,0);
 page.categoryActions(event(1,1));assert.deepEqual(Array.from(sheet.itemList),['停用分类','删除分类']);
 sheet.success({tapIndex:0});await tasks.at(-1);
 assert.equal(state.taxonomy[1].children[1].active,false);assert.equal(state.taxonomy[1].children[0].active,false);
 page.order({currentTarget:{dataset:{index:1,order:2}},detail:{value:'1'}});await tasks.at(-1);
 assert.equal(state.taxonomy[1].order,1);assert.equal(state.taxonomy[2].order,2);
 const previous=writes;page.order({currentTarget:{dataset:{index:1,order:1}},detail:{value:'1'}});assert.equal(writes,previous);
 role='viewer';page.render();sheet=null;page.categoryActions(event(1));assert.equal(sheet,null);
 page.toggleCategoryForm();assert.equal(writes,previous);
 console.log('PASS · 分类折叠不写账本、排序使用源索引、子类菜单与只读权限、停用靠后和删除隐藏');
})().catch(error=>{console.error(error);process.exitCode=1;});
