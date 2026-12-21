import assert from 'node:assert/strict';
import {estimateOnMap} from '../docs/map-geometry.js';
import {journey,landCosts,originalTerrain} from '../docs/travel.js';

const world={w:100,h:100},points=[[0,50],[100,50]];
const area={kind:12,points:[[.25,.1],[.75,.1],[.75,.9],[.25,.9]]};
const map={miles_per_unit:1,terrain_types:[...originalTerrain,{name:'Deep bog',difficult:true}],areas:[area],rivers:[]};
const walk={id:'walk',name:'On foot',medium:'land',mph:3,use_paces:true,costs:[...landCosts]};
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,actual+' differs from '+expected);
const extra=mode=>estimateOnMap(world,points,'walk',mode,map).extraMiles;
near(extra(walk),50);
const ranger=journey({...walk,terrain_overrides:{12:1}}).profile;
near(extra(ranger),0);
map.terrain_types[12]={name:'Reed beds',difficult:false};
near(extra(walk),0);
near(extra({...walk,terrain_overrides:{12:2.5}}),75);

area.kind=3;
const adjusted=structuredClone(walk);
adjusted.costs[3]=1.5;
near(extra(adjusted),25);
const pinned=journey({...walk,terrain_overrides:{3:2}}).profile;
map.terrain_types[3]={name:'Salt marsh',difficult:false};
near(extra(walk),0);
near(extra(pinned),50);
near(extra(adjusted),25);
area.kind=6;
near(estimateOnMap(world,points,'walk',walk,map).unmatched,50);

// Deletion exposes the surviving area underneath and ignores obsolete saved
// overrides, including when a new terrain later has the same display name.
map.areas=[{...area,kind:1},{...area,kind:12}];
const oldMode=journey({...walk,terrain_overrides:{12:4}}).profile;
near(extra(oldMode),150);
map.areas.pop();
map.terrain_types[12]={deleted:true};
near(extra(oldMode),50);
map.terrain_types.push({name:'Reed beds',difficult:false});
map.areas[0].kind=13;
near(extra(oldMode),0);

map.areas=[];
map.terrain_types[0]={deleted:true};
map.terrain_types[6]={deleted:true};
const legacyCosts=[...landCosts];legacyCosts[0]=4;legacyCosts[6]=3;
near(extra({...walk,costs:legacyCosts}),0);
map.rivers=[{id:'r',name:'River',width_ft:50,points:[[0,.5],[1,.5]],crossings:[]}];
const boat=estimateOnMap(world,points,'boat',{...walk,medium:'water',costs:legacyCosts},map);
assert.ok(boat.valid);near(boat.extraMiles,0);
console.log('Terrain defaults, overrides, deletion, route recalculation and water travel passed.');
