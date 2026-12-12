import React,{useLayoutEffect,useRef} from 'react';
export default function AutoTextarea(props:React.TextareaHTMLAttributes<HTMLTextAreaElement>){
 const ref=useRef<HTMLTextAreaElement>(null);
 useLayoutEffect(()=>{
  const field=ref.current;if(!field||CSS.supports('field-sizing','content'))return;
  const resize=()=>{if(!field.getClientRects().length||!field.clientWidth)return;const container=field.closest('dialog'),scroll=container?.scrollTop;field.style.height='auto';const style=getComputedStyle(field);field.style.height=(field.scrollHeight+parseFloat(style.borderTopWidth)+parseFloat(style.borderBottomWidth))+'px';if(container&&scroll!==undefined)container.scrollTop=scroll;};
  resize();let width=field.clientWidth;const observer=new ResizeObserver(()=>{if(field.clientWidth!==width){width=field.clientWidth;resize()}});observer.observe(field);
  const sections:HTMLElement[]=[];let parent=field.parentElement;while(parent){if(parent.tagName==='DETAILS'){parent.addEventListener('toggle',resize);sections.push(parent)}parent=parent.parentElement}
  document.fonts?.addEventListener('loadingdone',resize);return()=>{observer.disconnect();sections.forEach(s=>s.removeEventListener('toggle',resize));document.fonts?.removeEventListener('loadingdone',resize)};
 },[props.value]);
 return <textarea {...props} ref={ref} className={['auto-textarea',props.className].filter(Boolean).join(' ')}/>;
}
