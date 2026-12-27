import fs from 'node:fs';
const [input,output]=process.argv.slice(2);let code=fs.readFileSync(input,'utf8');
const read=name=>fs.readFileSync(new URL('../backend/'+name,import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
function once(from,to){if(code.split(from).length!==2)throw Error('Live source changed: '+from.slice(0,80));code=code.replace(from,to);}
const start=code.indexOf('async function createStudioIdea('),end=code.indexOf('\n',code.indexOf('\n}',start)+2);
if(start<0||end<start)throw Error('Idea helper not found');code=code.slice(0,start)+read('content-studio-ideas.mjs')+code.slice(end);
once('    if (path === "/ideas" && request2.method === "POST") {',`    if (["/nas/list","/nas/preview"].includes(path) && request2.method === "POST") {
      try { const input=await readStudioJson(request2,4000); return json6(await (path.endsWith("/list")?listStudioNas(env2,input):studioNasPreview(env2,input))); }
      catch(e) { return json6({error:e.message},503); }
    }
    if (path === "/ideas" && request2.method === "POST") {`);
once('editorialStyle: job.editorialStyle} : {})','editorialStyle: job.editorialStyle, nasSources: await loadStudioNasSources(env2,job)} : {})');
once('  if (input?.instructionsRead === true)',`  if (Object.hasOwn(input||{},'nasSourceRead')) {
    if(!input.nasSourceRead)return json6({nasSources:[]});
    if(!/^manual_idea_[a-f0-9]{32}$/.test(input.nasSourceRead))throw new StudioInputError('Invalid source request');
    const saved=await env2.DB.prepare('SELECT payload FROM content_studio_runs WHERE id=?').bind(input.nasSourceRead).first();
    if(!saved)throw new StudioInputError('Source request unavailable');
    return json6({nasSources:await loadStudioNasSources(env2,JSON.parse(saved.payload))});
  }
  if (input?.instructionsRead === true)`);
// Image provenance is derived from the authenticated job, never from generated text.
once('  const existing = await env2.DB.prepare(\n    "SELECT id FROM content_studio_drafts WHERE id=?"',`  if (/^idea(?:edu|marketing)_[a-f0-9]{32}$/.test(draft.id)) {
    const source=await env2.DB.prepare("SELECT payload FROM content_studio_runs WHERE id=?").bind("manual_idea_"+draft.id.split("_").pop()).first();
    const job=source?JSON.parse(source.payload):null;
    if(job?.nasImages?.length)draft.nasSource={paths:job.nasPaths,reviewRequired:true};
  }
  const existing = await env2.DB.prepare(
    "SELECT id FROM content_studio_drafts WHERE id=?"`);
once('FROM content_studio_drafts d WHERE created_at>? AND NOT EXISTS','FROM content_studio_drafts d WHERE created_at>? AND json_extract(payload,\'$.nasSource\') IS NULL AND NOT EXISTS');
fs.writeFileSync(output,read('content-studio-nas.mjs')+'\n'+code);
