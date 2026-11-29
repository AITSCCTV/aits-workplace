import {useEffect,useState} from 'react';
import {apiClient} from './client';
import './blog.css';
const root='/api/admin/content-studio/blog';
export default function BlogPublishing({language}:{language:string}){
 const en=language==='en',say=(a:string,b:string)=>en?a:b;
 const [data,setData]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[connection,setConnection]=useState('');
 async function load(){try{setData(await apiClient.get(root));setError('');}catch(e){setError((e as Error).message);}}
 useEffect(()=>{void load();const timer=setInterval(load,60000);return()=>clearInterval(timer);},[]);
 async function toggle(){setBusy(true);setError('');try{setData(await apiClient.put(root,{enabled:!data.enabled,revision:data.revision}));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function check(){setBusy(true);setConnection('');setError('');try{await apiClient.post(root+'/check',{});setConnection(say('Connected · Thai and English ready','เชื่อมต่อแล้ว · พร้อมภาษาไทยและอังกฤษ'));await load();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const labels:any={QUEUED:['Queued','รอเผยแพร่'],PROCESSING:['Preparing article','กำลังเตรียมบทความ'],RETRY:['Retry scheduled','รอลองใหม่'],FAILED:['Needs attention','ต้องตรวจสอบ'],PUBLISHED:['Published to blog','เผยแพร่บนบล็อกแล้ว']};
 return <section className="blog-publishing" aria-label={say('Website blog publishing','การเผยแพร่บล็อกเว็บไซต์')}>
  <button type="button" role="switch" aria-checked={!!data?.enabled} disabled={busy||!data||(!data.configured&&!data.enabled)} className={'blog-toggle '+(data?.enabled?'is-on':'')} onClick={toggle}><span className="blog-switch-track" aria-hidden="true"><span/></span>{say('Blog auto-publish','เผยแพร่บล็อกอัตโนมัติ')} · {data?.enabled?say('ON','เปิด'):say('OFF','ปิด')}</button>
  <details className="blog-settings"><summary>{say('Blog settings','ตั้งค่าบล็อก')}{error?' · !':''}</summary><div className="blog-settings-panel">
  <strong>{say('Website blog · Thai + English','บล็อกเว็บไซต์ · ไทย + อังกฤษ')}</strong> · <a href="https://aitscctv.com/en/articles/" target="_blank" rel="noreferrer">aitscctv.com ↗</a>
  <p>{say('When on, new generated drafts become Thai and English blog articles with the branded image and contact banner. Existing drafts are not published. Facebook and Instagram still require team review.','เมื่อเปิด ร่างที่สร้างใหม่จะเผยแพร่เป็นบทความบล็อกภาษาไทยและอังกฤษ พร้อมภาพแบรนด์และแบนเนอร์ติดต่อ ร่างเดิมจะไม่เผยแพร่ Facebook และ Instagram ยังต้องให้ทีมตรวจทานก่อน')}</p>
  <p>{say('Turning off pauses queued work. An article already being sent may still finish.','การปิดจะพักคิวที่รออยู่ บทความที่เริ่มส่งแล้วอาจเผยแพร่จนเสร็จ')}</p>
  <div className="blog-actions"><span>{connection||(data?.configured?say('Connection configured · check to verify','ตั้งค่าการเชื่อมต่อแล้ว · กดตรวจสอบ'):say('WordPress connection needed','ต้องเชื่อมต่อ WordPress'))}</span><button type="button" disabled={busy} onClick={check}>{say('Check connection','ตรวจสอบการเชื่อมต่อ')}</button></div>
  {error&&<p role="alert">{error}</p>}
  {!!data?.jobs?.length&&<details><summary>{say('Recent blog activity','ประวัติบล็อกล่าสุด')} ({data.jobs.length})</summary><ul>{data.jobs.map((j:any)=><li key={j.draft_id}><strong>{labels[j.state]?.[en?0:1]||j.state}</strong> · {j.draft_id} · {new Date(j.updated_at).toLocaleString(en?'en-GB':'th-TH',{timeZone:'Asia/Bangkok'})}{j.error&&<p>{j.error}</p>}{j.state==='PUBLISHED'&&<span> · <a href={j.result.urls.th} target="_blank" rel="noreferrer">TH ↗</a> · <a href={j.result.urls.en} target="_blank" rel="noreferrer">EN ↗</a></span>}</li>)}</ul></details>}
  </div></details>
 </section>;
}
