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
  const r=sub(b,a),s=sub(d,c),offset=sub(c,a),den=cross(r,s);
  if(Math.abs(den)<1e-14)return null;
  const t=cross(offset,s)/den,u=cross(offset,r)/den;
  return t>=0&&t<=1&&u>=0&&u<=1?t:null;
}
export function validPolygon(p){
  if(!Array.isArray(p)||p.length<3||p.length>128)return false;
  if(!p.every(v=>Array.isArray(v)&&v.length===2&&v.every(n=>Number.isFinite(n)&&n>=0&&n<=1)))return false;
  if(new Set(p.map(v=>v.join(','))).size!==p.length)return false;
  if(Math.abs(p.reduce((sum,v,i)=>sum+cross(v,p[(i+1)%p.length]),0))<1e-10)return false;
  for(let i=0;i<p.length;i++)for(let j=i+2;j<p.length;j++){
    if(i===0&&j===p.length-1)continue;
    if(cut(p[i],p[i+1],p[j],p[(j+1)%p.length])!==null)return false;
  }
  return true;
}
// Split a route at every polygon boundary so a narrow crossing always contributes its full length.
export function terrainLeg(a,b,areas,channels=[]){
  const cuts=[0,1,...channels.flat()];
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
    legs.push({left,right,inRiver,kind:area?.kind??0,outside:mid.some(v=>v<0||v>1)});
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

// Routes and terrain share a campaign coordinate system independent of artwork.
export function estimateOnMap(world,points,mode,profileMode,map){
  if(!map?.miles_per_unit)return null;
  const factor=map.miles_per_unit;
  const route=pathMeasure(points),water=profileMode?profileMode.medium==='water':mode==='boat';
  const {channels,events}=scanRivers(route,riverPaths(map,world),factor,water);
  const boundary={kind:0,points:[[0,0],[1,0],[1,1],[0,1]]};
  const regions=[boundary,...map.areas],legacy=[1,1.35,1.28,1.8,1.18,1.65,1.3,1,1.8,1.45,1,1];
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
  let unmatched=0,outside=0,extraMiles=0,nextEvent=0;
  for(const [i,edge] of route.edges.entries()){
    const a=toCanvasFraction(edge.a,world),b=toCanvasFraction(edge.b,world);
    for(const leg of terrainLeg(a,b,regions,channels[i])){
      const start=edge.start+leg.left*edge.size,end=edge.start+leg.right*edge.size,miles=(end-start)*factor;
      const kind=leg.inRiver?(water?6:(waterKind(leg.kind)?0:leg.kind)):leg.kind;
      const matches=water===waterKind(kind);
      const cost=matches?costs[kind]:1;
      while(nextEvent<events.length&&events[nextEvent].at<=end+1e-9){
        const event=events[nextEvent++];
        event.workMiles=start*factor+extraMiles+Math.max(0,event.at-start)*factor*cost;
      }
      if(leg.outside)outside+=miles;
      else if(!matches)unmatched+=miles;
      else extraMiles+=miles*(cost-1);
    }
  }
  return {distance:route.length*factor,extraMiles,unmatched,outside,events,valid:unmatched<.02&&outside<.02};
}
