export const priorityNames=[['urgent','ด่วนที่สุด','Urgent'],['high','สูง','High'],['normal','ปกติ','Normal'],['low','ต่ำ','Low']];
export const sortNames=[['priority','ความสำคัญ · ด่วนก่อน','Priority · urgent first'],['customer','ข้อความลูกค้าล่าสุด','Latest customer message'],['deadline','กำหนดส่งใกล้ที่สุด','Nearest deadline'],['fifo','งานเก่าก่อน (FIFO)','Oldest task (FIFO)'],['newest','งานใหม่ก่อน','Newest task'],['updated','อัปเดตล่าสุด','Recently updated']];
export const bangkokToday=(now=new Date())=>new Date(now.getTime()+7*3600000).toISOString().slice(0,10);
export function normalizePriority(v){return ({urgent:'urgent','ด่วนที่สุด':'urgent','เร่งด่วน':'urgent','ด่วน':'urgent',high:'high','สูง':'high',normal:'normal','ปกติ':'normal',low:'low','ต่ำ':'low'})[String(v||'').trim().toLowerCase()]||'normal'}
export function overdue(task,today=bangkokToday()){const due=task.endDate||task.due;return task.status!=='done'&&/^\d{4}-\d{2}-\d{2}$/.test(due||'')&&Number.isFinite(Date.parse(due))&&new Date(due).toISOString().slice(0,10)===due&&due<today}
export function effectivePriority(task,today=bangkokToday()){return task.status==='done'?null:overdue(task,today)?'urgent':normalizePriority(task.priority??task.recordedPriority)}
const stamp=v=>Number.isFinite(Date.parse(v))?Date.parse(v):null;
export function sortTasks(tasks,mode='priority',today=bangkokToday()){
 const rank={urgent:0,high:1,normal:2,low:3};
 const dateCompare=(a,b,desc=false)=>{const x=stamp(a),y=stamp(b);return x===null?(y===null?0:1):y===null?-1:(desc?y-x:x-y)};
 const fifo=(a,b)=>dateCompare(a.createdAt,b.createdAt)||String(a.id).localeCompare(String(b.id));
 return [...tasks].sort((a,b)=>{
  if(mode==='customer')return dateCompare(a.lastCustomerAt,b.lastCustomerAt,true)||fifo(a,b);
  if(mode==='deadline')return dateCompare(a.endDate||a.due,b.endDate||b.due)||fifo(a,b);
  if(mode==='newest')return dateCompare(a.createdAt,b.createdAt,true)||fifo(a,b);
  if(mode==='updated')return dateCompare(a.updated,b.updated,true)||fifo(a,b);
  if(mode==='fifo')return fifo(a,b);
  return (rank[effectivePriority(a,today)]??4)-(rank[effectivePriority(b,today)]??4)||fifo(a,b);
 });
}
