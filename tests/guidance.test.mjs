import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {guidance}=await import('data:text/javascript;base64,'+readFileSync(new URL('../mobile/guidance.js',import.meta.url)).toString('base64'));
const route={profile_route:{points:[[39,-77],[39.001,-77],[39.001,-76.999]]},steps:[{lat:39,lon:-77,instruction:'Continue straight'},{lat:39.001,lon:-77,instruction:'Turn right'},{lat:39.001,lon:-76.999,instruction:'You have arrived'}]};
test('announces next turn in feet before reaching it',()=>{const next=guidance(route,{latitude:39.00073,longitude:-77});assert.equal(next.text,'Turn right in 100 feet');assert.equal(next.offRoute,false);});
test('advances past a completed turn without jumping backward',()=>{const next=guidance(route,{latitude:39.001,longitude:-76.9995},1);assert.equal(next.index,2);assert.match(next.text,/feet/);});
test('detects arrival and positions off the route',()=>{assert.equal(guidance(route,{latitude:39.001,longitude:-76.999},2).arrived,true);assert.equal(guidance(route,{latitude:40,longitude:-77}).offRoute,true);});
