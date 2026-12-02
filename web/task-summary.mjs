export function matchesTaskSummary(task,filter,today){
 if(filter==='all')return true;
 if(filter==='completed')return task.status==='done';
 if(filter==='unfinished')return task.status!=='done';
 const due=task.endDate||task.due;
 if(filter==='overdue')return task.status!=='done'&&typeof due==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(due)&&due<today;
 return false;
}
