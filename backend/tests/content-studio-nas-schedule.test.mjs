import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readNasSchedule,updateNasSchedule,scheduledNasSources,scheduledNasIdentity,attachScheduledNas,commitScheduledNas,listNasProjects,nasProjectPath} from '../content-studio-nas-schedule.mjs';
import {studioGateway} from '../studio-gateway.mjs';
function setup(){
 const sql=new DatabaseSync(':memory:');sql.exec('CREATE TABLE content_studio_drafts(id TEXT PRIMARY KEY)');
 const wrap=(q,a=[])=>({bind(...b){return wrap(q,b)},async first(){return sql.prepare(q).get(...a)||null},async run(){return {meta:{changes:Number(sql.prepare(q).run(...a).changes)}}}});
 const env={DB:{exec:q=>sql.exec(q),prepare:q=>wrap(q)},CONTENT_STUDIO_NAS_PASSWORD:'test'};
 const counts={snapshot:0,list:0};let files=[];
 const services={match:async(e,candidates,context)=>({selected:candidates.sort((a,b)=>(a.file.modifiedAt||0)-(b.file.modifiedAt||0)||a.file.path.localeCompare(b.file.path)).filter(c=>c.group===candidates[0].group).slice(0,context.maxImages),topic:'Test topic',reason:'Test visual match',analyzed:0,cached:1}),list:async()=>{counts.list++;return {files,nextOffset:null};},snapshot:async(e,paths,id)=>{counts.snapshot++;return paths.map(path=>({path,key:'content-studio/nas-source/'+id+'/0'}));},load:async(e,job)=>job.nasImages.map(x=>({name:x.path,dataUrl:'data:image/png;base64,test'}))};
 const file=(name,modifiedAt=1)=>({name,path:'/Picture/Content Studio/'+name,size:100,modifiedAt,selectable:true,directory:false});
 return {env,services,counts,file,setFiles:f=>files=f};
}
const monday={job:'WEEKLY_SEO',scheduledFor:'2027-01-04',editorialStyle:'EDUCATIONAL'},thursday={...monday,scheduledFor:'2027-01-07',editorialStyle:'MARKETING'};
async function enable(s){await readNasSchedule(s.env);await updateNasSchedule(s.env,{enabled:true,revision:0});}
test('off by default and one-time/preview/recovery do not touch NAS',async()=>{
 const s=setup();assert.equal((await readNasSchedule(s.env)).enabled,false);
 assert.equal(await scheduledNasSources(s.env,monday,s.services),null);
 await enable(s);
 for(const extra of [{oneTimeIdea:true},{preview:true},{job:'RECOVERY'}])assert.equal(await scheduledNasSources(s.env,{...monday,...extra},s.services),null);
 assert.equal(s.counts.list,0);
 assert.throws(()=>scheduledNasIdentity({...monday,scheduledFor:'2027-01-05'}));
});
test('uses ranked unused main-folder image, excludes test files, remains idempotent and preserves review provenance',async()=>{
 const s=setup();await enable(s);s.setFiles([s.file('TEST-01.png',0),s.file('new.jpg',3),s.file('old.jpg',1),s.file('folder/hidden.jpg',0)]);
 const a=await scheduledNasSources(s.env,monday,s.services);assert.match(a.nasSources[0].name,/old.jpg$/);assert.equal(a.nasSources.length,1);
 assert.deepEqual(await scheduledNasSources(s.env,monday,s.services),a);assert.equal(s.counts.snapshot,1);
 const draft={id:'edu_20270104'};await attachScheduledNas(s.env,draft);assert.equal(draft.nasSource.reviewRequired,true);await commitScheduledNas(s.env,draft);
 const b=await scheduledNasSources(s.env,thursday,s.services);assert.match(b.nasSources[0].name,/new.jpg$/);
 assert.equal((await readNasSchedule(s.env)).last.notice,null);
});
test('no new images and NAS failure fall back with persistent notices',async()=>{
 const s=setup();await enable(s);
 const a=await scheduledNasSources(s.env,monday,s.services);assert.equal(a.notice,'NO_NEW_IMAGES');assert.deepEqual(a.nasSources,[]);
 const b=await scheduledNasSources(s.env,thursday,{...s.services,list:async()=>{throw Error('private server detail');}});assert.equal(b.notice,'NAS_ANALYSIS_UNAVAILABLE');assert.deepEqual(b.nasSources,[]);
 assert.equal((await readNasSchedule(s.env)).last.notice,'NAS_ANALYSIS_UNAVAILABLE');
 const draft={id:'marketing_20270107'};await attachScheduledNas(s.env,draft);assert.equal(draft.nasNotice,'NAS_ANALYSIS_UNAVAILABLE');assert.equal(draft.nasSource,undefined);
});
test('turning off affects new slots, retains in-flight snapshots, rejects stale settings and skips completed slots',async()=>{
 const s=setup();await enable(s);s.setFiles([s.file('image.jpg')]);
 const a=await scheduledNasSources(s.env,monday,s.services);
 await updateNasSchedule(s.env,{enabled:false,revision:1});
 assert.deepEqual(await scheduledNasSources(s.env,monday,s.services),a);
 assert.equal(await scheduledNasSources(s.env,thursday,s.services),null);
 await assert.rejects(()=>updateNasSchedule(s.env,{enabled:true,revision:0}));
 await s.env.DB.prepare('INSERT INTO content_studio_drafts(id) VALUES(?)').bind('edu_20270104').run();assert.equal(await scheduledNasSources(s.env,monday,s.services),null);
});
test('concurrent slot claims cannot select two source images',async()=>{
 const s=setup();await enable(s);s.setFiles([s.file('a.jpg'),s.file('b.jpg')]);
 const results=await Promise.allSettled([scheduledNasSources(s.env,monday,s.services),scheduledNasSources(s.env,monday,s.services)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(s.counts.snapshot,1);
});
test('settings gateway requires Workspace sign-in',async()=>{
 const req=new Request('https://workspace.test/project-board/api/staff/admin/content-studio/nas/settings');
 await assert.rejects(()=>studioGateway(req,{}));
 await studioGateway(req,{token:'session'},async url=>{assert.equal(url,'https://aits-api.aits-api.workers.dev/api/admin/content-studio/nas/settings');return Response.json({enabled:false});});
});

function projectSetup(){const s=setup(),root='/Picture/Content Studio';const folder=name=>({name,path:root+'/'+name,directory:true,modifiedAt:1});const photo=(project,name)=>({...s.file(name),path:root+'/'+project+'/'+name});
 const tree={[root]:[folder('A'),folder('B'),folder('TEST-demo')],[root+'/A']:[photo('A','1.jpg'),photo('A','2.jpg'),photo('A','3.jpg')],[root+'/B']:[photo('B','1.jpg')]};
 s.services.list=async(e,{path})=>({files:tree[path]||[],nextOffset:null});return {...s,root,tree};}
test('project rotation uses at most two images from one folder, stores brief and skips selected projects',async()=>{
 const s=projectSetup();await readNasSchedule(s.env);
 await updateNasSchedule(s.env,{revision:0,mode:'NAS_PROJECT',selection:'AUTO',projectPath:s.root+'/A',projectBrief:'Explain the access point layout.'});
 const a=await scheduledNasSources(s.env,monday,s.services);assert.equal(a.nasSources.length,2);assert.ok(a.nasSources.every(i=>i.name.startsWith(s.root+'/A/')));assert.ok(a.projectContext.brief.startsWith('Explain the access point layout.'));assert.match(a.projectContext.brief,/Suggested topic: Test topic/);
 const b=await scheduledNasSources(s.env,thursday,s.services);assert.ok(b.nasSources.every(i=>i.name.startsWith(s.root+'/B/')));
 const projects=await listNasProjects(s.env,s.services.list);assert.equal(projects.projects.length,2);assert.ok(projects.projects.every(p=>p.used));
 const c=await scheduledNasSources(s.env,{...monday,scheduledFor:'2027-01-11'},s.services);assert.equal(c.notice,'NO_NEW_PROJECTS');
});
test('specific selection does not silently switch projects and explicit reuse permits only one more slot',async()=>{
 const s=projectSetup();await readNasSchedule(s.env);await updateNasSchedule(s.env,{revision:0,mode:'NAS_PROJECT',selection:'SPECIFIC',projectPath:s.root+'/B'});
 const a=await scheduledNasSources(s.env,monday,s.services);assert.equal(a.projectContext.name,'B');
 assert.equal((await scheduledNasSources(s.env,thursday,s.services)).notice,'PROJECT_UNAVAILABLE');
 await updateNasSchedule(s.env,{revision:1,reuseProject:true,projectBrief:'Explain a different angle.'});
 const b=await scheduledNasSources(s.env,{...monday,scheduledFor:'2027-01-11'},s.services);assert.equal(b.projectContext.anotherAngle,true);assert.ok(b.projectContext.brief.startsWith('Explain a different angle.'));
 assert.equal((await scheduledNasSources(s.env,{...thursday,scheduledFor:'2027-01-14'},s.services)).notice,'PROJECT_UNAVAILABLE');
});
test('project path boundary, missing/empty folders and changing to AI are handled safely',async()=>{
 const s=projectSetup();await readNasSchedule(s.env);
 for(const path of [s.root,s.root+'/../secret',s.root+'/A/nested',s.root+'/TEST-demo','/Picture/Other'])assert.throws(()=>nasProjectPath(path));
 await updateNasSchedule(s.env,{revision:0,mode:'NAS_PROJECT',selection:'SPECIFIC',projectPath:s.root+'/Missing'});
 assert.equal((await scheduledNasSources(s.env,monday,s.services)).notice,'PROJECT_UNAVAILABLE');
 await updateNasSchedule(s.env,{revision:1,mode:'AI'});assert.equal(await scheduledNasSources(s.env,thursday,s.services),null);
});
