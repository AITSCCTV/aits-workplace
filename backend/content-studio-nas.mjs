// The NAS account and server-side path boundary both restrict access to this folder.
export class StudioNasError extends Error {}
export const STUDIO_NAS_ROOT='/Picture/Content Studio';
const NAS_ORIGIN='https://aitstechnical.synology.me:5003';
const NAS_MAX_IMAGE=6_000_000;
// DSM can return an uncompressed BMP even for a JPEG thumbnail. Convert the
// bounded working copy to PNG; never rewrite or download the large original.
export async function studioNasBmpToPng(bytes){
 const fail=()=>{throw new StudioNasError('The NAS thumbnail format is unsupported.');};
 if(bytes.length<54)fail();
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),offset=v.getUint32(10,true),header=v.getUint32(14,true),width=v.getInt32(18,true),signedHeight=v.getInt32(22,true),height=Math.abs(signedHeight),bits=v.getUint16(28,true),compression=v.getUint32(30,true);
 if(bytes[0]!==66||bytes[1]!==77||header<40||offset<14+header||width<1||height<1||width*height>1_000_000||v.getUint16(26,true)!==1||![24,32].includes(bits)||compression!==0)fail();
 const stride=Math.ceil(width*bits/32)*4;if(offset+stride*height>bytes.length)fail();
 const raw=new Uint8Array((width*3+1)*height);
 for(let y=0;y<height;y++){const source=offset+(signedHeight>0?height-1-y:y)*stride,target=y*(width*3+1)+1;for(let x=0;x<width;x++){const s=source+x*(bits/8),t=target+x*3;raw[t]=bytes[s+2];raw[t+1]=bytes[s+1];raw[t+2]=bytes[s];}}
 const compressed=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
 const chunk=(type,data)=>{const result=new Uint8Array(data.length+12),dv=new DataView(result.buffer);dv.setUint32(0,data.length);result.set(new TextEncoder().encode(type),4);result.set(data,8);let crc=0xffffffff;for(const b of result.subarray(4,-4)){crc^=b;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}dv.setUint32(result.length-4,(crc^0xffffffff)>>>0);return result;};
 const info=new Uint8Array(13),iv=new DataView(info.buffer);iv.setUint32(0,width);iv.setUint32(4,height);info[8]=8;info[9]=2;
 const parts=[new Uint8Array([137,80,78,71,13,10,26,10]),chunk('IHDR',info),chunk('IDAT',compressed),chunk('IEND',new Uint8Array())],png=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const p of parts){png.set(p,at);at+=p.length;}if(png.length>1_000_000)throw new StudioNasError('Source working image exceeds 1 MB.');return png;
}
export function studioNasPath(value){
 if(typeof value!=='string'||value.length>1000||!(value===STUDIO_NAS_ROOT||value.startsWith(STUDIO_NAS_ROOT+'/'))||value.split('/').some(p=>p==='.'||p==='..'||p.startsWith('#')||p.startsWith('@'))||/[\\\x00-\x1f]/.test(value))throw new StudioNasError('Choose a file inside /Picture/Content Studio.');
 return value;
}
async function nasBytes(response,limit){
 if(!response.ok){await response.body?.cancel();throw new StudioNasError('NAS image response failed (HTTP '+response.status+').');}
 if(Number(response.headers.get('content-length'))>limit){await response.body?.cancel();throw new StudioNasError('NAS response exceeded the size limit ('+Number(response.headers.get('content-length'))+' bytes).');}
 const reader=response.body.getReader(),parts=[];let size=0;
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw new StudioNasError('NAS response exceeded the size limit.');}parts.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.length;}return bytes;
}
async function nasCall(params,fetcher){
 let response;try{response=await fetcher(NAS_ORIGIN+'/webapi/entry.cgi',{method:'POST',body:new URLSearchParams(params),redirect:'manual',signal:AbortSignal.timeout(25000)});}catch{throw new StudioNasError('The NAS cannot be reached. Please try again later.');}
 let data;try{data=JSON.parse(new TextDecoder().decode(await nasBytes(response,2_000_000)));}catch{throw new StudioNasError('The NAS returned an invalid response.');}
 if(!data.success)throw new StudioNasError(params.api==='SYNO.API.Auth'?'NAS sign-in failed. Check the reader password and File Station access.':'NAS folder access failed (code '+Number(data.error?.code||0)+').');
 return data.data||{};
}
export async function withStudioNas(env,fn,fetcher=fetch){
 if(!env.CONTENT_STUDIO_NAS_PASSWORD)throw new StudioNasError('The NAS password has not been configured.');
 const login=await nasCall({api:'SYNO.API.Auth',version:'6',method:'login',account:'content-studio-reader',passwd:env.CONTENT_STUDIO_NAS_PASSWORD,session:'FileStation',format:'sid'},fetcher);
 if(typeof login.sid!=='string')throw new StudioNasError('NAS sign-in was not confirmed.');
 const call=p=>nasCall({...p,_sid:login.sid},fetcher);
 try{return await fn(call,login.sid,fetcher);}finally{try{await call({api:'SYNO.API.Auth',version:'6',method:'logout',session:'FileStation'});}catch{}}
}
export async function listStudioNas(env,input={},fetcher=fetch){
 const path=studioNasPath(input.path||STUDIO_NAS_ROOT),offset=input.offset??0;
 if(!Number.isSafeInteger(offset)||offset<0||offset>10000)throw new StudioNasError('Invalid folder page.');
 return withStudioNas(env,async call=>{
  const data=await call({api:'SYNO.FileStation.List',version:'2',method:'list',folder_path:path,offset:String(offset),limit:'100',sort_by:'name',additional:JSON.stringify(['size','time','perm','type'])});
  const files=(data.files||[]).filter(f=>{try{return studioNasPath(f.path)&&!f.additional?.is_symlink&&!f.name.startsWith('.')&&(f.isdir||/\.(jpe?g|png)$/i.test(f.name));}catch{return false;}}).map(f=>({path:f.path,name:f.name,directory:!!f.isdir,size:f.additional?.size||0,modifiedAt:f.additional?.time?.mtime||null,selectable:!f.isdir&&f.additional?.size>0&&f.additional.size<=NAS_MAX_IMAGE}));
  return {connected:true,root:STUDIO_NAS_ROOT,path,files,total:data.total||0,nextOffset:offset+100<(data.total||0)?offset+100:null,maxImages:2,maxImageBytes:NAS_MAX_IMAGE,checkedAt:new Date().toISOString()};
 },fetcher);
}
export async function readStudioNasImage(env,path,fetcher=fetch){
 studioNasPath(path);if(!/\.(jpe?g|png)$/i.test(path))throw new StudioNasError('Select a JPEG or PNG image.');
 return withStudioNas(env,async(call,sid)=>{
  const data=await call({api:'SYNO.FileStation.List',version:'2',method:'getinfo',path:JSON.stringify([path]),additional:JSON.stringify(['size','type'])});
  const file=data.files?.[0];if(!file||file.path!==path||file.isdir||file.additional?.is_symlink||!(file.additional?.size>0&&file.additional.size<=NAS_MAX_IMAGE))throw new StudioNasError('Choose an image up to 6 MB.');
  // Keep working copies small: large phone photos otherwise multiply across n8n node state.
  const thumbnail=file.additional.size>1_000_000;
  const url=new URL(NAS_ORIGIN+'/webapi/entry.cgi');url.search=new URLSearchParams(thumbnail?{api:'SYNO.FileStation.Thumb',version:'2',method:'get',path:JSON.stringify(path),size:'large',_sid:sid}:{api:'SYNO.FileStation.Download',version:'2',method:'download',path:JSON.stringify([path]),mode:'open',_sid:sid}).toString();
  let response;try{response=await fetcher(url,{redirect:'manual',signal:AbortSignal.timeout(45000)});}catch{throw new StudioNasError('Could not download the selected NAS image.');}
  let bytes;try{bytes=await nasBytes(response,1_000_000);}catch(error){if(!thumbnail||!error.message.includes('size limit'))throw error;url.searchParams.set('size','medium');try{response=await fetcher(url,{redirect:'manual',signal:AbortSignal.timeout(45000)});}catch{throw new StudioNasError('Could not download the selected NAS image.');}bytes=await nasBytes(response,4_000_000);}
  if(thumbnail&&bytes[0]===66&&bytes[1]===77)bytes=await studioNasBmpToPng(bytes);
  if(bytes.length>1_000_000)throw new StudioNasError('Source working image exceeds 1 MB.');
  const mime=bytes[0]===255&&bytes[1]===216&&bytes[2]===255?'image/jpeg':bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71?'image/png':null;
  if(!mime){let code;try{code=JSON.parse(new TextDecoder().decode(bytes)).error?.code;}catch{}throw new StudioNasError('The selected file is not a valid JPEG or PNG. NAS format '+Array.from(bytes.slice(0,4),v=>v.toString(16).padStart(2,'0')).join('')+(Number.isFinite(code)?' (code '+code+')':'')+'.');}
  return {bytes,mime,name:path.split('/').pop(),path};
 },fetcher);
}
function nasDataUrl(bytes,mime){let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return 'data:'+mime+';base64,'+btoa(binary);}
export async function studioNasPreview(env,input,fetcher=fetch){const image=await readStudioNasImage(env,input.path,fetcher);return {dataUrl:nasDataUrl(image.bytes,image.mime)};}
export async function snapshotStudioNas(env,paths,id,fetcher=fetch){
 const images=[];
 try{for(const path of paths){const image=await readStudioNasImage(env,path,fetcher),key='content-studio/nas-source/'+id+'/'+images.length;await env.CONTENT_STUDIO_BUCKET.put(key,image.bytes,{httpMetadata:{contentType:image.mime}});images.push({key,mime:image.mime,name:image.name,path:image.path});}return images;}
 catch(e){await Promise.all(images.map(i=>env.CONTENT_STUDIO_BUCKET.delete(i.key)));throw e;}
}
export async function loadStudioNasSources(env,job,fetcher=fetch){
 if(!job.nasImages?.length)return [];
 const images=[];
 for(const item of job.nasImages){
  if(!item.key.startsWith('content-studio/nas-source/'+job.id+'/'))throw new StudioNasError('Invalid source image reference.');
  const object=await env.CONTENT_STUDIO_BUCKET.get(item.key);if(!object)throw new StudioNasError('Source image unavailable.');
  let bytes,mime=object.httpMetadata?.contentType||item.mime;
  if(object.size>1_000_000){const image=await readStudioNasImage(env,item.path,fetcher);bytes=image.bytes;mime=image.mime;await env.CONTENT_STUDIO_BUCKET.put(item.key,bytes,{httpMetadata:{contentType:mime}});}
  else bytes=new Uint8Array(await object.arrayBuffer());
  if(bytes.length>1_000_000)throw new StudioNasError('Source working image exceeds 1 MB.');
  images.push({name:item.name,dataUrl:nasDataUrl(bytes,mime)});
 }
 return images;
}
