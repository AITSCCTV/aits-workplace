import test from 'node:test';
import assert from 'node:assert/strict';
import {taskTags,tagSearch} from '../web/task-tags.mjs';
const names=t=>taskTags(t).map(x=>x.en);
test('equipment tags recognize Thai and English recorded task topics consistently',()=>{
 assert.deepEqual(names({title:'Install CCTV and 4 APs',next:'Configure Router'}),['CCTV','AP','Router']);
 assert.deepEqual(names({title:'ติดตั้งกล้องวงจรปิด',description:'เปลี่ยนเราเตอร์ และเครื่องสำรองไฟ'}),['CCTV','Router','UPS']);
 assert.deepEqual(names({name:'Install access point and Wi-Fi'}),['AP','Wi-Fi']);
 assert.equal(tagSearch({title:'เดินสายแลน'}).includes('Network'),true);
});
test('tags avoid abbreviations embedded in unrelated words and customer identity',()=>{
 assert.deepEqual(names({title:'Appointment and backup',customer:'AP Router CCTV',owner:'Server'}),['General work']);
 assert.deepEqual(names({title:'CCTV CCTV',next:'CCTV'}),['CCTV']);
 assert.deepEqual(names({title:'Approve quote',customerProfile:{lineName:'Router'}}),['General work']);
});
