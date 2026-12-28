import fs from 'node:fs';
const [input,output]=process.argv.slice(2);let code=fs.readFileSync(input,'utf8');
function once(from,to){if(code.split(from).length!==2)throw Error('Live source changed: '+from.slice(0,100));code=code.replace(from,to);}
const helpers=fs.readFileSync(new URL('../backend/content-studio-nas-schedule.mjs',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
once('  if (input?.instructionsRead === true) return json6(await readStudioInstructions(env2.DB));',`  if (input?.instructionsRead === true) return json6({...await readStudioInstructions(env2.DB),nasSchedule:input.nasSchedule?await scheduledNasSources(env2,input.nasSchedule):null});`);
once("    if(!/^manual_idea_[a-f0-9]{32}$/.test(input.nasSourceRead))",`    if(/^nas_(edu|marketing)_\\d{8}$/.test(input.nasSourceRead))return json6({nasSources:await readScheduledNasSource(env2,input.nasSourceRead)});
    if(!/^manual_idea_[a-f0-9]{32}$/.test(input.nasSourceRead))`);
once('  const draft = validateDraft({ ...input?.draft, images: [] });','  const draft = validateDraft({ ...input?.draft, images: [] });\n  await attachScheduledNas(env2,draft);');
once('  return json6({ ok: true, id: draft.id }, 201);','  await commitScheduledNas(env2,draft);\n  return json6({ ok: true, id: draft.id }, 201);');
once('    if (["/nas/list","/nas/preview"].includes(path)',`    if(path==='/nas/settings'&&['GET','PUT'].includes(request2.method)){
      try{return json6(request2.method==='GET'?await readNasSchedule(env2):await updateNasSchedule(env2,await readStudioJson(request2,2000)));}
      catch(e){return json6({error:e.message},409);}
    }
    if (["/nas/list","/nas/preview"].includes(path)`);
fs.writeFileSync(output,helpers+'\n'+code);
