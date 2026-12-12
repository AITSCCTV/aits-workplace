import {projectProvenanceResponse} from './task-provenance.mjs';
import {syncCustomerProfiles} from './customer-profiles.mjs';
import {classifyPriorities} from './task-priority.mjs';
import {refreshActiveQuotes,applyLiveQuote,notifyTasks} from './live-work.mjs';
import {quotationApi,quoteCatalogue,matchQuote} from './live-quotations.mjs';
import {syncTaskStatuses,statusAutomationApi} from './status-automation.mjs';
import {INVENTORY_SCOPE} from './inventory-scope.mjs';
import {paymentResponse} from './payment-status.mjs';
import {syncPaymentQuotes} from './payment-quote-sync.mjs';
import {projectManagementApi} from './project-management.mjs';
export {ChatHub} from './chat-hub.mjs';
import {weeklyBriefApi,scheduledBrief} from './weeklybrief.mjs';
import {rolesApi} from './role-settings.mjs';
import {assistantApi} from './assistant.mjs';
import {lineChat} from './line-chat.mjs';
import {passwordLogin,passwordApi,cleanSessions} from './passwords.mjs';
import {membersApi,sessionInfo} from './members.mjs';
import {studioIdentity} from './studio-access.mjs';
import {readStudioInstructions,saveStudioInstructions} from './content-studio-instructions.mjs';
import {studioGateway,floorplanGateway} from './studio-gateway.mjs';
import {runWithContext} from './context.mjs';
import {authenticate,authorize,HttpError} from './auth.mjs';
import {syncCalendars} from './calendar-sync.mjs';
import {readArchive} from './line-archive.mjs';
import {scanLine,reviewApi} from './line-review.mjs';
import * as tasks from '../sites/project-board/app/api/tasks/route.ts';
import * as projects from '../sites/project-board/app/api/projects/route.ts';
import * as warranties from '../sites/project-board/app/api/warranties/route.ts';
import * as service from '../sites/project-board/app/api/service/route.ts';
import * as forms from '../sites/project-board/app/api/forms/route.ts';
import * as mcp from '../sites/project-board/app/mcp/route.ts';
import * as stock from '../sites/inventory/app/api/stock/route.ts';
import {api as plans} from '../sites/design-studio/worker/api.js';
const routes={'/api/tasks':tasks,'/api/projects':projects,'/api/warranties':warranties,'/api/service':service,'/api/forms':forms,'/mcp':mcp};
async function notifyChat(response,env){if(response.ok&&env.CHAT_HUB)try{await env.CHAT_HUB.get(env.CHAT_HUB.idFromName('workspace')).fetch('https://internal/refresh')}catch{}return response}
const json=(body,status=200)=>Response.json(body,{status});
async function limitedBody(request,limit){
 if(!request.body)return undefined;
 const reader=request.body.getReader(),chunks=[];let length=0;
 for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>limit){await reader.cancel();throw new HttpError(413,'Request is too large.');}chunks.push(value);}
 const bytes=new Uint8Array(length);let i=0;for(const c of chunks){bytes.set(c,i);i+=c.length;}return bytes;
}
export function createWorker(verify=authenticate){return {async scheduled(controller,env,ctx){if(controller.cron==='* * * * *'){ctx.waitUntil(Promise.allSettled([syncCustomerProfiles(env).then(r=>r.updated?notifyTasks(env):null),refreshActiveQuotes(env),classifyPriorities(env).then(r=>r.classified?notifyTasks(env):null)]));return;}ctx.waitUntil(Promise.allSettled([syncCalendars(env),scanLine(env).then(()=>syncTaskStatuses(env)),syncPaymentQuotes(env),cleanSessions(env),scheduledBrief(env,new Date(controller.scheduledTime||Date.now()))]));},async fetch(request,env){
 const url=new URL(request.url),origin=request.headers.get('Origin');
 const allowed=env.FRONTEND_ORIGIN==='https://aitscctv.github.io'?env.FRONTEND_ORIGIN:null;
 const cors=origin===allowed;
 const finish=response=>{const h=new Headers(response.headers);h.set('Cache-Control','no-store');h.set('X-Content-Type-Options','nosniff');h.set('Referrer-Policy','no-referrer');h.set('Vary','Origin');if(cors){h.set('Access-Control-Allow-Origin',allowed);h.set('Access-Control-Allow-Methods','GET, POST, PUT, OPTIONS');h.set('Access-Control-Allow-Headers','Authorization, Content-Type, Range');h.set('Access-Control-Expose-Headers','Content-Range, Content-Disposition, Accept-Ranges');}return new Response(response.body,{status:response.status,headers:h});};
 try{
  if(origin&&origin!==allowed&&origin!==url.origin)throw new HttpError(403,'Origin not allowed.');
  if(request.method==='OPTIONS'){if(!cors)throw new HttpError(403,'Origin not allowed.');return finish(new Response(null,{status:204}));}
  if(url.pathname==='/internal/source-event'&&request.method==='POST'){
   const expected=env.WORKSPACE_EVENT_TOKEN;if(!expected||request.headers.get('Authorization')!=='Bearer '+expected)throw new HttpError(401,'Unauthorized');
   const body=await limitedBody(request,2048);let input;try{input=JSON.parse(new TextDecoder().decode(body))}catch{throw new HttpError(400,'Invalid event')}
   if(typeof input.id!=='string'||input.id.length>250)throw new HttpError(400,'Invalid event');
   return env.CHAT_HUB.get(env.CHAT_HUB.idFromName('task-updates')).fetch(new Request('https://internal/task-source',{method:'POST',body:JSON.stringify({id:input.id})}));
  }
  if(url.pathname==='/project-board/api/task-live'){
   if(origin!==allowed||!env.CHAT_HUB)throw new HttpError(403,'Origin not allowed');return env.CHAT_HUB.get(env.CHAT_HUB.idFromName('task-updates')).fetch(new Request('https://internal/live'+url.search,request));
  }
  if(url.pathname==='/health'&&request.method==='GET')return finish(json({service:'aits-workplace-api',authenticationConfigured:!!env.POLICY_AUD}));
  if(url.pathname==='/auth/options'&&request.method==='GET')return finish(json({password:env.PASSWORD_LOGIN_ENABLED==='true',google:env.GOOGLE_LOGIN_READY==='true'}));
  if(url.pathname==='/auth/password/login'){const body=await limitedBody(request,4096);return finish(await passwordLogin(new Request(url.href,{method:request.method,headers:request.headers,body}),env));}
  if(url.pathname==='/project-board/api/messaging/live'){
   if(origin!==allowed||!env.CHAT_HUB)throw new HttpError(403,'Origin not allowed.');
   return env.CHAT_HUB.get(env.CHAT_HUB.idFromName('workspace')).fetch(new Request('https://internal/live'+url.search,request));
  }
  const user=await verify(request,env);
  if(user.mustChangePassword&&!['/auth/me','/auth/password/change','/auth/logout'].includes(url.pathname))throw new HttpError(403,'Change your temporary password before using the workspace.');
  if(['/auth/password/change','/auth/logout','/project-board/api/member-password'].includes(url.pathname)){const body=await limitedBody(request,4096);return finish(await passwordApi(new Request(url.href,{method:request.method,headers:request.headers,body}),env,user));}
  if(url.pathname==='/auth/login'&&request.method==='GET'){
   const state=url.searchParams.get('state')||'';
   if(!/^[a-f0-9-]{36}$/.test(state)||!allowed)throw new HttpError(400,'Invalid login state.');
   const nonce=crypto.randomUUID().replaceAll('-','');
   const data=JSON.stringify({type:'aits-login',state,token:user.token,email:user.email}).replaceAll('<','\\u003c');
   const html=`<!doctype html><meta charset="utf-8"><title>AITS sign-in</title><p>Sign-in completed. You can close this window.</p><script nonce="${nonce}">if(window.opener){window.opener.postMessage(${data},${JSON.stringify(allowed)});window.close();}</script>`;
   return finish(new Response(html,{headers:{'Content-Type':'text/html;charset=utf-8','Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'`}}));
  }
  if(url.pathname==='/auth/me'&&request.method==='GET'){if(!user.token)throw new HttpError(403,'Workspace sign-in is required.');return finish(json(sessionInfo(user)));}
  if(url.pathname==='/project-board/api/messaging'){
   if(!env.CHAT_HUB)throw new HttpError(503,'Team Chat is not configured.');
   const headers=new Headers(request.headers);headers.set('X-Chat-Identity',JSON.stringify({...user,token:!!user.token}));headers.delete('Authorization');headers.delete('cf-access-jwt-assertion');headers.delete('Cookie');
   const part=url.searchParams.get('action')==='part';
   const body=part?request.body:await limitedBody(request,32_000);
   return finish(await env.CHAT_HUB.get(env.CHAT_HUB.idFromName('workspace')).fetch(new Request(request.url,{method:request.method,headers,body})));
  }
  if(url.pathname==='/project-board/api/project-management'){const body=await limitedBody(request,256_000);const response=await projectManagementApi(new Request(url.href,{method:request.method,headers:request.headers,body}),env,user);if(response.ok&&request.method==='POST')try{await notifyTasks(env)}catch{}return finish(response);}
  if(url.pathname==='/project-board/api/weeklybrief'){const body=await limitedBody(request,4096);return finish(await weeklyBriefApi(new Request(url.href,{method:request.method,headers:request.headers,body}),env,user));}
  if(url.pathname==='/project-board/api/roles'){const body=await limitedBody(request,16_000);return finish(await notifyChat(await rolesApi(new Request(url.href,{method:request.method,headers:request.headers,body}),env,user),env));}
  if(url.pathname==='/project-board/api/members'){const body=await limitedBody(request,16_000);return finish(await notifyChat(await membersApi(new Request(url.href,{method:request.method,headers:request.headers,body}),env,user),env));}
  const studioCheck=url.pathname.match(/^\/auth\/studio\/(content|floorplan)$/);
  if(studioCheck){if(request.method!=='GET')throw new HttpError(405,'GET is required.');return finish(json(await studioIdentity(user,env,studioCheck[1])));}
  if(url.pathname.startsWith('/floorplan-studio/')){await studioIdentity(user,env,'floorplan');return finish(await floorplanGateway(request,user));}
  if(url.pathname.startsWith('/project-board/api/staff/')){
   await studioIdentity(user,env,'content');
   if(url.pathname==='/project-board/api/staff/admin/content-studio/instructions'){
    if(request.method==='GET')return finish(json(await readStudioInstructions(env.DB_LINE_ARCHIVE,true)));
    if(request.method!=='PUT')throw new HttpError(405,'GET or PUT is required.');
    if(!request.headers.get('content-type')?.startsWith('application/json'))throw new HttpError(415,'JSON is required.');
    const body=await limitedBody(request,100_000);
    let input;try{input=JSON.parse(new TextDecoder().decode(body));}catch{throw new HttpError(400,'Invalid JSON.');}
    return finish(await saveStudioInstructions(env.DB_LINE_ARCHIVE,input,user.email));
   }
   const body=await limitedBody(request,500_000);
   if(!env.CONTENT_STUDIO_SERVICE)throw new HttpError(503,'Content Studio connection unavailable.');
   return finish(await studioGateway(new Request(url.href,{method:request.method,headers:request.headers,body}),user,env.CONTENT_STUDIO_SERVICE.fetch.bind(env.CONTENT_STUDIO_SERVICE)));
  }
  const match=url.pathname.match(/^\/(project-board|inventory|design-studio)(\/.*)$/);
  if(!match)throw new HttpError(404,'Not found.');
  const [,app,path]=match;authorize(user,app,path,request.method);
  if(!['GET','POST','PUT'].includes(request.method))throw new HttpError(405,'Method not allowed.');
  if(request.method!=='GET'&&!request.headers.get('content-type')?.startsWith('application/json'))throw new HttpError(415,'JSON is required.');
  const db={ 'project-board':env.DB_PROJECT_BOARD,inventory:env.DB_INVENTORY,'design-studio':env.DB_DESIGN_STUDIO}[app];
  if(!db)throw new HttpError(503,'Database not configured.');
  const headers=new Headers(request.headers);
  for(const key of [...headers.keys()])if(key.startsWith('oai-')||['authorization','cf-access-jwt-assertion','cookie','content-length','x-aits-sites-bridge'].includes(key))headers.delete(key);
  headers.set('oai-authenticated-user-id',app==='inventory'?INVENTORY_SCOPE:user.id);headers.set('oai-authenticated-user-email',user.email);
  // External origin was validated above. Original handlers execute as internal same-origin requests.
  headers.set('Origin',url.origin);
  const body=await limitedBody(request,app==='design-studio'?7_000_000:500_000);
  const internal=new Request(url.origin+path+url.search,{method:request.method,headers,body});
  const bindings={...env,DB:db,BUCKET:env.BUCKET};
  const response=await runWithContext({env:bindings,request:internal},async()=>{
   if(app==='design-studio')return plans(internal,bindings);
   if(app==='project-board'&&path==='/api/calendar'){
    if(request.method!=='GET')throw new HttpError(405,'Read-only calendar.');
    const row=await db.prepare('SELECT data FROM calendar_snapshot WHERE id=1').first();
    if(!row)return json({error:'Calendar snapshot has not been migrated yet.'},503);
    const sync=await db.prepare("SELECT status,attempted_at,success_at,error_code FROM sync_status WHERE id='calendar'").first();
    return json({...JSON.parse(row.data),sync});
   }
   if(app==='project-board'&&path==='/api/assistant')return assistantApi(internal,env,user);
   if(app==='project-board'&&path==='/api/line/chat')return lineChat(internal,env,user);
   if(app==='project-board'&&path==='/api/line')return readArchive(internal,env);
   if(app==='project-board'&&path==='/api/task-live-ticket'&&request.method==='POST')return env.CHAT_HUB.get(env.CHAT_HUB.idFromName('task-updates')).fetch(new Request('https://internal/task-ticket',{method:'POST',headers:{'X-Chat-Identity':JSON.stringify({email:user.email})}}));
   if(app==='project-board'&&path==='/api/quotations'){
    const bodyCopy=internal.clone();const result=await quotationApi(internal,env);if(internal.method==='POST'&&result.ok){const body=await bodyCopy.json(),row=await db.prepare('SELECT data FROM tasks WHERE id=?').bind(body.taskId).first(),q=row&&matchQuote(JSON.parse(row.data).quoteRef,await quoteCatalogue(env)),data=await result.clone().json();if(q&&data.data)await applyLiveQuote(env,q,data.data);await notifyTasks(env);}return result;
   }
   if(app==='project-board'&&path==='/api/status-automation')return statusAutomationApi(internal,env,user);
   if(app==='project-board'&&path==='/api/review')return reviewApi(internal,env,user);
   if(app==='project-board'&&path==='/api/sync-calendar'){
    if(request.method!=='POST')throw new HttpError(405,'POST is required.');
    const result=await syncCalendars(env);return json(result,result.status==='error'?503:200);
   }
   if(app==='project-board'&&path==='/api/sync-status'){
    if(request.method!=='GET')throw new HttpError(405,'Read-only status.');
    return json({calendar:await db.prepare("SELECT status,attempted_at,success_at,error_code FROM sync_status WHERE id='calendar'").first(),line:env.DB_LINE_ARCHIVE?'live_archive':'not_configured'});
   }
   const route=app==='inventory'?(path==='/api/stock'?stock:null):routes[path];
   if(!route)throw new HttpError(404,'Not found.');
   if(!route[request.method])throw new HttpError(405,'Method not allowed.');
   if(app==='project-board'&&path==='/api/projects'&&request.method==='GET')return projectProvenanceResponse(await route.GET(internal),env);
   if(app==='project-board'&&path==='/api/tasks'&&request.method==='GET')return paymentResponse(await route.GET(internal),env);
   if(app==='project-board'&&path==='/mcp'&&request.method==='POST'){
    let message;try{message=await internal.clone().json()}catch{}
    const response=await route.POST(internal);
    if(message?.method==='tools/call'&&message.params?.name==='list_tasks')return paymentResponse(response,env,true);
    if(message?.method==='tools/list'&&response.ok){const data=await response.json();for(const tool of data.result?.tools||[])if(tool.name==='list_tasks')tool.description+=' Accepted tasks include read-only payment status from the shared accounting feed, matched by exact quoteRef. Unknown is not unpaid. Check payment.asOf and reason; never infer bank verification from LINE messages or slips. Use the exact quotation reference when recording a task.';return json(data)}
    return response;
   }
   return route[request.method](internal);
  });if(app==='project-board'&&response.ok&&request.method==='POST'&&['/api/tasks','/mcp','/api/review'].includes(path))try{await notifyTasks(env)}catch{}return finish(response);
 }catch(e){return finish(json({error:e instanceof HttpError?e.message:'The service could not complete this request.'},e instanceof HttpError?e.status:500));}
}};}
export default createWorker();
