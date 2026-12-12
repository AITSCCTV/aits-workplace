import {build} from 'esbuild';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
await build({entryPoints:['backend/worker.mjs'],outfile:'backend/dist/worker.js',bundle:true,format:'esm',platform:'neutral',target:'es2022',external:['node:async_hooks','node:crypto'],conditions:['workerd','browser'],plugins:[{name:'request-context',setup(b){b.onLoad({filter:/[\\/]project-board[\\/]lib[\\/]tasks\.ts$/},async args=>({contents:"import {assertNoDuplicateTask} from '../../../backend/task-identity.mjs';\n"+(await readFile(args.path,'utf8')).replace('export async function saveTask(input:any){','export async function saveTask(input:any){await assertNoDuplicateTask(env.DB,input);'),loader:'ts'}));b.onResolve({filter:/^(cloudflare:workers|next\/headers)$/},()=>({path:path.resolve('backend/context.mjs')}));}}]});
console.log('Built independent API Worker');
