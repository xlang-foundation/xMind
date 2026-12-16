'use strict';
const {readFileSync}=require('node:fs');
const {join}=require('node:path');

// Ship the same self-contained parser with the browser and editor. No
// workspace dependency resolution, compiler plugins or executable input.
module.exports=function reviewAsset(){
  const read=name=>readFileSync(join(__dirname,'..',name),'utf8');
  const root='node_modules/@babel/parser/';
  const license=read(root+'LICENSE');
  const parser=read(root+'lib/index.js').replace('//# sourceMappingURL=index.js.map','');
  return Buffer.from(read('patch-review.js')+'\n'+
    '/*! @babel/parser\n'+license+'\n*/\n'+
    '(() => {\nconst exports={};\n'+parser+'\n'+
    'globalThis.XMindParseSyntax=exports.parse;\n})();\n');
};
