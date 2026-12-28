import fs from 'node:fs';
const [input,output]=process.argv.slice(2);let code=fs.readFileSync(input,'utf8');
const start=code.indexOf('async function ensureNasSchedule('),end=code.indexOf('// The NAS account and server-side path boundary');
if(start<0||end<start)throw Error('Scheduled NAS module boundary not found');
const helpers=fs.readFileSync(new URL('../backend/content-studio-nas-schedule.mjs',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
code=code.slice(0,start)+helpers+'\n'+code.slice(end);
const anchor="    if(path==='/nas/settings'&&['GET','PUT'].includes(request2.method)){";
if(code.split(anchor).length!==2)throw Error('Route boundary changed');
code=code.replace(anchor,`    if(path==='/nas/projects'&&request2.method==='GET'){
      try{return json6(await listNasProjects(env2));}catch(e){return json6({error:e.message},503);}
    }
`+anchor).replace('updateNasSchedule(env2,await readStudioJson(request2,2000))','updateNasSchedule(env2,await readStudioJson(request2,12000))');
fs.writeFileSync(output,code);
