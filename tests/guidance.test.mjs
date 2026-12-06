import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {guidance}=await import('data:text/javascript;base64,'+readFileSync(new URL('../mobile/guidance.js',import.meta.url)).toString('base64'));
const route={profile_route:{points:[[39,-77],[39.001,-77],[39.001,-76.999]]},steps:[{lat:39,lon:-77,instruction:'Continue straight'},{lat:39.001,lon:-77,instruction:'Turn right'},{lat:39.001,lon:-76.999,instruction:'You have arrived'}]};
test('announces distance in meters before the next turn',()=>{const next=guidance(route,{latitude:39.00073,longitude:-77});assert.equal(next.text,'Continue straight for 30 meters, then Turn right');assert.equal(next.offRoute,false);});
test('advances past a completed turn without jumping backward',()=>{const next=guidance(route,{latitude:39.001,longitude:-76.9995},1);assert.equal(next.index,2);assert.match(next.text,/meters/);});
test('detects arrival and positions off the route',()=>{assert.equal(guidance(route,{latitude:39.001,longitude:-76.999},2).arrived,true);assert.equal(guidance(route,{latitude:40,longitude:-77}).offRoute,true);});

test('walking updates remaining distance, next turn and arrival',()=>{const a=guidance(route,{latitude:39.0005,longitude:-77});const b=guidance(route,{latitude:39.0008,longitude:-77},a.index);assert.ok(b.meters<a.meters);assert.equal(b.index,1);assert.match(a.thenText,/meters/);const turn=guidance(route,{latitude:39.001,longitude:-77},b.index);assert.equal(turn.text,'Turn right');const after=guidance(route,{latitude:39.001,longitude:-76.9995},turn.index);assert.equal(after.index,2);});
