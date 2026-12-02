import React from 'react';
import {matchesTaskSummary} from './task-summary.mjs';
export default function TaskSummary({tasks,filter,onChange,ready=true}:{tasks:any[],filter:string,onChange:(filter:string)=>void,ready?:boolean}){
 const t=(th:string,en:string)=>(window as any).AITS_I18N.language()==='en'?en:th,today=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
 const cards=[['all','งานในบอร์ด','Board jobs'],['unfinished','ยังต้องติดตาม / รอยืนยัน','Follow-up still needed / Awaiting confirmation'],['overdue','เลยกำหนดที่บันทึก','Past the recorded deadline'],['completed','ยืนยันว่าเสร็จ','Confirmed complete']];
 return <div className="task-summary" role="group" aria-label={t('กรองงานจากภาพรวม','Filter tasks by summary')}>{cards.map(([id,th,en])=><button key={id} type="button" disabled={!ready} aria-pressed={filter===id} onClick={()=>onChange(id)}><strong>{ready?tasks.filter(task=>matchesTaskSummary(task,id,today)).length:'—'}</strong><span>{t(th,en)}</span></button>)}</div>;
}
