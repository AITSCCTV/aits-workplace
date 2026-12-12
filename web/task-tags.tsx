import {TaskChangeSummary} from './change-badge';
import React from 'react';
import {taskTags} from './task-tags.mjs';
import './task-tags.css';
export default function TaskTags({task}:any){const en=(window as any).AITS_I18N?.language()==='en';return <span className="work-tags" data-no-translate aria-label={en?'Task topics':'หัวข้องาน'}><TaskChangeSummary task={task}/>{taskTags(task).map((tag,index)=><span className="work-tag" key={index}>{en?tag.en:tag.th}</span>)}</span>}

export function TaskTagFooter({task}:any){const en=(window as any).AITS_I18N?.language()==='en';return <span className="task-preview-footer" data-no-translate><span className="task-preview-label">{en?'Tags':'ป้ายกำกับ'}</span><TaskTags task={task}/></span>}
