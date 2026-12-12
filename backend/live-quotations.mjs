import {HttpError} from './auth.mjs';
import {resolvePayment} from './payment-status.mjs';
import {normalizeAccountingDocument,reconcileAccountingDocuments} from './flow-accounting-model.ts';
const norm=v=>String(v||'').trim().toUpperCase();
export function safeQuoteLink(value){try{const u=new URL(value);return u.protocol==='https:'&&['share.flowaccount.com','app.flowaccount.com','flowaccount.com'].includes(u.hostname)&&!u.username&&!u.password?u.href:null}catch{return null}}
export async function quoteCatalogue(env){
 const reads=await Promise.allSettled([(async()=>env.DB_PROJECT_BOARD.prepare('SELECT data FROM payment_quote_catalog WHERE id=1').first())(),(async()=>env.DB_LINE_ARCHIVE.prepare('SELECT flowaccount_id,reference_code,link,customer_id FROM quotations WHERE flowaccount_id IS NOT NULL').all())()]);
 if(reads.some(r=>r.status==='rejected'))throw Error('Quotation catalogue unavailable');const [catalog,crm]=reads.map(r=>r.value);
 const map=new Map();for(const q of JSON.parse(catalog?.data||'[]'))map.set(String(q.flowaccount_id),{id:String(q.flowaccount_id),reference:q.reference_code,url:null,excluded:q.excluded});
 for(const q of crm.results){const id=String(q.flowaccount_id);if(!/^\d+$/.test(id))continue;const existing=map.get(id);if(!existing)continue;map.set(id,{...existing,url:safeQuoteLink(q.link)||existing.url||null,customerId:q.customer_id,excluded:existing.excluded||(existing.customerId&&existing.customerId!==q.customer_id)});}
 for(const q of (await env.DB_PROJECT_BOARD.prepare('SELECT id,reference FROM live_quote_cache').all()).results)if(!map.has(q.id))map.set(q.id,{id:q.id,reference:q.reference,url:null});
 for(const link of (await env.DB_PROJECT_BOARD.prepare('SELECT * FROM verified_quotation_links').all()).results){const q=map.get(link.quotation_id);if(q&&norm(q.reference)===norm(link.reference)&&safeQuoteLink(link.url)){q.url=q.url||link.url;q.aliases=[...(q.aliases||[]),link.url];}}
 return [...map.values()];
}
const indexes=new WeakMap();
export function matchingQuotes(ref,catalog){const key=norm(ref);if(!key)return [];let index=indexes.get(catalog);if(!index){index=new Map();for(const q of catalog)if(!q.excluded)for(const value of [q.reference,q.id,'3:'+q.id,q.url,...(q.aliases||[])])if(value){const k=norm(value),values=index.get(k)||new Set();values.add(q);index.set(k,values);}indexes.set(catalog,index);}const tokens=[key,...(key.match(/HTTPS:\/\/SHARE\.FLOWACCOUNT\.COM\/[^\s<>"')]+/g)||[]),...(key.match(/\bQT[\d-]{5,}\b/g)||[])];return [...new Set(tokens.flatMap(k=>[...(index.get(k)||[])]))];}
export function matchQuote(ref,catalog){const matches=matchingQuotes(ref,catalog);return matches.length===1?matches[0]:null;}
export async function enrichQuotations(tasks,env){try{const catalog=await quoteCatalogue(env),cache=new Map((await env.DB_PROJECT_BOARD.prepare('SELECT * FROM live_quote_cache').all()).results.map(r=>[r.id,r]));return tasks.map(task=>{const q=matchQuote(task.quoteRef,catalog);if(!q)return {...task,quotations:matchingQuotes(task.quoteRef,catalog)};const row=cache.get(q.id),live=row&&!row.error&&Date.now()-Date.parse(row.checked_at)<10*60000?JSON.parse(row.data):null;return {...task,quotation:{...q,checkedAt:row?.checked_at||null},...(live?.payment?{payment:live.payment}:{}),...(row?.error?{quotationSyncError:true,payment:{status:'unknown',reason:'accounting_unavailable',source:'FlowAccount',asOf:row.checked_at}}:{})};});}catch{return tasks;}}
let authCache;
async function budgetedFetch(env,fetcher,url,options){
 const now=new Date().toISOString(),period=now.slice(0,16),result=await env.DB_PROJECT_BOARD.prepare('UPDATE live_accounting_budget SET requests=CASE WHEN period=? THEN requests+1 ELSE 1 END,period=? WHERE id=1 AND (period<>? OR requests<40) AND (blocked_until IS NULL OR blocked_until<?)').bind(period,period,period,now).run();
 if(!result.meta.changes)throw Error('Refresh limit reached. Please retry shortly.');const response=await fetcher(url,options);if(response.status===429)await env.DB_PROJECT_BOARD.prepare('UPDATE live_accounting_budget SET blocked_until=? WHERE id=1').bind(new Date(Date.now()+60000).toISOString()).run();return response;
}
async function flowReader(env,fetcher=fetch){
 const sourceFetch=(url,options)=>budgetedFetch(env,fetcher,url,options);
 if(!authCache||authCache.until<Date.now()){
  const rows=await env.DB_LINE_ARCHIVE.prepare("SELECT key,value FROM line_settings WHERE key IN ('flowaccount_client_id','flowaccount_client_secret','flowaccount_is_sandbox')").all(),s=Object.fromEntries(rows.results.map(r=>[r.key,r.value]));
  if(!['false','0'].includes(String(s.flowaccount_is_sandbox)))throw Error('Production connection unavailable');
  const r=await sourceFetch('https://openapi.flowaccount.com/v1/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',client_id:s.flowaccount_client_id,client_secret:s.flowaccount_client_secret,scope:'flowaccount-api'}),signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Authentication unavailable');const d=await r.json();if(!d.access_token)throw Error('Authentication unavailable');authCache={token:d.access_token,until:Date.now()+300000};
 }
 return async(kind,id)=>{const r=await sourceFetch(`https://openapi.flowaccount.com/v1/${kind}${id?'/'+id:''}`,{headers:{Authorization:'Bearer '+authCache.token},signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Accounting read failed');const d=await r.json();if(d.status!==true||!d.data)throw Error('Invalid accounting record');return Array.isArray(d.data.list)&&d.data.list.length===1?d.data.list[0]:d.data;};
}
const kinds={'5':'billing-notes','7':'tax-invoices','9':'receipts','35':'cash-invoices'};
export async function readQuoteGraph(quote,read,now=new Date()){
 const raw=await read('quotations',quote.id);if(String(raw.documentId)!==quote.id||!raw.documentSerial||!Number.isFinite(Number(raw.grandTotal)))throw Error('Invalid quotation');
 const queue=[],seen=new Set(['3:'+quote.id]),documents=[];
 const enqueue=(record)=>{for(const r of record.referencedToMe||[]){if(String(r.referenceId)!==String(record.documentId))continue;const type=String(r.documentType),id=String(r.documentId);if(!kinds[type]||!/^\d+$/.test(id))throw Error('Unsupported linked document');if(!seen.has(type+':'+id)){seen.add(type+':'+id);queue.push([type,id]);}}};
 enqueue(raw);for(let i=0;i<queue.length;i++){if(i>=20)throw Error('Too many linked documents');const [type,id]=queue[i],record=await read(kinds[type],id);if(String(record.documentId)!==id)throw Error('Mismatched document');documents.push(normalizeAccountingDocument(kinds[type],record));enqueue(record);}
 const reconciled=reconcileAccountingDocuments(documents),asOf=now.toISOString();
 const known=new Set(['3:'+quote.id,...documents.map(d=>d.key)]);
 // A combined receipt can reference invoices outside this quotation's graph.
 // Its total cannot be attributed to each quote independently.
 const incomplete=documents.some(d=>d.parents.some(p=>!known.has(p)));
 const payment=incomplete?{status:'unknown',reason:'ambiguous_payment',source:'FlowAccount',currency:'THB',asOf}:resolvePayment({quoteRef:raw.documentSerial},[{id:'3:'+quote.id,flowaccount_id:quote.id,reference_code:raw.documentSerial,customer_id:quote.customerId||'accounting',amount:Number(raw.grandTotal),excluded:[true,1,"true","1"].includes(raw.isDelete)||['void','deleted','rejected'].includes(raw.statusString)}],reconciled.documents,reconciled.payments,{active_generation:'live',synced_at:asOf},now);
 return {reference:raw.documentSerial,status:[true,1,'true','1'].includes(raw.isDelete)?'deleted':String(raw.statusString||''),payment,asOf};
}
export async function refreshQuote(env,quote,{manual=false,fetcher=fetch,now=new Date()}={}){
 const db=env.DB_PROJECT_BOARD,at=now.toISOString();await db.prepare("INSERT OR IGNORE INTO live_quote_cache(id,reference,data) VALUES(?,?,'{}')").bind(quote.id,quote.reference).run();
 const lease=await db.prepare('UPDATE live_quote_cache SET attempted_at=? WHERE id=? AND (attempted_at IS NULL OR attempted_at<?)').bind(at,quote.id,new Date(now.getTime()-(manual?30000:60000)).toISOString()).run();if(!lease.meta.changes)return {status:'recently_checked'};
 try{const data=await readQuoteGraph(quote,await flowReader(env,fetcher),now);await db.prepare('UPDATE live_quote_cache SET reference=?,data=?,checked_at=?,error=NULL WHERE id=? AND attempted_at=?').bind(data.reference,JSON.stringify(data),at,quote.id,at).run();return {status:'ok',data};}catch{await db.prepare("UPDATE live_quote_cache SET error='Source refresh failed' WHERE id=? AND attempted_at=?").bind(quote.id,at).run();return {status:'unavailable'};}
}
export async function quotationApi(request,env){
 const url=new URL(request.url),catalog=await quoteCatalogue(env);
 if(request.method==='GET'){const query=norm(url.searchParams.get('q')).slice(0,300);let matches=catalog.filter(q=>!q.excluded&&query&&(norm(q.reference).includes(query)||norm(q.id)===query||norm(q.url)===query));
  if(!matches.length&&/^QT[\d-]{6,24}$/.test(query)){
   const now=new Date(),lease=await env.DB_PROJECT_BOARD.prepare('UPDATE quotation_lookup_state SET attempted_at=? WHERE id=1 AND (attempted_at IS NULL OR attempted_at<?)').bind(now.toISOString(),new Date(now.getTime()-10000).toISOString()).run();
   if(lease.meta.changes)try{const read=await flowReader(env),raw=await read('quotations?currentPage=1&pageSize=30&searchString='+encodeURIComponent(query),'');const rows=Array.isArray(raw.list)?raw.list:[raw];for(const r of rows)if(/^\d+$/.test(String(r.documentId))&&norm(r.documentSerial)===query&&![true,1,'true','1'].includes(r.isDelete)){const q={id:String(r.documentId),reference:r.documentSerial,url:null};await env.DB_PROJECT_BOARD.prepare("INSERT OR IGNORE INTO live_quote_cache(id,reference,data) VALUES(?,?,'{}')").bind(q.id,q.reference).run();matches.push(q);}}catch{}
  }
  const exact=matchQuote(query,catalog);if(exact&&!matches.some(q=>q.id===exact.id))matches.push(exact);return Response.json({quotations:matches.slice(0,30)});}
 if(request.method!=='POST')throw new HttpError(405,'Method not allowed.');
 const body=await request.json(),row=await env.DB_PROJECT_BOARD.prepare('SELECT id,data,revision,updated FROM tasks WHERE id=?').bind(String(body.taskId||'')).first();if(!row)throw new HttpError(404,'Task not found');const q=matchQuote(JSON.parse(row.data).quoteRef,catalog);if(!q)throw new HttpError(409,'Choose a matching FlowAccount quotation first.');return Response.json(await refreshQuote(env,q,{manual:true}));
}
