import assert from 'node:assert/strict';
import {roadNetwork,planTrip,roadIntervals} from '../docs/roads.js';
import {estimateOnMap} from '../docs/map-geometry.js';
import {landCosts} from '../docs/travel.js';
const world={w:100,h:100};
const road=(id,kind,points,bends)=>({id,kind,points:points.map(p=>p.map(n=>n/100)),bends});
const ways=[road('west','highway',[[0,50],[75,50]]),road('north','trail',[[50,20],[50,80]])];
const blanket={kind:1,points:[[0,0],[1,0],[1,1],[0,1]]};
const settings={miles_per_unit:1,areas:[blanket],rivers:[],roads:ways};
const walker={medium:'land',costs:[...landCosts]};
const estimate=(points,map=settings,mode=walker)=>estimateOnMap(world,points,'walk',mode,map);
function near(actual,want){assert.ok(Math.abs(actual-want)<1e-6,actual+' vs '+want)}
const net=roadNetwork(ways,world);
const trip=planTrip(net,[5,48],[52,78]);
assert.deepEqual(trip,[[5,48],[5,50],[50,50],[50,78],[52,78]]);
near(estimate(trip).extraMiles,4);near(estimate(trip).roadMiles,73);
near(estimate([[0,40],[0,60]]).roadMiles,0);
near(estimate([[0,50],[100,50]]).extraMiles,25);
near(estimate([[0,50],[100,50]],{...settings,roads:[]}).extraMiles,100);
// Mark only the sections that contribute extra travel time, even when a road
// ends inside a difficult area or a route enters and leaves the same area.
const woodland={kind:1,points:[[.2,.2],[.8,.2],[.8,.8],[.2,.8]]};
const varied={...settings,areas:[woodland],roads:[road('forest-road','road',[[30,50],[60,50]])]};
const line=[[0,50],[100,50]];
assert.deepEqual(estimate(line,varied).difficultSegments,[[[20,50],[30,50]],[[60,50],[80,50]]]);
assert.deepEqual(estimate(line,varied,{...walker,costs:walker.costs.map(()=>1)}).difficultSegments,[]);
assert.deepEqual(estimate(line,varied,{...walker,medium:'water'}).difficultSegments,[]);
const offMap=estimate([[-10,10],[10,10]],{...settings,areas:[]},{...walker,costs:walker.costs.map(()=>2)});
assert.deepEqual(offMap.difficultSegments,[[[0,10],[10,10]]]);
const curved=estimateOnMap(world,[[0,10],[100,10]],'walk',walker,varied,{0:[0,35]});
const highlighted=curved.difficultSegments.flatMap(path=>path.slice(1).map((p,i)=>Math.hypot(p[0]-path[i][0],p[1]-path[i][1])));
assert.ok(highlighted.length>1);near(highlighted.reduce((sum,n)=>sum+n,0),curved.extraMiles);
assert.deepEqual(planTrip(roadNetwork([],world),[2,3],[7,8]),[[2,3],[7,8]]);
assert.throws(()=>planTrip(net,[3,3],[3,3]),/different/);
const islands=[road('a','road',[[0,10],[10,10]]),road('b','trail',[[18,10],[30,10]]),road('c','highway',[[40,10],[50,10]])];
const joined=planTrip(roadNetwork(islands,world),[0,10],[50,10]);
near(estimate(joined,{...settings,roads:islands}).roadMiles,32);
near(estimate(joined,{...settings,roads:islands}).extraMiles,18);
const curve=[road('arc','road',[[10,20],[90,20]],{0:[0,.2]})];
const arced=planTrip(roadNetwork(curve,world),[10,20],[90,20]);
assert.ok(arced.some(p=>p[1]===40));
near(estimate(arced,{...settings,roads:curve}).extraMiles,0);
const overlap=[road('first','road',[[0,50],[60,50]]),road('second','road',[[90,50],[40,50]])];
near(estimate(planTrip(roadNetwork(overlap,world),[10,50],[85,50]),{...settings,roads:overlap}).roadMiles,75);
assert.deepEqual(roadIntervals(net,[0,48],[40,48]),[]);
const river={id:'river',name:'River',width_ft:200,points:[[.4,0],[.4,1]],crossings:[{type:'bridge',position:.5,delay_min:20}]};
const across=estimate([[0,50],[70,50]],{...settings,rivers:[river]});
assert.deepEqual(across.events.map(e=>[e.type,e.minutes]),[['bridge',20]]);near(across.extraMiles,0);
assert.equal(estimate([[0,50],[70,50]],{...settings,rivers:[{...river,crossings:[]}]}).events[0].minutes,null);
const lake={...settings,areas:[{...blanket,kind:6}]};
near(estimate([[0,50],[70,50]],lake).unmatched,70);
near(estimate([[0,50],[70,50]],lake,{medium:'water',costs:[...landCosts]}).roadMiles,0);
// A placed icon and a snapped anchor use exactly the same map fractions. Check
// both travel directions on a non-square map, including a bend at a mid-road stop.
const atlas={w:1013,h:769}, anchors=[[.2314,.4453],[.5271,.3625],[.8147,.6191]];
const canvas=([x,y])=>[x*atlas.w,y*atlas.h];
for(const kind of ['highway','road','trail']){
  const roads=[{id:'kings-way',kind,points:anchors,bends:{0:[-.01,.038]}}];
  const network=roadNetwork(roads,atlas),map={...settings,roads};
  for(const [origin,destination] of [[0,1],[1,0],[1,2],[2,1],[0,2],[2,0]]){
    const start=canvas(anchors[origin]),end=canvas(anchors[destination]);
    const path=planTrip(network,start,end);
    assert.deepEqual(path[0],start);assert.deepEqual(path.at(-1),end);
    const stats=estimateOnMap(atlas,path,'walk',walker,map);
    near(stats.distance,stats.roadMiles);assert.deepEqual(stats.offRoadSegments,[]);
  }
  const stop=canvas(anchors[2]),away=[stop[0],stop[1]+5];
  const path=planTrip(network,canvas(anchors[1]),away);
  const stats=estimateOnMap(atlas,path,'walk',walker,map);
  near(stats.distance-stats.roadMiles,5);
}
console.log('Road routing, disconnected networks, road costs, boats, and crossings verified.');
