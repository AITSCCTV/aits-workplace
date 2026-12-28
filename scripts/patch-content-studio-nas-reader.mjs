import fs from 'node:fs';
const [input,output]=process.argv.slice(2);let code=fs.readFileSync(input,'utf8');
const start=code.indexOf('// The NAS account and server-side path boundary');
const end=code.indexOf('"use strict";',start);
if(start<0||end<start)throw Error('NAS reader boundary changed');
const helper=fs.readFileSync(new URL('../backend/content-studio-nas.mjs',import.meta.url),'utf8').replace(/^export /gm,'');
fs.writeFileSync(output,code.slice(0,start)+helper+'\n'+code.slice(end));
