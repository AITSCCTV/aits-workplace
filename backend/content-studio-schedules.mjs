// Scheduled approval uses the saved draft revision; edits require a new approval.
export async function studioSchedulesApi(request,env,user,deps){
 const db=env.DB,reply=(body,status=200)=>Response.json(body,{status});
 if(request.method==='GET')return reply({schedules:(await db.prepare('SELECT s.*,d.payload FROM content_studio_schedules s LEFT JOIN content_studio_drafts d ON d.id=s.draft_id ORDER BY scheduled_at DESC').all()).results.map(({payload,...row})=>({...row,title:payload?JSON.parse(payload).title||JSON.parse(payload).topic||row.draft_id:row.draft_id,result:row.result?JSON.parse(row.result):null}))});
 let b;try{b=await request.json()}catch{return reply({error:'Invalid JSON.'},400)}
 if(b?.action==='reschedule'){
  const due=Date.parse(b.scheduledAt),now=Date.now();
  if(typeof b.id!=='string'||!Number.isInteger(b.revision)||!Number.isFinite(due)||due<now+60000||due>now+366*86400000)return reply({error:'Choose a time at least one minute ahead, within one year.'},400);
  const job=await db.prepare('SELECT s.*,d.revision AS current_revision,d.payload FROM content_studio_schedules s LEFT JOIN content_studio_drafts d ON d.id=s.draft_id WHERE s.id=?').bind(b.id).first();
  if(!job||job.revision!==b.revision||job.state!=='SCHEDULED')return reply({error:'Schedule changed or publishing has started. Refresh first.'},409);
  if(job.current_revision!==job.draft_revision)return reply({error:'Draft changed after approval. Review it in the library and schedule again.'},409);
  const draft=JSON.parse(job.payload);if(draft.expiresAt&&Date.parse(draft.expiresAt)<=due)return reply({error:'The draft expires before this time. Review it in the library first.'},400);
  const out=await db.prepare("UPDATE content_studio_schedules SET scheduled_at=?,updated_at=?,revision=revision+1 WHERE id=? AND revision=? AND state='SCHEDULED' AND EXISTS(SELECT 1 FROM content_studio_drafts WHERE id=content_studio_schedules.draft_id AND revision=content_studio_schedules.draft_revision)").bind(new Date(due).toISOString(),new Date(now).toISOString(),b.id,b.revision).run();
  return out.meta.changes?reply({ok:true}):reply({error:'Schedule changed. Refresh first.'},409);
 }
 if(b?.action==='cancel'){
  if(typeof b.id!=='string'||!Number.isInteger(b.revision))return reply({error:'Invalid schedule.'},400);
  const now=new Date().toISOString();
  const out=await db.batch([db.prepare("UPDATE content_studio_schedules SET state='CANCELLED',revision=revision+1,updated_at=? WHERE id=? AND revision=? AND state IN ('SCHEDULED','PREPARING')").bind(now,b.id,b.revision),db.prepare("UPDATE content_studio_blog_jobs SET state='CANCELLED',updated_at=? WHERE draft_id=(SELECT draft_id FROM content_studio_schedules WHERE id=? AND channel='blog' AND state='CANCELLED') AND state='SCHEDULED'").bind(now,b.id)]);
  return out[0].meta.changes?reply({ok:true}):reply({error:'Schedule changed or publishing has started. Refresh first.'},409);
 }
 if(b?.action!=='schedule'||!['facebook','instagram','blog'].includes(b.channel)||typeof b.id!=='string'||!Number.isInteger(b.revision)||b.checked!==true)return reply({error:'Review the saved draft and choose a platform.'},400);
 const due=Date.parse(b.scheduledAt),now=Date.now();if(!Number.isFinite(due)||due<now+60000||due>now+366*86400000)return reply({error:'Choose a time at least one minute ahead, within one year.'},400);
 const row=await db.prepare('SELECT * FROM content_studio_drafts WHERE id=?').bind(b.id).first();if(!row||row.revision!==b.revision)return reply({error:'Draft changed. Reload and review before scheduling.'},409);
 const draft=JSON.parse(row.payload);if(draft.demo||!draft.images?.length||draft.expiresAt&&Date.parse(draft.expiresAt)<=due)return reply({error:'Draft is a demo, has no image, or expires before the scheduled time.'},400);
 const old=await db.prepare('SELECT * FROM content_studio_schedules WHERE draft_id=? AND channel=?').bind(b.id,b.channel).first();if(old&&['SCHEDULED','PREPARING','PROCESSING','PUBLISHED','UNKNOWN'].includes(old.state))return reply({error:'This platform already has a schedule or publication. Cancel the pending schedule before changing its time.'},409);
 const existing=await db.prepare(b.channel==='blog'?'SELECT state AS status FROM content_studio_blog_jobs WHERE draft_id=?':'SELECT status FROM content_studio_publications WHERE draft_id=? AND channel=?').bind(...(b.channel==='blog'?[b.id]:[b.id,b.channel])).first();
 if(existing&&!['FAILED','CANCELLED',...(old?.state==='NEEDS_REVIEW'?['SCHEDULED']:[])].includes(existing.status))return reply({error:'This draft is already publishing or published on this platform.'},409);
 try{await deps.check(env,b.channel,draft)}catch(e){return reply({error:e.message},409)}
 const at=new Date(now).toISOString(),id=old?.id||crypto.randomUUID();
 const q=db.prepare("INSERT INTO content_studio_schedules(id,draft_id,channel,draft_revision,scheduled_at,state,created_by,created_at,updated_at) SELECT ?,?,?,?,?,'SCHEDULED',?,?,? WHERE EXISTS(SELECT 1 FROM content_studio_drafts WHERE id=? AND revision=?) ON CONFLICT(draft_id,channel) DO UPDATE SET draft_revision=excluded.draft_revision,scheduled_at=excluded.scheduled_at,state='SCHEDULED',created_by=excluded.created_by,updated_at=excluded.updated_at,revision=content_studio_schedules.revision+1,attempts=0,result=NULL,error=NULL WHERE content_studio_schedules.state IN ('CANCELLED','FAILED','NEEDS_REVIEW')").bind(id,b.id,b.channel,b.revision,new Date(due).toISOString(),user.email||user.id,at,at,b.id,b.revision);
 const queries=[q];if(b.channel==='blog')queries.push(db.prepare("INSERT INTO content_studio_blog_jobs(draft_id,state,created_at,updated_at) SELECT ?,'SCHEDULED',?,? WHERE changes()=1 ON CONFLICT(draft_id) DO UPDATE SET state='SCHEDULED',attempts=0,error=NULL,english=NULL,result=NULL,updated_at=excluded.updated_at WHERE content_studio_blog_jobs.state IN ('FAILED','CANCELLED','SCHEDULED')").bind(b.id,at,at));
 const out=await db.batch(queries);if(!out[0].meta.changes)return reply({error:'Draft or schedule changed. Reload first.'},409);
 if(b.channel==='blog'&&!out[1].meta.changes){await db.prepare("UPDATE content_studio_schedules SET state='FAILED',error='Blog queue already started.' WHERE id=?").bind(id).run();return reply({error:'Blog publishing has already started.'},409)}
 return reply({ok:true,id},201);
}
export async function runStudioSchedules(env,deps,now=new Date()){
 const db=env.DB,at=now.toISOString();
 // An interrupted publish is never blindly retried: the platform may have accepted it.
 await db.prepare("UPDATE content_studio_schedules SET state='UNKNOWN',error='Publishing confirmation was interrupted. Check the platform before retrying.',revision=revision+1,updated_at=? WHERE state='PROCESSING' AND updated_at<?").bind(at,new Date(+now-15*60000).toISOString()).run();
 const jobs=(await db.prepare("SELECT * FROM content_studio_schedules WHERE state IN ('SCHEDULED','PREPARING') AND scheduled_at<=? ORDER BY scheduled_at LIMIT 5").bind(at).all()).results;
 for(const job of jobs){
  const claim=await db.prepare("UPDATE content_studio_schedules SET state='PROCESSING',attempts=attempts+1,revision=revision+1,updated_at=? WHERE id=? AND revision=? AND state IN ('SCHEDULED','PREPARING')").bind(at,job.id,job.revision).run();if(!claim.meta.changes)continue;
  let state='FAILED',result=null,error=null,locked=false;
  try{
   const row=await db.prepare('SELECT * FROM content_studio_drafts WHERE id=?').bind(job.draft_id).first();
   if(!row||row.revision!==job.draft_revision){state='NEEDS_REVIEW';throw Error('Draft changed after approval. Review and schedule it again.')}
   const draft=JSON.parse(row.payload);if(draft.demo||draft.expiresAt&&Date.parse(draft.expiresAt)<=+now){state='NEEDS_REVIEW';throw Error('Draft expired or is a demo. Review before publishing.')}
   if(job.attempts>=30)throw Error('Media preparation took too long. Check the platform.');
   if(job.channel==='blog'&&row.status==='DRAFT'){const lock=await db.prepare("UPDATE content_studio_drafts SET status='POSTING' WHERE id=? AND revision=? AND status='DRAFT'").bind(job.draft_id,job.draft_revision).run();if(!lock.meta.changes){state='NEEDS_REVIEW';throw Error('Draft changed before publishing. Review again.')}locked=true;}
   result=await deps.publish(env,job);state=result.status==='PUBLISHED'?'PUBLISHED':result.status==='PREPARING'?'PREPARING':result.status==='UNKNOWN'||result.status==='POSTING'?'UNKNOWN':'FAILED';error=result.error||null;
  }catch(e){error=String(e.message||'Publishing failed.').slice(0,400)}
  if(locked)await db.prepare("UPDATE content_studio_drafts SET status='DRAFT' WHERE id=? AND status='POSTING' AND NOT EXISTS(SELECT 1 FROM content_studio_publications WHERE draft_id=?)").bind(job.draft_id,job.draft_id).run();
  await db.prepare("UPDATE content_studio_schedules SET state=?,result=?,error=?,updated_at=?,revision=revision+1 WHERE id=? AND state='PROCESSING'").bind(state,result?JSON.stringify(result):null,error,new Date().toISOString(),job.id).run();
 }
}
