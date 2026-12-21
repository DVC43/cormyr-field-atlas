// Positions along a river are measured in campaign canvas units, independent of zoom.
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const at=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
export function pathMeasure(points){
  let length=0;
  const edges=[];
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],v=sub(b,a),size=Math.hypot(...v);
    if(!size)continue;
    edges.push({a,b,size,start:length,unit:v.map(n=>n/size)});
    length+=size;
  }
  return {edges,length};
}
export function riverPaths(map,world){
  // The drawn square and the hit test share a footprint on the map.
  // Zooming or reopening a saved route must not change which crossing it uses.
  const markerHalf=Math.min(world.w,world.h)/240;
  return (map?.rivers||[]).map(river=>({...river,markerHalf,...pathMeasure(river.points.map(([x,y])=>[x*world.w,y*world.h])),
    radius:map.miles_per_unit?river.width_ft/(10560*map.miles_per_unit):0}));
}
export function projectPoint(path,p){
  let best=null;
  for(const e of path.edges){
    const offset=sub(p,e.a),along=clamp(dot(offset,e.unit),0,e.size);
    const point=at(e.a,e.b,along/e.size),distance=Math.hypot(...sub(p,point));
    if(!best||distance<best.distance)best={point,distance,station:e.start+along,side:Math.sign(cross(e.unit,offset))};
  }
  return best;
}
export function pointAt(path,station){
  const e=path.edges.find(e=>station<=e.start+e.size)||path.edges.at(-1);
  return at(e.a,e.b,clamp((station-e.start)/e.size,0,1));
}
export function followRiver(path,start,end){
  if(end<start)return followRiver(path,end,start).reverse();
  return [pointAt(path,start),...path.edges.filter(e=>e.start>start&&e.start<end).map(e=>e.a),pointAt(path,end)];
}
function merge(intervals){
  const result=[];
  for(const [a,b] of intervals.sort((x,y)=>x[0]-y[0])){
    const last=result.at(-1);
    if(last&&a<=last[1]+1e-10)last[1]=Math.max(last[1],b);
    else result.push([a,b]);
  }
  return result;
}
// Intersect with a segment's strip and its two round caps. This also catches
// channels far narrower than the spacing between route points.
function channelIntervals(e,r,a,b){
  if(Math.min(a[0],b[0])>Math.max(e.a[0],e.b[0])+r||Math.max(a[0],b[0])<Math.min(e.a[0],e.b[0])-r||
     Math.min(a[1],b[1])>Math.max(e.a[1],e.b[1])+r||Math.max(a[1],b[1])<Math.min(e.a[1],e.b[1])-r)return [];
  const v=sub(b,a),offset=sub(a,e.a),sq=dot(v,v),ranges=[];
  let lo=0,hi=1;
  for(const [origin,speed,min,max] of [[dot(offset,e.unit),dot(v,e.unit),0,e.size],[cross(e.unit,offset),cross(e.unit,v),-r,r]]){
    if(Math.abs(speed)<1e-14){if(origin<min||origin>max)hi=-1;continue}
    const p=(min-origin)/speed,q=(max-origin)/speed;
    lo=Math.max(lo,Math.min(p,q));hi=Math.min(hi,Math.max(p,q));
  }
  if(hi>lo)ranges.push([lo,hi]);
  for(const center of [e.a,e.b]){
    const offset=sub(center,a),near=dot(offset,v)/sq,perp=cross(offset,v);
    const halfSquared=(r*r-perp*perp/sq)/sq;
    if(halfSquared<=0)continue;
    const half=Math.sqrt(halfSquared),left=Math.max(0,near-half),right=Math.min(1,near+half);
    if(right>left)ranges.push([left,right]);
  }
  return ranges;
}
// Clip the approach and crossing against the marked square.
function crossingContact(route,enter,leave,center,half){
  let best=Infinity;
  for(const leg of route.edges){
    if(leg.start>leave)break;
    let lo=Math.max(0,enter-leg.start),hi=Math.min(leg.size,leave-leg.start);
    if(lo>hi)continue;
    for(let axis=0;axis<2;axis++){
      const v=leg.unit[axis],offset=center[axis]-leg.a[axis];
      if(Math.abs(v)<1e-14){
        if(Math.abs(offset)>half){hi=-1;break}
      }else{
        const a=(offset-half)/v,b=(offset+half)/v;
        lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));
      }
    }
    if(lo>hi)continue;
    const offset=sub(center,leg.a),nearest=clamp(dot(offset,leg.unit),lo,hi);
    best=Math.min(best,Math.hypot(offset[0]-nearest*leg.unit[0],offset[1]-nearest*leg.unit[1]));
  }
  return best;
}
function matchCrossing(route,river,hit,enter,leave,scale){
  const tolerance=Math.max(river.radius,50/(5280*scale));
  let selected=null,bestDistance=Infinity,bestAlong=Infinity;
  for(const site of river.crossings){
    const station=site.position*river.length,along=Math.abs(station-hit.station);
    // A site on a different reach of a winding river can be nearby on screen.
    if(along>leave-enter+tolerance+Math.SQRT2*river.markerHalf)continue;
    const center=pointAt(river,station);
    const approach=Math.SQRT2*river.markerHalf;
    const contact=crossingContact(route,enter-approach,leave+approach,center,river.markerHalf);
    if(!Number.isFinite(contact)&&along>tolerance)continue;
    if(contact<bestDistance||(contact===bestDistance&&along<bestAlong)){
      selected=site;bestDistance=contact;bestAlong=along;
    }
  }
  return selected;
}
export function scanRivers(route,rivers,scale,water){
  const channels=route.edges.map(()=>[]),events=[];
  for(const river of rivers){
    const wet=[],hits=[];
    for(const [i,leg] of route.edges.entries()){
      const ranges=[];
      for(const edge of river.edges){
        const intervals=channelIntervals(edge,river.radius,leg.a,leg.b);
        if(!intervals.length)continue;
        ranges.push(...intervals);
        if(water)continue;
        const den=cross(leg.unit,edge.unit);
        if(Math.abs(den)<1e-12)continue;
        const delta=sub(edge.a,leg.a),t=cross(delta,edge.unit)/den,u=cross(delta,leg.unit)/den;
        if(t>=-1e-9&&t<=leg.size+1e-9&&u>=-1e-9&&u<=edge.size+1e-9)
          hits.push({at:leg.start+clamp(t,0,leg.size),station:edge.start+clamp(u,0,edge.size)});
      }
      for(const [a,b] of merge(ranges)){
        channels[i].push([a,b]);
        if(!water)wet.push([leg.start+a*leg.size,leg.start+b*leg.size]);
      }
    }
    if(water)continue;
    hits.sort((a,b)=>a.at-b.at);
    for(const [enter,leave] of merge(wet)){
      if(enter<=1e-10||leave>=route.length-1e-10)continue;
      const near=projectPoint(river,pointAt(route,enter)),far=projectPoint(river,pointAt(route,leave));
      if(near.side*far.side>=0)continue;
      const hit=hits.find(h=>h.at>=enter-1e-9&&h.at<=leave+1e-9);
      if(!hit)continue;
      const marked=matchCrossing(route,river,hit,enter,leave,scale);
      events.push({at:hit.at,river:river.name,type:marked?.type,minutes:marked?.delay_min??null});
    }
  }
  return {channels:channels.map(merge),events:events.sort((a,b)=>a.at-b.at)};
}
export function drawRivers(ctx,view,rivers,selected){
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
  for(const river of rivers){
    if(!river.edges.length)continue;
    ctx.beginPath();ctx.moveTo(...view.project(...river.edges[0].a));
    for(const edge of river.edges)ctx.lineTo(...view.project(...edge.b));
    ctx.strokeStyle='#20769955';ctx.lineWidth=Math.max(2,2*river.radius*view.scale);ctx.stroke();
    ctx.strokeStyle=river.id===selected?'#074a75':'#286c86';ctx.lineWidth=1.5;ctx.stroke();
    for(const site of river.crossings){
      const [x,y]=view.project(...pointAt(river,site.position*river.length));
      ctx.strokeStyle='#67492e';ctx.lineWidth=1.5;
      const half=river.markerHalf*view.scale;
      ctx.fillStyle='#fff5ce80';ctx.fillRect(x-half,y-half,2*half,2*half);
      ctx.strokeRect(x-half,y-half,2*half,2*half);
      if(half>7){ctx.fillStyle='#67492e';ctx.fillRect(x-2,y-2,4,4)}

    }
  }
  ctx.restore();
}
