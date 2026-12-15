const assets=require('./kimi-asset-manifest.js');
const key=t=>JSON.stringify([String(t.category||''),String(t.subcategory||'')]);
const tones={green:['#2f7a62','#e7f2eb'],food:['#b9653e','#fff0e7'],shopping:['#987232','#faf1df'],transport:['#507ca6','#eaf1fa'],fixed:['#68786c','#eef2ed'],baby:['#8766ad','#f1eaf8'],study:['#5b70b5','#ebeffc'],leisure:['#95608e','#f6eaf3'],health:['#3c867b','#e6f3ef'],family:['#ad6868','#f9ecec'],social:['#a76f4e','#f8ede6'],insurance:['#557ca6','#eaf0f8']};
// Only generic semantic keywords live in the application. Household assignments
// are authenticated ledger preferences, never an embedded category list.
const rules=[
 [/玩具|积木|公仔/,'toy'],[/奶粉|奶瓶/,'bottle'],[/尿布|纸尿裤/,'diaper'],
 [/咖啡|奶茶|饮料/,'cup'],[/水果/,'apple'],[/蔬菜|买菜|食材/,'basket'],[/外卖/,'takeout'],[/餐饮|餐厅|吃饭/,'food'],
 [/地铁|公交/,'train'],[/打车|出租/,'taxi'],[/停车/,'parking'],[/加油|油费/,'fuel'],[/充电/,'signal'],[/飞机|机票/,'suitcase'],[/交通|汽车/,'car'],
 [/物业/,'building'],[/水电|电费/,'bulb'],[/水费|饮用水/,'droplet'],[/居住|住房|家具/,'home'],[/维修|工具/,'wrench'],
 [/药品/,'pill'],[/牙科/,'tooth'],[/眼镜/,'glasses'],[/医疗|健康|体检/,'health'],[/保险/,'shield'],
 [/学费|培训|教育/,'graduation'],[/课程/,'course'],[/书|阅读|学习/,'book'],[/文具/,'pencil'],
 [/工资|薪资/,'salary'],[/奖金/,'coins'],[/投资|理财|股息/,'chart'],[/退款/,'receipt'],
 [/游戏/,'play'],[/运动|健身/,'dumbbell'],[/旅行|旅游/,'suitcase'],[/电影|娱乐/,'play'],
 [/家人|亲属/,'family'],[/婴儿|育儿|养娃/,'baby'],[/购物|日用/,'bag'],[/礼物|礼品/,'gift'],[/通讯|宽带/,'signal']
];
const legacy={'🧸':'toy','🍼':'bottle','🥛':'bottle','☕':'cup','☕🤝':'cup','🧋':'cup','🍎':'apple','🥬':'basket','🥡':'takeout','🍽️':'food','🍜':'food','🍲':'food','🚙':'car','🚇':'train','🚕':'taxi','🅿️':'parking','⛽':'fuel','🛣️':'road','🔧':'wrench','🚘🛡️':'carCheck','💡':'bulb','🚰':'droplet','💧':'droplet','🔥':'flame','🏘️':'building','🏠':'home','🛋️':'home','🧴':'spray','👗':'shirt','👕':'shirt','🧦':'shirt','🧖':'cream','💄':'lipstick','📱':'phone','💊':'pill','🩺':'stethoscope','👶':'baby','🎓':'graduation','📚':'book','🧑‍🏫':'course','🎬':'play','📺':'tv','🏃':'dumbbell','🏁':'flag','🧳':'suitcase','🎭':'theater','📶':'signal','💼':'salary','🧑‍💼':'service','🪙':'coins','🧧':'envelope','🎁':'gift','💸':'staffPay','🧺':'householdAllowance','🦶':'foot','💅':'nail','🦷':'tooth','🛏️':'bed','👓':'glasses','🩼':'stethoscope','👪':'family','🤝':'chat','🛡️':'shield','🫀🛡️':'shieldHeart','👴☂️':'shieldPerson','🔐':'shieldHome','🧒🛡️':'shieldBaby','🏞️🛡️':'shieldMedical','👴🪙':'shieldPension','🛟':'shieldCheck','🧾':'receipt','♻️':'resale','📈':'chart','🎈':'balloon','🎉':'smile','📆':'calendar','🏷️':'receipt'};
const labels=require('./kimi-icon-labels.js');
const catalog=Object.entries(labels).map(([value,label])=>({value,label}));
const valid=value=>typeof value==='string'&&Object.prototype.hasOwnProperty.call(labels,value);
function family(t){const match=rules.find(([pattern])=>pattern.test(t.category||''));const value=match?.[1]||'receipt';const tone=/餐|食|饮/.test(t.category||'')?'food':/交通|车/.test(t.category||'')?'transport':/医疗|健康/.test(t.category||'')?'health':/婴|育儿|养娃/.test(t.category||'')?'baby':/购物|日用/.test(t.category||'')?'shopping':'green';return [value,tone];}
function automatic(t){return rules.find(([pattern])=>pattern.test(t.subcategory||t.category||''))?.[1]||family(t)[0];}
function icon(t,data={}){const preferences=data.preferences||{},custom=preferences.kimiCategoryIcons?.[key(t)];if(valid(custom))return custom;const old=preferences.categoryIcons?.[key(t)];return legacy[old]||automatic(t);}
function presentation(t,data){const value=icon(t,data),tone=Object.prototype.hasOwnProperty.call(tones,data.preferences?.kimiCategoryTones?.[key(t)])?data.preferences.kimiCategoryTones[key(t)]:family(t)[1],style=data.preferences?.categoryIconStyle==='solid'?'solid':'line',assetTone=assets[value+'-'+tone]?tone:'green';return {icon:value,iconSrc:'/assets/category-kimi/'+style+'/'+assetTone+'/'+value+'.png',iconBg:tones[tone][1]};}
function build(data){const result=new Map();for(const parent of data.taxonomy||[]){if(parent.deleted)continue;const t={category:parent.name};result.set(key(t),icon(t,data));for(const child of parent.children||[])if(!child.deleted){const t={category:parent.name,subcategory:child.name};result.set(key(t),icon(t,data));}}for(const t of data.entries||[])if(!result.has(key(t)))result.set(key(t),icon(t,data));return result;}
function choices(data,t){const recommended=automatic(t);return catalog.map(item=>({...item,...presentation({...t}, {...data,preferences:{...data.preferences,kimiCategoryIcons:{...data.preferences?.kimiCategoryIcons,[key(t)]:item.value}}}),value:item.value,recommended:item.value===recommended})).sort((a,b)=>Number(b.recommended)-Number(a.recommended));}
function setIcon(data,t,value){if(!valid(value))throw Error('请选择 Kimi 图形库中的图标');if(!build(data).has(key(t)))throw Error('分类不存在，请刷新后重试');data.preferences={...data.preferences,kimiCategoryIcons:{...data.preferences?.kimiCategoryIcons,[key(t)]:value}};return data;}
module.exports={icon,presentation,build,choices,setIcon,catalog,key};
