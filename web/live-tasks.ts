export function subscribeTasks(refresh:()=>void,state:(value:string)=>void){
 let stopped=false,socket:WebSocket|undefined,timer:any,debounce:any;
 async function connect(){try{const r=await fetch('/api/task-live-ticket',{method:'POST'});if(!r.ok)throw Error();const d=await r.json();if(stopped)return;socket=new WebSocket(new URL((window as any).AITS_CONFIG.apiOrigin).origin.replace(/^http/,'ws')+'/project-board/api/task-live?ticket='+encodeURIComponent(d.ticket));socket.onopen=()=>{state('live');refresh()};socket.onmessage=e=>{try{if(JSON.parse(e.data).type==='refresh'){clearTimeout(debounce);debounce=setTimeout(refresh,250)}}catch{}};socket.onerror=()=>socket?.close();socket.onclose=()=>{if(!stopped){state('reconnecting');timer=setTimeout(connect,5000)}};}catch{if(!stopped){state('reconnecting');timer=setTimeout(connect,10000)}}}
 connect();return()=>{stopped=true;clearTimeout(timer);clearTimeout(debounce);socket?.close()};
}
