// Run with node tools/test-river-crossings.mjs.
import assert from 'node:assert/strict';
import {editSites,reshapeRiver,riverGroups,saveChannel} from '../docs/river-channels.js';
import {attachCrossings,followRiver,riverPaths,pointAt} from '../docs/rivers.js';
import {PathEditor} from '../docs/path-editor.js';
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

// A fork and its rejoin share the main river's identity, but each channel owns
// its geometry and its travel delays.
const main={id:'river',name:'River',width_ft:50,points:[[.5,.1],[.5,.9]],
  crossings:[{position:.5,type:'bridge',delay_min:4}]};
const branch={id:'east',name:'East Channel',main_river_id:main.id,width_ft:15,start_at:.25,rejoin_at:.75,
  points:[[.5,.3],[.7,.5],[.5,.7]],crossings:[{position:.5,type:'ferry',delay_min:28}]};
map.rivers=[main,branch];
assert.deepEqual(events([[85,50],[155,50]]).map(e=>[e.river,e.minutes]),[['River',4],['River · East Channel',28]]);
assert.equal(events([[85,30],[115,30]]).length,1);
assert.equal(events([[85,70],[115,70]]).length,1);
assert.equal(events([[115,30],[85,30]]).length,1);

const working={...main,branches:[branch]};
const editor=new PathEditor(working,{limit:128,closed:false,sites:attachCrossings({...working,crossings:editSites(working)},world)});
editor.move({kind:'segment',index:0},[.55,.5]);editor.selected=0;editor.split();
editor.append([.55,.98]);
const moved=reshapeRiver(working,editor,world),saved=saveChannel(map.rivers,moved);
assert.equal(saved.length,2);
assert.equal('branches' in saved[0],false);
assert.deepEqual(saved.map(r=>r.width_ft),[50,15]);
assert.deepEqual(saved.map(r=>r.crossings.map(c=>c.delay_min)),[[4],[28]]);
const [course,east]=riverPaths({...map,rivers:saved},world);
for(const [station,index] of [[east.start_at,0],[east.rejoin_at,2]]){
  const expected=pointAt(course,station*course.length);
  assert.ok(Math.hypot(...expected.map((v,i)=>v-east.points[index][i]*(i?world.h:world.w)))<1e-8);
}
const leg=followRiver(east,0,east.length,world);
assert.ok(estimateOnMap(world,leg.points,'boat',null,{...map,rivers:saved},leg.bends).unmatched<1e-8);
assert.equal(riverGroups(saved).length,1);
assert.equal(riverGroups(saved)[0].branches[0].id,'east');
assert.deepEqual(branch.points,[[.5,.3],[.7,.5],[.5,.7]]);
console.log('Branch junctions, channel crossings, main-channel edits, and boat travel passed.');
