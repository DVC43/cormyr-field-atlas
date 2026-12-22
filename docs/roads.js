import {sampledPath} from './path-shape.js';

export const roadKinds={highway:'Highway',road:'Road',trail:'Trail'};
export const roadInk='#653979';
const minus=(p,q)=>[p[0]-q[0],p[1]-q[1]];
const dot=(p,q)=>p[0]*q[0]+p[1]*q[1];
const cross=(p,q)=>p[0]*q[1]-p[1]*q[0];
const distance=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
export const interpolate=(p,q,t)=>[p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])];
const clamp=t=>Math.max(0,Math.min(1,t));
const empty=[],cache=new WeakMap();

// Index the same sampled centerlines used for painting, travel, and junctions in
// fixed map coordinates. Pan, zoom, and hiding the layer do not affect routing.
export function roadNetwork(roads,world){
  roads=roads||empty;
  const old=cache.get(roads);
  if(old&&old.w===world.w&&old.h===world.h)return old;
  const cell=Math.max(world.w,world.h)/32,bins=new Map(),edges=[],paths=[];
  const tolerance=Math.min(world.w,world.h)/1200;
  function cells(a,b,pad,visit){
    const lo=a.map((n,i)=>Math.floor((Math.min(n,b[i])-pad)/cell));
    const hi=a.map((n,i)=>Math.floor((Math.max(n,b[i])+pad)/cell));
    // A saved point may be outside the map. Index cells exist only on the canvas.
    for(let x=Math.max(0,lo[0]);x<=Math.min(32,hi[0]);x++)
      for(let y=Math.max(0,lo[1]);y<=Math.min(32,hi[1]);y++)visit(x*33+y);
  }
  function nearby(a,b,pad=0){
    const found=new Set();
    cells(a,b,pad,k=>{for(const edge of bins.get(k)||[])found.add(edge)});
    return found;
  }
  for(const road of roads){
    const points=sampledPath(road).map(([x,y])=>[x*world.w,y*world.h]);
    paths.push({road,points});
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],size=distance(a,b);
      if(size<1e-9)continue;
      const v=minus(b,a),edge={a,b,v,size,id:edges.length,roadId:road.id};
      edges.push(edge);
      cells(a,b,0,k=>{if(!bins.has(k))bins.set(k,[]);bins.get(k).push(edge)});
    }
  }
  const network={w:world.w,h:world.h,paths,edges,nearby,tolerance};
  cache.set(roads,network);return network;
}
function projection(edge,point){
  const t=clamp(dot(minus(point,edge.a),edge.v)/(edge.size**2));
  const at=interpolate(edge.a,edge.b,t);
  return {edge,at,t,gap:distance(point,at)};
}
export function closestRoad(edges,point){
  let best=null;
  for(const edge of edges){
    const hit=projection(edge,point);
    if(!best||hit.gap<best.gap)best=hit;
  }
  return best;
}

// Intersect an aligned route leg with each centerline's narrow strip. A
// perpendicular crossing contributes no road distance, even on a short route.
export function roadIntervals(network,a,b){
  const v=minus(b,a),size=Math.hypot(...v),ranges=[];
  if(!size||!network.edges.length)return ranges;
  for(const e of network.nearby(a,b,network.tolerance)){
    if(Math.abs(dot(v,e.v))<.95*size*e.size)continue;
    const offset=minus(a,e.a);
    let lo=0,hi=1;
    const clip=(start,rate,min,max)=>{
      if(Math.abs(rate)<1e-12)return start>=min&&start<=max;
      const t0=(min-start)/rate,t1=(max-start)/rate;
      lo=Math.max(lo,Math.min(t0,t1));hi=Math.min(hi,Math.max(t0,t1));
      return hi>lo;
    };
    if(clip(dot(offset,e.v)/e.size,dot(v,e.v)/e.size,0,e.size)&&
      clip(cross(e.v,offset)/e.size,cross(e.v,v)/e.size,-network.tolerance,network.tolerance))ranges.push([lo,hi]);
  }
  const merged=[];
  for(const range of ranges.sort((p,q)=>p[0]-q[0])){
    const last=merged.at(-1);
    if(last&&range[0]<=last[1]+1e-10)last[1]=Math.max(last[1],range[1]);
    else merged.push(range);
  }
  return merged;
}

export function snapToRoad(network,point,scale,exclude){
  const reach=Math.min(9/scale,Math.min(network.w,network.h)/200);
  const edges=[...network.nearby(point,point,reach)].filter(e=>e.roadId!==exclude);
  const hit=closestRoad(edges,point);
  return hit&&hit.gap<=reach?hit.at:point;
}

function junctions(e,f,add){
  const offset=minus(f.a,e.a),den=cross(e.v,f.v),eps=1e-9;
  if(Math.abs(den)>1e-12*e.size*f.size){
    const t=cross(offset,f.v)/den,u=cross(offset,e.v)/den;
    if(t>=-eps&&t<=1+eps&&u>=-eps&&u<=1+eps)add(clamp(t),clamp(u),interpolate(e.a,e.b,clamp(t)));
  }else if(Math.abs(cross(offset,e.v))<eps*e.size){
    // Overlapping collinear roads also share junctions at their overlap ends.
    for(const [point,t] of [[e.a,0],[e.b,1]]){
      const hit=projection(f,point);if(hit.gap<eps)add(t,hit.t,point);
    }
    for(const [point,u] of [[f.a,0],[f.b,1]]){
      const hit=projection(e,point);if(hit.gap<eps)add(hit.t,u,point);
    }
  }
}

const better=(a,b)=>a.off<b.off-1e-8||(Math.abs(a.off-b.off)<1e-8&&a.total<b.total);
function shortestPath(nodes,start,end){
  // Prefer the least off-road travel, then the shorter total itinerary.
  const best=new Map(),heap=[];
  function push(item){
    let i=heap.length;heap.push(item);
    while(i){const parent=(i-1)>>1;if(!better(item,heap[parent]))break;heap[i]=heap[parent];i=parent}
    heap[i]=item;
  }
  function pop(){
    const first=heap[0],last=heap.pop();
    if(heap.length){
      let i=0;
      while(2*i+1<heap.length){
        let child=2*i+1;if(child+1<heap.length&&better(heap[child+1],heap[child]))child++;
        if(!better(heap[child],last))break;
        heap[i]=heap[child];i=child;
      }
      heap[i]=last;
    }
    return first;
  }
  const initial={id:start,off:0,total:0,previous:null};
  best.set(start,initial);push(initial);
  while(heap.length){
    const here=pop();
    if(best.get(here.id)!==here)continue;
    if(here.id===end){
      const points=[];
      for(let step=here;step;step=step.previous)points.push(nodes[step.id].point);
      return points.reverse();
    }
    for(const link of nodes[here.id].links){
      const step={id:link.id,off:here.off+(link.off?link.length:0),total:here.total+link.length,previous:here};
      if(!best.has(link.id)||better(step,best.get(link.id))){best.set(link.id,step);push(step)}
    }
  }
}
export function planTrip(network,from,to){
  if(distance(from,to)<1e-7)throw new Error('Choose two different map positions.');
  if(!network.edges.length)return [from,to];
  const nodes=[],byPoint=new Map(),cuts=network.edges.map(()=>[]);
  function node(point){
    const key=point.map(n=>Math.round(n*1e7)).join(',');
    if(!byPoint.has(key)){byPoint.set(key,nodes.length);nodes.push({point,links:[]})}
    return byPoint.get(key);
  }
  function link(a,b,off=false){
    if(a===b)return;
    const length=distance(nodes[a].point,nodes[b].point);
    nodes[a].links.push({id:b,off,length});nodes[b].links.push({id:a,off,length});
  }
  for(const e of network.edges){
    cuts[e.id].push([0,node(e.a)],[1,node(e.b)]);
    for(const f of network.nearby(e.a,e.b)){
      if(f.id>=e.id)continue;
      junctions(e,f,(t,u,point)=>{
        const id=node(point);cuts[e.id].push([t,id]);cuts[f.id].push([u,id]);
      });
    }
  }
  const access=[from,to].map(point=>{
    const hit=closestRoad(network.edges,point),id=node(hit.at);
    cuts[hit.edge.id].push([hit.t,id]);return id;
  });
  for(const parts of cuts){
    parts.sort((a,b)=>a[0]-b[0]);
    for(let i=1;i<parts.length;i++)link(parts[i-1][1],parts[i][1]);
  }
  // Islands separated by an unmapped gap can be joined by an editable
  // overland leg between road ends. A gap is never recorded as a new road.
  const group=new Map();
  for(let i=0;i<nodes.length;i++){
    if(group.has(i))continue;
    const pending=[i];group.set(i,i);
    while(pending.length){
      for(const {id} of nodes[pending.pop()].links)if(!group.has(id)){pending.push(id);group.set(id,i)}
    }
  }
  if(group.get(access[0])!==group.get(access[1])){
    const ends=[...new Set(network.paths.flatMap(p=>[node(p.points[0]),node(p.points.at(-1))]))];
    for(let i=0;i<ends.length;i++)for(let j=0;j<i;j++){
      if(group.get(ends[i])!==group.get(ends[j]))link(ends[i],ends[j],true);
    }
  }
  const start=node(from),end=node(to);
  link(start,access[0],true);link(end,access[1],true);link(start,end,true);
  const points=shortestPath(nodes,start,end);
  if(points.length>4000)throw new Error('Plan a shorter leg. A journal route can contain up to 4,000 points.');
  return points;
}
