import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {duplicateTask} from '../task-identity.mjs';
import {createWorker} from '../dist/worker.js';
import {matchQuote,safeQuoteLink,readQuoteGraph} from '../live-quotations.mjs';
import {linkedCustomer} from '../status-automation.mjs';
import {applyLiveQuote} from '../live-work.mjs';
test('internal document approval and rejection do not assert customer decisions',async()=>{
 const task={id:'t1',revision:1,updated:'2026-12-01',data:JSON.stringify({status:'waiting',quoteStage:'followup',quoteRef:'QT1'})};
 const db={prepare(sql){return {bind(){return this},async all(){return {results:sql.startsWith('SELECT id,data')?[task]:[]}},async first(){return sql.includes('payment_quote_catalog')?{data:JSON.stringify([{flowaccount_id:'1',reference_code:'QT1'}])}:null}}},batch(){throw Error('Must not mutate task')}};
 for(const status of ['approved','approvedAndProcessed','rejected'])assert.equal(await applyLiveQuote({DB_PROJECT_BOARD:db,DB_LINE_ARCHIVE:db},{id:'1'},{status,asOf:'2026-12-12T12:00:00Z',payment:{status:'unknown'}}),false);
});
test('a receipt shared with another invoice cannot be counted in full for one quotation',async()=>{
 const records={quotations:{documentId:1,documentSerial:'QT1',grandTotal:100,statusString:'approved',referencedToMe:[{referenceId:1,documentType:7,documentId:2}]},'tax-invoices':{documentId:2,grandTotal:100,statusString:'paid',referencedByMe:[{documentId:2,referenceId:1,referenceDocumentType:3}],referencedToMe:[{referenceId:2,documentType:9,documentId:3}]},receipts:{documentId:3,grandTotal:300,statusString:'paid',referencedByMe:[{documentId:3,referenceId:2,referenceDocumentType:7},{documentId:3,referenceId:4,referenceDocumentType:7}],payments:{collected:300,paymentDate:'2026-12-12'}}};
 const result=await readQuoteGraph({id:'1'},async kind=>records[kind]);assert.equal(result.payment.status,'unknown');assert.equal(result.payment.reason,'ambiguous_payment');
});
test('dated imports reuse work identity while distinct customer jobs remain separate',()=>{
 const old={id:'customer-installation-20261211',customer:'Example',title:'Install AP',quoteRef:'QT1'};
 assert.equal(duplicateTask({...old,id:'customer-installation-20261212'},[old]),old);
 assert.equal(duplicateTask({...old,id:'other',title:'Repair camera'},[old]),undefined);
 assert.equal(duplicateTask({...old,id:'other',quoteRef:'QT2'},[old]),undefined);
 assert.equal(duplicateTask({...old,id:'other'},[old]),old);
});
test('database guard rejects concurrent duplicates without blocking existing updates',async()=>{
 const sql=new DatabaseSync(':memory:');sql.exec('CREATE TABLE tasks(id TEXT PRIMARY KEY,data TEXT,revision INTEGER,updated TEXT);'+readFileSync('backend/migrations/live-work.sql','utf8'));
 const data=JSON.stringify({customer:'Example',title:'Install AP',quoteRef:'QT1'});sql.prepare('INSERT INTO tasks VALUES(?,?,1,?)').run('one',data,'now');
 assert.throws(()=>sql.prepare('INSERT INTO tasks VALUES(?,?,1,?)').run('two',data,'now'),/already exists/);
 sql.prepare('UPDATE tasks SET revision=2 WHERE id=?').run('one');assert.equal(sql.prepare('SELECT revision FROM tasks').get().revision,2);
 sql.prepare('INSERT INTO tasks VALUES(?,?,1,?)').run('two',JSON.stringify({customer:'Example',title:'Repair camera'}),'now');assert.equal(sql.prepare('SELECT count(*) n FROM tasks').get().n,2);
});
test('quotation matching refuses ambiguous documents and unsafe links',()=>{
 const catalog=[{id:'1',reference:'QT202612001',url:'https://share.flowaccount.com/qt/th/abc'},{id:'2',reference:'QT202612002'}];
 assert.equal(matchQuote('Quotation QT202612001',catalog).id,'1');assert.equal(matchQuote('QT202612001 / QT202612002',catalog),null);
 assert.equal(safeQuoteLink('https://share.flowaccount.com.evil.test/qt/1'),null);assert.equal(safeQuoteLink('javascript:alert(1)'),null);
 assert.equal(matchQuote('QT202612001',[...catalog,{id:'3',reference:'QT202612001'}]),null);
});
test('live payment graph uses receipts, rejects mismatched IDs, and keeps unavailable evidence unknown',async()=>{
 const quote={id:'1'},records={quotations:{documentId:1,documentSerial:'QT1',grandTotal:100,statusString:'approved',isDelete:'false',referencedToMe:[{referenceId:1,documentType:7,documentId:2}]},'tax-invoices':{documentId:2,grandTotal:100,statusString:'paid',referencedByMe:[{documentId:2,referenceId:1,referenceDocumentType:3}],payments:{collected:100,paymentDate:'2026-12-12'}}};
 const result=await readQuoteGraph(quote,async kind=>records[kind]);assert.equal(result.payment.status,'fully_paid');assert.equal(result.payment.paid,100);
 await assert.rejects(readQuoteGraph(quote,async()=>({...records.quotations,documentId:3})),/Invalid quotation/);
 const empty=await readQuoteGraph(quote,async()=>({...records.quotations,referencedToMe:[]}));assert.equal(empty.payment.status,'unknown');
});
test('existing dashboard links resolve only the known customer parameters',()=>{
 assert.equal(linkedCustomer({source:'https://aits-dashboard-bwb.pages.dev/?tab=chat&customerId=c1'}),'c1');
 assert.equal(linkedCustomer({source:'https://evil.test/?customerId=c1'}),'');
});
test('source events require a dedicated secret and cannot inject status changes',async()=>{
 let forwarded;const worker=createWorker(async()=>{throw Error('No browser identity')});const env={WORKSPACE_EVENT_TOKEN:'test-only',CHAT_HUB:{idFromName:()=>1,get:()=>({fetch:async r=>{forwarded=await r.json();return Response.json({status:'historical'})}})}};
 const req=(auth,body)=>new Request('https://api.test/internal/source-event',{method:'POST',headers:{Authorization:auth},body:JSON.stringify(body)});
 assert.equal((await worker.fetch(req('Bearer wrong',{id:'m1'}),env)).status,401);
 assert.equal((await worker.fetch(req('Bearer test-only',{id:'m1',status:'done',message:'fake'}),env)).status,200);assert.deepEqual(forwarded,{id:'m1'});
 assert.equal((await worker.fetch(req('Bearer test-only',{id:'x'.repeat(251)}),env)).status,400);
});
