export function consultedSourcesWorkflowOperations(workflow){
 return ['Validate Research','Validate Verification'].map(name=>{
  const node=workflow.nodes.find(n=>n.name===name);let code=node?.parameters.jsCode;
  const anchor="for(const o of r.output||[]){if(o.type==='web_search_call')";
  if(!code?.includes(anchor))throw Error('Source loop changed: '+name);
  code=code.replace(anchor,"for(const o of r.output||[]){if(o.type==='web_search_call'&&o.status==='completed'&&o.action?.type==='open_page')add(o.action.url);if(o.type==='web_search_call')");
  if(name==='Validate Research'){
   const candidate='s.candidates=cs.filter(c=>';
   if(!code.includes(candidate))throw Error('Candidate filter changed');
   code=code.replace(candidate,'s.candidates=cs.map(c=>({...c,sourceUrls:Array.isArray(c.sourceUrls)?c.sourceUrls.filter(u=>sourceAllowed(u,s.registry)):[]})).filter(c=>');
  }
  return {type:'updateNodeParameters',nodeName:name,parameters:{...node.parameters,jsCode:code},replace:true};
 });
}
