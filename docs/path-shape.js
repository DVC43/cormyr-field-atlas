// A bend is the offset of the visible midpoint from the chord midpoint, in
// the same coordinates as the anchors. Missing segments are exactly straight.
export function segmentCount(points,closed=false){
  return closed&&points.length>=3?points.length:Math.max(0,points.length-1);
}
export function bendAt(shape,index){
  const b=shape.bends?.[index];
  return Array.isArray(b)&&b.length===2&&b.every(Number.isFinite)?b:null;
}
export function shapeFields(points,bends){
  return Object.keys(bends||{}).length?{points,bends}:{points};
}
export function alongSegment(shape,index,t){
  const a=shape.points[index],b=shape.points[(index+1)%shape.points.length];
  const bend=bendAt(shape,index),weight=4*t*(1-t);
  return a.map((v,axis)=>v+(b[axis]-v)*t+(bend?.[axis]||0)*weight);
}
// The midpoint-to-chord error falls by 4 on each subdivision. A fixed map
// tolerance gives the same polyline for drawing, clipping and measuring at every zoom.
export function segmentSteps(shape,index,units){
  const b=bendAt(shape,index);
  if(!b)return 1;
  const offset=Math.max(Math.abs(b[0])/(units?.w||1),Math.abs(b[1])/(units?.h||1));
  return 2**Math.max(0,Math.min(7,Math.ceil(Math.log2(Math.sqrt(offset*16384)))));
}
export function sampledPath(shape,closed=false,units){
  const {points}=shape;
  if(!points.length||!Object.keys(shape.bends||{}).length)return points;
  const result=[points[0]];
  for(let i=0;i<segmentCount(points,closed);i++){
    const steps=segmentSteps(shape,i,units);
    for(let j=1;j<steps;j++)result.push(alongSegment(shape,i,j/steps));
    if(i+1<points.length)result.push(points[i+1]);
  }
  return result;
}
export function transformShape(shape,transform){
  const bends={};
  for(const key of Object.keys(shape.bends||{})){
    const bend=bendAt(shape,key);
    if(bend)bends[key]=transform(bend);
  }
  return shapeFields(shape.points.map(transform),bends);
}
// Split the quadratic at its midpoint. Both halves retain the exact shape.
export function splitSegment(shape,index){
  const point=alongSegment(shape,index,.5),bend=bendAt(shape,index);
  const bends={};
  for(const [key,value] of Object.entries(shape.bends||{})){
    const i=Number(key);
    if(i!==index)bends[i>index?i+1:i]=value;
  }
  if(bend)bends[index]=bends[index+1]=bend.map(v=>v/4);
  shape.points.splice(index+1,0,point);
  shape.bends=bends;
}
