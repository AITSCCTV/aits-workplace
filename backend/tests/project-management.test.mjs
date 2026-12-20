import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {projectManagementApi} from '../project-management.mjs';
import {summarizeBoard} from '../weeklybrief.mjs';
function environment(){const sql=new DatabaseSync(':memory:');for(const file of ['sites/project-board/drizzle/0000_flowery_the_professor.sql','sites/project-board/drizzle/0001_mute_silver_sable.sql','backend/migrations/members.sql','backend/migrations/accounts.sql','backend/migrations/remove-members.sql','backend/migrations/weeklybrief.sql','backend/migrations/project-management.sql'])sql.exec(readFileSync(file,'utf8'));const wrap=(q,a=[])=>({bind(...v){return wrap(q,v)},async first(){return sql.prepare(q).get(...a)||null},async all(){return {results:sql.prepare(q).all(...a)}},async run(){const s=sql.prepare(q);return s.columns().length?{results:s.all(...a),meta:{changes:0}}:{meta:{changes:s.run(...a).changes}}}});return {DB_PROJECT_BOARD:{sql,prepare:q=>wrap(q),async batch(qs){sql.exec('BEGIN');try{const out=[];for(const q of qs)out.push(await q.run());sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}}}}}
const employee={email:'employee@example.com',token:'test',admin:false,tools:[]};
const req=b=>new Request('https://local/api/project-management',b?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}:undefined);
function seed(e){e.DB_PROJECT_BOARD.sql.prepare('INSERT INTO workspace_members(email,tools,enabled,revision,updated_at,updated_by) VALUES(?,?,1,1,?,?)').run(employee.email,'[]','now','owner');}
const draft={operation:'task',revision:0,title:'Install camera',description:'Check coverage',status:'todo',priority:'high',startDate:'',endDate:'',projectId:'',parentId:'',assigneeIds:[]};
async function save(e,b){return (await projectManagementApi(req(b),e,employee)).json()}
test('all enabled employees can create shared projects and assigned tasks; nonmembers and disabled accounts cannot',async()=>{
 const e=environment();seed(e);
 const project=await save(e,{operation:'project',revision:0,name:'Camera rollout',customer:'Sample',notes:'Plan'});
 const task=await save(e,{...draft,projectId:project.id,assigneeIds:[employee.email]});
 const result=await save(e);assert.equal(result.projects[0].id,project.id);assert.equal(result.tasks[0].projectId,project.id);assert.deepEqual(result.tasks[0].assigneeIds,[employee.email]);assert.equal(result.tasks[0].owner,employee.email);
 await assert.rejects(projectManagementApi(req(),e,{...employee,email:'outsider@example.com'}),err=>err.status===403);
 e.DB_PROJECT_BOARD.sql.prepare('UPDATE workspace_members SET enabled=0').run();await assert.rejects(projectManagementApi(req(),e,employee),err=>err.status===403);
});
test('subtask cycles, invalid dates, missing projects and invalid assignees are rejected',async()=>{
 const e=environment();seed(e);const parent=await save(e,draft),child=await save(e,{...draft,title:'Subtask',parentId:parent.id});
 await assert.rejects(save(e,{...draft,id:parent.id,revision:1,parentId:child.id}),err=>err.status===400);
 for(const fields of [{startDate:'2026-02-30'},{startDate:'2026-12-01',endDate:'2026-11-01'},{parentId:'missing'},{projectId:'missing'},{assigneeIds:['outsider@example.com']}])await assert.rejects(save(e,{...draft,...fields}),err=>err.status===400);
 const rows=await save(e);assert.equal(rows.tasks.length,2);assert.equal(rows.tasks.find(t=>t.id===child.id).parentId,parent.id);
});
test('edits preserve legacy fields, metadata and audit; stale writes do not create false completion history',async()=>{
 const e=environment();seed(e);const db=e.DB_PROJECT_BOARD.sql;
 db.prepare('INSERT INTO tasks VALUES(?,?,1,?)').run('legacy',JSON.stringify({title:'Existing',owner:'Unconfirmed owner note',status:'waiting',evidence:'Private evidence',quoteRef:'Q1',projectRef:'Free text reference'}),'now');
 await save(e,{...draft,id:'legacy',revision:1,title:'Updated'});
 let stored=JSON.parse(db.prepare("SELECT data FROM tasks WHERE id='legacy'").get().data);assert.equal(stored.evidence,'Private evidence');assert.equal(stored.owner,'Unconfirmed owner note');assert.equal(stored.projectRef,'Free text reference');
 await assert.rejects(save(e,{operation:'status',id:'legacy',revision:1,status:'done'}),err=>err.status===409);
 assert.equal(db.prepare('SELECT count(*) n FROM events').get().n,1);
 await save(e,{operation:'status',id:'legacy',revision:2,status:'done'});
 const event=JSON.parse(db.prepare('SELECT data FROM events ORDER BY at DESC LIMIT 1').get().data);assert.equal(event.before.status,'todo');assert.equal(event.after.status,'done');assert.equal(event.actor,employee.email);
 assert.equal(db.prepare("SELECT count(*) n FROM pm_task_details WHERE task_id='legacy'").get().n,1);
});
test('new-task retry is idempotent and project edits preserve progress, quotation and inventory data',async()=>{
 const e=environment();seed(e);const clientId=crypto.randomUUID();await save(e,{...draft,clientId});await save(e,{...draft,clientId});assert.equal(e.DB_PROJECT_BOARD.sql.prepare('SELECT count(*) n FROM tasks').get().n,1);
 const data={name:'Original',sites:[{id:'site',stages:[]}],quote:{ref:'Q'},workspace:{materials:[{name:'Camera'}]}};
 e.DB_PROJECT_BOARD.sql.prepare('INSERT INTO progress_projects VALUES(?,?,1,?)').run('project',JSON.stringify(data),'now');
 await save(e,{operation:'project',id:'project',revision:1,name:'Renamed',customer:'',notes:''});const updated=JSON.parse(e.DB_PROJECT_BOARD.sql.prepare("SELECT data FROM progress_projects WHERE id='project'").get().data);assert.deepEqual(updated.workspace,data.workspace);assert.deepEqual(updated.quote,data.quote);assert.deepEqual(updated.sites,data.sites);
});
test('a write-time conflict cannot overwrite another edit or insert a false audit event',async()=>{
 const e=environment();seed(e);const created=await save(e,draft),batch=e.DB_PROJECT_BOARD.batch.bind(e.DB_PROJECT_BOARD);
 e.DB_PROJECT_BOARD.batch=async queries=>{e.DB_PROJECT_BOARD.sql.prepare("UPDATE tasks SET data=json_set(data,'$.title','Other employee edit'),revision=revision+1 WHERE id=?").run(created.id);return batch(queries)};
 await assert.rejects(save(e,{...draft,id:created.id,revision:1,title:'Stale edit'}),err=>err.status===409);
 const row=e.DB_PROJECT_BOARD.sql.prepare('SELECT data FROM tasks WHERE id=?').get(created.id);assert.equal(JSON.parse(row.data).title,'Other employee edit');assert.equal(e.DB_PROJECT_BOARD.sql.prepare('SELECT count(*) n FROM events').get().n,1);
});
test('explicitly created completed PM tasks count in WeeklyBrief without counting imported completion guesses',()=>{
 const events=[{task_id:'done',at:'2026-11-10T01:00:00.000Z',data:JSON.stringify({before:null,after:{title:'Finished',status:'done'},source:'project-management'})},{task_id:'imported',at:'2026-11-10T01:00:00.000Z',data:JSON.stringify({before:null,after:{status:'done'}})}];
 assert.equal(summarizeBoard([],events,[],new Date('2026-11-16T01:00:00Z')).stats.completedLastWeek,1);
});
test('administrator deletes active or complete projects, preserving tasks, assignments and full history',async()=>{
 for(const actual of [0,1]){const e=environment();seed(e);const db=e.DB_PROJECT_BOARD.sql,admin={...employee,admin:true};
 const original={name:'Delete example',sites:[{id:'s',stages:[{id:'stage',total:1,actual}]}],quote:{ref:'Q1'},workspace:{materials:[{id:'material',quantity:4}]}};
 db.prepare('INSERT INTO progress_projects VALUES(?,?,1,?)').run('project',JSON.stringify(original),'2026-12-01');
 const task=await save(e,{...draft,projectId:'project',assigneeIds:[employee.email]});
 db.prepare('INSERT INTO tasks VALUES(?,?,1,?)').run('legacy',JSON.stringify({title:'Legacy',status:'done',projectRef:'project',evidence:'Confirmed'}),'2026-12-01');
 const other=await save(e,{...draft,title:'Unrelated'});
 const input={operation:'delete_project',id:'project',revision:1,confirmName:'Delete example'};
 await assert.rejects(projectManagementApi(req(input),e,employee),x=>x.status===403);
 await assert.rejects(projectManagementApi(req({...input,confirmName:'Wrong'}),e,admin),x=>x.status===400);
 const result=await(await projectManagementApi(req(input),e,admin)).json();assert.equal(result.retainedTasks,2);assert.equal(db.prepare('SELECT count(*) n FROM progress_projects').get().n,0);
 const retained=JSON.parse(db.prepare('SELECT data FROM tasks WHERE id=?').get(task.id).data);assert.equal(retained.projectRef,'');assert.equal(retained.status,'todo');
 const meta=db.prepare('SELECT * FROM pm_task_details WHERE task_id=?').get(task.id);assert.equal(meta.project_id,'');assert.deepEqual(JSON.parse(meta.assignees),[employee.email]);
 assert.equal(JSON.parse(db.prepare("SELECT data FROM tasks WHERE id='legacy'").get().data).status,'done');assert.equal(db.prepare('SELECT revision FROM tasks WHERE id=?').get(other.id).revision,1);
 const history=JSON.parse(db.prepare('SELECT data FROM progress_history WHERE project_id=?').get('project').data);assert.deepEqual(history.sites,original.sites);assert.deepEqual(history.workspace,original.workspace);assert.deepEqual(history.quote,original.quote);assert.equal(history._deleted.actor,employee.email);
 assert.equal(db.prepare("SELECT count(*) n FROM events WHERE json_extract(data,'$.source')='project-deletion'").get().n,2);
 await assert.rejects(projectManagementApi(req(input),e,admin),x=>x.status===404);
 await assert.rejects(save(e,{...draft,id:task.id,revision:1,projectId:'project'}),x=>x.status===409);
 }
});
test('stale or concurrent project deletion cannot detach tasks or create deletion history',async()=>{
 const e=environment();seed(e);const p=await save(e,{operation:'project',revision:0,name:'Keep',customer:'',notes:''}),task=await save(e,{...draft,projectId:p.id}),admin={...employee,admin:true};
 const input={operation:'delete_project',id:p.id,revision:1,confirmName:'Keep'};
 await assert.rejects(projectManagementApi(req({...input,revision:0}),e,admin),x=>x.status===409);
 const batch=e.DB_PROJECT_BOARD.batch.bind(e.DB_PROJECT_BOARD);e.DB_PROJECT_BOARD.batch=async q=>{e.DB_PROJECT_BOARD.sql.prepare('UPDATE progress_projects SET revision=2 WHERE id=?').run(p.id);return batch(q)};
 await assert.rejects(projectManagementApi(req(input),e,admin),x=>x.status===409);
 const db=e.DB_PROJECT_BOARD.sql;assert.equal(db.prepare('SELECT project_id FROM pm_task_details WHERE task_id=?').get(task.id).project_id,p.id);assert.equal(db.prepare('SELECT count(*) n FROM progress_history').get().n,1);assert.equal(db.prepare('SELECT revision FROM tasks WHERE id=?').get(task.id).revision,1);
});

test('shared task editor preserves and edits customer, quote and evidence fields',async()=>{
 const e=environment();seed(e);const first=await save(e,{...draft,customer:'Example customer',category:'Installation',quoteStage:'accepted',quoteRef:'QT-123',orderEvidence:'Customer accepted QT-123',quoteSentAt:'2026-12-01',nextFollowUp:'2026-12-15',evidence:'Site confirmed',source:'https://example.com/evidence'});
 const data=await save(e),task=data.tasks.find(t=>t.id===first.id);assert.equal(task.customer,'Example customer');assert.equal(task.quoteRef,'QT-123');assert.equal(task.evidence,'Site confirmed');
 await save(e,{...draft,id:first.id,revision:first.revision,customer:'Updated customer'});
 const saved=JSON.parse(e.DB_PROJECT_BOARD.sql.prepare('SELECT data FROM tasks WHERE id=?').get(first.id).data);assert.equal(saved.quoteStage,'accepted');assert.equal(saved.customer,'Updated customer');
 await assert.rejects(save(e,{...draft,quoteStage:'accepted'}),err=>err.status===400);
 await assert.rejects(save(e,{...draft,source:'javascript:alert(1)'}),err=>err.status===400);
});

test('manual tags round-trip across tasks, preserve on status updates, validate and reset',async()=>{
 const e=environment();seed(e);const task=await save(e,{...draft,manualTags:[' AP ','AP','Custom']});
 let rows=await save(e);assert.deepEqual(rows.tasks[0].manualTags,['AP','Custom']);
 await save(e,{operation:'status',id:task.id,revision:1,status:'doing'});
 rows=await save(e);assert.deepEqual(rows.tasks[0].manualTags,['AP','Custom']);
 await assert.rejects(save(e,{...draft,id:task.id,revision:1,manualTags:[]}),err=>err.status===409);
 for(const manualTags of [[''],['x'.repeat(41)],Array(21).fill('AP'),['bad\nlabel'],'AP',[23]])await assert.rejects(save(e,{...draft,id:task.id,revision:2,manualTags}),err=>err.status===400);
 await save(e,{...draft,id:task.id,revision:2,manualTags:[]});
 rows=await save(e);assert.deepEqual(rows.tasks[0].manualTags,[]);
 await save(e,{...draft,id:task.id,revision:3,manualTags:null});
 rows=await save(e);assert.equal(rows.tasks[0].manualTags,null);
 const event=JSON.parse(e.DB_PROJECT_BOARD.sql.prepare('SELECT data FROM events WHERE task_id=? ORDER BY rowid DESC LIMIT 1').get(task.id).data);assert.deepEqual(event.before.manualTags,[]);assert.equal(event.after.manualTags,null);
});

test('completion clears stored priority while reopening restores it',async()=>{
 const e=environment();seed(e);const task=await save(e,{...draft,priority:'high'});
 await save(e,{operation:'status',id:task.id,revision:1,status:'done'});
 const stored=()=>JSON.parse(e.DB_PROJECT_BOARD.sql.prepare('SELECT data FROM tasks WHERE id=?').get(task.id).data);
 assert.equal(stored().priority,null);assert.equal(stored().previousPriority,'high');
 const list=await save(e);assert.equal(list.tasks[0].priority,null);assert.equal(list.tasks[0].recordedPriority,'high');
 await save(e,{operation:'status',id:task.id,revision:2,status:'doing'});assert.equal(stored().priority,'high');
});
