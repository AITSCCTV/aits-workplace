import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {lineStatusChange,accountingStatusChange,syncTaskStatuses,statusAutomationApi} from '../status-automation.mjs';
const start='2026-12-12T00:00:00Z',now=new Date('2026-12-12T01:00:00Z');
const task={id:'task-1',title:'Install APs',status:'todo',quoteStage:'waiting',quoteRef:'QT-123',source:'https://aitscctv.github.io/aits-workplace/project-board/line/?customer=c1',updated:start};
const message=(message,sender='user',extra={})=>({id:'m1',customer_id:'c1',message_type:'text',sender,message,timestamp:'2026-12-12T00:30:00Z',...extra});
test('explicit matched customer decisions change quotations, not work completion',()=>{
 assert.equal(lineStatusChange(task,message('QT-123 ยืนยันสั่งซื้อครับ'),null,start).quoteStage,'accepted');
 assert.equal(lineStatusChange(task,message('QT-123 quotation declined'),null,start).quoteStage,'declined');
 for(const text of ['QT-123 accepted?','QT-123 quotation accepted if you lower the price','QT-123 quotation not accepted','QT-123 ลูกค้าบอกว่า ยืนยันสั่งซื้อ','QT-123 ยืนยันสั่งซื้อ แต่ขอรอก่อน','QT-1234 quotation accepted','QT-123 quotation accepted QT-124'])assert.equal(lineStatusChange(task,message(text),null,start),null,text);
 assert.equal(lineStatusChange(task,message('QT-123 quotation accepted','staff'),null,start),null);
});
test('whole-task completion needs a linked human staff message and an exact task identifier',()=>{
 const m=message('[task:task-1] งานทั้งหมดเสร็จแล้วครับ','staff');assert.equal(lineStatusChange(task,m,null,start).status,'done');
 for(const text of ['QT-123 all work completed','[task:task-1] installation complete','[task:task-1] all work completed?','[task:task-1] not all work completed','[task:task-1] all work completed except testing','[task:task-2] all work completed'])assert.equal(lineStatusChange(task,message(text,'staff'),null,start),null,text);
 for(const sender of ['user','assistant','bot'])assert.equal(lineStatusChange(task,{...m,sender},null,start),null);
 assert.equal(lineStatusChange(task,message('[task:task-1] work started','staff'),null,start).status,'doing');
 assert.equal(lineStatusChange(task,message('[task:task-1] waiting for materials','staff'),null,start).status,'waiting');
});
test('unlinked, paused, stale, mismatched and completed records fail closed',()=>{
 const m=message('QT-123 quotation accepted');
 for(const [t,r,p] of [[{...task,source:''},m,null],[task,{...m,customer_id:'c2'},null],[task,m,{enabled:0}],[task,{...m,timestamp:start},null],[{...task,status:'done'},m,null],[task,m,{updated_at:'2026-12-12T00:45:00Z'}],[{...task,updated:'2026-12-12T00:45:00Z'},m,null]])assert.equal(lineStatusChange(t,r,p,start),null);
});
test('verified accounting accepts orders but never infers completion or releases partial deposits',()=>{
 const p={status:'fully_paid',reason:'accounting_record',paid:1000,asOf:'2026-12-12T00:30:00Z'};
 assert.equal(accountingStatusChange(task,p,start).quoteStage,'accepted');assert.equal(accountingStatusChange(task,p,start).status,undefined);
 assert.equal(accountingStatusChange({...task,status:'waiting',next:'รอชำระเงิน'},p,start).status,'todo');
 assert.equal(accountingStatusChange({...task,status:'waiting',next:'รอชำระเงิน'},{...p,status:'deposit_paid'},start).status,undefined);
 assert.equal(accountingStatusChange({...task,status:'waiting',next:'Waiting for payment and materials'},p,start).status,undefined);
 for(const pp of [{...p,status:'unknown'},{...p,reason:'ambiguous_payment'},{...p,paid:0},{...p,asOf:start}])assert.equal(accountingStatusChange(task,pp,start),null);
 assert.equal(accountingStatusChange({...task,status:'done'},p,start),null);assert.equal(accountingStatusChange({...task,quoteStage:'declined'},p,start),null);
});
function db(){const sql=new DatabaseSync(':memory:');const wrap=(q,a=[])=>({bind(...v){return wrap(q,v)},async first(){return sql.prepare(q).get(...a)||null},async all(){return {results:sql.prepare(q).all(...a)}},async run(){return {meta:{changes:sql.prepare(q).run(...a).changes}}}});return {sql,prepare:q=>wrap(q),async batch(qs){sql.exec('BEGIN');try{const out=[];for(const q of qs)out.push(await q.run());sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}}}}
function env(){const e={DB_PROJECT_BOARD:db(),DB_LINE_ARCHIVE:db()};for(const f of ['sites/project-board/drizzle/0000_flowery_the_professor.sql','backend/migrations/review.sql','backend/migrations/status-automation.sql'])e.DB_PROJECT_BOARD.sql.exec(readFileSync(f,'utf8'));e.DB_LINE_ARCHIVE.sql.exec('CREATE TABLE conversations(id TEXT,customer_id TEXT,message TEXT,message_type TEXT,sender TEXT,timestamp TEXT);CREATE TABLE customers(id TEXT);INSERT INTO customers VALUES(\'c1\')');return e;}
function insertTask(e,t=task){e.DB_PROJECT_BOARD.sql.prepare('INSERT INTO tasks(id,data,revision,updated) VALUES(?,?,1,?)').run(t.id,JSON.stringify(t),start)}
function insertMessage(e,m){e.DB_LINE_ARCHIVE.sql.prepare('INSERT INTO conversations VALUES(?,?,?,?,?,?)').run(m.id,m.customer_id,m.message,m.message_type,m.sender,m.timestamp)}
test('scanner starts at current archive head, applies once, records audit and preserves all unrelated fields',async()=>{
 const e=env();insertTask(e,{...task,owner:'Engineer',next:'Inspect cables',custom:'keep'});insertMessage(e,message('QT-123 quotation accepted'));
 assert.equal((await syncTaskStatuses(e,new Date(start))).status,'initialized');
 insertMessage(e,message('[task:task-1] all work completed','staff',{id:'m2'}));
 assert.equal((await syncTaskStatuses(e,now)).applied,1);
 const r=e.DB_PROJECT_BOARD.sql.prepare('SELECT * FROM tasks').get(),data=JSON.parse(r.data);assert.equal(data.status,'done');assert.equal(data.quoteStage,'waiting');assert.equal(data.owner,'Engineer');assert.equal(data.custom,'keep');assert.equal(r.revision,2);assert.match(data.evidence,/m2/);
 assert.equal(e.DB_PROJECT_BOARD.sql.prepare('SELECT count(*) n FROM status_automation_events').get().n,1);
 assert.equal((await syncTaskStatuses(e,now)).status,'already_attempted');assert.equal((await syncTaskStatuses(e,new Date(now.getTime()+900000))).applied,0);
});
test('duplicate quotation references never auto-accept a task',async()=>{
 const e=env();insertTask(e);insertTask(e,{...task,id:'task-2',status:'done'});await syncTaskStatuses(e,new Date(start));insertMessage(e,message('QT-123 quotation accepted'));assert.equal((await syncTaskStatuses(e,now)).applied,0);
});
test('concurrent task edits win over automation and produce no misleading audit',async()=>{
 const e=env();insertTask(e);await syncTaskStatuses(e,new Date(start));insertMessage(e,message('QT-123 quotation accepted'));
 const batch=e.DB_PROJECT_BOARD.batch.bind(e.DB_PROJECT_BOARD);e.DB_PROJECT_BOARD.batch=async qs=>{e.DB_PROJECT_BOARD.sql.prepare('UPDATE tasks SET revision=revision+1 WHERE id=?').run(task.id);return batch(qs)};
 assert.equal((await syncTaskStatuses(e,now)).applied,0);
 assert.equal(JSON.parse(e.DB_PROJECT_BOARD.sql.prepare('SELECT data FROM tasks').get().data).quoteStage,'waiting');
 assert.equal(e.DB_PROJECT_BOARD.sql.prepare('SELECT count(*) n FROM status_automation_events').get().n,0);
});
test('staff can report quote sending and follow-up without asserting customer acceptance',()=>{
 assert.equal(lineStatusChange(task,message('QT-123 quotation sent','staff'),null,start).quoteStage,'waiting');
 assert.equal(lineStatusChange(task,message('QT-123 ติดตามใบเสนอราคา','staff'),null,start).quoteStage,'followup');
 assert.equal(lineStatusChange({...task,quoteStage:'accepted'},message('QT-123 quotation sent','staff'),null,start),null);
});
test('automation settings require an administrator, known conversation and matching settings revision',async()=>{
 const e=env();insertTask(e);const req=b=>new Request('https://local/api/status-automation',{method:'POST',body:JSON.stringify(b)}),b={taskId:task.id,enabled:false,revision:0,customerId:'c1'},user={token:'employee',email:'admin@example.com',admin:true};
 await assert.rejects(statusAutomationApi(req(b),e,{...user,admin:false}),x=>x.status===403);
 await assert.rejects(statusAutomationApi(req({...b,customerId:'missing'}),e,user),x=>x.status===400);
 assert.equal((await (await statusAutomationApi(req(b),e,user)).json()).saved,true);
 await assert.rejects(statusAutomationApi(req(b),e,user),x=>x.status===409);
 const result=await (await statusAutomationApi(new Request('https://local/api/status-automation?task='+task.id),e,user)).json();assert.equal(result.preference.enabled,0);assert.deepEqual(result.events,[]);
});
