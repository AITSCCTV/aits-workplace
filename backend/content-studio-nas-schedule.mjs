import {matchNasImages} from './content-studio-nas-match.mjs';
import {STUDIO_NAS_ROOT,studioNasPath,listStudioNas,snapshotStudioNas,loadStudioNasSources} from './content-studio-nas.mjs';

export async function ensureNasSchedule(db){
 await db.exec(`CREATE TABLE IF NOT EXISTS content_studio_nas_settings(id INTEGER PRIMARY KEY CHECK(id=1),enabled INTEGER NOT NULL DEFAULT 0,revision INTEGER NOT NULL DEFAULT 0);
 INSERT OR IGNORE INTO content_studio_nas_settings(id) VALUES(1);
 CREATE TABLE IF NOT EXISTS content_studio_nas_slots(id TEXT PRIMARY KEY,draft_id TEXT UNIQUE NOT NULL,state TEXT NOT NULL,payload TEXT NOT NULL,notice TEXT,created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS content_studio_nas_used(fingerprint TEXT PRIMARY KEY,slot_id TEXT NOT NULL,used INTEGER NOT NULL DEFAULT 0,reserved_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS content_studio_nas_options(id INTEGER PRIMARY KEY,revision INTEGER NOT NULL,payload TEXT NOT NULL);
 INSERT OR IGNORE INTO content_studio_nas_options(id,revision,payload) SELECT 1,revision,json_object('mode',CASE WHEN enabled=1 THEN 'NAS_MAIN' ELSE 'AI' END,'selection','AUTO','projectPath','','projectBrief','','reuseToken','') FROM content_studio_nas_settings WHERE id=1;
 CREATE TABLE IF NOT EXISTS content_studio_nas_projects(path TEXT PRIMARY KEY,slot_id TEXT NOT NULL,brief TEXT NOT NULL DEFAULT '');
 CREATE TABLE IF NOT EXISTS content_studio_nas_briefs(path TEXT PRIMARY KEY,brief TEXT NOT NULL,revision INTEGER NOT NULL);`);
}
async function nasOptions(db){const row=await db.prepare('SELECT revision,payload FROM content_studio_nas_options WHERE id=1').first();return {...JSON.parse(row.payload),revision:row.revision};}
export function nasProjectPath(path){studioNasPath(path);const name=path.slice(STUDIO_NAS_ROOT.length+1);if(!name||name.includes('/')||name.startsWith('.')||/^TEST(?:[-_ .]|$)/i.test(name))throw Error('Choose a project folder directly inside /Picture/Content Studio.');return path;}
export async function readNasSchedule(env){
 await ensureNasSchedule(env.DB);
 const settings=await nasOptions(env.DB);
 const last=await env.DB.prepare('SELECT state,notice,created_at FROM content_studio_nas_slots ORDER BY created_at DESC,rowid DESC LIMIT 1').first();
 return {...settings,enabled:settings.mode!=='AI',configured:!!env.CONTENT_STUDIO_NAS_PASSWORD,root:STUDIO_NAS_ROOT,last:last||null};
}
export async function updateNasSchedule(env,input){
 if(!Number.isSafeInteger(input.revision))throw Error('Invalid NAS setting.');
 await ensureNasSchedule(env.DB);
 const old=await nasOptions(env.DB),mode=input.mode??(typeof input.enabled==='boolean'?(input.enabled?'NAS_MAIN':'AI'):old.mode);
 const selection=input.selection??old.selection,projectPath=input.projectPath??old.projectPath,projectBrief=input.projectBrief??(projectPath===old.projectPath?old.projectBrief:'');
 if(!['AI','NAS_MAIN','NAS_PROJECT'].includes(mode)||!['AUTO','SPECIFIC'].includes(selection)||typeof projectPath!=='string'||typeof projectBrief!=='string'||projectBrief.length>2000||(input.reuseProject!==undefined&&typeof input.reuseProject!=='boolean'))throw Error('Invalid image source settings.');
 if(projectPath)nasProjectPath(projectPath);
 if(mode==='NAS_PROJECT'&&selection==='SPECIFIC'&&!projectPath)throw Error('Choose a project folder.');
 if(input.reuseProject&&!(mode==='NAS_PROJECT'&&selection==='SPECIFIC'&&projectPath))throw Error('Choose a specific project before requesting another angle.');
 const reuseToken=input.reuseProject?crypto.randomUUID():projectPath===old.projectPath?old.reuseToken:'';
 const topicFocus=input.topicFocus??old.topicFocus??'';
 if(typeof topicFocus!=='string'||topicFocus.length>1000)throw Error('Topic focus must be under 1000 characters.');
 const payload={mode,selection,projectPath,projectBrief,reuseToken,topicFocus};
 const r=await env.DB.prepare('UPDATE content_studio_nas_options SET payload=?,revision=revision+1 WHERE id=1 AND revision=?').bind(JSON.stringify(payload),input.revision).run();
 if(r.meta.changes!==1)throw Error('The setting changed. Refresh and try again.');
 if(projectPath)await env.DB.prepare('INSERT INTO content_studio_nas_briefs(path,brief,revision) VALUES(?,?,?) ON CONFLICT(path) DO UPDATE SET brief=excluded.brief,revision=excluded.revision WHERE excluded.revision>content_studio_nas_briefs.revision').bind(projectPath,projectBrief,input.revision+1).run();
 return readNasSchedule(env);
}
export function scheduledNasIdentity(input){
 if(!input||input.oneTimeIdea||input.preview||input.job==='RECOVERY')return null;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(input.scheduledFor)||!['EDUCATIONAL','MARKETING'].includes(input.editorialStyle))throw Error('Invalid scheduled NAS slot.');
 const date=new Date(input.scheduledFor+'T00:00:00Z');
 if(!Number.isFinite(+date)||date.toISOString().slice(0,10)!==input.scheduledFor||date.getUTCDay()!==(input.editorialStyle==='EDUCATIONAL'?1:4))throw Error('Invalid scheduled NAS date.');
 const draftId=(input.editorialStyle==='EDUCATIONAL'?'edu_':'marketing_')+input.scheduledFor.replaceAll('-','');
 return {id:'nas_'+draftId,draftId};
}
export function eligibleNasFiles(files,root=STUDIO_NAS_ROOT){
 return files.filter(f=>f.selectable&&!f.directory&&!/[\\/]/.test(f.name)&&f.path===root+'/'+f.name&&!/^TEST(?:[-_ .]|$)/i.test(f.name))
 .sort((a,b)=>(a.modifiedAt||0)-(b.modifiedAt||0)||a.name.localeCompare(b.name));
}
async function nasFolderFiles(env,path,list){const files=[];let offset=0;do{const page=await list(env,{path,offset});files.push(...page.files);offset=page.nextOffset;}while(offset!==null&&offset<=10000);return files;}
export async function listNasProjects(env,list=listStudioNas){
 await ensureNasSchedule(env.DB);
 const entries=await nasFolderFiles(env,STUDIO_NAS_ROOT,list),projects=[];
 for(const f of entries){if(!f.directory)continue;try{nasProjectPath(f.path);}catch{continue;}
  const used=await env.DB.prepare('SELECT slot_id FROM content_studio_nas_projects WHERE path=?').bind(f.path).first();
  const brief=await env.DB.prepare('SELECT brief FROM content_studio_nas_briefs WHERE path=?').bind(f.path).first();
  projects.push({name:f.name,path:f.path,used:!!used,modifiedAt:f.modifiedAt,brief:brief?.brief||''});
 }
 return {projects:projects.sort((a,b)=>(a.modifiedAt||0)-(b.modifiedAt||0)||a.name.localeCompare(b.name))};
}
async function nasFingerprint(file){
 // Persist file versions so changing an image permits a new selection without reusing an unchanged file.
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([file.path,file.size,file.modifiedAt])));
 return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}
export async function scheduledNasSources(env,input,services={list:listStudioNas,snapshot:snapshotStudioNas,load:loadStudioNasSources}){
 const identity=scheduledNasIdentity(input);if(!identity)return null;
 const db=env.DB;await ensureNasSchedule(db);
 if(await db.prepare('SELECT id FROM content_studio_drafts WHERE id=?').bind(identity.draftId).first())return null;
 let slot=await db.prepare('SELECT * FROM content_studio_nas_slots WHERE id=?').bind(identity.id).first();
 if(slot){
  if(slot.state==='IMPORTING'){
   if(Date.now()-Date.parse(slot.created_at)<15*60000)throw Error('NAS slot preparation is already running. Retry shortly.');
   await db.prepare("UPDATE content_studio_nas_slots SET state='AI_FALLBACK',notice='NAS_UNAVAILABLE' WHERE id=? AND state='IMPORTING'").bind(slot.id).run();
   await db.prepare('DELETE FROM content_studio_nas_used WHERE slot_id=? AND used=0').bind(slot.id).run();
   slot.notice='NAS_UNAVAILABLE';
  }
  const job=JSON.parse(slot.payload);return {id:slot.id,notice:slot.notice,projectContext:job.projectContext||null,nasSources:await services.load(env,job)};
 }
 const settings=await nasOptions(db);
 if(settings.mode==='AI')return null;
 const now=new Date().toISOString(),job={id:identity.id,nasImages:[],nasPaths:[]};
 const claimed=await db.prepare("INSERT OR IGNORE INTO content_studio_nas_slots(id,draft_id,state,payload,created_at) VALUES(?,?,'IMPORTING',?,?)").bind(identity.id,identity.draftId,JSON.stringify(job),now).run();
 if(claimed.meta.changes!==1)throw Error('NAS slot preparation is already running. Retry shortly.');
 let notice=null;
 try{
  const selection=await selectNasForTopic(env,settings,input,services);
  if(!selection.selected.length)notice=selection.notice||'NO_RELEVANT_IMAGES';
  else {
   const chosen=selection.selected,project=chosen[0].project;
   const reuse=!!project&&settings.selection==='SPECIFIC'&&!!settings.reuseToken;
   job.nasPaths=chosen.map(c=>c.file.path);
   await reserveNasPhotos(db,job.nasPaths,identity.id);
   try{job.nasImages=await services.snapshot(env,job.nasPaths,identity.id);}
   catch(e){await releaseNasPhotos(db,identity.id);job.nasPaths=[];throw e;}
   const brief=chosen[0].brief||'';
   job.projectContext={name:project?.name||'NAS main folder',brief:[brief,'Suggested topic: '+selection.topic,'Image selection: '+selection.reason].filter(Boolean).join('\n'),anotherAngle:reuse};
   job.imageSelection={topic:selection.topic,reason:selection.reason,analyzed:selection.analyzed,cached:selection.cached};
   if(project)await db.prepare('INSERT INTO content_studio_nas_projects(path,slot_id,brief) VALUES(?,?,?) ON CONFLICT(path) DO UPDATE SET slot_id=excluded.slot_id,brief=excluded.brief').bind(project.path,identity.id,brief).run();
  }
 }catch{notice='NAS_ANALYSIS_UNAVAILABLE';}
 await db.prepare('UPDATE content_studio_nas_slots SET state=?,payload=?,notice=? WHERE id=?').bind(job.nasImages.length?'READY':'AI_FALLBACK',JSON.stringify(job),notice,identity.id).run();
 return {id:identity.id,notice,projectContext:job.projectContext||null,nasSources:await services.load(env,job)};
}
export async function readScheduledNasSource(env,id){
 await ensureNasSchedule(env.DB);
 const slot=await env.DB.prepare('SELECT payload FROM content_studio_nas_slots WHERE id=?').bind(id).first();
 if(!slot)throw Error('Source request unavailable');
 return loadStudioNasSources(env,JSON.parse(slot.payload));
}
export async function attachScheduledNas(env,draft){
 await ensureNasSchedule(env.DB);
 const slot=await env.DB.prepare('SELECT payload,notice FROM content_studio_nas_slots WHERE draft_id=?').bind(draft.id).first();
 if(!slot)return;
 const job=JSON.parse(slot.payload);
 if(job.nasImages?.length)draft.nasSource={paths:job.nasPaths,reviewRequired:true,scheduled:true};
 if(slot.notice)draft.nasNotice=slot.notice;
 if(job.imageSelection)draft.nasSelection=job.imageSelection;
}
export async function commitScheduledNas(env,draft){
 await env.DB.prepare('UPDATE content_studio_nas_used SET used=1 WHERE slot_id=?').bind('nas_'+draft.id).run();
}

export async function nasPhotoAlreadyUsed(db,path){
 const row=await db.prepare(`SELECT 1 AS found WHERE
 EXISTS(SELECT 1 FROM content_studio_drafts d,json_each(d.payload,'$.nasSource.paths') p WHERE p.value=?) OR
 EXISTS(SELECT 1 FROM content_studio_runs r,json_each(r.payload,'$.nasPaths') p WHERE p.value=? AND (json_extract(r.payload,'$.stage')='COMPLETE' OR (json_extract(r.payload,'$.stage') IN ('IMPORTING','QUEUED','RESEARCHING','PREPARING') AND datetime(r.recorded_at)>datetime('now','-30 minutes')))) OR
 EXISTS(SELECT 1 FROM content_studio_nas_slots s,json_each(s.payload,'$.nasPaths') p WHERE p.value=? AND s.state='READY') OR
 EXISTS(SELECT 1 FROM content_studio_nas_used WHERE fingerprint=?)`).bind(path,path,path,'path:'+path).first();
 return !!row;
}
export async function reserveNasPhotos(db,paths,id){
 for(const path of paths){
  if(await nasPhotoAlreadyUsed(db,path))throw Error('A selected photo was already used in another draft. Choose unused photos.');
 }
 for(const path of paths){
  const result=await db.prepare('INSERT OR IGNORE INTO content_studio_nas_used(fingerprint,slot_id,reserved_at) VALUES(?,?,?)').bind('path:'+path,id,new Date().toISOString()).run();
  if(result.meta.changes!==1){await releaseNasPhotos(db,id);throw Error('A selected photo is already reserved by another draft. Choose unused photos.');}
 }
}
export async function releaseNasPhotos(db,id){await db.prepare('DELETE FROM content_studio_nas_used WHERE slot_id=? AND used=0').bind(id).run();}

export async function selectNasForTopic(env,settings,input,services={list:listStudioNas}){
 const groups=[];
 if(settings.mode==='NAS_PROJECT'){
  const {projects}=await listNasProjects(env,services.list);
  const choices=settings.selection==='SPECIFIC'?projects.filter(p=>p.path===settings.projectPath):projects;
  for(const project of choices.slice(0,6)){
   const brief=project.path===settings.projectPath?settings.projectBrief:project.brief;
   const files=eligibleNasFiles(await nasFolderFiles(env,project.path,services.list),project.path).reverse();
   const available=[];for(const file of files){if(!await nasPhotoAlreadyUsed(env.DB,file.path))available.push({file,project,group:project.path,brief});if(available.length>=24)break;}
   groups.push(available);
  }
 }else{
  const files=eligibleNasFiles(await nasFolderFiles(env,STUDIO_NAS_ROOT,services.list)).reverse();
  const available=[];
  for(const file of files){if(!await nasPhotoAlreadyUsed(env.DB,file.path)&&!await env.DB.prepare('SELECT slot_id FROM content_studio_nas_used WHERE fingerprint=?').bind(await nasFingerprint(file)).first())available.push({file,group:STUDIO_NAS_ROOT,brief:''});if(available.length>=24)break;}
  groups.push(available);
 }
 // Round robin gives multiple projects a chance within the analysis budget.
 const candidates=[];for(let i=0;i<24&&candidates.length<24;i++)for(const group of groups)if(group[i]&&candidates.length<24)candidates.push(group[i]);
 if(!candidates.length)return {selected:[],notice:settings.mode==='NAS_PROJECT'?(settings.selection==='SPECIFIC'?'PROJECT_UNAVAILABLE':'NO_NEW_PROJECTS'):'NO_NEW_IMAGES'};
 return (services.match||matchNasImages)(env,candidates,{topicFocus:settings.topicFocus||'',style:input.editorialStyle,maxImages:settings.mode==='NAS_PROJECT'?2:1});
}
export async function previewNasSelection(env,input){
 await ensureNasSchedule(env.DB);
 const saved=await nasOptions(env.DB);
 const settings={...saved,mode:input.mode??saved.mode,selection:input.selection??saved.selection,projectPath:input.projectPath??saved.projectPath,topicFocus:input.topicFocus??saved.topicFocus??'',projectBrief:input.projectBrief??saved.projectBrief};
 if(!['NAS_MAIN','NAS_PROJECT'].includes(settings.mode)||!['AUTO','SPECIFIC'].includes(settings.selection)||typeof settings.topicFocus!=='string'||settings.topicFocus.length>1000||typeof settings.projectBrief!=='string'||settings.projectBrief.length>2000)throw Error('Choose valid NAS image settings.');
 if(settings.mode==='NAS_PROJECT'&&settings.selection==='SPECIFIC')nasProjectPath(settings.projectPath);
 if(!['EDUCATIONAL','MARKETING'].includes(input.editorialStyle))throw Error('Choose an educational or marketing style.');
 const match=await selectNasForTopic(env,settings,{...input,previewOnly:true});
 return {topic:match.topic||'',reason:match.reason||'',paths:match.selected.map(c=>c.file.path),analyzed:match.analyzed||0,cached:match.cached||0,notice:match.notice||(!match.selected.length?'NO_RELEVANT_IMAGES':null)};
}
