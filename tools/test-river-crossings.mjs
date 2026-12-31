// Run with node tools/test-river-crossings.mjs.
import assert from 'node:assert/strict';
import {channelDescendants,editSites,reshapeRiver,riverGroups,saveChannel} from '../docs/river-channels.js';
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

// Nested branch stations refer to their immediate parent, even when rows
// arrive out of order. A sibling which happens to meet the fork is independent.
const nested={id:'mill',name:'Mill Stream',main_river_id:main.id,parent_channel_id:branch.id,
  width_ft:7,start_at:.25,rejoin_at:.75,points:[[.6,.4],[.8,.5],[.6,.6]],
  crossings:[{position:.5,type:'ford',delay_min:11}]};
const openFork={id:'mill-run',name:'Run',main_river_id:main.id,parent_channel_id:nested.id,
  width_ft:3,start_at:.25,rejoin_at:null,points:[[.7,.45],[.88,.58]],crossings:[]};
const sibling={id:'west',name:'West Channel',main_river_id:main.id,width_ft:22,start_at:.5,rejoin_at:null,
  points:[[.5,.5],[.43,.2]],crossings:[]};
const records=[openFork,sibling,nested,main,branch],group=riverGroups(records)[0];
assert.equal(riverGroups(records).length,1);
assert.deepEqual(group.branches.map(r=>r.id),['west','east','mill','mill-run']);
assert.equal(group.labels.get(openFork.id),'East Channel › Mill Stream › Run');
const children=channelDescendants(records,branch.id);
assert.deepEqual(children.map(r=>r.id),['mill','mill-run']);
const markedFork={...nested,crossings:[{position:0,type:'ferry',delay_min:17}]};
map.rivers=[markedFork,branch,main];
for(const ends of [[[110,40],[130,40]],[[130,40],[110,40]]]){
  assert.deepEqual(events(ends).map(e=>e.minutes),[17]);
}
const unrelated={...sibling,start_at:.125,points:[[.5,.2],[.7,.6]]};
map.rivers=[markedFork,unrelated,branch,main];
const coincident=events([[110,40],[130,40]]);
assert.equal(coincident.length,2);
assert.ok(coincident.some(e=>e.minutes===17));
assert.ok(coincident.some(e=>e.river==='River · West Channel'&&e.minutes===null));
map.rivers=[main,branch,nested];
assert.deepEqual(events([[90,50],[170,50]]).map(e=>e.minutes),[4,28,11]);

function changeCenterline(channel,all){
  const draft={...channel,branches:channelDescendants(all,channel.id)};
  const editor=new PathEditor(draft,{limit:128,closed:false,sites:attachCrossings({...draft,crossings:editSites(draft)},world)});
  editor.move({kind:'segment',index:0},[.46,.43]);editor.selected=0;editor.split();
  return saveChannel(all,reshapeRiver(draft,editor,world));
}
function checkAttachments(all){
  const paths=new Map(riverPaths({...map,rivers:all},world).map(path=>[path.id,path]));
  for(const item of all.filter(r=>r.main_river_id)){
    const parent=paths.get(item.parent_channel_id||item.main_river_id);
    for(const [station,point] of [[item.start_at,item.points[0]],[item.rejoin_at,item.points.at(-1)]]){
      if(station===null)continue;
      const [x,y]=pointAt(parent,station*parent.length);
      assert.ok(Math.hypot(x-point[0]*world.w,y-point[1]*world.h)<1e-7,item.name);
    }
  }
}
const fromMain=changeCenterline(main,records),fromBranch=changeCenterline(branch,records);
for(const edited of [fromMain,fromBranch]){
  checkAttachments(edited);
  assert.deepEqual(edited.map(r=>[r.id,r.width_ft,r.crossings.map(c=>[c.type,c.delay_min])]),
    records.map(r=>[r.id,r.width_ft,r.crossings.map(c=>[c.type,c.delay_min])]));
  assert.deepEqual(edited[0].points.at(-1),openFork.points.at(-1));
  assert.notDeepEqual(edited[0].points[0],openFork.points[0]);
  assert.ok(edited.every(r=>!('branches' in r)));
}
assert.deepEqual(fromBranch[1],sibling);
assert.deepEqual(fromBranch[3],main);
console.log('Nested channel selection, distinct crossings, and multi-generation junction edits passed.');
