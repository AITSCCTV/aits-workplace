import {attachTaskProvenance} from './task-provenance.mjs';
import {attachCustomerProfiles} from './customer-profiles.mjs';
import {enrichPriorities} from './task-priority.mjs';
import {enrichQuotations} from './live-quotations.mjs';
// Read-only accounting projection. Task edits cannot assert or overwrite payment facts.
const normalize=value=>typeof value==='string'?(value.trim().startsWith('https://')?value.trim():value.trim().toUpperCase()):'';
const cents=value=>Number.isFinite(Number(value))?Math.round(Number(value)*100):NaN;
const unknown=(reason,asOf=null)=>({status:'unknown',reason,asOf,source:'FlowAccount',currency:'THB'});

export function resolvePayment(task,quotes,documents,payments,state,now=new Date()){
 const asOf=state?.synced_at||null;
 if(!normalize(task.quoteRef))return unknown('missing_reference',asOf);
 if(!state?.active_generation||state.last_error||!Number.isFinite(Date.parse(asOf))||now.getTime()-Date.parse(asOf)>36*3600000||Date.parse(asOf)>now.getTime()+60000)return unknown('accounting_unavailable',asOf);
 const ref=normalize(task.quoteRef),matches=quotes.filter(q=>[q.id,q.reference_code,q.link,'3:'+q.flowaccount_id].some(v=>normalize(v)===ref));
 if(!matches.length)return unknown('unmatched_reference',asOf);
 const keys=new Set(matches.map(q=>q.flowaccount_id));
 if(keys.size!==1||matches.some(q=>q.excluded)||!/^\d+$/.test(String(matches[0].flowaccount_id))||new Set(matches.map(q=>q.customer_id)).size!==1||new Set(matches.map(q=>cents(q.amount))).size!==1)return unknown('ambiguous_reference',asOf);
 const quote=matches[0],key='3:'+quote.flowaccount_id,total=cents(quote.amount);
 if(!(total>0))return unknown('missing_total',asOf);
 const byKey=new Map(documents.map(d=>[d.key,d]));
 function ancestors(doc){const seen=new Set(),pending=[...(doc.parents||[])];while(pending.length){const k=pending.pop();if(seen.has(k))continue;seen.add(k);pending.push(...(byKey.get(k)?.parents||[]))}return [...seen]}
 const linked=documents.filter(d=>ancestors(d).includes(key));
 const receipts=payments.filter(p=>Array.isArray(p.ancestors)&&p.ancestors.includes(key));
 if(linked.some(d=>d.issue||ancestors(d).filter(k=>k.startsWith('3:')).length>1)||receipts.some(p=>p.ancestors.filter(k=>k.startsWith('3:')).length!==1)||new Set(receipts.map(p=>p.key)).size!==receipts.length)return unknown('ambiguous_payment',asOf);
 if(!linked.some(d=>d.status!=='excluded'&&d.kind!=='billing-notes'))return unknown('no_payment_record',asOf);
 if(!receipts.length&&linked.some(d=>d.status==='paid'||d.receiptLinked))return unknown('no_payment_record',asOf);
 if(receipts.some(p=>!Number.isFinite(cents(p.amount))||cents(p.amount)<0||!Number.isFinite(cents(p.settledAmount))||cents(p.settledAmount)<0))return unknown('invalid_amount',asOf);
 const paid=receipts.reduce((sum,p)=>sum+cents(p.amount),0),settled=receipts.reduce((sum,p)=>sum+cents(p.settledAmount),0);
 return {status:settled>=total?'fully_paid':paid>0?'deposit_paid':'awaiting_payment',reason:'accounting_record',source:'FlowAccount',asOf,currency:'THB',total:total/100,paid:paid/100,balance:Math.max(0,total-settled)/100,quoteReference:quote.reference_code||quote.id,documentCount:linked.length};
}

export async function attachPayments(tasks,env,now=new Date()){
 const relevant=tasks.filter(t=>t.quoteStage==='accepted'),refs=[...new Set(relevant.map(t=>normalize(t.quoteRef)).filter(Boolean))];
 if(!relevant.length)return tasks;
 let state,quotes=[],documents=[],payments=[];
 try{
  if(refs.length&&env.DB_LINE_ARCHIVE){
   const db=env.DB_LINE_ARCHIVE;state=await db.prepare('SELECT active_generation,synced_at,last_error FROM flowaccount_metric_sync WHERE id=1').first();
   if(state?.active_generation){
    quotes=(await db.prepare("SELECT id,customer_id,flowaccount_id,reference_code,link,amount FROM quotations WHERE upper(trim(id)) IN (SELECT value FROM json_each(?)) OR upper(trim(reference_code)) IN (SELECT value FROM json_each(?)) OR '3:'||flowaccount_id IN (SELECT value FROM json_each(?)) OR trim(link) IN (SELECT value FROM json_each(?))").bind(...Array(4).fill(JSON.stringify(refs))).all()).results;
    if(env.DB_PROJECT_BOARD){
     const snapshot=await env.DB_PROJECT_BOARD.prepare('SELECT data,synced_at,last_error FROM payment_quote_catalog WHERE id=1').first();
     if(snapshot?.synced_at&&!snapshot.last_error&&now.getTime()-Date.parse(snapshot.synced_at)<36*3600000){
      const catalogue=JSON.parse(snapshot.data),byId=new Map(catalogue.map(q=>[q.flowaccount_id,q]));
      quotes=quotes.map(q=>byId.has(q.flowaccount_id)?{...q,amount:byId.get(q.flowaccount_id).amount,excluded:byId.get(q.flowaccount_id).excluded}:q);
      for(const q of catalogue)if(refs.includes(normalize(q.reference_code))&&!quotes.some(existing=>existing.flowaccount_id===q.flowaccount_id&&normalize(existing.reference_code)===normalize(q.reference_code)))quotes.push(q);
     }
    }
    if(quotes.length){
     const [d,p]=await Promise.all([db.prepare('SELECT data FROM flowaccount_metric_documents WHERE generation=?').bind(state.active_generation).all(),db.prepare('SELECT data FROM flowaccount_metric_payments WHERE generation=?').bind(state.active_generation).all()]);
     documents=d.results.map(r=>JSON.parse(r.data));payments=p.results.map(r=>JSON.parse(r.data));
    }
   }
  }
  return tasks.map(task=>task.quoteStage==='accepted'?{...task,payment:resolvePayment(task,quotes,documents,payments,state,now)}:task);
 }catch{return tasks.map(task=>task.quoteStage==='accepted'?{...task,payment:unknown('accounting_unavailable')}:task)}
}

export async function paymentResponse(response,env,mcp=false){
 if(!response.ok)return response;
 const data=await response.json();
 if(mcp){
  if(data.result?.isError)return Response.json(data);
  for(const item of data.result?.content||[])if(item.type==='text'){const tasks=JSON.parse(item.text);if(Array.isArray(tasks))item.text=JSON.stringify(await attachTaskProvenance(await attachCustomerProfiles(await enrichPriorities(await enrichQuotations(await attachPayments(tasks,env),env),env),env),env));}
 }else if(Array.isArray(data.tasks))data.tasks=await attachTaskProvenance(await attachCustomerProfiles(await enrichPriorities(await enrichQuotations(await attachPayments(data.tasks,env),env),env),env),env);
 return Response.json(data,{status:response.status,headers:response.headers});
}
