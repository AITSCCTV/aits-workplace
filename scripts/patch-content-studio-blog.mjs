import fs from 'node:fs';
const [input,output]=process.argv.slice(2);let code=fs.readFileSync(input,'utf8');
const once=(a,b)=>{if(code.split(a).length!==2)throw Error('Blog patch anchor changed: '+a.slice(0,80));code=code.replace(a,b);};
once('    if (path === "/ideas" && request2.method === "POST") {',`    if (path === "/blog" && request2.method === "GET") return json6(await readBlogSettings(env2));
    if (path === "/blog" && request2.method === "PUT") {
      const result = await saveBlogSettings(env2, await readStudioJson(request2, 2000), user.email || user.id);
      return json6(result.body, result.status);
    }
    if (path === "/blog/check" && request2.method === "POST") {
      try { return json6(await blogRequest(env2, "/status")); }
      catch(e) { return json6({error:e.message},503); }
    }
    if (path === "/ideas" && request2.method === "POST") {`);
once('  async scheduled(event, env2, ctx) {','  async scheduled(event, env2, ctx) {\n    ctx.waitUntil(runBlogQueue(env2).catch(e => console.error("blog_queue_failed", e.message)));');
const helper=fs.readFileSync(new URL('../backend/content-studio-blog.mjs',import.meta.url),'utf8').replace(/^export /gm,'');
fs.writeFileSync(output,helper+'\n'+code);
