import {lineStatusChange,linkedCustomer,accountingStatusChange,applyStatusChange} from './status-automation.mjs';
import {suggestMessage} from './line-review.mjs';
import {quoteCatalogue,matchQuote,refreshQuote} from './live-quotations.mjs';
const tasks=async db=>(await db.prepare('SELECT id,data,revision,updated FROM tasks LIMIT 5001').all()).results.map(r=>({...JSON.parse(r.data),id:r.id,revision:r.revision,updated:r.updated}));
export async function notifyTasks(env){if(env.CHAT_HUB)await env.CHAT_HUB.get(env.CHAT_HUB.idFromName('task-updates')).fetch('https://internal/refresh');}
export async function liveLineEvent(env,id,now=new Date()){
 const db=env.DB_PROJECT_BOARD;
 const row=await env.DB_LINE_ARCHIVE.prepare("SELECT c.id,c.customer_id,c.message,c.message_type,c.sender,c.timestamp,coalesce(nullif(u.real_name,''),u.name,'LINE') AS customer_name FROM conversations c LEFT JOIN customers u ON u.id=c.customer_id WHERE c.id=?").bind(id).first();
 if(!row||Date.parse(row.timestamp)>now.getTime())return {status:'not_ready'};
 const state=await db.prepare('SELECT started_at FROM status_automation_state WHERE id=1').first();if(!state||Date.parse(row.timestamp)<=Date.parse(state.started_at))return {status:'historical'};
 const proposal=suggestMessage(row);if(proposal)await db.prepare('INSERT OR IGNORE INTO line_review(id,source,proposal,created_at) VALUES(?,?,?,?)').bind(row.id,JSON.stringify(row),JSON.stringify(proposal),now.toISOString()).run();
 const all=await tasks(db);if(all.length>5000)return {status:'task_limit'};
 const prefs=new Map((await db.prepare('SELECT * FROM status_automation_preferences').all()).results.map(p=>[p.task_id,p]));
 const catalog=await quoteCatalogue(env),reference=task=>matchQuote(task.quoteRef,catalog)?.reference||task.quoteRef;
 const candidates=all.map(task=>({task,patch:lineStatusChange({...task,quoteRef:reference(task)},row,prefs.get(task.id),state.started_at)})).filter(x=>x.patch);
 let changed=false;if(candidates.length===1){const {task,patch}=candidates[0];const exactTask=row.message.includes(`[task:${task.id}]`),uniqueRef=all.filter(t=>String(reference(t)||'').trim().toUpperCase()===String(reference(task)||'').trim().toUpperCase()).length===1;
  if(exactTask||uniqueRef)changed=await applyStatusChange(db,task,patch,'auto:line:'+row.id,'LINE',new Date(row.timestamp).toISOString(),`[Automatic status · LINE ${row.id} · ${row.timestamp}]\n${row.message}`,now);
 }
 return {status:changed?'applied':'review_or_no_change'};
}
export async function applyLiveQuote(env,quote,data,now=new Date()){
 const db=env.DB_PROJECT_BOARD,all=await tasks(db),catalog=await quoteCatalogue(env),matched=all.filter(t=>matchQuote(t.quoteRef,catalog)?.id===quote.id);if(matched.length!==1)return false;
 const task=matched[0],pref=await db.prepare('SELECT * FROM status_automation_preferences WHERE task_id=?').bind(task.id).first();if(pref?.enabled===0||task.status==='done'||Date.parse(task.updated)>=Date.parse(data.asOf))return false;
 let patch=accountingStatusChange(task,data.payment,pref?.updated_at||'');
 if(['approved','approvedAndProcessed'].includes(data.status)&&!['accepted','declined'].includes(task.quoteStage))patch={...patch,quoteStage:'accepted',reason:'FlowAccount explicitly records quotation approval.'};
 if(data.status==='rejected'&&!['accepted','declined'].includes(task.quoteStage))patch={quoteStage:'declined',reason:'FlowAccount explicitly records quotation rejection.'};
 if(!patch)return false;
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([task.id,quote.id,data.status,data.payment?.paid,data.payment?.balance,patch]))),hash=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
 return applyStatusChange(db,task,patch,'auto:liveflow:'+hash,'FlowAccount',data.asOf,`[Automatic status · FlowAccount · ${data.asOf}]\n${data.reference}: ${data.status}; payment ${data.payment?.status||'unknown'}.`,now);
}
export async function refreshActiveQuotes(env){
 const pending=(await env.DB_PROJECT_BOARD.prepare('SELECT id FROM live_source_events WHERE handled_at IS NULL AND attempts<10 ORDER BY received_at LIMIT 10').all()).results;
 for(const event of pending)try{await env.CHAT_HUB.get(env.CHAT_HUB.idFromName('task-updates')).fetch(new Request('https://internal/task-source',{method:'POST',body:JSON.stringify({id:event.id})}));}catch{}
 await env.DB_PROJECT_BOARD.prepare("DELETE FROM live_source_events WHERE handled_at IS NOT NULL AND handled_at<?").bind(new Date(Date.now()-7*86400000).toISOString()).run();
 const db=env.DB_PROJECT_BOARD,catalog=await quoteCatalogue(env),all=await tasks(db),quotes=new Map();for(const t of all)if(t.status!=='done'){const q=matchQuote(t.quoteRef,catalog);if(q)quotes.set(q.id,q);}
 const cache=new Map((await db.prepare('SELECT id,attempted_at FROM live_quote_cache').all()).results.map(r=>[r.id,r.attempted_at]));
 const selected=[...quotes.values()].sort((a,b)=>String(cache.get(a.id)||'').localeCompare(String(cache.get(b.id)||''))).slice(0,15);let changed=0;
 for(const q of selected){const result=await refreshQuote(env,q);if(result.status==='ok'&&await applyLiveQuote(env,q,result.data))changed++;}
 if(selected.length)await notifyTasks(env);return {checked:selected.length,changed,linked:quotes.size};
}
