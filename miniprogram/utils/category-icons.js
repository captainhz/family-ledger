// Local icons only. Allocate per complete category path, across parents and children.
// Unknown labels get a distinct name badge rather than an unrelated random emoji.
const rules=[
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
function candidates(t){const label=t.subcategory||t.category||'';if(t.subcategory&&/用品/.test(label)&&/养娃|育儿|孩子/.test(t.category))return ['🧷','🧼','🧦'];return rules.find(([pattern])=>pattern.test(label))?.[1]||[];}
function standalone(t){return candidates(t)[0]||(t.subcategory?candidates({category:t.category})[0]:null)||(t.type==='income'?'💰':'🏷️');}
function badge(t,used){const name=String(t.subcategory||t.category||'未分类').trim()||'未分类';const chars=Array.from(name);for(let length=1;length<=Math.min(4,chars.length);length++){const value=chars.slice(0,length).join('');if(!used.has(value))return value;}const stem=chars.slice(0,2).join('');let n=2;while(used.has(stem+n))n++;return stem+n;}
function build(data){const nodes=new Map();const add=t=>{if(t.category)nodes.set(key(t),{category:t.category,subcategory:t.subcategory||''});};
 for(const parent of data.taxonomy||[]){if(parent.deleted)continue;add({category:parent.name});for(const child of parent.children||[])if(!child.deleted)add({category:parent.name,subcategory:child.name});}
 for(const entry of data.entries||[])add(entry);
 const result=new Map(),used=new Set();
 // Source sorting, activation and recent transactions never change the assignment.
 const sorted=[...nodes].sort(([a],[b])=>a<b?-1:a>b?1:0);
 for(const [id,t] of sorted){const emoji=candidates(t).find(x=>!used.has(x));const value=emoji||badge(t,used);used.add(value);result.set(id,value);}
 return result;
}
const cache=new WeakMap();
function icon(t,data){if(!data)return standalone(t);let map=cache.get(data);if(!map){map=build(data);cache.set(data,map);}return map.get(key(t))||standalone(t);}
const isBadge=value=>/^[\u3400-\u9fffA-Za-z0-9]/.test(value);
module.exports={icon,build,key,isBadge};
