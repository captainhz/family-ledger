// Local icons only. Allocate per complete category path, across parents and children.
// Every category uses a graphic. Custom choices are shared through ledger preferences.
const rules=[
 [/随便吃|便饭|小吃/,['🍜','🍱','🥘']], [/^水$|饮用水|矿泉水/,['💧','🚰','🫗']],
 [/服饰鞋包/,['👗','👠','👜']], [/穿戴/,['🧦','🧢','🧣']], [/护肤/,['🧖','🪞']], [/化妆/,['💄','💅']], [/买了开心|开心花/,['🎈','🎉','🪅']],
 [/过路|高速|路桥/,['🛣️','🌉']], [/保养|洗车/,['🔧','🧽','🛞']], [/车.*保险|车险/,['🚘🛡️','🚗☂️']],
 [/薪酬支出|劳务工资|家政工资/,['💸','🧑‍🍳']], [/固定费用|固定开支/,['📆','🗓️']], [/生活费|家用/,['🧺','🧹']], [/吃喝/,['🥣','🍌']],
 [/学习成长/,['🌱','🎓']], [/买课|课程/,['🧑‍🏫','🖥️']], [/马拉松/,['🏁','🏃‍♂️']],
 [/文化娱乐/,['🎨','🎻']], [/电子榨菜|追剧|视频/,['📺','🎞️']], [/洗脚|按摩|足疗/,['🦶','💆']], [/美甲/,['💅','🪞']],
 [/保健品|营养/,['🧬','🥗']], [/看牙|牙科/,['🦷','🪥']], [/住院/,['🛏️','🚑']], [/眼镜|视力/,['👓','🕶️']], [/医疗器械/,['🩼','🩻']],
 [/^家人$|家庭/,['👪','🫶']], [/节假日红包/,['🧧','🏮']], [/父母.*买|父母.*购物/,['👴🛒','👵🎁']], [/父母.*医疗/,['👴🩺','👵🏥']], [/其他人购物/,['🛒🎁','🛍️🤝']],
 [/社交|交际/,['🤝','🥂']], [/请吃饭/,['🥘','🥂']], [/请咖啡/,['☕🤝','☕🎁']], [/买礼物/,['🎁','💐']], [/发红包/,['✉️','🧧🤝']],
 [/重疾/,['🫀🛡️','🏥☂️']], [/父母保险/,['👴☂️','👵🛡️']], [/财产保险/,['🔐','🏠🛡️']], [/儿子保险|儿童保险/,['🧒🛡️','👶☂️']], [/西湖保|惠民保/,['🏞️🛡️','🏙️☂️']], [/养老保险|养老金/,['👴🪙','🧓☂️']], [/其他保险/,['🛟','☂️📋']],
 [/专业服务|咨询/,['🧑‍💼','🛠️💰']], [/闲置|二手|出售/,['♻️','📦💰']], [/股票分红|股息/,['🪙','📊']], [/退税|返税/,['🧾','🏦↩️']],

 [/玩具|积木|公仔/,['🧸','🪀','🪁','🧩']], [/奶粉|奶瓶/,['🍼','🥛']], [/尿布|纸尿裤/,['🧷','🧼']], [/童装|婴儿服/,['👕','🧦']],
 [/咖啡/,['☕','🫘']], [/饮料|奶茶|果汁/,['🧋','🧃','🥤']], [/水果/,['🍎','🍊','🍇','🍓']], [/买菜|蔬菜|食材/,['🥬','🥦','🥕','🧺']], [/外卖/,['🥡','🛵']], [/早餐|面包/,['🥐','🍞','🥯']], [/零食|甜品/,['🍪','🍰','🍩','🍫']], [/聚餐|餐厅|餐饮|吃饭/,['🍽️','🍲','🥢','🍚']],
 [/公交|地铁/,['🚇','🚌','🚉']], [/打车|出租/,['🚕','🚖']], [/停车/,['🅿️']], [/加油|油费/,['⛽','🛢️']], [/充电/,['🔋','⚡']], [/机票|飞机/,['✈️','🛫']], [/火车|高铁/,['🚄','🚆']], [/汽车|交通|养车/,['🚙','🚗','🛞']],
 [/电费|水电/,['💡','🔦','🔆']], [/水费/,['🚰','💧']], [/燃气/,['🔥','🍳']], [/物业/,['🏘️','🏢']], [/房租|房贷|居住/,['🏠','🏡','🔑']], [/装修|维修/,['🛠️','🔧','🪛','🔨']], [/家具|家居/,['🛋️','🪑','🛏️']], [/家电/,['🔌','📺','🧊']],
 [/日用品|清洁|洗护/,['🧴','🧼','🪥','🧽']], [/衣服|服装|衣物/,['👕','👚','🧥','👔']], [/鞋/,['👟','👞','👢']], [/包包|箱包/,['👜','🎒','💼']], [/美妆|护肤|美容/,['💄','🪞','🧖']], [/理发/,['💇','✂️']], [/数码|手机|电子/,['📱','💻','⌨️','🖱️']], [/购物|百货/,['🛍️','🛒']],
 [/药品|买药/,['💊','🩹']], [/医疗|看病|医院|体检/,['🩺','🏥','💉']], [/保险/,['🛡️','☂️']], [/养娃|育儿|孩子/,['👶','🧑‍🍼']], [/学费|教育|培训/,['🎓','🏫','🧑‍🏫']], [/书|阅读/,['📚','📖','📕']], [/文具/,['✏️','🖊️','📐']],
 [/电影/,['🎬','📽️','🎞️']], [/游戏/,['🎮','🕹️','🎲']], [/运动|健身/,['🏃','🏋️','⚽','🏸']], [/旅行|旅游/,['🧳','🗺️','🧭']], [/酒店|住宿/,['🏨','🛎️']], [/娱乐/,['🎭','🎪','🎡']], [/会员|订阅/,['🎟️','🎫']], [/通讯|话费|宽带/,['📶','☎️','📡']], [/宠物/,['🐾','🐕','🐈']],
 [/工资|薪资/,['💼','🏦']], [/奖金|年终/,['🏅','🏆']], [/利息|理财|投资/,['📈','💹']], [/兼职|副业/,['🧑‍💻','🧑‍🔧']], [/红包/,['🧧']], [/礼物|礼品|人情/,['🎁','💐']], [/收入/,['💰','💴']], [/转账|转移|还款/,['↔️','🔄']], [/其他/,['🏷️','📦']]
];
const key=t=>JSON.stringify([String(t.category||''),String(t.subcategory||'')]);
function candidates(t){const label=t.subcategory||t.category||'';if(t.subcategory&&/工资/.test(label)&&/固定|家政/.test(t.category))return ['💸','🧑‍🍳'];if(t.subcategory&&/用品/.test(label)&&/养娃|育儿|孩子/.test(t.category))return ['🧷','🧼','🧦'];return rules.find(([pattern])=>pattern.test(label))?.[1]||[];}
function standalone(t){return candidates(t)[0]||(t.subcategory?candidates({category:t.category})[0]:null)||(t.type==='income'?'💰':'🏷️');}
function graphicFallback(t,used){
 const theme=candidates({category:t.category})[0]||(t.type==='income'?'💰':'🗂️');
 const detail=['📎','🗃️','🧩','📦','🗒️','🧷','🗂️'];
 for(const mark of detail){const value=theme+mark;if(!used.has(value))return value;}
 for(const left of detail)for(const right of detail){const value=theme+left+right;if(!used.has(value))return value;}
 throw Error('该分类的可用图形已用完，请先在分类管理更换图标');
}
const catalog=[...new Map(rules.flatMap(([pattern,values])=>values.map(value=>[value,{value,label:pattern.source.split('|')[0].replace(/[^\u3400-\u9fff]/g,'')||'分类图形'}]))).values()];
function nodes(data){const result=new Map();const add=t=>{if(t.category)result.set(key(t),{category:t.category,subcategory:t.subcategory||'',type:t.type});};
 for(const parent of data.taxonomy||[]){if(parent.deleted)continue;add({category:parent.name,type:parent.kind});for(const child of parent.children||[])if(!child.deleted)add({category:parent.name,subcategory:child.name,type:parent.kind});}
 for(const entry of data.entries||[])if(!result.has(key(entry)))add(entry);
 return result;
}
function build(data){const entries=nodes(data),result=new Map(),used=new Set(),saved=data.preferences?.categoryIcons||{};
 const sorted=[...entries].sort(([a],[b])=>a<b?-1:a>b?1:0);
 // Explicit choices reserve their graphic before automatic matching; duplicates are repaired.
 for(const [id] of sorted){const value=saved[id];if(catalog.some(x=>x.value===value)&&!used.has(value)){result.set(id,value);used.add(value);}}
 const allocation=sorted.slice().sort((a,b)=>Number(!!a[1].subcategory)-Number(!!b[1].subcategory));
 for(const [id,t] of allocation){if(result.has(id))continue;const emoji=candidates(t).find(x=>!used.has(x));const value=emoji||graphicFallback(t,used);used.add(value);result.set(id,value);}
 return new Map(sorted.map(([id])=>[id,result.get(id)]));
}
function choices(data,t){const current=key(t),map=build(data),used=new Set([...map].filter(([id])=>id!==current).map(([,value])=>value)),recommended=new Set(candidates(t));return catalog.filter(x=>!used.has(x.value)).map(x=>({...x,recommended:recommended.has(x.value)})).sort((a,b)=>Number(b.recommended)-Number(a.recommended));}
function setIcon(data,t,value){if(!catalog.some(x=>x.value===value))throw Error('请选择图标库中的图形');const current=key(t),map=build(data);if(!map.has(current))throw Error('分类不存在，请刷新后重试');if([...map].some(([id,assigned])=>id!==current&&assigned===value))throw Error('该图标已被其他一级或二级分类使用，请换一个');data.preferences={...data.preferences,categoryIcons:{...data.preferences?.categoryIcons,[current]:value}};cache.delete(data);return data;}
const cache=new WeakMap();
function icon(t,data){if(!data)return standalone(t);let map=cache.get(data);if(!map){map=build(data);cache.set(data,map);}return map.get(key(t))||standalone(t);}
module.exports={icon,build,key,choices,setIcon,catalog};
