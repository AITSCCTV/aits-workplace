export function supportedClaimsWorkflowOperations(workflow){
 const node=workflow.nodes.find(n=>n.name==='Validate Verification');
 const anchor='s.verified=checks.map(c=>acceptVerified(c,s))';
 if(!node?.parameters.jsCode.includes(anchor))throw Error('Verification boundary changed');
 const replacement="s.verified=checks.map(c=>{const claims=(c.claims||[]).map(claim=>({...claim,sourceUrls:(claim.sourceUrls||[]).filter(u=>sourceAllowed(u,s.registry))})).filter(claim=>claim.sourceUrls.length);const urls=claims.flatMap(claim=>claim.sourceUrls);const sourceGroups=(c.sourceGroups||[]).map(g=>({...g,sourceUrls:(g.sourceUrls||[]).filter(u=>urls.some(v=>canonical(v)===canonical(u)))})).filter(g=>g.sourceUrls.length);s.audit.push({stage:'source_filter',candidateId:c.id,discardedClaims:(c.claims||[]).length-claims.length});return acceptVerified({...c,claims,sourceGroups},s);})";
 return [{type:'updateNodeParameters',nodeName:node.name,parameters:{...node.parameters,jsCode:node.parameters.jsCode.replace(anchor,replacement)},replace:true}];
}
