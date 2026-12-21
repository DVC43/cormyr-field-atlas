import assert from 'node:assert/strict';
import {PathEditor} from '../docs/path-editor.js';
import {alongSegment,sampledPath,transformShape} from '../docs/path-shape.js';
import {validPolygon,estimateOnMap} from '../docs/map-geometry.js';
import {attachCrossings,placeCrossings,riverPaths,pathMeasure,pointAt,followRiver} from '../docs/rivers.js';

const near=(actual,expected,tol=1e-8)=>assert.ok(Math.abs(actual-expected)<tol,`${actual} differs from ${expected}`);
const world={w:200,h:100},toWorld=p=>[p[0]*world.w,p[1]*world.h];
const map={areas:[],rivers:[],miles_per_unit:1};
const estimate=(shape,mode='walk')=>estimateOnMap(world,shape.points,mode,null,map,shape.bends);
const route={points:[[20,50],[180,50]],bends:{0:[0,-30]}};
assert.ok(estimate(route).distance>170);
near(estimate(route).distance,pathMeasure(sampledPath(route,false,world)).length);
near(estimate({points:route.points}).distance,160);

// Bend the closing edge of an area into a straight route. The chord misses it.
const polygon={kind:3,points:[[.3,.2],[.7,.2],[.7,.6],[.3,.6]],bends:{3:[-.15,0]}};
map.areas=[polygon];
const across={points:[[30,40],[55,40]]};
near(estimate(across).extraMiles,25*.8);
assert.ok(validPolygon(polygon.points,polygon.bends));
assert.equal(validPolygon(polygon.points,{3:[.5,0]}),false);
const border=new PathEditor(polygon,{closed:true,limit:128});
border.selected=3;border.split();
assert.equal(border.points.length,5);
for(const t of [0,.25,.5,.75,1]){
  const i=t>.5?4:3,u=t>.5?2*t-1:2*t;
  alongSegment(border,i,u).forEach((v,a)=>near(v,alongSegment(polygon,3,t)[a]));
}
border.undo();assert.deepEqual(border.points,polygon.points);
border.straighten();assert.deepEqual(sampledPath(border,true),polygon.points);
border.undo();border.remember();border.move({kind:'point',index:0},[.4,.1]);
assert.deepEqual(border.points[0],[.4,.1]);border.undo();
assert.deepEqual(border.points,polygon.points);

// The curve crosses a river that its chord misses; the bridge needs no waypoint.
map.areas=[];
const river={id:'r',name:'River',width_ft:20,points:[[.5,.1],[.5,.3]],crossings:[{type:'bridge',delay_min:15,position:.5}]};
map.rivers=[river];
assert.deepEqual(estimate({points:route.points}).events,[]);
assert.deepEqual(estimate(route).events.map(e=>[e.type,e.minutes]),[['bridge',15]]);
// Move the river and split its original reach. All three marks keep their
// identity, original ordering and position on the curve through both operations.
river.points=[[.4,.1],[.4,.9],[.4001,.9],[.4001,.1]];
river.crossings=[{type:'bridge',delay_min:12,position:.125},{type:'ford',delay_min:4,position:.25},{type:'ferry',delay_min:45,position:.80}];
const editor=new PathEditor(river,{limit:128,closed:false,sites:attachCrossings(river,world)});
editor.selected=0;editor.move({kind:'segment',index:0},[.55,.5]);
function withSites(){
  const r={...river,points:editor.points,bends:editor.bends,crossings:placeCrossings(editor,editor.sites,world)};
  const [path]=riverPaths({...map,rivers:[r]},world);
  return {r,path,marks:r.crossings.map(c=>pointAt(path,c.position*path.length))};
}
const moved=withSites();editor.split();const split=withSites();
split.marks.forEach((p,i)=>p.forEach((v,axis)=>near(v,moved.marks[i][axis])));
near(split.marks[2][0],.4001*world.w);
assert.deepEqual(split.r.crossings.map(c=>[c.type,c.delay_min]),[['bridge',12],['ford',4],['ferry',45]]);
map.rivers=[split.r];
const forward=followRiver(split.path,0,split.path.length,world),back=followRiver(split.path,split.path.length,0,world);
assert.deepEqual(back.points,forward.points.slice().reverse());
assert.equal(forward.points.length,split.r.points.length);
for(const shape of [forward,back]){
  const boat=estimate(shape,'boat');
  near(boat.distance,split.path.length);near(boat.unmatched,0);
  assert.deepEqual(boat.events,[]);
}
const end=split.path.length*.73,start=split.path.length*.07;
for(const [a,b] of [[start,end],[end,start]]){
  const stats=estimate(followRiver(split.path,a,b,world),'boat');
  near(stats.distance,end-start);near(stats.unmatched,0);
}
const routeShape=transformShape({points:editor.points,bends:editor.bends},toWorld);
near(estimate(routeShape,'boat').distance,split.path.length);
near(estimate(routeShape,'boat').unmatched,0);
console.log('Curve editing, closing edges, distance, difficult terrain, marked crossings and boat travel passed.');
