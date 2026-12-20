import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {sortTasks,effectivePriority,bangkokToday} from '../../web/task-ranking.mjs';
import {enrichPriorities,priorityFingerprint,validatePriorityResult,classifyPriorities} from '../task-priority.mjs';
const today='2026-12-12';
test('overdue unfinished tasks become urgent at Bangkok midnight, completed tasks do not',()=>{
 assert.equal(bangkokToday(new Date('2026-12-11T17:00:00Z')),today);
 assert.equal(effectivePriority({status:'todo',due:'2026-12-11',priority:'low'},today),'urgent');
 assert.equal(effectivePriority({status:'done',due:'2026-12-11',priority:'low'},today),null);
 assert.equal(effectivePriority({status:'todo',due:today,priority:'normal'},today),'normal');
});
test('priority uses FIFO ties, ignoring recent edits; alternate sorts place missing dates last',()=>{
 const rows=[{id:'new',priority:'high',createdAt:'2026-12-02',updated:'2026-12-12',lastCustomerAt:'2026-12-11',due:'2026-12-15'},{id:'old',priority:'สูง',createdAt:'2026-12-01',updated:'2026-12-13',lastCustomerAt:'2026-12-10',due:'2026-12-14'},{id:'missing',priority:'low'}];
 assert.deepEqual(sortTasks(rows,'priority',today).map(r=>r.id),['old','new','missing']);
 assert.deepEqual(sortTasks(rows,'customer',today).map(r=>r.id),['new','old','missing']);
 assert.deepEqual(sortTasks(rows,'deadline',today).map(r=>r.id),['old','new','missing']);
 assert.equal(sortTasks(rows,'newest',today)[0].id,'new');assert.equal(rows[0].id,'new');
});
function environment(){const sql=new DatabaseSync(':memory:');sql.exec('CREATE TABLE tasks(id TEXT PRIMARY KEY,data TEXT,revision INTEGER,updated TEXT);CREATE TABLE events(task_id TEXT,at TEXT);CREATE TABLE assistant_usage(id TEXT,actor TEXT,month TEXT,reserved_micros INTEGER,actual_micros INTEGER,created_at TEXT);');sql.exec(readFileSync('backend/migrations/task-priority.sql','utf8'));const wrap=(q,a=[])=>({bind(...v){return wrap(q,v)},async all(){return {results:sql.prepare(q).all(...a)}},async first(){return sql.prepare(q).get(...a)},async run(){return {meta:{changes:sql.prepare(q).run(...a).changes}}}});return {DB_PROJECT_BOARD:{prepare:q=>wrap(q),sql},OPENAI_API_KEY:'test-only',ASSISTANT_MONTHLY_USD:'5'}}
test('creation timestamp survives task updates and migration reruns',()=>{const e=environment(),db=e.DB_PROJECT_BOARD.sql;db.prepare('INSERT INTO tasks VALUES(?,?,1,?)').run('t','{}','2026-12-01');db.prepare('UPDATE tasks SET updated=? WHERE id=?').run('2026-12-12','t');db.exec(readFileSync('backend/migrations/task-priority.sql','utf8'));assert.equal(db.prepare('SELECT created_at FROM task_priority').get().created_at,'2026-12-01')});
test('AI ranking is cached by relevant content, overdue wins, and status/evidence stay unchanged',async()=>{const e=environment(),task={id:'t',title:'Routine',status:'todo',priority:'normal',due:'2026-12-14',evidence:'Recorded'},db=e.DB_PROJECT_BOARD.sql;db.prepare('INSERT INTO tasks VALUES(?,?,1,?)').run('t',JSON.stringify(task),'2026-12-01');db.prepare("UPDATE task_priority SET fingerprint=?,priority='low',reason_en='Deferred work' WHERE task_id='t'").run(await priorityFingerprint(task));let [r]=await enrichPriorities([task],e,new Date('2026-12-12'));assert.equal(r.priority,'low');assert.equal(r.recordedPriority,'normal');assert.equal(r.prioritySource,'ai');assert.equal(r.status,'todo');assert.equal(r.evidence,'Recorded');[r]=await enrichPriorities([{...task,next:'New blocker'}],e,new Date('2026-12-12'));assert.equal(r.priorityPending,true);[r]=await enrichPriorities([task],e,new Date('2026-12-16'));assert.equal(r.priority,'urgent');assert.equal(r.prioritySource,'overdue')});
test('AI rejects missing, duplicate, invented IDs and invalid priorities',()=>{const good={id:'t',priority:'high',reasonTh:'งานติดขัด',reasonEn:'Blocked work'};assert.equal(validatePriorityResult({tasks:[good]},['t']).length,1);for(const tasks of [[],[good,good],[{...good,id:'other'}],[{...good,priority:'critical'}]])assert.throws(()=>validatePriorityResult({tasks},['t']))});
test('classification reuses cache, respects usage budget and preserves concurrent task edits',async()=>{const e=environment(),db=e.DB_PROJECT_BOARD.sql;db.prepare('INSERT INTO tasks VALUES(?,?,1,?)').run('t',JSON.stringify({title:'Routine',status:'todo'}),'2026-12-01');let calls=0;const fetcher=async()=>{calls++;return Response.json({status:'completed',usage:{input_tokens:100,output_tokens:100},output:[{content:[{type:'output_text',text:JSON.stringify({tasks:[{id:'t',priority:'normal',reasonTh:'งานทั่วไป',reasonEn:'Routine work'}]})}]}]})};let r=await classifyPriorities(e,{now:new Date('2026-12-12T01:00:00Z'),fetcher});assert.equal(r.classified,1);r=await classifyPriorities(e,{now:new Date('2026-12-12T01:02:00Z'),fetcher});assert.equal(calls,1);assert.equal(r.status,'idle');db.prepare('UPDATE tasks SET data=?,revision=2').run(JSON.stringify({title:'Changed',status:'todo'}));r=await classifyPriorities(e,{now:new Date('2026-12-12T01:04:00Z'),fetcher:async(...a)=>{db.prepare('UPDATE tasks SET revision=3').run();return fetcher(...a)}});assert.equal(r.classified,0);assert.equal(db.prepare('SELECT revision FROM tasks').get().revision,3);db.prepare('UPDATE task_priority SET attempted_at=NULL').run();e.ASSISTANT_MONTHLY_USD='0';r=await classifyPriorities(e,{now:new Date('2026-12-12T02:05:00Z'),fetcher});assert.equal(r.status,'unavailable');assert.equal(calls,2)});

test('completed tasks have no priority and sort below active work regardless of stored urgency',async()=>{
 const e=environment(),done={id:'done',status:'done',priority:'urgent',due:'2020-01-01',createdAt:'2020-01-01'},active={id:'active',status:'todo',priority:'low',createdAt:'2026-12-01'};
 assert.equal(effectivePriority(done,today),null);
 assert.deepEqual(sortTasks([done,active],'priority',today).map(t=>t.id),['active','done']);
 const rows=await enrichPriorities([done,active],e,new Date('2026-12-12'));
 const completed=rows.find(t=>t.id==='done');assert.equal(completed.priority,null);assert.equal(completed.prioritySource,null);assert.equal(completed.priorityPending,false);assert.equal(completed.priorityReasonEn,'');
 assert.equal(effectivePriority({...done,status:'todo'},today),'urgent');
});

test('reopening a completed API record restores recorded priority and overdue escalation for both active statuses',async()=>{
 const env=environment();
 for(const status of ['todo','doing']){
  const completed={id:'reopen',status:'done',priority:'high',due:'2099-01-01'};
  const [record]=await enrichPriorities([completed],env,new Date('2026-12-12'));
  assert.equal(record.priority,null);
  assert.equal(effectivePriority({...record,status},today),'high');
  assert.equal(effectivePriority({...record,status,due:'2020-01-01'},today),'urgent');
  const [fresh]=await enrichPriorities([{...completed,status}],env,new Date('2026-12-12'));assert.equal(fresh.priority,'high');
  const [late]=await enrichPriorities([{...completed,status,due:'2020-01-01'}],env,new Date('2026-12-12'));assert.equal(late.priority,'urgent');assert.equal(late.prioritySource,'overdue');
 }
});

test('completed cleanup keeps priority inactive while restoring historical priority on reopen',async()=>{
 const env=environment(),task={id:'cleaned',status:'done',priority:null,previousPriority:'high'};
 const [done]=await enrichPriorities([task],env,new Date('2026-12-12'));assert.equal(done.priority,null);assert.equal(done.recordedPriority,'high');
 const [open]=await enrichPriorities([{...task,status:'todo'}],env,new Date('2026-12-12'));assert.equal(open.priority,'high');
});
