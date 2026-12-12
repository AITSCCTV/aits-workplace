const tracked=['title','customer','category','status','quoteStage','owner','due','next','evidence','quoteRef','quoteSentAt','nextFollowUp','orderEvidence'];
export function taskProvenance(task,events){
 const changes={},seen=new Set();
 for(const event of events){const d=typeof event.data==='string'?JSON.parse(event.data):event.data;if(!d?.after)continue;
 const ai=d.source==='assistant'||d.ai===true||!!d.assistantAction||d.actor==='Workspace status review'||d.source==='AI review';
 const automatic=d.automated===true||d.source==='LINE'||d.source==='FlowAccount';
 for(const field of tracked){if(seen.has(field)||JSON.stringify(d.before?.[field]??'')===JSON.stringify(d.after[field]??''))continue;seen.add(field);
 if((ai||automatic)&&JSON.stringify(task[field]??'')===JSON.stringify(d.after[field]??''))changes[field]={kind:ai?'ai':'automatic',action:d.before?'updated':'added',source:d.source||d.actor||'Automation',at:event.at};
 }
 }
 return changes;
}
export async function attachTaskProvenance(tasks,env){
 try{const rows=(await env.DB_PROJECT_BOARD.prepare('SELECT task_id,data,at FROM events WHERE task_id IN (SELECT value FROM json_each(?)) ORDER BY at DESC,id DESC LIMIT 10001').bind(JSON.stringify(tasks.map(t=>t.id))).all()).results;if(rows.length>10000)return tasks;const grouped=new Map();for(const r of rows){if(!grouped.has(r.task_id))grouped.set(r.task_id,[]);grouped.get(r.task_id).push(r)}return tasks.map(t=>({...t,provenance:taskProvenance(t,grouped.get(t.id)||[])}));}catch{return tasks;}
}

export async function projectProvenanceResponse(response,env){
 if(!response.ok)return response;const data=await response.json();if(!Array.isArray(data.projects))return Response.json(data,{headers:response.headers});
 try{const rows=(await env.DB_PROJECT_BOARD.prepare("SELECT h.project_id,h.data,h.at,h.revision,a.id AS ai_action FROM progress_history h LEFT JOIN assistant_actions a ON h.id='ai'||replace(a.id,'-','') AND a.status='applied' WHERE h.project_id IN (SELECT value FROM json_each(?)) ORDER BY h.revision DESC LIMIT 5001").bind(JSON.stringify(data.projects.map(p=>p.id))).all()).results;
 if(rows.length<=5000)for(const p of data.projects){const history=rows.filter(r=>r.project_id===p.id);for(let i=0;i<history.length;i++){const value=JSON.parse(history[i].data).notes||'',before=history[i+1]?JSON.parse(history[i+1].data).notes||'':null;if(value===before)continue;if(value===(p.notes||'')&&history[i].ai_action)p.provenance={notes:{kind:'ai',action:'updated',source:'AI assistant',at:history[i].at}};break;}}
 }catch{}return Response.json(data,{headers:response.headers});
}
