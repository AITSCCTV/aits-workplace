import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {attachPayments,resolvePayment,paymentResponse} from '../payment-status.mjs';
import {syncPaymentQuotes} from '../payment-quote-sync.mjs';
const now=new Date('2026-12-12T08:00:00Z'),state={active_generation:'one',synced_at:now.toISOString()},task={id:'task',quoteStage:'accepted',quoteRef:'QT-1'};
const quotes=[{id:'quote',reference_code:'QT-1',flowaccount_id:'10',customer_id:'customer',amount:1000}];
const documents=[{key:'7:20',parents:['3:10'],kind:'tax-invoices',status:'invoiceDelivered',issue:0}];
const receipt=(amount=300)=>({key:'9:30:1',amount,settledAmount:amount,ancestors:['9:30','7:20','3:10']});
const resolve=(overrides={})=>{const a={task,quotes,documents,payments:[],state,...overrides};return resolvePayment(a.task,a.quotes,a.documents,a.payments,a.state,now)};
test('accounting derives unpaid, partial and fully settled amounts without summing duplicate invoices',()=>{
 assert.equal(resolve().status,'awaiting_payment');
 assert.equal(resolve({payments:[receipt()]}).status,'deposit_paid');
 const full=resolve({payments:[receipt(400),{...receipt(600),key:'9:31:1'}]});assert.equal(full.status,'fully_paid');assert.equal(full.balance,0);assert.equal(full.paid,1000);
 assert.equal(resolve({payments:[{...receipt(970),settledAmount:1000}]}).status,'fully_paid');
});
test('missing references, acceptance alone, duplicate references, old data and ambiguous allocations stay unknown',()=>{
 for(const value of [{task:{...task,quoteRef:''}},{quotes:[]},{documents:[]},{quotes:[...quotes,{...quotes[0],flowaccount_id:'11'}]},{state:{...state,last_error:'failed'}},{state:{...state,synced_at:'2026-12-01T00:00:00Z'}},{payments:[receipt(),receipt()]},{payments:[{...receipt(),ancestors:['3:10','3:11']}]},{documents:[{...documents[0],issue:1}]},{payments:[receipt(-1)]}])assert.equal(resolve(value).status,'unknown',JSON.stringify(value));
 assert.equal(resolve({task:{...task,quoteRef:'QT-1 and QT-2'}}).status,'unknown');
 assert.equal(resolve({documents:[{...documents[0],status:'paid'}]}).status,'unknown');
 assert.equal(resolve({documents:[{...documents[0],receiptLinked:true}]}).status,'unknown');
});
test('only accepted jobs are enriched, caller payment assertions are ignored, and failures do not break task reads',async()=>{
 const rows=[{...task,payment:{status:'fully_paid'}},{id:'other',quoteStage:'waiting'}];
 const result=await attachPayments(rows,{},now);assert.equal(result[0].payment.status,'unknown');assert.deepEqual(result[1],rows[1]);assert.equal(rows[0].payment.status,'fully_paid');
 const e={DB_LINE_ARCHIVE:{prepare(){throw Error('unavailable')}}};assert.equal((await attachPayments(rows,e,now))[0].payment.reason,'accounting_unavailable');
 const rpc=await paymentResponse(Response.json({jsonrpc:'2.0',id:1,result:{content:[{type:'text',text:JSON.stringify(rows)}]}}),{},true);assert.equal(JSON.parse((await rpc.json()).result.content[0].text).find(t=>t.id===task.id).payment.status,'unknown');
});
test('read-only database projection follows exact quotation links and does not change task revisions',async()=>{
 const sql=new DatabaseSync(':memory:');sql.exec('CREATE TABLE flowaccount_metric_sync(id,active_generation,synced_at,last_error); CREATE TABLE quotations(id,customer_id,flowaccount_id,reference_code,link,amount);CREATE TABLE flowaccount_metric_documents(generation,data);CREATE TABLE flowaccount_metric_payments(generation,data);');
 sql.prepare('INSERT INTO flowaccount_metric_sync VALUES(1,?,?,NULL)').run('one',state.synced_at);sql.prepare('INSERT INTO quotations VALUES(?,?,?,?,?,?)').run('quote','customer','10','QT-1','',1000);
 sql.prepare('INSERT INTO flowaccount_metric_documents VALUES(?,?)').run('one',JSON.stringify(documents[0]));sql.prepare('INSERT INTO flowaccount_metric_payments VALUES(?,?)').run('one',JSON.stringify(receipt()));
 const wrap=(q,args=[])=>({bind(...v){return wrap(q,v)},async first(){return sql.prepare(q).get(...args)},async all(){return {results:sql.prepare(q).all(...args)}}});
 const before=sql.prepare('SELECT total_changes() n').get().n,result=await attachPayments([{...task,revision:7}],{DB_LINE_ARCHIVE:{prepare:q=>wrap(q)}},now);
 assert.equal(result[0].payment.status,'deposit_paid');assert.equal(result[0].revision,7);assert.equal(sql.prepare('SELECT total_changes() n').get().n,before);
});
test('quotation sync reads production only, keeps last complete snapshot on errors and rate-limits refresh',async()=>{
 const sql=new DatabaseSync(':memory:');sql.exec("CREATE TABLE payment_quote_catalog(id,data,synced_at,attempted_at,last_error);INSERT INTO payment_quote_catalog VALUES(1,'[]',NULL,NULL,NULL)");
 const wrap=(q,a=[])=>({bind(...v){return wrap(q,v)},async run(){return {meta:{changes:sql.prepare(q).run(...a).changes}}}});
 const env={DB_PROJECT_BOARD:{prepare:q=>wrap(q)},DB_LINE_ARCHIVE:{prepare:()=>({all:async()=>({results:[{key:'flowaccount_is_sandbox',value:'false'},{key:'flowaccount_client_id',value:'test'},{key:'flowaccount_client_secret',value:'test'}]})})}};
 const calls=[],fetcher=async(url,init)=>{calls.push([url,init.method||'GET']);return Response.json(url.endsWith('/token')?{access_token:'test'}:{status:true,data:{totalDocument:1,list:[{documentId:10,documentSerial:'QT-1',grandTotal:1000}]}})};
 assert.equal((await syncPaymentQuotes(env,now,fetcher)).status,'ok');assert.equal(JSON.parse(sql.prepare('SELECT data FROM payment_quote_catalog').get().data)[0].reference_code,'QT-1');
 assert.deepEqual(calls.map(c=>c[1]),['POST','GET']);assert.equal((await syncPaymentQuotes(env,now,fetcher)).status,'already_attempted');
 const failure=async()=>Response.json({access_token:'test'});assert.equal((await syncPaymentQuotes(env,new Date(now.getTime()+7*3600000),failure)).status,'unavailable');assert.equal(JSON.parse(sql.prepare('SELECT data FROM payment_quote_catalog').get().data).length,1);
});
