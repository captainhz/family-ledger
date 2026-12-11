const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('miniprogram/utils/preview.js','utf8');
function preview(globals){const module={exports:{}};vm.runInNewContext(source,{module,...globals});return module.exports.localCard();}
assert.equal(preview({}),false);assert.equal(preview({window:{location:{hostname:'127.0.0.1'}},document:{}}),true);assert.equal(preview({window:{location:{hostname:'localhost'}},document:{}}),true);assert.equal(preview({window:{location:{hostname:'mini-program.hzmsph.com'}},document:{}}),false);assert.equal(preview({window:{location:{hostname:'127.0.0.1'}}}),false);
console.log('PASS · 电脑本地浏览器预览可演示，原生真机与公网环境不自动进入演示');
