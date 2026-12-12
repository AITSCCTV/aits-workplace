export function taskTagsBuild(contents,kind){
 const source="import TaskTags from '../../../../web/task-tags';\n"+contents;
 if(kind==='calendar')return source.replace('<span className="eventtitle">{e.title}</span>','<span className="eventtitle">{e.title}<TaskTags task={e.task||e}/></span>').replace('<b>{e.title}</b>','<b>{e.title}<TaskTags task={e.task||e}/></b>').replace('<b>{i+1}. {e.title}</b>','<b>{i+1}. {e.title}<TaskTags task={e.task||e}/></b>');
 if(kind==='service')return source.replace('<h3>{r.customer} · {r.system}</h3>','<h3>{r.customer} · {r.system}</h3><TaskTags task={r}/>');
 throw Error('Unknown tag preview adapter');
}
