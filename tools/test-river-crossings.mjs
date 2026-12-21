// Run with node tools/test-river-crossings.mjs.
import assert from 'node:assert/strict';
import {estimateOnMap} from '../docs/map-geometry.js';

const world={w:200,h:100};
const makeRiver=(points=[[.5,.1],[.5,.9]])=>({
  name:'River',points,width_ft:50,
  crossings:[{position:.5,type:'bridge',delay_min:15}]
});
const map={miles_per_unit:1,areas:[],rivers:[makeRiver()]};
const events=(points,mode='walk')=>estimateOnMap(world,points,mode,null,map).events;

for(const [type,minutes] of [['bridge',15],['ford',0],['ferry',45]]){
  map.rivers[0].crossings=[{position:.5,type,delay_min:minutes}];
  for(const ends of [[[80,50.3],[123,50.3]],[[123,50.3],[80,50.3]]]){
    assert.deepEqual(events(ends).map(e=>[e.type,e.minutes]),[[type,minutes]]);
  }
}
// This diagonal clips a corner of the square just before it crosses the bank.
assert.equal(events([[98,48.6],[102,52.6]])[0].minutes,45);
assert.equal(events([[80,51],[120,51]])[0].minutes,null);
assert.equal(events([[80,50],[100,50],[120,50]]).length,1);
assert.equal(events([[80,50],[120,50],[80,50]]).length,2);
assert.equal(events([[80,50],[100,50],[80,50]]).length,0);
assert.equal(events([[99.8,30],[99.8,70]]).length,0);
assert.equal(events([[80,50],[120,50]],'boat').length,0);
// A nearby mark on the returning branch of a hairpin must not capture the first crossing.
map.rivers=[makeRiver([[.5,.1],[.5,.8],[.501,.8],[.501,.1]])];
map.rivers[0].crossings=[{position:(70.2+30)/140.2,type:'ford',delay_min:7}];
assert.deepEqual(events([[85,50],[115,50]]).map(e=>e.minutes),[null,7]);
console.log('Marked and unmarked river crossing checks passed.');
