import test from 'node:test';
import assert from 'node:assert/strict';
import {taskProvenance} from '../task-provenance.mjs';
const event=(before,after,extra={})=>({at:'2026-12-12',data:{before,after,...extra}});
test('AI creation and updates are labeled only for matching current fields',()=>{
 const task={title:'Install',status:'done'},created=event(null,{title:'Install',status:'todo'},{assistantAction:'a'}),updated=event({title:'Install',status:'todo'},task,{actor:'Workspace status review'});
 const p=taskProvenance(task,[updated,created]);assert.equal(p.title.action,'added');assert.equal(p.status.action,'updated');assert.equal(p.status.kind,'ai');
 const manual=event(task,{...task,status:'waiting'},{actor:'staff@example.com'});assert.equal(taskProvenance({...task,status:'waiting'},[manual,updated,created]).status,undefined);
});
test('a later manual field change removes the AI label even when the value later matches again',()=>{const old=event({status:'todo'},{status:'done'},{assistantAction:'a'}),human=event({status:'waiting'},{status:'done'},{actor:'staff'});assert.deepEqual(taskProvenance({status:'done'},[human,old]),{});});
test('automatic LINE and accounting updates are distinguished from AI',()=>{const p=taskProvenance({quoteStage:'accepted'},[event({quoteStage:'waiting'},{quoteStage:'accepted'},{automated:true,source:'FlowAccount'})]);assert.equal(p.quoteStage.kind,'automatic');assert.equal(p.quoteStage.source,'FlowAccount');});
