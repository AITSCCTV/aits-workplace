export function liveSearchWorkflowOperations(workflow){
 return ['Build Research Request','Build Verification Request'].map(name=>{
  const node=workflow.nodes.find(n=>n.name===name),anchor='return [{json:{state:s,request}}];';
  if(!node?.parameters.jsCode.includes(anchor))throw Error('Request node boundary changed: '+name);
  if(node.parameters.jsCode.includes('LIVE SEARCH REQUIREMENT:'))return null;
  const instruction='request.instructions += "\\nLIVE SEARCH REQUIREMENT: Execute at least one web search query before opening sources or returning JSON. Opening or finding text on a known URL alone is insufficient. Then open relevant original pages and verify claims. Keep source citations traceable.";';
  return {type:'updateNodeParameters',nodeName:name,parameters:{...node.parameters,jsCode:node.parameters.jsCode.replace(anchor,instruction+'\n'+anchor)},replace:true};
 }).filter(Boolean);
}
