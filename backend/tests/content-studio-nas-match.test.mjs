import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {matchNasImages,validateNasMatch} from '../content-studio-nas-match.mjs';
function setup(){const sql=new DatabaseSync(':memory:');const wrap=(q,a=[])=>({bind(...b){return wrap(q,b)},async first(){return sql.prepare(q).get(...a)||null},async run(){return {meta:{changes:Number(sql.prepare(q).run(...a).changes)}}}});return {DB:{exec:q=>sql.exec(q),prepare:q=>wrap(q)}};}
const candidates=Array.from({length:10},(_,i)=>({file:{path:'/Picture/Content Studio/'+i+'.jpg',size:100,modifiedAt:i},group:'main',brief:''}));
test('vision catalog is bounded, cached and invalidated by file changes; ranking can choose a newer relevant photo',async()=>{
 const env=setup();let visions=0;
 const services={preview:async(e,{path})=>({dataUrl:path}),ai:async(e,p,input)=>{if(Array.isArray(input)){visions++;return {description:input[0].image_url.url.includes('/5.jpg')?'Wi-Fi access point':'Warehouse shelving'};}const data=JSON.parse(input);const best=data.candidates.find(c=>c.description==='Wi-Fi access point');return {ids:[(best||data.candidates[0]).id],topic:'Wi-Fi coverage',reason:'Visible access point'};}};
 const context={topicFocus:'Wi-Fi coverage',style:'EDUCATIONAL',maxImages:1};
 let result=await matchNasImages(env,candidates,context,services);assert.equal(result.selected[0].file.path,candidates[5].file.path);assert.equal(visions,6);
 result=await matchNasImages(env,candidates,context,services);assert.equal(result.cached,6);assert.equal(result.analyzed,4);assert.equal(visions,10);
 result=await matchNasImages(env,candidates,context,services);assert.equal(result.cached,10);assert.equal(result.analyzed,0);assert.equal(visions,10);
 const changed=structuredClone(candidates);changed[5].file.modifiedAt=99;await matchNasImages(env,changed,context,services);assert.equal(visions,11);
});
test('rejects invented IDs, duplicates, cross-project choices and excessive selections',()=>{
 const list=[{id:'a',group:'A'},{id:'b',group:'B'}];for(const ids of [['bad'],['a','a'],['a','b'],['a','b','c']])assert.throws(()=>validateNasMatch({ids,topic:'topic',reason:'reason'},list,2));
 assert.equal(validateNasMatch({ids:[],topic:'topic',reason:'No relevant photo'},list,2).selected.length,0);
});
test('description failure does not cache invalid output or silently choose an old image',async()=>{
 const env=setup();await assert.rejects(()=>matchNasImages(env,candidates.slice(0,1),{maxImages:1},{preview:async()=>({dataUrl:'test'}),ai:async()=>({description:''})}));
 assert.equal((await env.DB.prepare('SELECT count(*) n FROM content_studio_nas_catalog').first()).n,0);
});
