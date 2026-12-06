import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {LANGUAGES,words,isMyLocation,choiceNumber,localizedDirection}=await import('data:text/javascript;base64,'+readFileSync(new URL('../mobile/voiceLanguage.js',import.meta.url)).toString('base64'));
test('six voice languages provide complete prompt sets',()=>{assert.equal(LANGUAGES.length,6);for(const [lang] of LANGUAGES)for(const value of Object.values(words(lang)))assert.ok(value.length>0);});
test('current location and spoken numbered choices work across languages',()=>{for(const text of ['my location','mi ubicación','ma position','मेरा स्थान','我的位置','موقعي'])assert.equal(isMyLocation(text),true);for(const text of ['2','two','dos','deux','दो','二','الثاني'])assert.equal(choiceNumber(text),1);assert.equal(choiceNumber('some unknown place'),-1);});
test('directions translate maneuvers and preserve distances and proper names',()=>{assert.equal(localizedDirection('Turn left onto Campus Drive in 100 feet','es-ES'),'Gira a la izquierda hacia Campus Drive en 100 pies');for(const [lang] of LANGUAGES)assert.match(localizedDirection('Turn right in 100 feet',lang),/100/);assert.equal(localizedDirection('Unexpected warning','hi-IN'),'Unexpected warning');});

test('missing language never breaks GPS guidance',()=>{assert.equal(localizedDirection('Turn right',undefined),'Turn right');assert.equal(localizedDirection('Turn right',null),'Turn right');});
test('metric advance instructions translate into all six languages',()=>{for(const [lang] of LANGUAGES){const text=localizedDirection('Continue straight for 30 meters, then Turn right',lang);assert.match(text,/30/);if(lang!=='en-US')assert.notEqual(text,'Continue straight for 30 meters, then Turn right');}});
