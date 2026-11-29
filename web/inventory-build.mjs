// Keep the imported interface intact while adapting shared workspace behavior.
export function inventoryBuild(source) {
 const start=source.indexOf('useEffect(()=>{fetch('),end=source.indexOf('\nasync function save',start);
 if(start<0||end<0)throw Error('Inventory load anchor missing');
 source=source.slice(0,start)+`async function loadInventory(){const r=await fetch('/api/stock'),d=await r.json();if(!r.ok||d.error)throw Error(d.error||'โหลดไม่สำเร็จ');setItems(d.items);setMoves(d.moves);setRevision(d.revision);setReady(true)}
useEffect(()=>{loadInventory().catch(e=>setMsg(e.message))},[]);
`+source.slice(end);
 source=source.replace("if(!r.ok)throw Error(d.error||'บันทึกไม่สำเร็จ');", "if(r.status===409){await loadInventory();throw Error('ข้อมูลคลังเปลี่ยนแล้ว โหลดรายการล่าสุดแล้ว กรุณาตรวจสอบก่อนบันทึกอีกครั้ง')}if(!r.ok)throw Error(d.error||'บันทึกไม่สำเร็จ');");
 source=source.replace('<button onClick={download}>',`<button disabled={busy} onClick={async()=>{setBusy(true);try{await loadInventory();setMsg('โหลดข้อมูลล่าสุดแล้ว')}catch(e:any){setMsg(e.message)}finally{setBusy(false)}}}>รีเฟรชคลัง</button><button onClick={download}>`);
 return source.replace('trialOnly:true','scope:"workspace"').replace('aits-inventory-trial.json','aits-inventory.json');
}
