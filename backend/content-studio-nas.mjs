// The NAS account and server-side path boundary both restrict access to this folder.
export const STUDIO_NAS_ROOT='/Picture/Content Studio';
const NAS_ORIGIN='https://aitstechnical.synology.me:5003';
const NAS_MAX_IMAGE=6_000_000;
export function studioNasPath(value){
 if(typeof value!=='string'||value.length>1000||!(value===STUDIO_NAS_ROOT||value.startsWith(STUDIO_NAS_ROOT+'/'))||value.split('/').some(p=>p==='.'||p==='..'||p.startsWith('#')||p.startsWith('@'))||/[\\\x00-\x1f]/.test(value))throw Error('Choose a file inside /Picture/Content Studio.');
 return value;
}
async function nasBytes(response,limit){
 if(!response.ok||Number(response.headers.get('content-length'))>limit){await response.body?.cancel();throw Error('NAS response failed or exceeded the size limit.');}
 const reader=response.body.getReader(),parts=[];let size=0;
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw Error('NAS response exceeded the size limit.');}parts.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.length;}return bytes;
}
async function nasCall(params,fetcher){
 let response;try{response=await fetcher(NAS_ORIGIN+'/webapi/entry.cgi',{method:'POST',body:new URLSearchParams(params),redirect:'manual',signal:AbortSignal.timeout(25000)});}catch{throw Error('The NAS cannot be reached. Please try again later.');}
 let data;try{data=JSON.parse(new TextDecoder().decode(await nasBytes(response,2_000_000)));}catch{throw Error('The NAS returned an invalid response.');}
 if(!data.success)throw Error(params.api==='SYNO.API.Auth'?'NAS sign-in failed. Check the reader password and File Station access.':'NAS folder access failed (code '+Number(data.error?.code||0)+').');
 return data.data||{};
}
export async function withStudioNas(env,fn,fetcher=fetch){
 if(!env.CONTENT_STUDIO_NAS_PASSWORD)throw Error('The NAS password has not been configured.');
 const login=await nasCall({api:'SYNO.API.Auth',version:'6',method:'login',account:'content-studio-reader',passwd:env.CONTENT_STUDIO_NAS_PASSWORD,session:'FileStation',format:'sid'},fetcher);
 if(typeof login.sid!=='string')throw Error('NAS sign-in was not confirmed.');
 const call=p=>nasCall({...p,_sid:login.sid},fetcher);
 try{return await fn(call,login.sid,fetcher);}finally{try{await call({api:'SYNO.API.Auth',version:'6',method:'logout',session:'FileStation'});}catch{}}
}
export async function listStudioNas(env,input={},fetcher=fetch){
 const path=studioNasPath(input.path||STUDIO_NAS_ROOT),offset=input.offset??0;
 if(!Number.isSafeInteger(offset)||offset<0||offset>10000)throw Error('Invalid folder page.');
 return withStudioNas(env,async call=>{
  const data=await call({api:'SYNO.FileStation.List',version:'2',method:'list',folder_path:path,offset:String(offset),limit:'100',sort_by:'name',additional:JSON.stringify(['size','time','perm','type'])});
  const files=(data.files||[]).filter(f=>{try{return studioNasPath(f.path)&&!f.additional?.is_symlink&&!f.name.startsWith('.')&&(f.isdir||/\.(jpe?g|png)$/i.test(f.name));}catch{return false;}}).map(f=>({path:f.path,name:f.name,directory:!!f.isdir,size:f.additional?.size||0,modifiedAt:f.additional?.time?.mtime||null,selectable:!f.isdir&&f.additional?.size>0&&f.additional.size<=NAS_MAX_IMAGE}));
  return {connected:true,root:STUDIO_NAS_ROOT,path,files,total:data.total||0,nextOffset:offset+100<(data.total||0)?offset+100:null,maxImages:2,maxImageBytes:NAS_MAX_IMAGE,checkedAt:new Date().toISOString()};
 },fetcher);
}
export async function readStudioNasImage(env,path,fetcher=fetch){
 studioNasPath(path);if(!/\.(jpe?g|png)$/i.test(path))throw Error('Select a JPEG or PNG image.');
 return withStudioNas(env,async(call,sid)=>{
  const data=await call({api:'SYNO.FileStation.List',version:'2',method:'getinfo',path:JSON.stringify([path]),additional:JSON.stringify(['size','type'])});
  const file=data.files?.[0];if(!file||file.path!==path||file.isdir||file.additional?.is_symlink||!(file.additional?.size>0&&file.additional.size<=NAS_MAX_IMAGE))throw Error('Choose an image up to 6 MB.');
  // Keep working copies small: large phone photos otherwise multiply across n8n node state.
  const thumbnail=file.additional.size>1_000_000;
  const url=new URL(NAS_ORIGIN+'/webapi/entry.cgi');url.search=new URLSearchParams(thumbnail?{api:'SYNO.FileStation.Thumb',version:'2',method:'get',path:JSON.stringify(path),size:'large',_sid:sid}:{api:'SYNO.FileStation.Download',version:'2',method:'download',path:JSON.stringify([path]),mode:'open',_sid:sid}).toString();
  let response;try{response=await fetcher(url,{redirect:'manual',signal:AbortSignal.timeout(45000)});}catch{throw Error('Could not download the selected NAS image.');}
  const bytes=await nasBytes(response,1_000_000),mime=bytes[0]===255&&bytes[1]===216&&bytes[2]===255?'image/jpeg':bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71?'image/png':null;
  if(!mime)throw Error('The selected file is not a valid JPEG or PNG.');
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
export async function loadStudioNasSources(env,job){
 if(!job.nasImages?.length)return [];
 const images=[];
 for(const item of job.nasImages){if(!item.key.startsWith('content-studio/nas-source/'+job.id+'/'))throw Error('Invalid source image reference.');const object=await env.CONTENT_STUDIO_BUCKET.get(item.key);if(!object)throw Error('Source image unavailable.');images.push({name:item.name,dataUrl:nasDataUrl(new Uint8Array(await object.arrayBuffer()),item.mime)});}
 return images;
}
