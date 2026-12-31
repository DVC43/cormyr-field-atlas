import {fromCanvasFraction,inArea,toCanvasFraction} from './map-geometry.js';
import {sampledPath} from './path-shape.js';
import {drawRivers,pointAt,projectPoint,riverPaths} from './rivers.js';
import {originalTerrain} from './travel.js';

class ReviewPanel {
  constructor() { this.selected=-1; }

  bind(root,{locate,edit,done,redraw},{title,id,choices,placeholder,editLabel}) {
    root.innerHTML='<label><strong></strong><select></select></label><p class="hint" role="status"></p>'+
      '<div class="btnrow"><button type="button" class="btn" data-edit></button>'+
      '<button type="button" class="btn" data-done>Done</button></div>';
    root.querySelector('strong').textContent=title;
    this.list=root.querySelector('select');
    this.list.id=id;
    this.status=root.querySelector('[role=status]');
    this.editButton=root.querySelector('[data-edit]');
    this.editButton.textContent=editLabel;
    this.list.add(new Option(placeholder,'-1'));
    choices.forEach((label,i)=>this.list.add(new Option(label,String(i))));
    this.list.onchange=()=>{
      this.selected=Number(this.list.value);
      const points=this.select(this.selected);
      if(points?.length)locate(points);
      this.update();
      redraw();
    };
    this.editButton.onclick=()=>{if(this.selected>=0)edit(this.selected)};
    root.querySelector('[data-done]').onclick=done;
    this.update();
    this.list.focus({preventScroll:true});
  }

  update() {
    this.list.value=String(this.selected);
    this.editButton.disabled=this.selected<0;
    this.status.textContent=this.description();
  }
}

export class TerrainReview extends ReviewPanel {
  constructor(map) {
    super();
    this.types=map.terrain_types??originalTerrain;
    this.areas=map.areas.map(area=>({...area,points:sampledPath(area,true)}));
    this.point=null;
    this.hits=[];
  }

  label(area) {
    return area.name+' · '+this.types[area.kind].name;
  }

  mount(root,actions) {
    this.bind(root,actions,{title:'Review Terrain Areas',id:'reviewRegion',editLabel:'Edit Boundary',
      placeholder:this.areas.length?'Choose A Terrain Area':'No Saved Terrain Areas',choices:this.areas.map(area=>this.label(area))});
  }

  select(index) {
    if(!this.hits.includes(index)){this.point=null;this.hits=[]}
    return this.areas[index]?.points;
  }

  inspect(point) {
    this.point=point;
    this.hits=[];
    this.areas.forEach((area,i)=>{if(inArea(point,area.points))this.hits.push(i)});
    // Travel uses the last containing polygon in saved order, including on curved boundaries.
    this.selected=this.hits.at(-1)??-1;
    this.update();
  }

  description() {
    if(!this.point)return 'Select a point on the map to inspect terrain. Where areas overlap, the last listed takes priority.';
    if(!this.hits.length){
      const ground=this.types[0];
      return 'Unpainted ground · '+(ground.deleted?'Ordinary land (1×)':ground.name);
    }
    const labels=this.hits.map(i=>this.label(this.areas[i]));
    const winner=labels.pop();
    return labels.length?winner+' takes priority here over '+labels.reverse().join(', ')+'.':'Terrain here · '+winner;
  }
}

export class RiverReview extends ReviewPanel {
  constructor(map,world) {
    super();
    this.world=world;
    this.paths=riverPaths(map,world);
    this.hits=null;
  }

  mount(root,actions) {
    this.bind(root,actions,{title:'Review Rivers',id:'reviewRiver',editLabel:'Edit Centerline',
      placeholder:this.paths.length?'Choose A River':'No Saved Rivers',choices:this.paths.map(r=>r.name+' · '+r.width_ft+' ft')});
  }

  select(index) {
    if(!this.hits?.some(hit=>hit.index===index))this.hits=null;
    const edges=this.paths[index]?.edges;
    if(!edges?.length)return [];
    return [edges[0].a,...edges.map(e=>e.b)].map(p=>toCanvasFraction(p,this.world));
  }

  inspect(point,scale) {
    const p=fromCanvasFraction(point,this.world),tolerance=12/scale;
    this.hits=[];
    for(const [index,river] of this.paths.entries()){
      const hit=projectPoint(river,p);
      if(!hit)continue;
      const half=Math.max(river.markerHalf,3/scale);
      if(hit.distance>Math.max(river.radius,tolerance,Math.SQRT2*half))continue;
      const sites=river.crossings.filter(site=>{
        const center=pointAt(river,site.position*river.length);
        return Math.abs(center[0]-p[0])<=half && Math.abs(center[1]-p[1])<=half;
      });
      if(sites.length || hit.distance<=Math.max(river.radius,tolerance))this.hits.push({index,distance:hit.distance,sites});
    }
    // A marked crossing is a deliberate target. Otherwise use the nearest centerline.
    this.hits.sort((a,b)=>Number(Boolean(b.sites.length))-Number(Boolean(a.sites.length))||a.distance-b.distance);
    this.selected=this.hits[0]?.index??-1;
    this.update();
  }

  description() {
    const river=this.paths[this.selected];
    if(!river)return this.hits?'No mapped river here.':'Select a river from the list or on the map. Select a marked crossing to see its delay.';
    const n=river.crossings.length;
    const parts=[river.width_ft+' ft bank to bank',n+' marked '+(n===1?'crossing':'crossings')];
    const hit=this.hits?.find(h=>h.index===this.selected);
    for(const site of hit?.sites??[])parts.push(site.type+' · '+site.delay_min+' min');
    const nearby=this.hits?.filter(h=>h.index!==this.selected).map(h=>this.paths[h.index].name);
    if(nearby?.length)parts.push('Also nearby · '+nearby.join(', '));
    return parts.join(' · ');
  }

  draw(ctx,view) {
    const river=this.paths[this.selected];
    const ordered=river?[...this.paths.filter(r=>r!==river),river]:this.paths;
    drawRivers(ctx,view,ordered,river?.id,true);
  }
}
