import React,{useLayoutEffect,useRef} from 'react';
export default function AutoTextarea(props:React.TextareaHTMLAttributes<HTMLTextAreaElement>){
 const ref=useRef<HTMLTextAreaElement>(null),resizeRef=useRef<()=>void>(()=>{});
 useLayoutEffect(()=>{
  const field=ref.current;if(!field)return;let active=true,frame=0;
  // Always measure: native auto-sizing support does not guarantee an unconstrained field.
  const resize=()=>{if(!active||!field.getClientRects().length||!field.clientWidth)return;const container=field.closest('dialog'),scroll=container?.scrollTop;
   field.style.setProperty('field-sizing','fixed','important');field.style.setProperty('resize','none','important');field.style.setProperty('overflow','hidden','important');field.style.setProperty('max-height','none','important');field.style.setProperty('height','auto','important');
   const style=getComputedStyle(field),border=(parseFloat(style.borderTopWidth)||0)+(parseFloat(style.borderBottomWidth)||0);field.style.setProperty('height',Math.ceil(field.scrollHeight+border+1)+'px','important');if(container&&scroll!==undefined)container.scrollTop=scroll;
  };
  resizeRef.current=resize;resize();let width=field.clientWidth;
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(resize)};
  const observer=new ResizeObserver(()=>{if(field.clientWidth!==width||field.scrollHeight>field.clientHeight+1){width=field.clientWidth;schedule()}});observer.observe(field);
  const sections:HTMLElement[]=[];let parent=field.parentElement;while(parent){if(parent.tagName==='DETAILS'){parent.addEventListener('toggle',resize);sections.push(parent)}parent=parent.parentElement}
  window.addEventListener('resize',schedule);document.fonts?.addEventListener('loadingdone',schedule);document.fonts?.ready.then(()=>{if(active)schedule()});
  return()=>{active=false;resizeRef.current=()=>{};cancelAnimationFrame(frame);observer.disconnect();sections.forEach(s=>s.removeEventListener('toggle',resize));window.removeEventListener('resize',schedule);document.fonts?.removeEventListener('loadingdone',schedule)};
 },[]);
 useLayoutEffect(()=>resizeRef.current(),[props.value]);
 return <textarea {...props} ref={ref} className={['auto-textarea',props.className].filter(Boolean).join(' ')} onInput={e=>{props.onInput?.(e);resizeRef.current()}}/>;
}
