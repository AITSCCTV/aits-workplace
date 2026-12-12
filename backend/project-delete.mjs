import {HttpError} from './auth.mjs';
export async function deleteProject(db,input,user){
 if(!user.admin)throw new HttpError(403,'Only workspace administrators can delete projects.');
 const old=await db.prepare('SELECT data,revision FROM progress_projects WHERE id=?').bind(input.id).first();
 if(!old)throw new HttpError(404,'Project no longer exists.');
 const before=JSON.parse(old.data);
 if(old.revision!==input.revision)throw new HttpError(409,'This project changed. Reload before deleting.');
 if(input.confirmName!==before.name)throw new HttpError(400,'Confirm the saved project name before deleting.');
 const state=await db.prepare('SELECT revision FROM pm_state WHERE id=1').first(),at=new Date().toISOString(),auditId=crypto.randomUUID();
 const audit=JSON.stringify({...before,_deleted:{at,actor:user.email,tasks:'retained as standalone'}});
 const linked="(json_extract(data,'$.projectRef')=? OR id IN (SELECT task_id FROM pm_task_details WHERE project_id=?))";
 const results=await db.batch([
  db.prepare('UPDATE pm_state SET revision=revision+1 WHERE id=1 AND revision=?').bind(state.revision),
  db.prepare('DELETE FROM progress_projects WHERE id=? AND revision=? AND changes()=1').bind(input.id,old.revision),
  db.prepare('INSERT INTO progress_history(id,project_id,revision,data,at) SELECT ?,?,?,?,? WHERE changes()=1').bind(auditId,input.id,old.revision+1,audit,at),
  db.prepare(`INSERT INTO events(id,task_id,data,at) SELECT ?||':'||id,id,json_object('before',json(data),'after',json(json_set(data,'$.projectRef','')),'actor',?,'source','project-deletion','deletedProject',?),? FROM tasks WHERE ${linked} AND EXISTS(SELECT 1 FROM progress_history WHERE id=?)`).bind(auditId,user.email,input.id,at,input.id,input.id,auditId),
  db.prepare("UPDATE tasks SET data=json_set(data,'$.projectRef',''),revision=revision+1,updated=? WHERE id IN (SELECT task_id FROM events WHERE id=?||':'||tasks.id)").bind(at,auditId),
  db.prepare("UPDATE pm_task_details SET project_id='' WHERE project_id=? AND EXISTS(SELECT 1 FROM progress_history WHERE id=?)").bind(input.id,auditId)
 ]);
 if(results[1].meta.changes!==1)throw new HttpError(409,'This project changed. Reload before deleting.');
 return Response.json({deleted:true,id:input.id,retainedTasks:results[4].meta.changes});
}
