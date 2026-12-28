import {useEffect,useState} from 'react';
import {apiClient} from './client';
import './blog.css';
const root='/api/admin/content-studio/nas';
export default function NasSchedule({language}:{language:string}){
 const en=language==='en',say=(a:string,b:string)=>en?a:b;
 const [data,setData]=useState<any>(null),[form,setForm]=useState<any>(null),[projects,setProjects]=useState<any[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 async function load(){try{const next=await apiClient.get(root+'/settings');setData(next);setForm(next);setError('');if(next.mode==='NAS_PROJECT')void folders();}catch(e){setError((e as Error).message);}}
 useEffect(()=>{void load();},[]);
 async function folders(){setBusy(true);setError('');try{setProjects((await apiClient.get(root+'/projects')).projects);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function save(reuseProject=false,mode=form.mode){setBusy(true);setError('');setMessage('');try{const next=await apiClient.put(root+'/settings',{revision:data.revision,mode,selection:form.selection,projectPath:form.projectPath,projectBrief:form.projectBrief,reuseProject});setData(next);setForm(next);setMessage(reuseProject?say('Another angle is allowed for the next scheduled run only.','อนุญาตมุมใหม่สำหรับรอบตามตารางถัดไป 1 ครั้ง'):say('Image settings saved.','บันทึกการตั้งค่าภาพแล้ว'));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const notices:any={NO_NEW_IMAGES:['No new NAS images.','ไม่มีภาพ NAS ใหม่'],NO_NEW_PROJECTS:['No unused project with usable images.','ไม่มีโครงการใหม่ที่มีภาพพร้อมใช้'],PROJECT_UNAVAILABLE:['Selected project is missing, empty or already used.','โครงการที่เลือกไม่พบ ไม่มีภาพ หรือใช้แล้ว'],NAS_UNAVAILABLE:['NAS could not be read.','ไม่สามารถอ่าน NAS ได้']};
 const selected=projects.find(p=>p.path===form?.projectPath),notice=data?.last?.notice;
 return <section className="blog-publishing" aria-label={say('Scheduled NAS images','ภาพ NAS ตามตาราง')}>
  <button type="button" role="switch" aria-checked={!!data?.enabled} disabled={busy||!data||(!data.configured&&!data.enabled)} className={'blog-toggle '+(data?.enabled?'is-on':'')} onClick={()=>save(false,data.enabled?'AI':form.mode==='AI'?'NAS_MAIN':form.mode)}><span className="blog-switch-track" aria-hidden="true"><span/></span>{say('Use NAS images','ใช้ภาพจาก NAS')} · {data?.enabled?say('ON','เปิด'):say('OFF','ปิด')}</button>
  <details className="blog-settings"><summary>{say('Image settings','ตั้งค่าภาพ')}{error||notice?' · !':''}</summary><div className="blog-settings-panel nas-settings-panel">
   {form&&<fieldset disabled={busy} style={{border:0,padding:0,margin:0}}>
    <label>{say('Source mode','แหล่งภาพ')}<select aria-label={say('Source mode','แหล่งภาพ')} value={form.mode} onChange={e=>{setForm({...form,mode:e.target.value});setMessage('');if(e.target.value==='NAS_PROJECT')void folders();}}>
     <option value="AI">{say('AI images only','ภาพ AI เท่านั้น')}</option><option value="NAS_MAIN">{say('NAS — main folder','NAS — โฟลเดอร์หลัก')}</option><option value="NAS_PROJECT">{say('NAS — project folders','NAS — โฟลเดอร์โครงการ')}</option>
    </select></label>
    {form.mode==='NAS_PROJECT'&&<>
     <label>{say('Project selection','การเลือกโครงการ')}<select aria-label={say('Project selection','การเลือกโครงการ')} value={form.selection} onChange={e=>setForm({...form,selection:e.target.value})}><option value="AUTO">{say('Next unused project automatically','เลือกโครงการที่ยังไม่ใช้โดยอัตโนมัติ')}</option><option value="SPECIFIC">{say('Specific project','เลือกโครงการเอง')}</option></select></label>
     <button type="button" onClick={folders}>{say('Refresh project folders','โหลดโฟลเดอร์โครงการ')}</button>
     {form.selection==='SPECIFIC'&&<>
      <label>{say('Project folder','โฟลเดอร์โครงการ')}<select aria-label={say('Project folder','โฟลเดอร์โครงการ')} value={form.projectPath} onChange={e=>setForm({...form,projectPath:e.target.value,projectBrief:projects.find(p=>p.path===e.target.value)?.brief||''})}>
       <option value="">{say('Choose a project','เลือกโครงการ')}</option>{form.projectPath&&!selected&&<option value={form.projectPath}>{form.projectPath} · {say('refresh to check','โหลดเพื่อตรวจสอบ')}</option>}{projects.map(p=><option key={p.path} value={p.path}>{p.name} · {p.used?say('Used / selected','ใช้แล้ว / เลือกแล้ว'):say('New','ใหม่')}</option>)}
      </select></label>
      <label>{say('Project brief (optional)','รายละเอียดโครงการ (ไม่บังคับ)')}<textarea aria-label={say('Project brief (optional)','รายละเอียดโครงการ (ไม่บังคับ)')} maxLength={2000} rows={4} value={form.projectBrief} onChange={e=>setForm({...form,projectBrief:e.target.value})}/></label>
      <small>{say('Confirmed details and desired angle. Saved per folder and also used during automatic selection. Do not include private customer details.','ข้อมูลที่ยืนยันแล้วและมุมที่ต้องการ บันทึกตามโฟลเดอร์และใช้เมื่อเลือกอัตโนมัติด้วย ไม่ใส่ข้อมูลส่วนตัวลูกค้า')}</small>
      {selected?.used&&<button type="button" disabled={!form.projectPath} onClick={()=>save(true)}>{say('Use again for another angle','ใช้โครงการนี้อีกครั้งในมุมใหม่')}</button>}
     </>}
     {!projects.length&&<p>{say('No project folders loaded. Create a subfolder inside /Picture/Content Studio, upload JPEG/PNG images, then refresh.','ยังไม่มีโฟลเดอร์โครงการ สร้างโฟลเดอร์ย่อยใน /Picture/Content Studio อัปโหลดภาพ JPEG/PNG แล้วโหลดใหม่')}</p>}
    </>}
    <button type="button" onClick={()=>save()}>{say('Save image settings','บันทึกการตั้งค่าภาพ')}</button>
   </fieldset>}
   <p>{say('Monday/Thursday · 08:00 Bangkok. Main folder: one unused image. Project folders: up to two images from one immediate subfolder, oldest first. JPEG/PNG, up to 6 MB each. TEST files/folders are excluded.','จันทร์/พฤหัสบดี · 08:00 น. โฟลเดอร์หลักใช้ภาพใหม่ 1 ภาพ โครงการใช้สูงสุด 2 ภาพจากโฟลเดอร์ย่อยเดียว เริ่มจากเก่าก่อน JPEG/PNG ไม่เกิน 6 MB ต่อภาพ ไม่รวมไฟล์/โฟลเดอร์ TEST')}</p>
   <p>{say('Photos are selected first by folder and modification time. AI then reads those photos and the project brief to research and write a matching topic. It does not search the whole NAS for a picture after writing a caption.','ระบบเลือกภาพตามโฟลเดอร์และเวลาแก้ไขก่อน จากนั้น AI อ่านภาพและรายละเอียดโครงการเพื่อค้นคว้าและเขียนหัวข้อให้สัมพันธ์กัน ไม่ได้เขียนข้อความก่อนแล้วค้นหาภาพจาก NAS ทั้งหมด')}</p>
   <p>{say('No usable source or NAS unavailable: show a notice and use AI images. Changes apply to new runs. NAS drafts require review and are excluded from blog auto-publishing.','ไม่มีภาพพร้อมใช้หรือ NAS ไม่พร้อม: แจ้งเตือนและใช้ภาพ AI การเปลี่ยนแปลงมีผลกับรอบใหม่ ร่าง NAS ต้องตรวจทานและไม่เผยแพร่บล็อกอัตโนมัติ')}</p>
   {notice&&<p role="status">{notices[notice]?.[en?0:1]} {say('Latest run used AI images.','รอบล่าสุดใช้ภาพ AI')} · {new Date(data.last.created_at).toLocaleString(en?'en-GB':'th-TH',{timeZone:'Asia/Bangkok'})}</p>}
   {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error} <button type="button" disabled={busy} onClick={load}>{say('Reload saved settings','โหลดค่าที่บันทึกไว้')}</button></p>}
  </div></details>
  {!!notice&&data?.enabled&&<small role="status">{say('Last run used AI images · see Image settings','รอบล่าสุดใช้ภาพ AI · ดูตั้งค่าภาพ')}</small>}
 </section>;
}
