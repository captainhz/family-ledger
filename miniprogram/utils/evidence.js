const api=require('./api');
const isReference=value=>typeof value==='string'&&/^ledger-evidence:[0-9a-f]{64}$/.test(value);
async function get(value){
 if(!isReference(value))return value;
 const result=await api.request('evidence?ref='+encodeURIComponent(value));
 if(typeof result.evidence!=='string'||!result.evidence.startsWith('data:image/'))throw Error('截图加载不完整，请重试');
 return result.evidence;
}
async function hydrate(data){
 const copy=JSON.parse(JSON.stringify(data)),targets=[];
 function visit(x){if(Array.isArray(x))x.forEach(visit);else if(x&&typeof x==='object')for(const [key,value] of Object.entries(x)){if(key==='evidence'&&isReference(value))targets.push([x,key,value]);else visit(value);}}
 visit(copy);const refs=[...new Set(targets.map(x=>x[2]))],images=new Map();let index=0;
 await Promise.all(Array.from({length:Math.min(3,refs.length)},async()=>{while(index<refs.length){const ref=refs[index++];images.set(ref,await get(ref));}}));
 for(const [target,key,ref] of targets)target[key]=images.get(ref);
 return copy;
}
module.exports={get,hydrate,isReference};
