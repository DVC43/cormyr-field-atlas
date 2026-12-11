export const BIOMES=['Open lowland','Woodland','Moorland','Marsh','Foothills','Mountain','Fresh water','Inland sea','Escarpment','Desert'];
export const MODES={walk:{name:'On foot',pace:3},ride:{name:'Horseback',pace:5},boat:{name:'Boat',pace:4}};
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function segDistance(x,y,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy;const t=l?clamp(((x-a[0])*dx+(y-a[1])*dy)/l,0,1):0;return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy)}
function contains(x,y,pts){let inside=false;for(let i=0,j=pts.length-1;i<pts.length;j=i++){const [ax,ay]=pts[i],[bx,by]=pts[j];if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside}return inside}
export class World{
 constructor(geo,model,elev,biomes,landforms){this.landforms=landforms;this.geo=geo;this.model=model;this.w=model.width;this.h=model.height;this.cols=model.cols;this.rows=model.rows;this.elev=elev;this.biomes=biomes;this.feats=geo.features;this.grid=new Map();
   for(const f of this.feats){if(!['road','trail','river'].includes(f.kind))continue;for(let i=1;i<f.points.length;i++){const a=f.points[i-1],b=f.points[i];const box=[Math.min(a[0],b[0])-2,Math.min(a[1],b[1])-2,Math.max(a[0],b[0])+2,Math.max(a[1],b[1])+2];for(let y=Math.floor(box[1]/8);y<=Math.floor(box[3]/8);y++)for(let x=Math.floor(box[0]/8);x<=Math.floor(box[2]/8);x++){const k=x+','+y;if(!this.grid.has(k))this.grid.set(k,[]);this.grid.get(k).push({a,b,f})}}}
 }
 inside(x,y){return x>=0&&y>=0&&x<=this.w&&y<=this.h}
 coord(x,y){return [clamp(x/this.w*(this.cols-1),0,this.cols-1),clamp(y/this.h*(this.rows-1),0,this.rows-1)]}
 z(x,y){const [a,b]=this.coord(x,y),i=Math.floor(a),j=Math.floor(b),u=a-i,v=b-j,p=j*this.cols+i,q=Math.min(j+1,this.rows-1)*this.cols+i,di=i<this.cols-1?1:0;return ((1-u)*this.elev[p]+u*this.elev[p+di])*(1-v)+((1-u)*this.elev[q]+u*this.elev[q+di])*v}
 biome(x,y){const [a,b]=this.coord(x,y);return this.biomes[Math.round(b)*this.cols+Math.round(a)]}
 form(x,y){const [a,b]=this.coord(x,y);return this.landforms[Math.round(b)*this.cols+Math.round(a)]}
 surface(x,y){const b=this.biome(x,y),f=this.form(x,y);const form={0:"Lowland",4:"Foothills",5:"Mountain",8:"Escarpment"}[f];return form&&![0,4,5,6,7,8].includes(b)?BIOMES[b]+" · "+form.toLowerCase():BIOMES[b]}
 near(x,y){const matches={};for(const e of this.grid.get(Math.floor(x/8)+','+Math.floor(y/8))||[]){const d=segDistance(x,y,e.a,e.b);if(!matches[e.f.kind]||d<matches[e.f.kind].d)matches[e.f.kind]={d,f:e.f}}return matches}
 inspect(p){if(!this.inside(...p))return {name:"Outside Map B",biome:"Outside Map B",z:null};const [x,y]=p,b=this.biome(x,y),near=this.near(x,y);let f=this.feats.filter(f=>f.kind==='place'&&Math.hypot(x-f.points[0][0],y-f.points[0][1])<2).sort((a,b)=>Math.hypot(x-a.points[0][0],y-a.points[0][1])-Math.hypot(x-b.points[0][0],y-b.points[0][1]))[0];
  if(!f)f=['river','road','trail'].map(k=>near[k]).filter(e=>e&&e.d<.75).sort((a,b)=>a.d-b.d)[0]?.f;
  if(!f)f=this.feats.find(f=>['island','wood','marsh','moor','lake','sea','desert'].includes(f.kind)&&contains(x,y,f.points));
  if(!f){let d=5;for(const ridge of this.feats.filter(f=>['ridge','scarp'].includes(f.kind))){for(let i=1;i<ridge.points.length;i++){let m=segDistance(x,y,ridge.points[i-1],ridge.points[i]);if(m<d){d=m;f=ridge}}}}
  return {name:f?.name||BIOMES[b],biome:BIOMES[b],z:this.z(x,y)}
 }
 estimate(points,mode,pace){let distance=0,adjustment=0,unmatched=0,outside=0,ascent=0;const profile=[];
  if(points.length)profile.push([0,this.z(...points[0])]);
  for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],length=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!length)continue;const n=Math.max(1,Math.ceil(length/.45)),step=length/n;let prev=this.z(...a);
   for(let s=1;s<=n;s++){const t=(s-.5)/n,x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t,z=this.z(a[0]+(b[0]-a[0])*s/n,a[1]+(b[1]-a[1])*s/n);const dz=z-prev;prev=z;if(!this.inside(x,y)){outside+=step;distance+=step;continue}const k=this.biome(x,y),near=this.near(x,y);const road=near.road?.d<=.85,trail=near.trail?.d<=.65,river=near.river?.d<=Math.min(1.35,Math.max(.8,(near.river?.f.width||.3)/2+.5)),wet=[6,7].includes(k);let mult=1;
    if(mode==='boat'){if(!wet&&!river)unmatched+=step}
    else if(wet&&!road&&!trail&&!(k===6&&river)){unmatched+=step}
    else{const coverFactor=[1,1.35,1.28,1.8,1.18,1.65,1.3,1,1.8,1.45][k]||1;const gradeFactor=({4:1.18,5:1.65,8:1.8})[this.form(x,y)]||1;const landFactor=Math.max(coverFactor,gradeFactor);mult=road?1:trail?1+(landFactor-1)*.35:landFactor;const slope=Math.max(0,dz)/(5280*step);mult+=Math.min(1.5,slope*(mode==='ride'?7:5))*(road?.5:1);if(mode==='ride'&&!road&&!trail&&[1,3,5,8].includes(k))mult+=.15}
    distance+=step;ascent+=Math.max(0,dz);adjustment+=step/pace*(mult-1);profile.push([distance,z]);
   }
  }return {distance,base:distance/pace,adjustment,total:distance/pace+adjustment,unmatched,outside,ascent,profile,valid:unmatched<.02&&outside<.02}
 }
}
export function lengthOf(points){return points.reduce((d,p,i)=>d+(i?Math.hypot(p[0]-points[i-1][0],p[1]-points[i-1][1]):0),0)}
export function hours(n){const m=Math.round(n*60);return m<60?m+' min':Math.floor(m/60)+' h'+(m%60?' '+m%60+' min':'')}
