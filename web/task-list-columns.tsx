import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
const defaults=[38,0,19,0,14,12,17],flexible=[0,2,4,5,6],key='aits-task-list-column-shares';
export default function useTaskListColumns(){
 const [shares,setShares]=useState<number[]>(()=>{try{const saved=JSON.parse(localStorage.getItem(key)||'null');if(Array.isArray(saved)&&saved.length===7&&saved.every(Number.isFinite)&&flexible.every(i=>saved[i]>=8)&&Math.abs(saved.reduce((a,b)=>a+b,0)-100)<.01&&saved[1]===0&&saved[3]===0)return saved}catch{}return defaults});
 const [container,setContainer]=useState<HTMLDivElement|null>(null),[size,setSize]=useState(1000),drag=useRef<{index:number,x:number,shares:number[]}|null>(null);
 useLayoutEffect(()=>{if(!container)return;const measure=()=>setSize(container.clientWidth);measure();const observer=new ResizeObserver(measure);observer.observe(container);return()=>observer.disconnect()},[container]);
 useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(shares))}catch{}},[shares]);
 const space=Math.max(1,size-185),widths=shares.map((n,i)=>i===1?100:i===3?85:space*n/100);
 const update=(i:number,delta:number,base=shares)=>{const pos=flexible.indexOf(i),neighbor=flexible[pos===flexible.length-1?pos-1:pos+1],change=Math.max(8-base[i],Math.min(base[neighbor]-8,delta));setShares(base.map((v,j)=>j===i?v+change:j===neighbor?v-change:v))};
 const handle=(i:number,name:string)=>!flexible.includes(i)?null:<span className="pm-column-resize" role="separator" tabIndex={0} aria-label={name} aria-orientation="vertical" aria-valuemin={8} aria-valuemax={68} aria-valuenow={Math.round(shares[i])} title={name} onPointerDown={e=>{e.preventDefault();drag.current={index:i,x:e.clientX,shares:[...shares]};e.currentTarget.setPointerCapture(e.pointerId)}} onPointerMove={e=>{if(drag.current?.index===i)update(i,(e.clientX-drag.current.x)/space*100,drag.current.shares)}} onPointerUp={e=>{drag.current=null;e.currentTarget.releasePointerCapture(e.pointerId)}} onPointerCancel={()=>{drag.current=null}} onLostPointerCapture={()=>{drag.current=null}} onDoubleClick={()=>update(i,defaults[i]-shares[i])} onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();update(i,e.key==='ArrowRight'?2:-2)}else if(e.key==='Home'){e.preventDefault();update(i,defaults[i]-shares[i])}}}/>;
 return {widths,handle,containerRef:setContainer,reset:()=>setShares(defaults)};
}
