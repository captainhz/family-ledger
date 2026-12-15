// Optional official compiler check; pass an installed miniprogram-ci directory.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../miniprogram');
function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);}
const files=walk(root);for(const file of files){if(file.endsWith('.json'))JSON.parse(fs.readFileSync(file,'utf8'));if(file.endsWith('.js')){const source=fs.readFileSync(file,'utf8');new vm.Script(source,{filename:file});for(const match of source.matchAll(/require\(\s*['"](\.[^'"]+)['"]\s*\)/g)){const target=path.resolve(path.dirname(file),match[1]);if(path.extname(target)&&!target.endsWith('.js'))throw Error('原生模块仅加载 JavaScript：'+file+' -> '+match[1]);const resolved=target.endsWith('.js')?target:target+'.js';if(!resolved.startsWith(root+path.sep)||!fs.existsSync(resolved))throw Error('无法解析模块：'+file+' -> '+match[1]);}}}
const app=JSON.parse(fs.readFileSync(path.join(root,'app.json')));for(const page of app.pages)for(const ext of ['js','json','wxml','wxss'])if(!fs.existsSync(path.join(root,page+'.'+ext)))throw Error('缺少 '+page+'.'+ext);
console.log('PASS · JSON、JavaScript、页面入口与文件结构');
if(process.argv[2]){
 const {spawnSync}=require('node:child_process');
 const folder=path.resolve(process.argv[2],'dist/modules/fullcompiler/trans/wcc/build',process.platform+'_'+process.arch);
 for(const [name,ext] of [['wcc','.wxml'],['wcsc','.wxss']]){
  const addon=path.join(folder,name+'.node'),selected=files.filter(f=>f.endsWith(ext));
  for(const file of selected){
   const source=`const fs=require('node:fs'),compile=require(process.argv[1]);try{const result=compile({cwd:process.cwd(),files:['index'+process.argv[3]],contents:[fs.readFileSync(process.argv[2],'utf8')],replaceContent:{},verbose:false,debug:false,debugWXS:false,showNewTree:false,isPlugin:false,addTestAttre:false,independent:false,genfuncname:'$gwx',isCut:false,lazyload:false,lazyloadConfig:'',pageCount:1,classPrefix:''});if(!result)throw Error('No compiler output');}catch(e){console.error(String(e));process.exitCode=1;}`;
   const result=spawnSync(process.execPath,['-e',source,addon,file,ext],{timeout:10000,encoding:'utf8'});
   if(result.error||result.status!==0)throw Error(file+': '+(result.stderr||result.error||'compile failed'));
  }
  console.log('PASS · 微信官方 '+name+' 逐文件语法编译 '+selected.length+' 个文件');
 }
}
else console.log('提示：未传入 miniprogram-ci 路径，本次仅做静态检查，未执行官方模板编译。');
