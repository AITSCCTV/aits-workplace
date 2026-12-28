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
 async function save(reuseProject=false,mode=form.mode){setBusy(true);setError('');setMessage('');try{const next=await apiClient.put(root+'/settings',{revision:data.revision,mode,selection:form.selection,projectPath:form.projectPath,projectBrief:form.projectBrief,topicFocus:form.topicFocus||'',reuseProject});setData(next);setForm(next);setMessage(reuseProject?say('Another angle is allowed for the next scheduled run only.','อนุญาตมุมใหม่สำหรับรอบตามตารางถัดไป 1 ครั้ง'):say('Image settings saved.','บันทึกการตั้งค่าภาพแล้ว'));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const notices:any={NO_RELEVANT_IMAGES:['No photo matched the requested topic.','ไม่มีภาพที่ตรงกับหัวข้อ'],NAS_ANALYSIS_UNAVAILABLE:['NAS analysis was unavailable or reached its daily limit.','ไม่สามารถวิเคราะห์ภาพ NAS หรือถึงขีดจำกัดรายวัน'],NO_NEW_IMAGES:['No new NAS images.','ไม่มีภาพ NAS ใหม่'],NO_NEW_PROJECTS:['No unused project with usable images.','ไม่มีโครงการใหม่ที่มีภาพพร้อมใช้'],PROJECT_UNAVAILABLE:['Selected project is missing, empty or already used.','โครงการที่เลือกไม่พบ ไม่มีภาพ หรือใช้แล้ว'],NAS_UNAVAILABLE:['NAS could not be read.','ไม่สามารถอ่าน NAS ได้']};
 const [preview,setPreview]=useState<any>(null);
 async function matchPreview(){setBusy(true);setError('');setPreview(null);try{setPreview(await apiClient.post(root+'/preview',{...form,selectionPreview:true,editorialStyle:'MARKETING'}));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const selected=projects.find(p=>p.path===form?.projectPath),notice=data?.last?.notice;
 return <section className="blog-publishing" aria-label={say('Scheduled NAS images','ภาพ NAS ตามตาราง')}>
  <button type="button" role="switch" aria-checked={!!data?.enabled} disabled={busy||!data||(!data.configured&&!data.enabled)} className={'blog-toggle '+(data?.enabled?'is-on':'')} onClick={()=>save(false,data.enabled?'AI':form.mode==='AI'?'NAS_MAIN':form.mode)}><span className="blog-switch-track" aria-hidden="true"><span/></span>{say('Use NAS images','ใช้ภาพจาก NAS')} · {data?.enabled?say('ON','เปิด'):say('OFF','ปิด')}</button>
  <details className="blog-settings"><summary>{say('Image settings','ตั้งค่าภาพ')}{error||notice?' · !':''}</summary><div className="blog-settings-panel nas-settings-panel">
   {form&&<fieldset disabled={busy} style={{border:0,padding:0,margin:0}}>
    <label>{say('Source mode','แหล่งภาพ')}<select aria-label={say('Source mode','แหล่งภาพ')} value={form.mode} onChange={e=>{setForm({...form,mode:e.target.value});setMessage('');if(e.target.value==='NAS_PROJECT')void folders();}}>
     <option value="AI">{say('AI images only','ภาพ AI เท่านั้น')}</option><option value="NAS_MAIN">{say('NAS — main folder','NAS — โฟลเดอร์หลัก')}</option><option value="NAS_PROJECT">{say('NAS — project folders','NAS — โฟลเดอร์โครงการ')}</option>
    </select></label>
    {form.mode==='NAS_PROJECT'&&<>
     <label>{say('Project selection','การเลือกโครงการ')}<select aria-label={say('Project selection','การเลือกโครงการ')} value={form.selection} onChange={e=>setForm({...form,selection:e.target.value})}><option value="AUTO">{say('Best matching unused project automatically','เลือกโครงการที่ยังไม่ใช้และตรงหัวข้อที่สุด')}</option><option value="SPECIFIC">{say('Specific project','เลือกโครงการเอง')}</option></select></label>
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
    {form.mode!=='AI'&&<label>{say('Topic focus (optional)','หัวข้อที่ต้องการ (ไม่บังคับ)')}<textarea aria-label={say('Topic focus (optional)','หัวข้อที่ต้องการ (ไม่บังคับ)')} maxLength={1000} rows={2} value={form.topicFocus||''} onChange={e=>setForm({...form,topicFocus:e.target.value})}/><small>{say('AI matches photos to this focus. Leave blank for a topic based on the images and weekly style.','AI เลือกภาพให้ตรงหัวข้อนี้ เว้นว่างเพื่อให้ AI เสนอหัวข้อจากภาพและรูปแบบประจำสัปดาห์')}</small></label>}
    <button type="button" onClick={()=>save()}>{say('Save image settings','บันทึกการตั้งค่าภาพ')}</button>
   </fieldset>}
   <p>{say('Monday/Thursday · 08:00 Bangkok. AI chooses one main-folder image or up to two complementary photos from one project. JPEG/PNG up to 6 MB. TEST files/folders excluded.','จันทร์/พฤหัสบดี · 08:00 น. AI เลือกภาพหลัก 1 ภาพ หรือไม่เกิน 2 ภาพจากโครงการเดียว JPEG/PNG ไม่เกิน 6 MB ไม่รวม TEST')}</p>
   <p>{say('Descriptions are cached until a file changes. Each run considers up to 24 photos across 6 projects and analyzes at most 6 new photos. Daily limit: 24 AI calls. It does not scan every photo on every run.','เก็บคำอธิบายภาพไว้จนไฟล์เปลี่ยน แต่ละรอบพิจารณาสูงสุด 24 ภาพจาก 6 โครงการ วิเคราะห์ภาพใหม่ไม่เกิน 6 ภาพ จำกัด AI 24 ครั้งต่อวัน ไม่ได้สแกนทุกภาพทุกรอบ')}</p>
   {form?.mode!=='AI'&&<button type="button" disabled={busy} onClick={matchPreview}>{busy?say('Analyzing…','กำลังวิเคราะห์…'):say('Preview topic match','ทดลองเลือกภาพตามหัวข้อ')}</button>}
   {preview&&<div role="status"><strong>{preview.topic}</strong><p>{preview.reason}</p>{preview.paths.map((path:string)=><p key={path}>{path}</p>)}<small>{say('Analysis only; no draft or post created. Uses marketing style; used projects may appear in this preview.','ทดลองวิเคราะห์รูปแบบการตลาดเท่านั้น ไม่สร้างร่างหรือโพสต์ อาจแสดงโครงการที่เคยใช้แล้ว')} · {preview.analyzed} {say('new analyses','ภาพวิเคราะห์ใหม่')} · {preview.cached} {say('cached','ภาพจากแคช')}</small>{preview.notice&&<p>{notices[preview.notice]?.[en?0:1]}</p>}</div>}
   <p>{say('No usable source or NAS unavailable: show a notice and use AI images. Changes apply to new runs. NAS drafts require review and are excluded from blog auto-publishing.','ไม่มีภาพพร้อมใช้หรือ NAS ไม่พร้อม: แจ้งเตือนและใช้ภาพ AI การเปลี่ยนแปลงมีผลกับรอบใหม่ ร่าง NAS ต้องตรวจทานและไม่เผยแพร่บล็อกอัตโนมัติ')}</p>
   {notice&&<p role="status">{notices[notice]?.[en?0:1]} {say('Latest run used AI images.','รอบล่าสุดใช้ภาพ AI')} · {new Date(data.last.created_at).toLocaleString(en?'en-GB':'th-TH',{timeZone:'Asia/Bangkok'})}</p>}
   {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error} <button type="button" disabled={busy} onClick={load}>{say('Reload saved settings','โหลดค่าที่บันทึกไว้')}</button></p>}
  </div></details>
  {!!notice&&data?.enabled&&<small role="status">{say('Last run used AI images · see Image settings','รอบล่าสุดใช้ภาพ AI · ดูตั้งค่าภาพ')}</small>}
 </section>;
}
