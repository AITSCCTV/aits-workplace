import test from 'node:test';
import assert from 'node:assert/strict';
import {validatedProfile} from '../customer-profiles.mjs';
const messages=[{id:'1',sender:'user',message:'Call me Kai. My email is kai@example.com',timestamp:'2026-12-12'}];
test('customer details require a verbatim value and evidence in a real customer message',()=>{
 const result=validatedProfile({nickname:{value:'Kai',messageId:'1',quote:'Call me Kai.'},email:{value:'kai@example.com',messageId:'1',quote:'My email is kai@example.com'}},messages);assert.equal(result.nickname,'Kai');assert.equal(result.evidence.nickname.messageId,'1');
 for(const item of [{value:'Jane',messageId:'1',quote:'Call me Jane'},{value:'Kai',messageId:'missing',quote:'Call me Kai.'},{value:'Kai',messageId:'1',quote:'My email is kai@example.com'}])assert.throws(()=>validatedProfile({nickname:item},messages));
 assert.throws(()=>validatedProfile({nickname:{value:'Kai',messageId:'1',quote:'Call me Kai.'}},[{...messages[0],sender:'staff'}]));
 assert.deepEqual(validatedProfile({nickname:null,phone:null,email:null,address:null},messages),{evidence:{}});
});

import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {syncCustomerProfiles,attachCustomerProfiles} from '../customer-profiles.mjs';
function db(){const sql=new DatabaseSync(':memory:');const wrap=(q,a=[])=>({bind(...v){return wrap(q,v)},async all(){return {results:sql.prepare(q).all(...a)}},async first(){return sql.prepare(q).get(...a)},async run(){return {meta:{changes:sql.prepare(q).run(...a).changes}}}});return {sql,prepare:q=>wrap(q)}}
test('profile extraction is identity-linked, budgeted, cached and does not change tasks',async()=>{
 const board=db(),line=db(),env={DB_PROJECT_BOARD:board,DB_LINE_ARCHIVE:line,OPENAI_API_KEY:'test-only',ASSISTANT_MONTHLY_USD:'5'};
 board.sql.exec("CREATE TABLE tasks(id TEXT PRIMARY KEY,data TEXT);CREATE TABLE assistant_usage(id TEXT,actor TEXT,month TEXT,reserved_micros INTEGER,actual_micros INTEGER,created_at TEXT);");board.sql.exec(readFileSync('backend/migrations/customer-profiles.sql','utf8'));
 line.sql.exec('CREATE TABLE customers(id TEXT PRIMARY KEY,name TEXT);CREATE TABLE conversations(id TEXT PRIMARY KEY,customer_id TEXT,message TEXT,message_type TEXT,sender TEXT,timestamp TEXT);');line.sql.prepare('INSERT INTO customers VALUES(?,?)').run('c1','LINE profile');line.sql.prepare('INSERT INTO conversations VALUES(?,?,?,?,?,?)').run('1','c1',messages[0].message,'text','user','2026-12-12');
 const task={id:'t',title:'Existing task',source:'https://aitscctv.github.io/aits-workplace/project-board/line/?customer=c1'};board.sql.prepare('INSERT INTO tasks VALUES(?,?)').run('t',JSON.stringify(task));let calls=0;const fetcher=async()=>{calls++;return Response.json({status:'completed',usage:{input_tokens:100,output_tokens:100},output:[{content:[{type:'output_text',text:JSON.stringify({nickname:{value:'Kai',messageId:'1',quote:'Call me Kai.'},phone:null,email:null,address:null})}]}]})};
 assert.equal((await syncCustomerProfiles(env,{now:new Date('2026-12-12T01:00:00Z'),fetcher})).updated,1);
 assert.equal((await syncCustomerProfiles(env,{now:new Date('2026-12-12T01:02:00Z'),fetcher})).updated,0);assert.equal(calls,1);
 const result=await attachCustomerProfiles([task,{id:'other',title:'Same-looking customer'}],env);assert.equal(result[0].customerProfile.nickname,'Kai');assert.equal(result[0].customerProfile.lineName,'LINE profile');assert.equal(result[1].customerProfile.linked,false);assert.equal(board.sql.prepare('SELECT data FROM tasks').get().data,JSON.stringify(task));
 line.sql.prepare('INSERT INTO conversations VALUES(?,?,?,?,?,?)').run('2','c1','New message','text','user','2026-12-13');env.ASSISTANT_MONTHLY_USD='0';assert.equal((await syncCustomerProfiles(env,{now:new Date('2026-12-13T01:00:00Z'),fetcher})).status,'unavailable');assert.equal(calls,1);
});
