import test from 'node:test';
import assert from 'node:assert/strict';
import {studioNasPath,listStudioNas,readStudioNasImage,loadStudioNasSources} from '../content-studio-nas.mjs';
const root='/Picture/Content Studio';
const env={CONTENT_STUDIO_NAS_PASSWORD:'test-only-password'};
function mock(files,bytes=new Uint8Array([255,216,255,0])){
 const calls=[];
 const fetcher=async(url,init)=>{
  const p=init.body||new URL(url).searchParams;calls.push(p.get('method'));
  assert.equal(new URL(url).origin,'https://aitstechnical.synology.me:5003');
  assert.equal(init.redirect,'manual');
  const method=p.get('method');
  if(method==='login')return Response.json({success:true,data:{sid:'test-session'}});
  if(method==='logout')return Response.json({success:true});
  if(method==='download'||p.get('api')==='SYNO.FileStation.Thumb')return new Response(bytes);
  return Response.json({success:true,data:{files,total:files.length}});
 };return {fetcher,calls};
}
test('NAS rejects path escapes before any network request',async()=>{
 for(const path of ['/Picture/Other/a.jpg',root+'2/a.jpg',root+'/../a.jpg',root+'/a/../../b.jpg',root+'/a\\b.jpg',root+'/@eaDir/a.jpg'])assert.throws(()=>studioNasPath(path));
 assert.equal(studioNasPath(root+'/Project A/photo.jpg'),root+'/Project A/photo.jpg');
 await assert.rejects(()=>listStudioNas(env,{path:'/Picture'},()=>{throw Error('Must not call')}));
});
test('NAS listing filters unsupported files and never writes',async()=>{
 const m=mock([{name:'photo.jpg',path:root+'/photo.jpg',additional:{size:42}},{name:'notes.txt',path:root+'/notes.txt'},{name:'outside.jpg',path:'/Other/outside.jpg'},{name:'large.png',path:root+'/large.png',additional:{size:6000001}}]);
 const result=await listStudioNas(env,{},m.fetcher);
 assert.equal(result.connected,true);assert.equal(result.files.length,2);assert.equal(result.files[0].selectable,true);assert.equal(result.files[1].selectable,false);
 assert.deepEqual(m.calls,['login','list','logout']);
});
test('NAS image bytes validated and session logged out even on failure',async()=>{
 const file={name:'photo.jpg',path:root+'/photo.jpg',additional:{size:4}};
 const m=mock([file]);assert.equal((await readStudioNasImage(env,file.path,m.fetcher)).mime,'image/jpeg');assert.deepEqual(m.calls,['login','getinfo','download','logout']);
 const bad=mock([file],new TextEncoder().encode('<html>bad</html>'));
 await assert.rejects(()=>readStudioNasImage(env,file.path,bad.fetcher),/not a valid/);assert.equal(bad.calls.at(-1),'logout');
});
test('phone photos up to 6 MB are accepted and oversized originals rejected before download',async()=>{
 const file={name:'phone.jpg',path:root+'/phone.jpg',additional:{size:5_600_000}};
 const m=mock([file]);assert.equal((await listStudioNas(env,{},m.fetcher)).files[0].selectable,true);
 assert.equal((await readStudioNasImage(env,file.path,m.fetcher)).mime,'image/jpeg');
 assert.ok(m.calls.includes('get'));assert.ok(!m.calls.includes('download'));
 const large=mock([{...file,additional:{size:6_000_001}}]);
 await assert.rejects(()=>readStudioNasImage(env,file.path,large.fetcher),/6 MB/);
 assert.ok(!large.calls.includes('download'));assert.equal(large.calls.at(-1),'logout');
});
test('NAS login errors never reveal credentials or server payload',async()=>{
 await assert.rejects(()=>listStudioNas(env,{},async()=>Response.json({success:false,error:{code:400,secret:'test-only-password'}})),e=>!e.message.includes('test-only-password')&&e.message.includes('sign-in failed'));
});
test('private source retrieval is confined to the selected job',async()=>{
 await assert.rejects(()=>loadStudioNasSources({CONTENT_STUDIO_BUCKET:{get(){throw Error('Must not read')}}},{id:'a',nasImages:[{key:'content-studio/nas-source/b/0'}]}),/Invalid source/);
});

test('older private snapshots become bounded working copies without changing NAS originals',async()=>{
 const path=root+'/CJ Express/phone.jpg',key='content-studio/nas-source/job/0';
 const m=mock([{name:'phone.jpg',path,additional:{size:5_600_000}}]);let saved;
 const bucket={get:async()=>({size:5_600_000,httpMetadata:{contentType:'image/jpeg'},arrayBuffer(){throw Error('Do not load the oversized snapshot');}}),put:async(...args)=>{saved=args;}};
 const images=await loadStudioNasSources({...env,CONTENT_STUDIO_BUCKET:bucket},{id:'job',nasImages:[{key,path,name:'phone.jpg',mime:'image/jpeg'}]},m.fetcher);
 assert.equal(images.length,1);assert.match(images[0].dataUrl,/^data:image\/jpeg;base64,/);assert.equal(saved[0],key);assert.ok(saved[1].length<=1_000_000);assert.ok(!m.calls.includes('download'));
});

test('oversized NAS large thumbnails fall back to bounded medium copies',async()=>{
 const path=root+'/phone.jpg',m=mock([{name:'phone.jpg',path,additional:{size:5_600_000}}]);const sizes=[];
 const fetcher=async(url,init)=>{const q=new URL(url).searchParams;if(q.get('api')==='SYNO.FileStation.Thumb'){sizes.push(q.get('size'));if(q.get('size')==='large')return new Response(new Uint8Array([1]),{headers:{'content-length':'5600000'}});}return m.fetcher(url,init);};
 const result=await readStudioNasImage(env,path,fetcher);assert.equal(result.mime,'image/jpeg');assert.deepEqual(sizes,['large','medium']);
});

test('DSM BMP thumbnail conversion preserves pixels and rejects unsafe dimensions',async()=>{
 const {studioNasBmpToPng}=await import('../content-studio-nas.mjs');const {inflateSync}=await import('node:zlib');
 const bmp=new Uint8Array(62),v=new DataView(bmp.buffer);bmp.set([66,77]);v.setUint32(10,54,true);v.setUint32(14,40,true);v.setInt32(18,2,true);v.setInt32(22,1,true);v.setUint16(26,1,true);v.setUint16(28,24,true);bmp.set([0,0,255,0,255,0,0,0],54);
 const png=await studioNasBmpToPng(bmp);assert.deepEqual([...png.slice(0,8)],[137,80,78,71,13,10,26,10]);const pv=new DataView(png.buffer);assert.equal(pv.getUint32(16),2);assert.equal(pv.getUint32(20),1);const length=pv.getUint32(33);assert.deepEqual([...inflateSync(png.slice(41,41+length))],[0,255,0,0,0,255,0]);
 v.setInt32(18,2_000_000,true);await assert.rejects(()=>studioNasBmpToPng(bmp),/unsupported/);await assert.rejects(()=>studioNasBmpToPng(new Uint8Array(2)),/unsupported/);
});

test('uncompressed medium BMP thumbnails above 1 MB become small PNG working copies',async()=>{
 const path=root+'/phone.jpg',m=mock([{name:'phone.jpg',path,additional:{size:5_600_000}}]);
 const bmp=new Uint8Array(54+640*600*3),v=new DataView(bmp.buffer);bmp.set([66,77]);v.setUint32(10,54,true);v.setUint32(14,40,true);v.setInt32(18,640,true);v.setInt32(22,600,true);v.setUint16(26,1,true);v.setUint16(28,24,true);
 const fetcher=async(url,init)=>{const q=new URL(url).searchParams;if(q.get('api')==='SYNO.FileStation.Thumb')return q.get('size')==='large'?new Response(new Uint8Array([1]),{headers:{'content-length':'5600000'}}):new Response(bmp);return m.fetcher(url,init);};
 const result=await readStudioNasImage(env,path,fetcher);assert.equal(result.mime,'image/png');assert.ok(result.bytes.length<1_000_000);assert.equal(m.calls.at(-1),'logout');
});
