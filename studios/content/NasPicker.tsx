import {useState} from 'react';
import {apiClient} from './client';
const root='/Picture/Content Studio';
type File={path:string;name:string;directory:boolean;size:number;selectable:boolean};
export default function NasPicker({en,disabled,selected,onChange,topic,style}:{en:boolean;disabled:boolean;selected:string[];onChange:(paths:string[])=>void;topic:string;style:string}){
 const [opened,setOpened]=useState(false),[busy,setBusy]=useState(false),[data,setData]=useState<any>(null),[error,setError]=useState(''),[preview,setPreview]=useState(''),[matchNote,setMatchNote]=useState('');
 async function browse(path=root,offset=0){setOpened(true);setBusy(true);setError('');setPreview('');try{setData(await apiClient.post('/api/admin/content-studio/nas/list',{path,offset}));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function show(path:string){setBusy(true);setError('');try{setPreview((await apiClient.post('/api/admin/content-studio/nas/preview',{path})).dataUrl);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function chooseUnused(){setBusy(true);setError('');setMatchNote('');try{const result=await apiClient.post('/api/admin/content-studio/nas/preview',{selectionPreview:true,mode:data.path===root?'NAS_MAIN':'NAS_PROJECT',selection:'SPECIFIC',projectPath:data.path===root?'':data.path,projectBrief:'',topicFocus:topic.slice(0,1000),editorialStyle:style});onChange(result.paths||[]);setMatchNote(result.paths?.length?(en?'AI selected unused photos: ':'AI เลือกภาพที่ยังไม่เคยใช้: ')+result.reason:(en?'No relevant unused photos found. Upload more photos or try a different topic.':'ไม่พบภาพใหม่ที่ตรงหัวข้อ กรุณาเพิ่มภาพหรือลองหัวข้ออื่น'));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <fieldset className="nas-picker" disabled={disabled||busy} style={{border:'1px solid #ddd',borderRadius:12,padding:16,margin:'16px 0'}}>
  <legend>{en?'Use your project photos (optional)':'ใช้ภาพผลงานของคุณ (ไม่บังคับ)'}</legend>
  <button type="button" className="outline" onClick={()=>browse()}>{busy?(en?'Connecting…':'กำลังเชื่อมต่อ…'):(en?'Choose images from NAS':'เลือกรูปภาพจาก NAS')}</button>
  <p><small>{en?'Choose up to 2 JPEG/PNG photos, up to 6 MB each. AI uses them with your idea and the existing brand and contact banner. Review the resulting image before publishing.':'เลือกภาพ JPEG/PNG ได้สูงสุด 2 ภาพ ขนาดไม่เกิน 6 MB ต่อภาพ AI ใช้ภาพร่วมกับไอเดียและแนวทางแบรนด์พร้อมแถบติดต่อ กรุณาตรวจทานภาพก่อนเผยแพร่'}</small></p>
  {selected.length>0&&<ul>{selected.map(path=><li key={path}>{path.slice(root.length+1)} <button type="button" className="outline" onClick={()=>onChange(selected.filter(p=>p!==path))}>{en?'Remove':'นำออก'}</button></li>)}</ul>}
  {opened&&data&&<div>
   <p role="status">{en?'NAS connected':'เชื่อมต่อ NAS แล้ว'} · {data.path}</p>
   <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{data.path!==root&&<button type="button" className="outline" onClick={()=>browse(data.path.slice(0,data.path.lastIndexOf('/')))}>{en?'Up one folder':'ย้อนกลับหนึ่งโฟลเดอร์'}</button>}<button type="button" className="outline" onClick={()=>browse(data.path)}>{en?'Refresh':'รีเฟรช'}</button><button type="button" className="outline" onClick={()=>setOpened(false)}>{en?'Close picker':'ปิดรายการ'}</button></div>
   <button type="button" className="outline" onClick={chooseUnused}>{en?'AI choose unused photos':'ให้ AI เลือกภาพที่ยังไม่เคยใช้'}</button><p><small>{en?'Uses your idea and content style. Photos already used in earlier drafts are excluded, including test drafts.':'ใช้ไอเดียและรูปแบบเนื้อหาของคุณ โดยไม่เลือกภาพที่เคยใช้ในร่างก่อนหน้า รวมถึงร่างทดสอบ'}</small></p>
   {!data.files.length&&<p>{en?'No supported images here yet. Upload project photos into this NAS folder, then refresh.':'ยังไม่มีภาพที่รองรับ กรุณาอัปโหลดภาพผลงานลงในโฟลเดอร์ NAS นี้ แล้วกดรีเฟรช'}</p>}
   <ul style={{listStyle:'none',padding:0}}>{data.files.map((f:File)=><li key={f.path} style={{padding:'8px 0',borderBottom:'1px solid #eee',display:'flex',gap:12,alignItems:'center'}}>{f.directory?<button type="button" className="outline" onClick={()=>browse(f.path)}>📁 {f.name}</button>:<><label style={{flex:1,display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" checked={selected.includes(f.path)} disabled={!f.selectable||(!selected.includes(f.path)&&selected.length>=2)} onChange={e=>onChange(e.target.checked?[...selected,f.path]:selected.filter(p=>p!==f.path))}/>{f.name} · {(f.size/1e6).toFixed(1)} MB</label><button type="button" className="outline" disabled={!f.selectable} onClick={()=>show(f.path)}>{en?'Preview':'ดูภาพ'}</button></>}</li>)}</ul>
   {data.nextOffset!==null&&<button type="button" className="outline" onClick={()=>browse(data.path,data.nextOffset)}>{en?'Next page':'หน้าถัดไป'}</button>}
   {preview&&<img src={preview} alt={en?'Selected NAS photo preview':'ตัวอย่างภาพจาก NAS'} style={{maxWidth:'100%',maxHeight:350,objectFit:'contain'}}/>}
  </div>}
  {matchNote&&<p role="status">{matchNote}</p>}
  {error&&<p role="alert">{error}</p>}
 </fieldset>;
}
