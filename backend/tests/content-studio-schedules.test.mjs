import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import {studioSchedulesApi,runStudioSchedules} from '../content-studio-schedules.mjs';
function environment(){
 const sql=new DatabaseSync(':memory:');sql.exec(fs.readFileSync(new URL('../migrations/content-studio-blog.sql',import.meta.url),'utf8'));sql.exec(fs.readFileSync(new URL('../migrations/content-studio-schedules.sql',import.meta.url),'utf8'));sql.exec('CREATE TABLE content_studio_drafts(id TEXT PRIMARY KEY,payload TEXT,created_at TEXT,revision INTEGER,status TEXT); CREATE TABLE content_studio_publications(draft_id TEXT,channel TEXT,status TEXT)');
 const wrap=(q,args=[])=>({bind(...a){return wrap(q,a)},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:Number(sql.prepare(q).run(...args).changes)}}}});
 return {DB:{prepare:q=>wrap(q),async batch(qs){sql.exec('BEGIN');try{const results=[];for(const q of qs)results.push(await q.run());sql.exec('COMMIT');return results}catch(e){sql.exec('ROLLBACK');throw e}}},CONTENT_STUDIO_WORDPRESS_TOKEN:'test-only',OPENAI_DIRECT_API_KEY:'test-only',CONTENT_STUDIO_BUCKET:{async get(){return {async arrayBuffer(){return Uint8Array.from([255,216,255,1]).buffer}}}},sql};
}

const draft={id:'draft',images:['/media/'+'a'.repeat(32)+'.jpg'],article:{title:'Article',body:'Article evidence. '.repeat(30)}};
const request=b=>new Request('https://local/schedules',b?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}:undefined),user={id:'employee'},deps={check:async()=>{},publish:async()=>({status:'PUBLISHED',url:'https://example.com/post'})};
const seed=e=>e.sql.prepare('INSERT INTO content_studio_drafts VALUES(?,?,?,?,?)').run('draft',JSON.stringify(draft),new Date().toISOString(),1,'DRAFT');
const input=(channel='facebook')=>({action:'schedule',id:'draft',revision:1,checked:true,channel,scheduledAt:new Date(Date.now()+120000).toISOString()});
const create=async(e,channel)=>{const r=await studioSchedulesApi(request(input(channel)),e,user,deps);assert.equal(r.status,201);return r.json()};
test('approval, future date, revision, connection and expired drafts validated before scheduling',async()=>{
 const e=environment();seed(e);
 for(const override of [{checked:false},{channel:'other'},{scheduledAt:new Date().toISOString()},{revision:2}])assert.ok((await studioSchedulesApi(request({...input(),...override}),e,user,deps)).status>=400);
 assert.equal((await studioSchedulesApi(request(input()),e,user,{...deps,check:async()=>{throw Error('Disconnected')}})).status,409);
 assert.equal(e.sql.prepare('SELECT count(*) n FROM content_studio_schedules').get().n,0);
 e.sql.prepare('UPDATE content_studio_drafts SET payload=?').run(JSON.stringify({...draft,expiresAt:new Date(Date.now()+60000).toISOString()}));assert.equal((await studioSchedulesApi(request(input()),e,user,deps)).status,400);
});
test('due posts only, atomic claim, idempotence and independent channel schedules',async()=>{
 const e=environment();seed(e);await create(e,'facebook');await create(e,'instagram');let count=0;const d={...deps,publish:async()=>{count++;return {status:'PUBLISHED'}}};
 await runStudioSchedules(e,d);assert.equal(count,0);
 const future=new Date(Date.now()+180000);await Promise.all([runStudioSchedules(e,d,future),runStudioSchedules(e,d,future)]);assert.equal(count,2);await runStudioSchedules(e,d,future);assert.equal(count,2);
 assert.equal((await studioSchedulesApi(request(input()),e,user,deps)).status,409);
});
test('cancellation and revision changes prevent publication',async()=>{
 const e=environment();seed(e);const first=await create(e);assert.equal((await studioSchedulesApi(request({action:'cancel',id:first.id,revision:0}),e,user,deps)).status,409);assert.equal((await studioSchedulesApi(request({action:'cancel',id:first.id,revision:1}),e,user,deps)).status,200);
 let count=0;const d={...deps,publish:async()=>{count++;return {status:'PUBLISHED'}}};await runStudioSchedules(e,d,new Date(Date.now()+180000));assert.equal(count,0);
 await create(e);e.sql.prepare('UPDATE content_studio_drafts SET revision=2').run();await runStudioSchedules(e,d,new Date(Date.now()+180000));assert.equal(count,0);assert.equal(e.sql.prepare('SELECT state FROM content_studio_schedules').get().state,'NEEDS_REVIEW');
});
test('Instagram preparation resumes, errors stop, interrupted publishes require review',async()=>{
 const e=environment();seed(e);await create(e,'instagram');let count=0;const d={...deps,publish:async()=>({status:++count===1?'PREPARING':'PUBLISHED'})},future=new Date(Date.now()+180000);await runStudioSchedules(e,d,future);assert.equal(e.sql.prepare('SELECT state FROM content_studio_schedules').get().state,'PREPARING');await runStudioSchedules(e,d,future);assert.equal(count,2);
 await create(e,'facebook');e.sql.prepare("UPDATE content_studio_schedules SET state='PROCESSING',updated_at='2000-01-01' WHERE channel='facebook'").run();await runStudioSchedules(e,d,future);assert.equal(e.sql.prepare("SELECT state FROM content_studio_schedules WHERE channel='facebook'").get().state,'UNKNOWN');assert.equal(count,2);
});
test('blog reservation excludes auto queue, cancellation retains exclusion and can reschedule',async()=>{
 const e=environment();seed(e);const job=await create(e,'blog');assert.equal(e.sql.prepare('SELECT state FROM content_studio_blog_jobs').get().state,'SCHEDULED');await studioSchedulesApi(request({action:'cancel',id:job.id,revision:1}),e,user,deps);assert.equal(e.sql.prepare('SELECT state FROM content_studio_blog_jobs').get().state,'CANCELLED');await create(e,'blog');assert.equal(e.sql.prepare('SELECT state FROM content_studio_blog_jobs').get().state,'SCHEDULED');
});

test('rescheduling preserves approval and platform, delays execution and rejects stale or started jobs',async()=>{
 const e=environment();seed(e);const job=await create(e,'facebook');const later=new Date(Date.now()+3600000).toISOString();
 let response=await studioSchedulesApi(request({action:'reschedule',id:job.id,revision:1,scheduledAt:later}),e,user,deps);assert.equal(response.status,200);
 const saved=e.sql.prepare('SELECT * FROM content_studio_schedules').get();assert.equal(saved.scheduled_at,later);assert.equal(saved.draft_revision,1);assert.equal(saved.channel,'facebook');assert.equal(saved.revision,2);
 assert.equal((await studioSchedulesApi(request({action:'reschedule',id:job.id,revision:1,scheduledAt:later}),e,user,deps)).status,409);
 let calls=0;await runStudioSchedules(e,{...deps,publish:async()=>{calls++;return {status:'PUBLISHED'}}},new Date(Date.now()+180000));assert.equal(calls,0);
 e.sql.prepare('UPDATE content_studio_drafts SET revision=2').run();assert.equal((await studioSchedulesApi(request({action:'reschedule',id:job.id,revision:2,scheduledAt:later}),e,user,deps)).status,409);
 e.sql.prepare("UPDATE content_studio_schedules SET state='PROCESSING'").run();assert.equal((await studioSchedulesApi(request({action:'reschedule',id:job.id,revision:2,scheduledAt:later}),e,user,deps)).status,409);
});
test('calendar includes all schedules with titles and invalid reschedule dates cannot change records',async()=>{
 const e=environment();seed(e);const job=await create(e,'blog');const list=await(await studioSchedulesApi(request(),e,user,deps)).json();assert.equal(list.schedules.length,1);assert.equal(list.schedules[0].channel,'blog');
 for(const scheduledAt of ['invalid',new Date().toISOString(),new Date(Date.now()+400*86400000).toISOString()])assert.equal((await studioSchedulesApi(request({action:'reschedule',id:job.id,revision:1,scheduledAt}),e,user,deps)).status,400);
 assert.equal(e.sql.prepare('SELECT revision FROM content_studio_schedules').get().revision,1);
});
