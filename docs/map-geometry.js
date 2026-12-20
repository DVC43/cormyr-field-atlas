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
export function terrainLeg(a,b,areas){
  const cuts=[0,1];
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
    legs.push({a:at(left),b:at(right),kind:area?.kind??null});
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
export function estimateOnMap(world,points,mode,pace,profileMode,map){
  if(!map?.miles_per_unit)return null;
  const factor=map.miles_per_unit;
  if(map.use_grid&&!map.areas.length)return world.estimate(points,mode,pace,profileMode,factor);
  const local=points.map(p=>toCanvasFraction(p,world));
  let distance=0,adjustment=0,unmatched=0,outside=0,ascent=0;
  const profile=[];
  // Older journal records can include points beyond the map.
  const boundary={kind:null,points:[[0,0],[1,0],[1,1],[0,1]]};
  const regions=[boundary,...map.areas];
  for(let i=1;i<local.length;i++)for(const leg of terrainLeg(local[i-1],local[i],regions)){
    const miles=canvasDistance(leg.a,leg.b,world)*factor;
    if(!miles)continue;
    const mid=leg.a.map((v,j)=>(v+leg.b[j])/2);
    if(mid.some(v=>v<0||v>1)){outside+=miles;distance+=miles;continue}
    if(map.use_grid){
      const segment=[fromCanvasFraction(leg.a,world),fromCanvasFraction(leg.b,world)];
      const stats=world.estimate(segment,mode,pace,profileMode,factor);
      for(const [d,h] of stats.profile)profile.push([distance+d,h]);
      ascent+=stats.ascent;
      if(leg.kind===null){adjustment+=stats.adjustment;unmatched+=stats.unmatched;distance+=miles;continue}
    }
    const kind=leg.kind??0,water=kind===6||kind===7;
    if((profileMode?profileMode.medium==='water':mode==='boat')!==water)unmatched+=miles;
    else adjustment+=miles/pace*((profileMode?.costs[kind]??([1,1.35,1.28,1.8,1.18,1.65,1.3,1,1.8,1.45,1,1][kind]))-1);
    distance+=miles;
  }
  const base=distance/pace;
  return {distance,base,adjustment,total:base+adjustment,unmatched,outside,ascent,profile,valid:unmatched<.02&&outside<.02};
}
