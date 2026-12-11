// Read-only quotation catalogue for exact task/payment matching. No accounting writes.
export async function syncPaymentQuotes(env,now=new Date(),fetcher=fetch){
 if(!env.DB_LINE_ARCHIVE)return {status:'not_configured'};
 const db=env.DB_PROJECT_BOARD,at=now.toISOString();
 const lease=await db.prepare('UPDATE payment_quote_catalog SET attempted_at=? WHERE id=1 AND (attempted_at IS NULL OR attempted_at<?)').bind(at,new Date(now.getTime()-6*3600000).toISOString()).run();
 if(!lease.meta.changes)return {status:'already_attempted'};
 try{
  const rows=await env.DB_LINE_ARCHIVE.prepare("SELECT key,value FROM line_settings WHERE key IN ('flowaccount_client_id','flowaccount_client_secret','flowaccount_is_sandbox')").all();
  const settings=Object.fromEntries(rows.results.map(r=>[r.key,r.value]));
  if(!['false','0'].includes(String(settings.flowaccount_is_sandbox))||!settings.flowaccount_client_id||!settings.flowaccount_client_secret)throw Error('connection_unavailable');
  const base='https://openapi.flowaccount.com/v1/';
  const auth=await fetcher(base+'token',{method:'POST',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',client_id:settings.flowaccount_client_id,client_secret:settings.flowaccount_client_secret,scope:'flowaccount-api'})});
  if(!auth.ok)throw Error('connection_unavailable');
  const {access_token:token}=await auth.json();if(!token)throw Error('connection_unavailable');
  const catalogue=[];let expected;
  for(let page=1;page<=50;page++){
   const response=await fetcher(base+`quotations?currentPage=${page}&pageSize=200`,{signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token}});
   if(!response.ok)throw Error('read_failed');const result=await response.json(),total=Number(result.data?.totalDocument),list=result.data?.list;
   if(result.status!==true||!Array.isArray(list)||!Number.isSafeInteger(total)||total<0||total>10000||(expected!==undefined&&total!==expected)||list.length!==Math.min(200,total-catalogue.length))throw Error('incomplete_catalogue');
   expected=total;
   for(const row of list){
    const id=String(row.documentId??''),serial=String(row.documentSerial??'');
    if(!/^\d+$/.test(id)||!serial||!Number.isFinite(Number(row.grandTotal)))throw Error('invalid_catalogue');
    catalogue.push({id:'3:'+id,flowaccount_id:id,reference_code:serial,customer_id:'accounting',amount:Number(row.grandTotal),excluded:[true,1,'true','1'].includes(row.isDelete)||['cancelled','canceled','void'].includes(row.statusString)});
   }
   if(catalogue.length===expected)break;
  }
  if(new Set(catalogue.map(q=>q.id)).size!==catalogue.length||catalogue.length!==expected)throw Error('incomplete_catalogue');
  await db.prepare('UPDATE payment_quote_catalog SET data=?,synced_at=?,last_error=NULL WHERE id=1 AND attempted_at=?').bind(JSON.stringify(catalogue),at,at).run();return {status:'ok',count:catalogue.length};
 }catch{
  await db.prepare("UPDATE payment_quote_catalog SET last_error='read_failed' WHERE id=1 AND attempted_at=?").bind(at).run();return {status:'unavailable'};
 }
}
