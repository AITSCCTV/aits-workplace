import test from 'node:test';
import assert from 'node:assert/strict';
import {nasScheduleWorkflowOperations} from '../../scripts/content-studio-nas-schedule-workflow.mjs';
test('NAS instruction expression closes only at its final delimiter',()=>{
 const names=['Load AI Instructions','Load Job State','Build Research Request','Build Verification Request','Build Content Request','Validate Content'];
 const workflow={nodes:names.map(name=>({name,parameters:{jsCode:name==='Load Job State'?'base.aiInstructions={revision:studioInstructionSnapshot.revision,instructions:studioInstructionSnapshot.instructions};':name==='Validate Content'?'c.nasResearchId=s.runKey':'selected for this one-time draft.'}}))};
 const expression=nasScheduleWorkflowOperations(workflow)[0].parameters.jsonBody;
 const body=expression.slice(3,expression.indexOf('}}')).trim();
 assert.equal(expression.indexOf('}}'),expression.length-2);
 const input={job:'WEEKLY_SEO',oneTimeIdea:true,preview:false,scheduledFor:'2026-12-28',editorialStyle:'MARKETING'};
 assert.deepEqual(new Function('$json','return '+body)(input),{instructionsRead:true,nasSchedule:input});
});
