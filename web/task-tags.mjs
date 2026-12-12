// Equipment labels derive only from recorded work descriptions, never customer names.
const rules=[
 ['Smart Home','สมาร์ทโฮม',/\b(?:smart[ -]?home|tuya|zigbee)\b|สมาร์ทโฮม|บ้านอัจฉริยะ/i],
 ['CCTV','CCTV',/\bcctv\b|กล้องวงจรปิด|กล้องไอพี|\b(?:ip|security|surveillance)\s*cameras?\b/i],
 ['AP','AP',/\baps?\b|\baccess[ -]?points?\b|แอคเซสพอย[ทต]์?|แอ็กเซสพอย[ทต]์?/i],
 ['Router','Router',/\brouters?\b|เราเตอร์|เร้าเตอร์|เราท์เตอร์/i],
 ['Switch','Switch',/\b(?:network\s+|poe\s+)?switch(?:es)?\b|สวิตช์|สวิทช์/i],
 ['Wi-Fi','Wi-Fi',/\bwi[ -]?fi\b|ไวไฟ|ไวฟาย/i],
 ['NVR / DVR','NVR / DVR',/\b(?:nvr|dvr)\b|เครื่องบันทึกภาพ/i],
 ['Network','ระบบเครือข่าย',/\b(?:network|lan|ethernet|vpn)\b|ระบบเครือข่าย|สายแลน/i],
 ['Fiber','ไฟเบอร์',/\bfib(?:er|re)(?:[ -]optic)?\b|ไฟเบอร์|ใยแก้ว/i],
 ['Access Control','ระบบควบคุมประตู',/\baccess[ -]control\b|คีย์การ์ด|ควบคุมประตู|สแกนใบหน้า|สแกนลายนิ้วมือ/i],
 ['Intercom','อินเตอร์คอม',/\bintercom\b|อินเตอร์คอม|อินเตอร์โฟน/i],
 ['Alarm','สัญญาณกันขโมย',/\b(?:burglar\s+)?alarm\b|สัญญาณกันขโมย|สัญญาณเตือน/i],
 ['UPS','UPS',/\bups\b|เครื่องสำรองไฟ/i],
 ['Server','Server',/\bservers?\b|เซิร์ฟเวอร์/i],
 ['Installation','งานติดตั้ง',/\binstall(?:ation|ations|ing)?\b|ติดตั้ง/i],
 ['Site Survey','สำรวจหน้างาน',/\bsite[ -]survey\b|สำรวจหน้างาน|สำรวจพื้นที่/i],
 ['Repair','งานซ่อม',/\brepairs?\b|ซ่อม/i],
 ['Cabling','งานเดินสาย',/\bcabling\b|เดินสาย|ร้อยสาย|สายสัญญาณ/i]
];
export const tagOptions=[...rules.map(([en,th])=>({id:en,en,th})),{id:'General work',en:'General work',th:'งานทั่วไป'}];
export function taskTags(task={}){
 if(Array.isArray(task.manualTags))return task.manualTags.map(name=>tagOptions.find(t=>t.id===name)||{id:name,en:name,th:name});
 const text=[task.title,task.name,task.category,task.description,task.next,task.notes,task.system,task.symptom,task.topics,task.blocker,task.evidence,task.orderEvidence].filter(v=>typeof v==='string').join(' ');
 const found=rules.filter(([, ,pattern])=>pattern.test(text)).map(([en,th])=>({id:en,en,th}));
 return found.length?found:[{id:'General work',en:'General work',th:'งานทั่วไป'}];
}
export const tagSearch=task=>taskTags(task).map(t=>t.en+' '+t.th).join(' ');
