export function performanceWorkflowOperations(workflow){
 const operations=[];
 for(const name of ['Load Job State','Build Content Request']){
  const node=workflow.nodes.find(n=>n.name===name);if(!node?.parameters.jsCode)throw Error('Missing '+name);
  let code=node.parameters.jsCode;
  if(name==='Load Job State'&&!code.includes('delete base.config.brand.logoDataUrl')){
   const anchor="const base=JSON.parse(JSON.stringify($('MI Configuration').first().json));";
   if(!code.includes(anchor))throw Error('State boundary changed');
   code=code.replace(anchor,anchor+"\nif(base.config.brand)delete base.config.brand.logoDataUrl;\nif(base.oneTimeIdea)base.config.maxCandidates=1;");
  }
  if(name==='Build Content Request'&&!code.includes('CONCISE COMPLETE DRAFT:')){
   code=code.replace('600–1000 Thai words approximately, 5–8 practical sections','approximately 350–500 Thai words, 4–5 practical sections');
   const anchor='return [{json:{state:s,request}}];';if(!code.includes(anchor))throw Error('Content boundary changed');
   code=code.replace(anchor,'request.instructions += '+JSON.stringify('\nCONCISE COMPLETE DRAFT: Avoid repeating the same explanation across fields. Keep factual summaries and internal planning fields to 1–2 useful sentences each, with 2–3 focused capability questions and 3–5 keyword ideas. Write a complete, useful Thai SEO article of approximately 350–500 Thai words (at least 2200 characters), 4–5 sections including practical advice, limitations, source citations and one LINE CTA. This replaces the default 600–1000-word length, not the evidence or review rules. Keep Facebook and Instagram captions clear and concise, each with one CTA; do not repeat contact lines inside the body and CTA. Preserve all required JSON fields, approved claims, brand, logo and four-contact image banner. Follow specific approved editorial length requirements when supplied. Never sacrifice accuracy or omit required fields to save time.')+';\n'+anchor);
  }
  if(code!==node.parameters.jsCode)operations.push({type:'updateNodeParameters',nodeName:name,parameters:{...node.parameters,jsCode:code},replace:true});
 }
 return operations;
}
