const classic=require('./classic-category-icons'),kimi=require('./kimi-category-icons');
const schemes=[{value:'kimi',label:'Kimi 图标方案'},{value:'classic',label:'原图标方案'}],styles=[{value:'line',label:'精致线性'},{value:'solid',label:'柔和面性'}];
const scheme=data=>data?.preferences?.categoryIconScheme==='classic'?'classic':'kimi';
const engine=data=>scheme(data)==='classic'?classic:kimi;
function icon(t,data){return data?engine(data).icon(t,data):classic.icon(t);}
function presentation(t,data){return scheme(data)==='classic'?{icon:classic.icon(t,data),iconSrc:'',iconBg:''}:kimi.presentation(t,data);}
function build(data){return engine(data).build(data);}
function choices(data,t){return engine(data).choices(data,t);}
function setIcon(data,t,value){return engine(data).setIcon(data,t,value);}
function setScheme(data,value){if(!schemes.some(x=>x.value===value))throw Error('请选择有效图标方案');data.preferences={...data.preferences,categoryIconScheme:value};return data;}
function setStyle(data,value){if(!styles.some(x=>x.value===value))throw Error('请选择有效图标风格');data.preferences={...data.preferences,categoryIconStyle:value};return data;}
module.exports={icon,presentation,build,choices,setIcon,setScheme,setStyle,scheme,schemes,styles,key:classic.key,catalog:classic.catalog};
