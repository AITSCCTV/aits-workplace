// Private, page-memory-only cache. No tokens or images go into persistent storage.
export function createImageLoader(fetchBlob,{limit=3,ttl=120000,maxBytes=24000000,now=Date.now}={}){
 const cache=new Map(),pending=new Map(),queue=[];let running=0,bytes=0;
 const remove=key=>{const old=cache.get(key);if(old){bytes-=old.blob.size;cache.delete(key);}};
 const pump=()=>{while(running<limit&&queue.length){const task=queue.shift();running++;task().finally(()=>{running--;pump();});}};
 return {clear(){cache.clear();bytes=0;},load(path,{priority=false,fresh=false}={}){
  if(fresh)remove(path);
  const hit=cache.get(path);if(hit&&now()-hit.at<ttl)return Promise.resolve(hit.blob);remove(path);
  if(pending.has(path))return pending.get(path);
  const promise=new Promise((resolve,reject)=>{const task=async()=>{try{const blob=await fetchBlob(path);if(!blob.size||!/^image\//.test(blob.type))throw Error('Invalid image response');
    if(blob.size<=maxBytes){while(bytes+blob.size>maxBytes&&cache.size)remove(cache.keys().next().value);cache.set(path,{blob,at:now()});bytes+=blob.size;}resolve(blob);
   }catch(error){reject(error);}finally{pending.delete(path);}};if(priority)queue.unshift(task);else queue.push(task);});
  pending.set(path,promise);pump();return promise;
 }};
}
