import {HttpError} from './auth.mjs';
import {attachPayments} from './payment-status.mjs';

const clean=v=>typeof v==='string'?v.trim():'';
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function linkedCustomer(task,preference){
 if(preference?.customer_id)return preference.customer_id;
 try{const u=new URL(task.source);if(u.origin==='https://aitscctv.github.io'&&u.pathname==='/aits-workplace/project-board/line/')return u.searchParams.get('customer')||'';if(u.origin==='https://aits-dashboard-bwb.pages.dev')return u.searchParams.get('customerId')||u.searchParams.get('reviewCustomer')||'';}catch{}
 return '';
}
// Deliberately use whole-message assertions, not sentiment or substring inference.
// Task identifiers are required for work updates; unique quotation references for decisions.
export function lineStatusChange(task,row,preference,start){
 if(preference?.enabled===0||row.message_type!=='text'||!['user','staff','admin'].includes(row.sender)||!linkedCustomer(task,preference)||linkedCustomer(task,preference)!==row.customer_id)return null;
 const time=Date.parse(row.timestamp),floor=Math.max(Date.parse(start)||0,Date.parse(task.updated)||0,Date.parse(preference?.updated_at)||0);
 if(!Number.isFinite(time)||time<=floor||task.status==='done')return null;
 let message=clean(row.message);if(message.length>500)return null;
 const tag=`[task:${task.id}]`,tagged=message.includes(tag);
 const ref=clean(task.quoteRef),refPattern=ref?new RegExp(`(?<![A-Za-z0-9_-])${escape(ref)}(?![A-Za-z0-9_-])`,'i'):null;
 const quoted=refPattern?.test(message);
 if(!tagged&&!quoted)return null;
 message=message.replace(tag,'');if(quoted)message=message.replace(refPattern,'');
 message=message.trim().replace(/^[\s:：,.-]+|[\s.!。]+$/g,'').replace(/(?:ครับ|ค่ะ|คะ)\s*$/,'').trim().toLowerCase();
 const customer=row.sender==='user';
 if(customer&&quoted&&!['accepted','declined'].includes(task.quoteStage)){
  if(/^(?:i accept (?:the |this )quotation|we accept (?:the |this )quotation|quotation accepted|ยืนยันสั่งซื้อ|ยอมรับใบเสนอราคา|อนุมัติใบเสนอราคา)$/.test(message))return {quoteStage:'accepted',reason:'Customer explicitly accepted the matched quotation.'};
  if(/^(?:i decline (?:the |this )quotation|we decline (?:the |this )quotation|quotation declined|ไม่สั่งซื้อ|ไม่รับใบเสนอราคา|ปฏิเสธใบเสนอราคา)$/.test(message))return {quoteStage:'declined',reason:'Customer explicitly declined the matched quotation.'};
 }
 if(!customer&&quoted&&!['accepted','declined'].includes(task.quoteStage)){
  if(/^(?:quotation sent|ส่งใบเสนอราคาแล้ว)$/.test(message))return {quoteStage:'waiting',reason:'Staff explicitly confirmed the matched quotation was sent.'};
  if(/^(?:quotation follow up|following up quotation|ติดตามใบเสนอราคา|กำลังเจรจาใบเสนอราคา)$/.test(message))return {quoteStage:'followup',reason:'Staff explicitly reported follow-up on the matched quotation.'};
 }
 if(!customer&&tagged){
  if(/^(?:all work (?:is )?completed|entire task (?:is )?completed|งานทั้งหมดเสร็จแล้ว|ดำเนินงานทั้งหมดเสร็จแล้ว)$/.test(message))return {status:'done',reason:'Staff explicitly confirmed completion of the entire identified task.'};
  if(/^(?:work started|work in progress|เริ่มงานแล้ว|กำลังดำเนินงาน)$/.test(message))return {status:'doing',reason:'Staff explicitly reported work started on the identified task.'};
  if(/^(?:waiting for (?:materials|customer|payment)|รอวัสดุ|รอลูกค้า|รอชำระเงิน)$/.test(message))return {status:'waiting',reason:'Staff explicitly reported a blocker on the identified task.'};
 }
 return null;
}
export function accountingStatusChange(task,payment,start){
 if(task.status==='done'||task.quoteStage==='declined'||!payment||payment.reason!=='accounting_record'||!['deposit_paid','fully_paid'].includes(payment.status)||!(payment.paid>0)||!Number.isFinite(Date.parse(payment.asOf))||Date.parse(payment.asOf)<=Math.max(Date.parse(start)||0,Date.parse(task.updated)||0))return null;
 const patch={};
 if(task.quoteStage!=='accepted')patch.quoteStage='accepted';
 // Only release an explicit payment-only wait. Never infer installation or completion.
 if(payment.status==='fully_paid'&&task.status==='waiting'&&/^(?:waiting for payment|awaiting payment|รอชำระเงิน|รอเงินโอน)[.!\s]*$/i.test(clean(task.next)))patch.status='todo';
 return Object.keys(patch).length?{...patch,reason:'Matched FlowAccount receipt confirms payment; fully paid payment-only waits return to To-do.'}:null;
}
export async function applyStatusChange(db,task,patch,id,source,sourceAt,evidence,now){
 const {reason,...fields}=patch;
 if(Object.entries(fields).every(([k,v])=>task[k]===v))return false;
 const {id:taskId,revision,updated,...before}=task;
 const after={...before,...fields,evidence:[before.evidence,evidence].filter(Boolean).join('\n\n')};
 if(fields.quoteStage)after.orderEvidence=[before.orderEvidence,evidence].filter(Boolean).join('\n\n');
 if(after.evidence.length>60000||(after.orderEvidence?.length||0)>6000)return false;
 const at=now.toISOString();
 const results=await db.batch([
  db.prepare('UPDATE tasks SET data=?,revision=revision+1,updated=? WHERE id=? AND revision=? AND NOT EXISTS(SELECT 1 FROM status_automation_events WHERE id=?) AND NOT EXISTS(SELECT 1 FROM status_automation_preferences WHERE task_id=? AND (enabled=0 OR updated_at>=?))').bind(JSON.stringify(after),at,taskId,revision,id,taskId,sourceAt),
  db.prepare('INSERT INTO status_automation_events(id,task_id,source,source_at,at,before_data,after_data,reason) SELECT ?,?,?,?,?,?,?,? WHERE changes()=1').bind(id,taskId,source,sourceAt,at,JSON.stringify(before),JSON.stringify(after),reason),
  db.prepare('INSERT INTO events(id,task_id,data,at) SELECT ?,?,?,? WHERE changes()=1').bind(id,taskId,JSON.stringify({before,after,automated:true,source,sourceAt,reason}),at),
  db.prepare("UPDATE line_review SET state='applied',reviewed_at=?,reviewed_by='Status automation',target_kind='update_task',target_id=?,applied_data=? WHERE id=? AND state='pending' AND EXISTS(SELECT 1 FROM status_automation_events WHERE id=?)").bind(at,taskId,JSON.stringify(after),source==='LINE'?id.slice('auto:line:'.length):'',id)
 ]);
 return results[0].meta.changes===1;
}
export async function syncTaskStatuses(env,now=new Date()){
 if(!env.DB_LINE_ARCHIVE)return {status:'not_configured'};
 const db=env.DB_PROJECT_BOARD,at=now.toISOString(),slot=Math.floor(now.getTime()/900000);
 let state=await db.prepare('SELECT * FROM status_automation_state WHERE id=1').first();
 if(!state){const max=await env.DB_LINE_ARCHIVE.prepare('SELECT max(rowid) AS n FROM conversations').first();await db.prepare('INSERT OR IGNORE INTO status_automation_state(id,cursor,started_at) VALUES(1,?,?)').bind(max?.n||0,at).run();return {status:'initialized'};}
 const lease=await db.prepare("UPDATE status_automation_state SET slot=?,last_at=?,status='running' WHERE id=1 AND slot<?").bind(slot,at,slot).run();if(!lease.meta.changes)return {status:'already_attempted'};
 try{
  const rows=(await db.prepare('SELECT id,data,revision,updated FROM tasks ORDER BY id LIMIT 5001').all()).results;
  if(rows.length>5000)throw Error('task_limit');
  const tasks=rows.map(r=>({...JSON.parse(r.data),id:r.id,revision:r.revision,updated:r.updated}));
  const prefs=new Map((await db.prepare('SELECT * FROM status_automation_preferences').all()).results.map(p=>[p.task_id,p]));
  const messages=(await env.DB_LINE_ARCHIVE.prepare("SELECT rowid AS archive_row,id,customer_id,message,message_type,sender,timestamp FROM conversations WHERE rowid>? ORDER BY rowid LIMIT 100").bind(state.cursor).all()).results;
  let applied=0;
  for(const row of [...messages].sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp)||a.archive_row-b.archive_row)){
   if(Date.parse(row.timestamp)>now.getTime())continue;
   const candidates=tasks.map(task=>({task,patch:lineStatusChange(task,row,prefs.get(task.id),state.started_at)})).filter(x=>x.patch);
   if(candidates.length===1){const {task,patch}=candidates[0];if(!row.message.includes(`[task:${task.id}]`)&&tasks.filter(t=>clean(t.quoteRef).toUpperCase()===clean(task.quoteRef).toUpperCase()).length!==1)continue;const changed=await applyStatusChange(db,task,patch,'auto:line:'+row.id,'LINE',new Date(row.timestamp).toISOString(),`[Automatic status · LINE ${row.id} · ${row.timestamp}]\n${row.message}`,now);if(changed){applied++;const fresh=await db.prepare('SELECT data,revision FROM tasks WHERE id=?').bind(task.id).first();Object.assign(task,JSON.parse(fresh.data),{revision:fresh.revision,updated:row.timestamp});}}
  }
  const batch=tasks.filter(t=>t.id>state.flow_cursor&&clean(t.quoteRef)&&prefs.get(t.id)?.enabled!==0).slice(0,200);
  const enriched=await attachPayments(batch.map(t=>({...t,quoteStage:'accepted'})),env,now);
  for(let i=0;i<batch.length;i++){
   const task=batch[i],payment=enriched[i].payment,patch=accountingStatusChange(task,payment,state.started_at);if(!patch)continue;
   if(tasks.filter(t=>clean(t.quoteRef).toUpperCase()===clean(task.quoteRef).toUpperCase()).length!==1)continue;
   const key=JSON.stringify([task.id,task.quoteRef,payment.paid,payment.balance,payment.status]);
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))),b=>b.toString(16).padStart(2,'0')).join('');
   if(await applyStatusChange(db,task,patch,'auto:flow:'+hash,'FlowAccount',payment.asOf,`[Automatic status · FlowAccount · ${payment.asOf}]\n${task.quoteRef}: received THB ${payment.paid}; balance THB ${payment.balance}.`,now))applied++;
  }
  await db.prepare("UPDATE status_automation_state SET cursor=?,flow_cursor=?,status='ok' WHERE id=1").bind(messages.at(-1)?.archive_row||state.cursor,batch.length===200?batch.at(-1).id:'').run();
  return {status:'ok',applied,checked:messages.length};
 }catch{await db.prepare("UPDATE status_automation_state SET status='error' WHERE id=1").run();return {status:'error'};}
}
export async function statusAutomationApi(request,env,user){
 if(!user.token)throw new HttpError(403,'Employee sign-in is required.');
 const db=env.DB_PROJECT_BOARD,url=new URL(request.url),input=request.method==='POST'?await request.json():null;
 const id=clean(input?.taskId||url.searchParams.get('task'));if(!id||id.length>250)throw new HttpError(400,'Choose a saved task.');
 if(!await db.prepare('SELECT id FROM tasks WHERE id=?').bind(id).first())throw new HttpError(404,'Task not found.');
 if(request.method==='GET')return Response.json({preference:await db.prepare('SELECT * FROM status_automation_preferences WHERE task_id=?').bind(id).first(),scan:await db.prepare('SELECT status,last_at,started_at FROM status_automation_state WHERE id=1').first(),events:(await db.prepare('SELECT id,source,source_at,at,reason,before_data,after_data FROM status_automation_events WHERE task_id=? ORDER BY at DESC LIMIT 20').bind(id).all()).results.map(r=>({...r,before:JSON.parse(r.before_data),after:JSON.parse(r.after_data),before_data:undefined,after_data:undefined}))});
 if(request.method!=='POST')throw new HttpError(405,'Method not allowed.');
 if(!user.admin)throw new HttpError(403,'An administrator must configure status automation.');
 if(typeof input.enabled!=='boolean'||!Number.isInteger(input.revision))throw new HttpError(400,'Invalid automation settings.');
 let customer=clean(input.customerId);if(customer.length>200)throw new HttpError(400,'Invalid LINE conversation.');
 if(customer&&!await env.DB_LINE_ARCHIVE.prepare('SELECT id FROM customers WHERE id=?').bind(customer).first())throw new HttpError(400,'LINE conversation not found.');
 const prior=await db.prepare('SELECT revision FROM status_automation_preferences WHERE task_id=?').bind(id).first();if((prior?.revision||0)!==input.revision)throw new HttpError(409,'Settings changed. Reload the task.');
 const at=new Date().toISOString();
 const q=prior?db.prepare('UPDATE status_automation_preferences SET enabled=?,customer_id=?,revision=revision+1,updated_at=?,updated_by=? WHERE task_id=? AND revision=?').bind(Number(input.enabled),customer,at,user.email,id,input.revision):db.prepare('INSERT OR IGNORE INTO status_automation_preferences(task_id,enabled,customer_id,updated_at,updated_by) VALUES(?,?,?,?,?)').bind(id,Number(input.enabled),customer,at,user.email);
 if(!(await q.run()).meta.changes)throw new HttpError(409,'Settings changed. Reload the task.');
 return Response.json({saved:true});
}
