import {roadNetwork,roadIntervals,interpolate} from './roads.js';
import {sampledPath} from './path-shape.js';
import {pathMeasure,riverPaths,scanRivers} from './rivers.js';
import {originalTerrain,terrainDefault,terrainOverrides,waterKind} from './travel.js';
// All terrain polygons use fractions of the fixed campaign canvas width and height.
export function inArea([x,y],vertices){
  let inside=false;
  for(let i=0,j=vertices.length-1;i<vertices.length;j=i++){
    const [ax,ay]=vertices[i],[bx,by]=vertices[j];
    if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
  }
  return inside;
}
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
function cut(a,b,c,d){
  if(Math.max(a[0],b[0])<Math.min(c[0],d[0])||Math.max(c[0],d[0])<Math.min(a[0],b[0])||
     Math.max(a[1],b[1])<Math.min(c[1],d[1])||Math.max(c[1],d[1])<Math.min(a[1],b[1]))return null;
  const r=sub(b,a),s=sub(d,c),offset=sub(c,a),den=cross(r,s);
  if(Math.abs(den)<1e-14)return null;
  const t=cross(offset,s)/den,u=cross(offset,r)/den;
  return t>=0&&t<=1&&u>=0&&u<=1?t:null;
}
export function validPolygon(points,bends){
  if(!Array.isArray(points)||points.length<3||points.length>128)return false;
  const p=sampledPath({points,bends},true);
  if(!p.every(v=>Array.isArray(v)&&v.length===2&&v.every(n=>Number.isFinite(n)&&n>=0&&n<=1)))return false;
  if(new Set(p.map(v=>v.join(','))).size!==p.length)return false;
  if(Math.abs(p.reduce((sum,v,i)=>sum+cross(v,p[(i+1)%p.length]),0))<1e-10)return false;
  // Only test pairs whose bounding boxes overlap. Sampling a long curved
  // outline can produce many more edges than there are editable anchors.
  const edges=p.map((a,i)=>{
    const b=p[(i+1)%p.length];
    return {a,b,i,left:Math.min(a[0],b[0]),right:Math.max(a[0],b[0]),top:Math.min(a[1],b[1]),bottom:Math.max(a[1],b[1])};
  }).sort((a,b)=>a.left-b.left);
  for(let i=0;i<edges.length;i++){
    const e=edges[i];
    for(let j=i+1;j<edges.length&&edges[j].left<=e.right;j++){
      const f=edges[j],gap=Math.abs(e.i-f.i);
      if(gap===1||gap===p.length-1||e.top>f.bottom||f.top>e.bottom)continue;
      if(cut(e.a,e.b,f.a,f.b)!==null)return false;
      const dir=sub(e.b,e.a);
      if(cross(dir,sub(f.a,e.a))===0&&cross(dir,sub(f.b,e.a))===0)return false;
    }
  }
  return true;
}
// Split a route at every polygon boundary so a narrow crossing always contributes its full length.
export function terrainLeg(a,b,areas,channels=[],roads=[]){
  const cuts=[0,1,...channels.flat(),...roads.flat()];
  for(const area of areas){
    const vertices=area.points;
    for(let i=0;i<vertices.length;i++){
      const t=cut(a,b,vertices[i],vertices[(i+1)%vertices.length]);
      if(t!==null&&t>0&&t<1)cuts.push(t);
    }
  }
  const at=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  cuts.sort((x,y)=>x-y);
  const legs=[];
  for(let i=1;i<cuts.length;i++){
    const left=cuts[i-1],right=cuts[i];
    if(right-left<1e-12)continue;
    const mid=at((left+right)/2);
    const area=areas.findLast(region=>inArea(mid,region.points));
    const inRiver=channels.some(([a,b])=>(left+right)/2>=a&&(left+right)/2<=b);
    const onRoad=roads.some(([lo,hi])=>(left+right)/2>=lo&&(left+right)/2<=hi);
    legs.push({left,right,inRiver,onRoad,kind:area?.kind??0,outside:mid.some(v=>v<0||v>1)});
  }
  return legs;
}

export function toCanvasFraction([x,y],world){
  return [x/world.w,y/world.h];
}
export function fromCanvasFraction([x,y],world){
  return [x*world.w,y*world.h];
}
export function canvasDistance(a,b,world){
  return Math.hypot((a[0]-b[0])*world.w,(a[1]-b[1])*world.h);
}

function appendStretch(stretches,edge,leg){
  const left=interpolate(edge.a,edge.b,leg.left),right=interpolate(edge.a,edge.b,leg.right);
  const previous=stretches.at(-1),end=previous?.at(-1);
  if(end&&Math.hypot(left[0]-end[0],left[1]-end[1])<1e-8)previous.push(right);
  else stretches.push([left,right]);
}

// Routes and terrain share a campaign coordinate system independent of artwork.
export function estimateOnMap(world,points,mode,profileMode,map,bends){
  if(!map?.miles_per_unit)return null;
  const factor=map.miles_per_unit;
  const route=pathMeasure(sampledPath({points,bends},false,world)),water=profileMode?profileMode.medium==='water':mode==='boat';
  const {channels,events}=scanRivers(route,riverPaths(map,world),factor,water);
  const boundary={kind:0,points:[[0,0],[1,0],[1,1],[0,1]]};
  const regions=[boundary,...map.areas.map(a=>({...a,points:sampledPath(a,true)}))],legacy=[1,1.35,1.28,1.8,1.18,1.65,1.3,1,1.8,1.45,1,1];
  let costs=profileMode?.costs??legacy;
  if(map.terrain_types){
    const overrides=profileMode?terrainOverrides(profileMode):{};
    costs=map.terrain_types.map((type,i)=>{
      if(type.deleted)return 1;
      // Historic manual-speed routes retain their original estimates until reclassified.
      if(!profileMode&&originalTerrain[i]?.difficult===type.difficult)return legacy[i];
      return overrides[i]??terrainDefault(type,water?'water':'land');
    });
  }
  const network=roadNetwork(map.roads,world),showRoadMileage=!water&&Array.isArray(map.roads),offRoadSegments=[],difficultSegments=[];
  let roadMiles=0,unmatched=0,outside=0,extraMiles=0,nextEvent=0;
  for(const [i,edge] of route.edges.entries()){
    const a=toCanvasFraction(edge.a,world),b=toCanvasFraction(edge.b,world);
    const onRoad=showRoadMileage?roadIntervals(network,edge.a,edge.b):[];
    for(const leg of terrainLeg(a,b,regions,channels[i],onRoad)){
      const start=edge.start+leg.left*edge.size,end=edge.start+leg.right*edge.size,miles=(end-start)*factor;
      const kind=leg.inRiver?(water?6:(waterKind(leg.kind)?0:leg.kind)):leg.kind;
      const matches=water===waterKind(kind);
      const usingRoad=leg.onRoad&&matches&&!leg.outside;
      if(usingRoad)roadMiles+=miles;
      else if(showRoadMileage)appendStretch(offRoadSegments,edge,leg);
      const cost=matches&&!usingRoad?costs[kind]:1;
      if(!leg.outside&&cost>1)appendStretch(difficultSegments,edge,leg);
      while(nextEvent<events.length&&events[nextEvent].at<=end+1e-9){
        const event=events[nextEvent++];
        event.workMiles=start*factor+extraMiles+Math.max(0,event.at-start)*factor*cost;
      }
      if(leg.outside)outside+=miles;
      else if(!matches)unmatched+=miles;
      else extraMiles+=miles*(cost-1);
    }
  }
  return {distance:route.length*factor,extraMiles,unmatched,outside,events,showRoadMileage,roadMiles,offRoadSegments,difficultSegments,valid:unmatched<.02&&outside<.02};
}
