import fs from 'node:fs';
const [input,output]=process.argv.slice(2);let code=fs.readFileSync(input,'utf8');
// Refresh the scheduler module without reapplying the initial route/cron wiring.
if(code.includes('async function studioSchedulesApi(')){
 const start=code.indexOf('// Scheduled approval uses the saved draft revision;'),end=code.indexOf('const studioScheduleDeps=',start);
 if(start<0||end<start)throw Error('Scheduler module boundaries changed');
 const helper=fs.readFileSync(new URL('../backend/content-studio-schedules.mjs',import.meta.url),'utf8').replace(/^export /gm,'');
 fs.writeFileSync(output,code.slice(0,start)+helper+'\n'+code.slice(end));process.exit(0);
}
const once=(a,b)=>{if(code.split(a).length!==2)throw Error('Schedule patch anchor changed: '+a.slice(0,90));code=code.replace(a,b)};
once('    if (path === "/blog" && request2.method === "GET")',`    if (path === "/schedules" && ["GET","POST"].includes(request2.method)) return studioSchedulesApi(request2,env2,user,studioScheduleDeps);
    if (path === "/blog" && request2.method === "GET")`);
once('  async scheduled(event, env2, ctx) {',`  async scheduled(event, env2, ctx) {
    if(event?.cron==='* * * * *'){ctx.waitUntil(runStudioSchedules(env2,studioScheduleDeps).catch(()=>console.error('studio_schedule_failed')));return;}`);
once('    if (path === "/post" && request2.method === "POST")\n      return await publishContent(request2, env2, user, json6);',`    if (path === "/post" && request2.method === "POST") {
      const input=await request2.clone().json();
      const pending=await env2.DB.prepare("SELECT id FROM content_studio_schedules WHERE draft_id=? AND channel=? AND state IN ('SCHEDULED','PREPARING','PROCESSING')").bind(input.id,input.channel).first();
      if(pending)return json6({error:'Cancel the pending schedule before posting now.'},409);
      return await publishContent(request2, env2, user, json6);
    }`);
const start=code.indexOf('async function runBlogQueue('),end=code.indexOf('\n}',start)+2;
if(start<0||end<start)throw Error('Missing blog queue');
const blog=fs.readFileSync(new URL('../backend/content-studio-blog.mjs',import.meta.url),'utf8');
code=code.slice(0,start)+blog.slice(blog.indexOf('export async function runBlogQueue')).replace(/^export /,'')+code.slice(end);
const helpers=fs.readFileSync(new URL('../backend/content-studio-schedules.mjs',import.meta.url),'utf8').replace(/^export /gm,'');
const glue=`
const studioScheduleDeps={
 async check(env,channel,draft){
  if(channel==='blog'){blogArticle(draft);await blogRequest(env,'/status');return;}
  const settings=studioSettings(env);if(settings.POSTING_ENABLED!=='true')throw Error('Publishing is disabled.');
  const connection=await (channel==='facebook'?checkStudioFacebook(settings):checkStudioInstagram(settings));
  if(!connection.ok)throw Error('Reconnect '+channel+' before scheduling.');
 },
 async publish(env,job){
  if(job.channel==='blog'){
   await env.DB.prepare("UPDATE content_studio_blog_jobs SET state='QUEUED' WHERE draft_id=? AND state='SCHEDULED'").bind(job.draft_id).run();
   await runBlogQueue(env,fetch,job.draft_id);
   const row=await env.DB.prepare('SELECT state,result,error FROM content_studio_blog_jobs WHERE draft_id=?').bind(job.draft_id).first();
   if(row?.state!=='PUBLISHED')await env.DB.prepare("UPDATE content_studio_blog_jobs SET state='FAILED' WHERE draft_id=? AND state='RETRY'").bind(job.draft_id).run();
   return {...(row?.result?JSON.parse(row.result):{}),status:row?.state==='PUBLISHED'?'PUBLISHED':'FAILED',error:row?.error};
  }
  const request=new Request('https://internal/api/admin/content-studio/post',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:job.draft_id,revision:job.draft_revision,checked:true,channel:job.channel})});
  const response=await publishContent(request,env,{id:job.created_by,email:job.created_by},(body,status=200)=>Response.json(body,{status}));
  const body=await response.json();if(!response.ok)throw Error(body.error||'Publishing failed.');
  return body.results?.find(r=>r.channel===job.channel)||{status:'UNKNOWN'};
 }
};
`;
if(!code.includes('function checkStudioInstagram('))throw Error('Missing Instagram connection check');
fs.writeFileSync(output,helpers+'\n'+glue+'\n'+code);
