import ChangeBadge from './change-badge';
import React,{useEffect,useState} from 'react';
const t=(th:string,en:string)=>(window as any).AITS_I18N.language()==='en'?en:th;
export default function FlowQuotation({task,onPick,onRefreshed,dirty}:any){
 const [matches,setMatches]=useState<any[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{let active=true;const timer=setTimeout(async()=>{try{const r=await fetch('/api/quotations?q='+encodeURIComponent(task.quoteRef||''));if(!r.ok)throw Error('Unable to match quotation');const d=await r.json();if(active){setMatches(d.quotations||[]);setError('')}}catch(e:any){if(active)setError(e.message)}},350);return()=>{active=false;clearTimeout(timer)}},[task.quoteRef]);
 const selected=matches.find(q=>[q.reference,q.id,'3:'+q.id,q.url].includes(task.quoteRef))||(!dirty?task.quotation:null);
 async function refresh(){setBusy(true);setError('');try{const r=await fetch('/api/quotations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({taskId:task.id})});const d=await r.json();if(!r.ok||d.status==='unavailable')throw Error(d.error||t('ยังตรวจ FlowAccount ไม่สำเร็จ กรุณาลองใหม่','FlowAccount could not be refreshed. Try again.'));await onRefreshed()}catch(e:any){setError(e.message)}finally{setBusy(false)}}
 return <section className="flow-quotation"><label>{t('เลขใบเสนอราคา FlowAccount','FlowAccount quotation number')}<ChangeBadge change={task.provenance?.quoteRef}/><input value={task.quoteRef||''} onChange={e=>onPick(e.target.value)} list="flow-quotation-options" placeholder="QT…"/></label><datalist id="flow-quotation-options">{matches.map(q=><option value={q.reference} key={q.id}/>)}</datalist>
 {selected&&<p><strong>{selected.reference}</strong>{selected.url&&<> · <a href={selected.url} target="_blank" rel="noopener noreferrer">{t('เปิดใบเสนอราคาใน FlowAccount','Open quotation in FlowAccount')} ↗</a></>}</p>}
 {!dirty&&!selected&&task.quotations?.length>1&&<div><p>{t('งานนี้อ้างอิงหลายใบเสนอราคา เลือกใบที่ตรงกับงานก่อนเปิดการอัปเดตอัตโนมัติ','This task references multiple quotations. Select the relevant quotation before automatic updates can apply.')}</p>{task.quotations.map((q:any)=><p key={q.id}>{q.url?<a href={q.url} target="_blank" rel="noopener noreferrer">{q.reference} ↗</a>:q.reference}</p>)}</div>}
 {task.quoteRef&&!selected&&!error&&<small>{t('ยังไม่พบรายการที่ตรงกัน กรุณาตรวจเลขใบเสนอราคา','No exact match yet. Check the quotation number.')}</small>}
 {selected&&!selected.url&&<small>{t('ยังไม่มีลิงก์เอกสารที่ยืนยันแล้ว เปิด FlowAccount และค้นด้วยเลขด้านบน','No verified document link is available. Search this number in FlowAccount.')}</small>}
 {task.id&&<button type="button" disabled={busy||dirty||!selected} onClick={refresh}>{busy?t('กำลังตรวจ FlowAccount…','Checking FlowAccount…'):t('รีเฟรชจาก FlowAccount','Refresh from FlowAccount')}</button>}
 {dirty&&<small>{t('บันทึกการแก้ไขก่อนรีเฟรชข้อมูลบัญชี','Save your edits before refreshing accounting.')}</small>}{error&&<p role="alert">{error}</p>}
 </section>;
}
