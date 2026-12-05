import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {getCurrentFix,usableFix}=await import('data:text/javascript;base64,'+readFileSync(new URL('../mobile/location.js',import.meta.url)).toString('base64'));
const fix=()=>({coords:{latitude:38.98596,longitude:-76.94512,accuracy:12},timestamp:Date.now()});
const provider=(overrides={})=>({Accuracy:{High:4},hasServicesEnabledAsync:async()=>true,getLastKnownPositionAsync:async()=>null,...overrides});
test('uses recent fix and cleans up a late watch subscription',async()=>{
 let removed=0; const position=fix();
 const result=await getCurrentFix(provider({getLastKnownPositionAsync:async()=>position,watchPositionAsync:()=>new Promise(resolve=>setTimeout(()=>resolve({remove:()=>removed++}),10))}),100);
 assert.equal(result,position);
 await new Promise(resolve=>setTimeout(resolve,20));assert.equal(removed,1);
});
test('ignores stale and imprecise fixes, then accepts a fresh update',async()=>{
 const stale={...fix(),timestamp:Date.now()-60000};let removed=0;
 assert.equal(usableFix(stale),false);assert.equal(usableFix({...fix(),coords:{...fix().coords,accuracy:500}}),false);
 const result=await getCurrentFix(provider({getLastKnownPositionAsync:async()=>stale,watchPositionAsync:async(options,callback)=>{setTimeout(()=>callback(fix()),5);return {remove:()=>removed++};}}),100);
 assert.equal(result.coords.accuracy,12);assert.equal(removed,1);
});
test('times out and removes the native subscription',async()=>{
 let removed=0;
 await assert.rejects(getCurrentFix(provider({watchPositionAsync:async()=>({remove:()=>removed++})}),10),/accurate current location/);
 assert.equal(removed,1);
});
test('explains disabled services without starting GPS',async()=>{
 await assert.rejects(getCurrentFix(provider({hasServicesEnabledAsync:async()=>false,watchPositionAsync:()=>assert.fail('must not watch')})),/Location Services are off/);
});
