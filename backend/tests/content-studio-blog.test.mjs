import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import {blogMarkdown,blogArticle,saveBlogSettings,readBlogSettings,runBlogQueue} from '../content-studio-blog.mjs';
import {studioGateway} from '../studio-gateway.mjs';
function environment(){
 const sql=new DatabaseSync(':memory:');sql.exec(fs.readFileSync(new URL('../migrations/content-studio-blog.sql',import.meta.url),'utf8'));sql.exec('CREATE TABLE content_studio_drafts(id TEXT PRIMARY KEY,payload TEXT,created_at TEXT)');
 const wrap=(q,args=[])=>({bind(...a){return wrap(q,a)},async first(){return sql.prepare(q).get(...args)||null},async all(){return {results:sql.prepare(q).all(...args)}},async run(){return {meta:{changes:Number(sql.prepare(q).run(...args).changes)}}}});
 return {DB:{prepare:q=>wrap(q)},CONTENT_STUDIO_WORDPRESS_TOKEN:'test-only',OPENAI_DIRECT_API_KEY:'test-only',CONTENT_STUDIO_BUCKET:{async get(){return {async arrayBuffer(){return Uint8Array.from([255,216,255,1]).buffer}}}},sql};
}
const draft={id:'edu_test',article:{title:'Thai article',body:'Useful source article. '.repeat(30),metaDescription:'Description'},images:['/media/'+'a'.repeat(32)+'.jpg']};
const add=(e,id,at)=>e.sql.prepare('INSERT INTO content_studio_drafts VALUES(?,?,?)').run(id,JSON.stringify({...draft,id}),at);
const mock=async(url,init)=>url.includes('openai.com')?Response.json({choices:[{message:{content:JSON.stringify({title:'English article',body:'Faithful translation. '.repeat(30),description:'English description'})}}]}):url.endsWith('/status')?Response.json({ok:true}):Response.json({ok:true,status:'publish',urls:{th:'https://aitscctv.com/th',en:'https://aitscctv.com/en'}});

test('NAS photo drafts stay out of automatic blog publishing even when enabled',async()=>{
 const e=environment();await saveBlogSettings(e,{enabled:true,revision:0},'team',mock);
 e.sql.prepare('INSERT INTO content_studio_drafts VALUES(?,?,?)').run('nas_draft',JSON.stringify({...draft,nasSource:{reviewRequired:true,paths:['/Picture/Content Studio/project.jpg']}}),'2099-01-01');
 await runBlogQueue(e,()=>{throw Error('NAS draft must not publish automatically')});
 assert.equal(e.sql.prepare('SELECT count(*) n FROM content_studio_blog_jobs').get().n,0);
});
test('default OFF, strict input, optimistic concurrency and connection required',async()=>{
 const e=environment();assert.equal((await readBlogSettings(e)).enabled,false);
 assert.equal((await saveBlogSettings(e,{enabled:true,revision:0,url:'https://evil.test'},'team',mock)).status,400);
 assert.equal((await saveBlogSettings({...e,CONTENT_STUDIO_WORDPRESS_TOKEN:''},{enabled:true,revision:0},'team',mock)).status,503);
 assert.equal((await saveBlogSettings(e,{enabled:true,revision:0},'team',mock)).status,200);
 assert.equal((await saveBlogSettings(e,{enabled:false,revision:0},'team',mock)).status,409);
});
test('only new drafts are published once; translation, branded image and both languages sent',async()=>{
 const e=environment();add(e,'old','2000-01-01');await saveBlogSettings(e,{enabled:true,revision:0},'team',mock);add(e,'new','2099-01-01');let posts=0;
 const fetcher=async(url,init)=>{if(url.endsWith('/articles')){posts++;const b=JSON.parse(init.body);assert.equal(b.id,'new');assert.equal(b.mode,'publish');assert.ok(b.th.body.startsWith('<p>'));assert.ok(b.en.body);assert.ok(b.imageBase64);assert.equal(init.redirect,'manual');}return mock(url,init)};
 await runBlogQueue(e,fetcher);await runBlogQueue(e,fetcher);assert.equal(posts,1);assert.deepEqual(e.sql.prepare('SELECT draft_id,state FROM content_studio_blog_jobs').all().map(r=>({...r})),[{draft_id:'new',state:'PUBLISHED'}]);
});
test('OFF prevents sending even when changed during translation',async()=>{
 const e=environment();await saveBlogSettings(e,{enabled:true,revision:0},'team',mock);add(e,'new','2099-01-01');let posts=0;
 await runBlogQueue(e,async(url,init)=>{if(url.includes('openai.com'))await saveBlogSettings(e,{enabled:false,revision:1},'team',mock);else posts++;return mock(url,init)});
 assert.equal(posts,0);assert.equal(e.sql.prepare('SELECT state FROM content_studio_blog_jobs').get().state,'QUEUED');
 await runBlogQueue(e,()=>{throw Error('OFF must not fetch')});
});
test('failed delivery retries same id and reuses saved translation',async()=>{
 const e=environment();await saveBlogSettings(e,{enabled:true,revision:0},'team',mock);add(e,'new','2099-01-01');let translations=0;
 await runBlogQueue(e,async(url,init)=>{if(url.includes('openai.com')){translations++;return mock(url,init)}throw Error('Network interrupted')});
 assert.equal(e.sql.prepare('SELECT state FROM content_studio_blog_jobs').get().state,'RETRY');e.sql.exec("UPDATE content_studio_blog_jobs SET retry_at='2000-01-01'");
 await runBlogQueue(e,async(url,init)=>{assert.ok(!url.includes('openai.com'));assert.equal(JSON.parse(init.body).id,'new');return mock(url,init)});assert.equal(translations,1);
});
test('incomplete article and untrusted HTML cannot become executable content',()=>{
 assert.throws(()=>blogArticle({...draft,article:{body:'short'}}));
 const html=blogMarkdown('<script>alert(1)</script>\n\n[x](javascript:alert(1))\n\n## Heading\n\n- One\n- Two');
 assert.ok(!html.includes('<script>'));assert.ok(!html.includes('href="javascript:'));assert.ok(html.includes('<h2>Heading</h2>'));assert.ok(html.includes('<ul>'));
});
test('blog settings and checks require Workspace session and cannot forward arbitrary paths',async()=>{
 const r=new Request('https://workspace.test/project-board/api/staff/admin/content-studio/blog');await assert.rejects(()=>studioGateway(r,{}));
 await studioGateway(r,{token:'session'},async(url)=>{assert.equal(url,'https://aits-api.aits-api.workers.dev/api/admin/content-studio/blog');return Response.json({})});
 await assert.rejects(()=>studioGateway(new Request('https://workspace.test/project-board/api/staff/admin/content-studio/blog/evil'),{token:'session'}));
});

test('explicit scheduled blog publishes with auto-publish OFF without processing unrelated drafts',async()=>{
 const e=environment();add(e,'scheduled','2000-01-01');add(e,'other','2000-01-01');
 e.sql.prepare("INSERT INTO content_studio_blog_jobs(draft_id,state,created_at,updated_at) VALUES('scheduled','QUEUED','now','now')").run();
 await runBlogQueue(e,mock,'scheduled');assert.equal(e.sql.prepare("SELECT state FROM content_studio_blog_jobs WHERE draft_id='scheduled'").get().state,'PUBLISHED');assert.equal(e.sql.prepare('SELECT count(*) n FROM content_studio_blog_jobs').get().n,1);
});
