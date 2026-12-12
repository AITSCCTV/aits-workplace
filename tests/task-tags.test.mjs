import test from 'node:test';
import assert from 'node:assert/strict';
import {taskTags,tagSearch} from '../web/task-tags.mjs';
const names=t=>taskTags(t).map(x=>x.en);
test('equipment tags recognize Thai and English recorded task topics consistently',()=>{
 assert.deepEqual(names({title:'Install CCTV and 4 APs',next:'Configure Router'}),['CCTV','AP','Router','Installation']);
 assert.deepEqual(names({title:'ติดตั้งกล้องวงจรปิด',description:'เปลี่ยนเราเตอร์ และเครื่องสำรองไฟ'}),['CCTV','Router','UPS','Installation']);
 assert.deepEqual(names({name:'Install access point and Wi-Fi'}),['AP','Wi-Fi','Installation']);
 assert.equal(tagSearch({title:'เดินสายแลน'}).includes('Network'),true);
});
test('tags avoid abbreviations embedded in unrelated words and customer identity',()=>{
 assert.deepEqual(names({title:'Appointment and backup',customer:'AP Router CCTV',owner:'Server'}),['General work']);
 assert.deepEqual(names({title:'CCTV CCTV',next:'CCTV'}),['CCTV']);
 assert.deepEqual(names({title:'Approve quote',customerProfile:{lineName:'Router'}}),['General work']);
});

test('preview recognizes smart home details and equipment recorded in evidence',()=>{
 assert.deepEqual(names({title:'แจ้งติดตั้ง 18 ธ.ค.',next:'วงจร Tuya/Zigbee'}),['Smart Home','Installation']);
 assert.deepEqual(names({title:'Customer site work',evidence:'Confirmed CCTV and Router scope'}),['CCTV','Router']);
});

test('manual tags override inferred tags, support removal and can revert to automatic',()=>{
 assert.deepEqual(names({title:'CCTV installation',manualTags:['AP','Custom label']}),['AP','Custom label']);
 assert.deepEqual(names({title:'CCTV installation',manualTags:[]}),[]);
 assert.deepEqual(names({title:'CCTV installation',manualTags:null}),['CCTV','Installation']);
 assert.equal(tagSearch({manualTags:['Router']}).includes('Router'),true);
});
