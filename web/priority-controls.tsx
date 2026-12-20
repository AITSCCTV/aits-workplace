import ChangeBadge from './change-badge';
import React from 'react';
import {sortNames,priorityNames,effectivePriority,overdue} from './task-ranking.mjs';
import './priority-controls.css';
const t=(th:string,en:string)=>(window as any).AITS_I18N.language()==='en'?en:th;
export function SortControl({value,onChange}:{value:string,onChange:(v:string)=>void}){return <label className="task-sort"><span>{t('เรียงตาม','Sort by')}</span><select aria-label={t('เรียงลำดับงาน','Sort tasks')} value={value} onChange={e=>onChange(e.target.value)}>{sortNames.map(([id,th,en])=><option key={id} value={id}>{t(th,en)}</option>)}</select></label>}
export function PriorityBadge({task}:{task:any}){if(task.status==='done')return null;const p=effectivePriority(task),row=priorityNames.find(r=>r[0]===p)!,late=overdue(task),reason=late?t('เลยกำหนด · ปรับเป็นด่วนที่สุดอัตโนมัติ','Overdue · automatically urgent'):t(task.priorityReasonTh||'',task.priorityReasonEn||''),source=late?t('เลยกำหนด','Overdue'):task.prioritySource==='ai'?'AI':task.priorityPending?t('รอ AI','AI pending'):'';return <span className={'task-priority priority-'+p+(late?' priority-overdue':'')} title={reason}>{t(row[1],row[2])}{task.prioritySource==='ai'&&!late?<ChangeBadge change={{kind:'ai',action:'updated',source:reason}}/>:source&&<small>{source}</small>}</span>}
export function RankingHelp(){return <p className="ranking-help">{t('ด่วนที่สุด → ต่ำ · ความสำคัญเท่ากัน งานเก่าก่อน · งานเลยกำหนดปรับเป็นด่วนที่สุด','Urgent → Low · Same priority: oldest first · Overdue work becomes Urgent')}</p>}
