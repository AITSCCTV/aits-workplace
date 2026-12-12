import {HttpError} from './auth.mjs';
const norm=v=>String(v||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
export function stableTaskId(id){return String(id||'').replace(/[-_](?:20\d{6}|20\d{2}-\d{2}-\d{2})$/,'');}
export function duplicateTask(input,rows){
 const customer=norm(input.customer),title=norm(input.title),stem=stableTaskId(input.id);
 return rows.find(row=>row.id!==input.id&&(
  (input.id&&stem!==input.id&&stem.length>=12&&stableTaskId(row.id)===stem&&customer&&norm(row.customer)===customer)||
  (customer&&title&&norm(row.customer)===customer&&norm(row.title)===title&&norm(row.projectRef)===norm(input.projectRef)&&norm(row.quoteRef)===norm(input.quoteRef))
 ));
}
export async function assertNoDuplicateTask(db,input){
 if(input.id&&await db.prepare('SELECT id FROM tasks WHERE id=?').bind(input.id).first())return;
 const rows=(await db.prepare('SELECT id,data FROM tasks LIMIT 5001').all()).results;
 if(rows.length>5000)throw new HttpError(409,'Check existing work before creating another task.');
 const match=duplicateTask(input,rows.map(r=>({...JSON.parse(r.data),id:r.id})));
 if(match)throw new HttpError(409,`This work already exists (task ${match.id}). Open and update that task using its current revision; do not create a new task for each message or date. Use a distinct title and scope for a genuinely separate job.`);
}
