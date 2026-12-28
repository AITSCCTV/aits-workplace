import fs from 'node:fs';
const [input,output]=process.argv.slice(2);let code=fs.readFileSync(input,'utf8');
const start=code.indexOf('async function ensureNasSchedule('),end=code.indexOf('// The NAS account and server-side path boundary');
if(start<0||end<start||code.includes("const NAS_MATCH_VERSION="))throw Error('NAS matching patch boundary changed');
const module=name=>fs.readFileSync(new URL('../backend/'+name,import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
code=code.slice(0,start)+module('content-studio-nas-match.mjs')+'\n'+module('content-studio-nas-schedule.mjs')+'\n'+code.slice(end);
const anchor=':studioNasPreview(env2,input)';if(code.split(anchor).length!==2)throw Error('Preview route changed');
code=code.replace(anchor,':input.selectionPreview===true?previewNasSelection(env2,input):studioNasPreview(env2,input)');
fs.writeFileSync(output,code);
