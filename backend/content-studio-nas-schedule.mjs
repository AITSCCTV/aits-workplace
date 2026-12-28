import {STUDIO_NAS_ROOT,listStudioNas,snapshotStudioNas,loadStudioNasSources} from './content-studio-nas.mjs';

export async function ensureNasSchedule(db){
 await db.exec(`CREATE TABLE IF NOT EXISTS content_studio_nas_settings(id INTEGER PRIMARY KEY CHECK(id=1),enabled INTEGER NOT NULL DEFAULT 0,revision INTEGER NOT NULL DEFAULT 0);
 INSERT OR IGNORE INTO content_studio_nas_settings(id) VALUES(1);
 CREATE TABLE IF NOT EXISTS content_studio_nas_slots(id TEXT PRIMARY KEY,draft_id TEXT UNIQUE NOT NULL,state TEXT NOT NULL,payload TEXT NOT NULL,notice TEXT,created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS content_studio_nas_used(fingerprint TEXT PRIMARY KEY,slot_id TEXT NOT NULL,used INTEGER NOT NULL DEFAULT 0,reserved_at TEXT NOT NULL);`);
}
export async function readNasSchedule(env){
 await ensureNasSchedule(env.DB);
 const settings=await env.DB.prepare('SELECT enabled,revision FROM content_studio_nas_settings WHERE id=1').first();
 const last=await env.DB.prepare('SELECT state,notice,created_at FROM content_studio_nas_slots ORDER BY created_at DESC,rowid DESC LIMIT 1').first();
 return {...settings,enabled:!!settings.enabled,configured:!!env.CONTENT_STUDIO_NAS_PASSWORD,root:STUDIO_NAS_ROOT,last:last||null};
}
export async function updateNasSchedule(env,input){
 if(typeof input.enabled!=='boolean'||!Number.isSafeInteger(input.revision))throw Error('Invalid NAS setting.');
 await ensureNasSchedule(env.DB);
 const r=await env.DB.prepare('UPDATE content_studio_nas_settings SET enabled=?,revision=revision+1 WHERE id=1 AND revision=?').bind(Number(input.enabled),input.revision).run();
 if(r.meta.changes!==1)throw Error('The setting changed. Refresh and try again.');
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
export function eligibleNasFiles(files){
 return files.filter(f=>f.selectable&&!f.directory&&!/[\\/]/.test(f.name)&&f.path===STUDIO_NAS_ROOT+'/'+f.name&&!/^TEST(?:[-_ .]|$)/i.test(f.name))
 .sort((a,b)=>(a.modifiedAt||0)-(b.modifiedAt||0)||a.name.localeCompare(b.name));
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
  const job=JSON.parse(slot.payload);return {id:slot.id,notice:slot.notice,nasSources:await services.load(env,job)};
 }
 const settings=await db.prepare('SELECT enabled FROM content_studio_nas_settings WHERE id=1').first();
 if(!settings?.enabled)return null;
 const now=new Date().toISOString(),job={id:identity.id,nasImages:[],nasPaths:[]};
 const claimed=await db.prepare("INSERT OR IGNORE INTO content_studio_nas_slots(id,draft_id,state,payload,created_at) VALUES(?,?,'IMPORTING',?,?)").bind(identity.id,identity.draftId,JSON.stringify(job),now).run();
 if(claimed.meta.changes!==1)throw Error('NAS slot preparation is already running. Retry shortly.');
 let notice=null;
 try{
  const files=[];let offset=0;
  do{const page=await services.list(env,{path:STUDIO_NAS_ROOT,offset});files.push(...page.files);offset=page.nextOffset;}while(offset!==null&&offset<=10000);
  for(const file of eligibleNasFiles(files)){
   const fingerprint=await nasFingerprint(file);
   const reserved=await db.prepare('INSERT OR IGNORE INTO content_studio_nas_used(fingerprint,slot_id,reserved_at) VALUES(?,?,?)').bind(fingerprint,identity.id,now).run();
   if(reserved.meta.changes!==1)continue;
   try{job.nasImages=await services.snapshot(env,[file.path],identity.id);job.nasPaths=[file.path];break;}
   catch{await db.prepare('DELETE FROM content_studio_nas_used WHERE fingerprint=? AND used=0 AND slot_id=?').bind(fingerprint,identity.id).run();throw Error('NAS image could not be read.');}
  }
  if(!job.nasImages.length)notice='NO_NEW_IMAGES';
 }catch{notice='NAS_UNAVAILABLE';}
 await db.prepare('UPDATE content_studio_nas_slots SET state=?,payload=?,notice=? WHERE id=?').bind(job.nasImages.length?'READY':'AI_FALLBACK',JSON.stringify(job),notice,identity.id).run();
 return {id:identity.id,notice,nasSources:await services.load(env,job)};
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
}
export async function commitScheduledNas(env,draft){
 await env.DB.prepare('UPDATE content_studio_nas_used SET used=1 WHERE slot_id=?').bind('nas_'+draft.id).run();
}
