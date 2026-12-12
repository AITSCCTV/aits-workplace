import React,{useEffect,useRef,useState} from 'react';
const defaults=[380,150,210,120,160,135,240],minimums=[200,120,130,100,130,115,140],key='aits-task-list-column-widths';
export default function useTaskListColumns(){
 const [widths,setWidths]=useState<number[]>(()=>{try{const saved=JSON.parse(localStorage.getItem(key)||'null');if(Array.isArray(saved)&&saved.length===7&&saved.every(Number.isFinite))return saved.map((n,i)=>Math.max(minimums[i],Math.min(900,n)))}catch{}return defaults});
 const drag=useRef<{index:number,x:number,width:number}|null>(null);
 useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(widths))}catch{}},[widths]);
 const update=(i:number,n:number)=>setWidths(old=>old.map((v,index)=>index===i?Math.max(minimums[i],Math.min(900,n)):v));
 const handle=(i:number,name:string)=><span className="pm-column-resize" role="separator" tabIndex={0} aria-label={name} aria-orientation="vertical" aria-valuemin={minimums[i]} aria-valuemax={900} aria-valuenow={widths[i]} title={name} onPointerDown={e=>{e.preventDefault();drag.current={index:i,x:e.clientX,width:widths[i]};e.currentTarget.setPointerCapture(e.pointerId)}} onPointerMove={e=>{if(drag.current?.index===i)update(i,drag.current.width+e.clientX-drag.current.x)}} onPointerUp={e=>{drag.current=null;e.currentTarget.releasePointerCapture(e.pointerId)}} onPointerCancel={()=>{drag.current=null}} onLostPointerCapture={()=>{drag.current=null}} onDoubleClick={()=>update(i,defaults[i])} onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();update(i,widths[i]+(e.key==='ArrowRight'?20:-20))}else if(e.key==='Home'){e.preventDefault();update(i,defaults[i])}}}/>;
 return {widths,handle,reset:()=>setWidths(defaults),style:{'--pm-table-width':widths.reduce((a,b)=>a+b,0)+'px'} as React.CSSProperties};
}
