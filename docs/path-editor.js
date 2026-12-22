import {alongSegment,bendAt,segmentCount,splitSegment} from './path-shape.js';

export class PathEditor {
  constructor(shape,{closed,limit,sites=[]}){
    this.points=structuredClone(shape.points);
    this.bends=structuredClone(shape.bends||{});
    this.closed=closed;
    this.limit=limit;
    this.sites=sites;
    this.selected=null;
    this.history=[];
    this.revision=0;
  }
  remember(){
    this.revision++;
    this.history.push(structuredClone({points:this.points,bends:this.bends,sites:this.sites,selected:this.selected}));
    if(this.history.length>32)this.history.shift();
  }
  undo(){
    if(this.history.length){Object.assign(this,this.history.pop());this.revision++}
  }
  append(point){
    if(this.points.length>=this.limit)return false;
    this.remember();
    // Appending a polygon corner replaces the old closing edge with two straight edges.
    if(this.closed)delete this.bends[this.points.length-1];
    this.points.push(point);this.selected=null;
    return true;
  }
  split(){
    const i=this.selected;
    if(i===null||this.points.length>=this.limit)return;
    this.remember();
    splitSegment(this,i);
    for(const site of this.sites){
      if(site.segment>i)site.segment++;
      else if(site.segment===i){
        if(site.t>.5){site.segment++;site.t=2*site.t-1}
        else site.t*=2;
      }
    }
  }
  straighten(){
    if(this.selected===null||!bendAt(this,this.selected))return;
    this.remember();delete this.bends[this.selected];
  }
  move(handle,p){
    this.revision++;
    if(handle.kind==='point')this.points[handle.index]=p;
    else{
      const i=handle.index,a=this.points[i],b=this.points[(i+1)%this.points.length];
      this.bends[i]=p.map((v,axis)=>v-(a[axis]+b[axis])/2);
    }
  }
  handles(project,visit){
    for(let i=0;i<segmentCount(this.points,this.closed);i++)
      visit('segment',i,project(alongSegment(this,i,.5)));
    this.points.forEach((p,i)=>visit('point',i,project(p)));
  }
  hit(pixel,project,radius){
    let best=null,nearest=radius;
    this.handles(project,(kind,index,p)=>{
      const distance=Math.hypot(p[0]-pixel[0],p[1]-pixel[1]);
      if(distance<=nearest){best={kind,index};nearest=distance}
    });
    return best;
  }
  draw(ctx,project,pointIndex=null){
    this.handles(project,(kind,i,[x,y])=>{
      ctx.beginPath();
      const selected=kind==='point'?i===pointIndex:i===this.selected;
      if(kind==='point')ctx.arc(x,y,selected?6:4.5,0,Math.PI*2);
      else{ctx.moveTo(x,y-6);ctx.lineTo(x+6,y);ctx.lineTo(x,y+6);ctx.lineTo(x-6,y);ctx.closePath()}
      ctx.fillStyle=selected?'#ffc45b':kind==='point'?'#fffaf0':'#e5f2eb';
      ctx.strokeStyle=kind==='point'?'#9b4018':'#235a46';
      ctx.lineWidth=selected?2.5:1.7;ctx.fill();ctx.stroke();
    });
  }
}
