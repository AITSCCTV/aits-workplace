import React,{useEffect,useState} from 'react';
import WarrantyPanel from '../sites/project-board/components/warranty-panel';
export default function ServiceWarranties(){
 const [tasks,setTasks]=useState<any[]>([]);
 useEffect(()=>{let active=true;(window as any).AITS_SESSION.ready.then(async()=>{if(!(window as any).AITS_SESSION.can('tasks'))return;const r=await fetch('/api/tasks');if(r.ok){const d=await r.json();if(active)setTasks(d.tasks)}}).catch(()=>{});return()=>{active=false}},[]);
 return <div className="service-warranties"><WarrantyPanel tasks={tasks}/></div>;
}
