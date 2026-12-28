import {useEffect,useState} from 'react';
import {apiClient} from './client';
import './blog.css';
export default function NasSchedule({language}:{language:string}){
 const en=language==='en',say=(a:string,b:string)=>en?a:b;
 const [data,setData]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function load(){try{setData(await apiClient.get('/api/admin/content-studio/nas/settings'));setError('');}catch(e){setError((e as Error).message);}}
 useEffect(()=>{void load();const timer=setInterval(load,60000);return()=>clearInterval(timer);},[]);
 async function toggle(){setBusy(true);setError('');try{setData(await apiClient.put('/api/admin/content-studio/nas/settings',{enabled:!data.enabled,revision:data.revision}));}catch(e){setError((e as Error).message);await load();}finally{setBusy(false);}}
 const notice=data?.last?.notice;
 return <section className="blog-publishing" aria-label={say('Scheduled NAS images','ภาพ NAS ตามตาราง')}>
  <button type="button" role="switch" aria-checked={!!data?.enabled} disabled={busy||!data||(!data.configured&&!data.enabled)} className={'blog-toggle '+(data?.enabled?'is-on':'')} onClick={toggle}><span className="blog-switch-track" aria-hidden="true"><span/></span>{say('Use NAS images','ใช้ภาพจาก NAS')} · {data?.enabled?say('ON','เปิด'):say('OFF','ปิด')}</button>
  <details className="blog-settings"><summary>{say('Image settings','ตั้งค่าภาพ')}{error||notice?' · !':''}</summary><div className="blog-settings-panel">
   <p>{say('Monday and Thursday at 08:00 Bangkok. When on, choose one unused JPEG/PNG (up to 3 MB) from /Picture/Content Studio, oldest first. Subfolders and TEST files are excluded.','วันจันทร์และพฤหัสบดี เวลา 08:00 น. เมื่อเปิด จะเลือกภาพ JPEG/PNG ที่ยังไม่ใช้ 1 ภาพ (ไม่เกิน 3 MB) จาก /Picture/Content Studio เริ่มจากภาพเก่าก่อน ไม่รวมโฟลเดอร์ย่อยและไฟล์ TEST')}</p>
   <p>{say('If no new image is available or NAS cannot be reached, show a notice and generate the usual AI image. Turning off applies to future runs; work already started keeps its selected image. NAS drafts require review and are excluded from blog auto-publishing.','หากไม่มีภาพใหม่หรือเชื่อมต่อ NAS ไม่ได้ จะแสดงแจ้งเตือนและสร้างภาพด้วย AI ตามปกติ การปิดมีผลกับรอบถัดไป งานที่เริ่มแล้วจะใช้ภาพที่เลือกไว้ ร่างจาก NAS ต้องตรวจทานและไม่เผยแพร่บล็อกอัตโนมัติ')}</p>
   {notice&&<p role="status">{notice==='NO_NEW_IMAGES'?say('Latest run: no new NAS images; used AI image generation.','รอบล่าสุด: ไม่มีภาพ NAS ใหม่ จึงใช้การสร้างภาพด้วย AI'):say('Latest run: NAS unavailable; used AI image generation.','รอบล่าสุด: NAS ไม่พร้อมใช้งาน จึงใช้การสร้างภาพด้วย AI')} · {new Date(data.last.created_at).toLocaleString(en?'en-GB':'th-TH',{timeZone:'Asia/Bangkok'})}</p>}
   {error&&<p role="alert">{error}</p>}
  </div></details>
  {!!notice&&data?.enabled&&<small role="status">{say('Last run used AI images · see Image settings','รอบล่าสุดใช้ภาพ AI · ดูตั้งค่าภาพ')}</small>}
 </section>;
}
