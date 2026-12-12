const channelName='aits-task-changes';
export function announceTaskChange(){window.dispatchEvent(new Event(channelName));try{const channel=new BroadcastChannel(channelName);channel.postMessage('changed');channel.close()}catch{}}
export function subscribeTasks(refresh:()=>void,state:(value:string)=>void){
 let stopped=false,socket:WebSocket|undefined,timer:any,debounce:any,channel:BroadcastChannel|undefined;
 const schedule=()=>{if(stopped)return;clearTimeout(debounce);debounce=setTimeout(()=>{if(!stopped)refresh()},250)};
 const visible=()=>{if(!document.hidden)schedule()};
 window.addEventListener(channelName,schedule);window.addEventListener('focus',visible);document.addEventListener('visibilitychange',visible);
 try{channel=new BroadcastChannel(channelName);channel.onmessage=schedule}catch{}
 const fallback=setInterval(()=>{if(!document.hidden&&socket?.readyState!==WebSocket.OPEN)schedule()},30000);
 async function connect(){try{const r=await fetch('/api/task-live-ticket',{method:'POST'});if(!r.ok)throw Error();const d=await r.json();if(stopped)return;socket=new WebSocket(new URL((window as any).AITS_CONFIG.apiOrigin).origin.replace(/^http/,'ws')+'/project-board/api/task-live?ticket='+encodeURIComponent(d.ticket));socket.onopen=()=>{state('live');schedule()};socket.onmessage=e=>{try{if(JSON.parse(e.data).type==='refresh')schedule()}catch{}};socket.onerror=()=>socket?.close();socket.onclose=()=>{if(!stopped){state('reconnecting');timer=setTimeout(connect,5000)}};}catch{if(!stopped){state('reconnecting');timer=setTimeout(connect,10000)}}}
 connect();return()=>{stopped=true;clearTimeout(timer);clearTimeout(debounce);clearInterval(fallback);channel?.close();window.removeEventListener(channelName,schedule);window.removeEventListener('focus',visible);document.removeEventListener('visibilitychange',visible);socket?.close()};
}
