import test from 'node:test';
import assert from 'node:assert/strict';
import {createImageLoader} from '../../studios/content/image-loader.mjs';
const blob=()=>new Blob(['image'],{type:'image/jpeg'});
test('thumbnail and preview share one in-flight download and memory cache',async()=>{
 let count=0,release;const loader=createImageLoader(async()=>{count++;await new Promise(r=>release=r);return blob();});
 const a=loader.load('a'),b=loader.load('a');assert.equal(count,1);release();assert.equal(await a,await b);await loader.load('a');assert.equal(count,1);
});
test('image queue bounds concurrency and gives selected previews priority',async()=>{
 const started=[],releases=[];const loader=createImageLoader(async p=>{started.push(p);await new Promise(r=>releases.push(r));return blob();},{limit:1});
 const a=loader.load('a'),b=loader.load('b'),c=loader.load('c',{priority:true});assert.deepEqual(started,['a']);releases.shift()();await a;await new Promise(setImmediate);assert.deepEqual(started,['a','c']);releases.shift()();await c;await new Promise(setImmediate);releases.shift()();await b;
});
test('failed images can retry; stale and cleared private cache is re-fetched',async()=>{
 let count=0,time=0;const loader=createImageLoader(async()=>{if(++count===1)throw Error('temporary');return blob();},{ttl:10,now:()=>time});
 await assert.rejects(loader.load('a'));await loader.load('a');time=11;await loader.load('a');loader.clear();await loader.load('a');assert.equal(count,4);
});
