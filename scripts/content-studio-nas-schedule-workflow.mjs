export function nasScheduleWorkflowOperations(workflow){
 return ['Load AI Instructions','Load Job State','Build Research Request','Build Verification Request','Build Content Request','Validate Content'].map(name=>{
  const node=workflow.nodes.find(n=>n.name===name);if(!node)throw Error('Missing node: '+name);
  const parameters=structuredClone(node.parameters);
  if(name==='Load AI Instructions'){
   parameters.jsonBody="={{ ({instructionsRead:true,nasSchedule:{job:$json.job,oneTimeIdea:$json.oneTimeIdea,preview:$json.preview,scheduledFor:$json.scheduledFor,editorialStyle:$json.editorialStyle} }) }}";
   parameters.options={...parameters.options,timeout:180000};
  }else if(name==='Load Job State'){
   const anchor='base.aiInstructions={revision:studioInstructionSnapshot.revision,instructions:studioInstructionSnapshot.instructions};';
   if(!parameters.jsCode.includes(anchor)||parameters.jsCode.includes('base.nasSchedule='))throw Error('Unexpected workflow version');
   parameters.jsCode=parameters.jsCode.replace(anchor,anchor+'\nif(!base.oneTimeIdea&&studioInstructionSnapshot.nasSchedule){base.nasSchedule=studioInstructionSnapshot.nasSchedule;base.nasSources=base.nasSchedule.nasSources||[];}');
  }else if(name==='Validate Content'){
   if(!parameters.jsCode.includes('c.nasResearchId=s.runKey'))throw Error('Unexpected workflow version');
   parameters.jsCode=parameters.jsCode.replace('c.nasResearchId=s.runKey','c.nasResearchId=s.nasSchedule?.id||s.runKey');
  }else{
   if(!parameters.jsCode.includes('selected for this one-time draft.'))throw Error('Unexpected workflow version');
   parameters.jsCode=parameters.jsCode.replace('selected for this one-time draft.','selected for this draft. For a scheduled draft, keep the assigned Monday educational or Thursday marketing style and choose a relevant topic based on the visible equipment. Do not combine unrelated projects or infer customer identity.');
  }
  return {type:'updateNodeParameters',nodeName:name,parameters,replace:true};
 });
}
