import {fromCanvasFraction,inArea,toCanvasFraction} from './map-geometry.js';
import {sampledPath} from './path-shape.js';
import {drawRivers,pointAt,projectPoint,riverPaths} from './rivers.js';
import {channelDescendants,riverGroups} from './river-channels.js';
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
    this.records=map.rivers||[];
    this.paths=riverPaths(map,world);
    this.groups=riverGroups(this.paths);
    this.hits=null;
    this.whole=false;
  }

  mount(root,actions) {
    this.bind(root,actions,{title:'Review Rivers',id:'reviewRiver',editLabel:'Edit Centerline',
      placeholder:this.groups.length?'Choose A River':'No Saved Rivers',choices:this.groups.map(({main})=>main.name+' · '+main.width_ft+' ft')});
    this.list.parentElement.insertAdjacentHTML('afterend','<label hidden>Channel<select id="reviewChannel"></select></label>');
    this.channelList=root.querySelector('#reviewChannel');
    this.channelList.onchange=()=>{
      const index=Number(this.channelList.value),group=this.group();
      this.whole=index<0;
      this.selected=this.whole?this.paths.indexOf(group.main):index;
      this.hits=null;
      actions.locate(this.frame());this.update();actions.redraw();
    };
    this.editButton.insertAdjacentHTML('beforebegin','<button type="button" class="btn" data-add>Add Branch</button><button type="button" class="btn" data-channel>Edit Channel</button>');
    this.addButton=root.querySelector('[data-add]');
    this.channelButton=root.querySelector('[data-channel]');
    this.addButton.onclick=()=>actions.addBranch(this.group(),this.paths[this.selected]);
    this.channelButton.onclick=()=>actions.channel(this.pathDraft());
    this.update();
  }

  group(){
    const r=this.paths[this.selected];
    return r && this.groups.find(g=>g.main.id===(r.main_river_id||r.id));
  }

  pathDraft(){
    const record=this.records[this.selected];
    return {...record,branches:channelDescendants(this.records,record.id)};
  }

  frame(){
    const group=this.group();
    if(!group)return [];
    const paths=this.whole?[group.main,...group.branches]:[this.paths[this.selected]];
    return paths.flatMap(p=>p.edges.length?[p.edges[0].a,...p.edges.map(e=>e.b)]:[]).map(p=>toCanvasFraction(p,this.world));
  }

  select(index) {
    const group=this.groups[index];
    this.selected=group?this.paths.indexOf(group.main):-1;
    this.whole=Boolean(group?.branches.length);
    if(!this.hits?.some(hit=>hit.index===this.selected))this.hits=null;
    return this.frame();
  }

  update(){
    super.update();
    const group=this.group(),multi=Boolean(group?.branches.length);
    this.list.value=String(group?this.groups.indexOf(group):-1);
    if(!this.channelList)return;
    this.channelList.parentElement.hidden=!multi;
    if(this.listedGroup!==group){
      this.listedGroup=group;
      this.channelList.replaceChildren(new Option('Whole River','-1'));
      if(group){
        this.channelList.add(new Option('Main Channel',String(this.paths.indexOf(group.main))));
        for(const branch of group.branches)this.channelList.add(new Option(group.labels.get(branch.id),String(this.paths.indexOf(branch))));
      }
    }
    this.channelList.value=String(this.whole?-1:this.selected);
    this.addButton.disabled=!group;
    this.editButton.disabled=!group||(this.whole&&multi);
    this.channelButton.disabled=this.editButton.disabled;
  }

  inspect(point,scale) {
    this.whole=false;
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
    const group=this.group();
    if(this.whole && group.branches.length)return group.main.name+' · '+(group.branches.length+1)+' channels. Choose a channel to inspect or edit it.';
    const n=river.crossings.length;
    const parts=[river.width_ft+' ft bank to bank',n+' marked '+(n===1?'crossing':'crossings')];
    if(group.branches.length)parts.unshift(river===group.main?'Main Channel':group.labels.get(river.id));
    const hit=this.hits?.find(h=>h.index===this.selected);
    for(const site of hit?.sites??[])parts.push(site.type+' · '+site.delay_min+' min');
    const nearby=this.hits?.filter(h=>h.index!==this.selected).map(h=>this.paths[h.index].name);
    if(nearby?.length)parts.push('Also nearby · '+nearby.join(', '));
    return parts.join(' · ');
  }

  draw(ctx,view) {
    const river=this.paths[this.selected];
    const group=this.group();
    const selected=new Set(this.whole&&group?[group.main,...group.branches]:[river]);
    drawRivers(ctx,view,this.paths.filter(p=>!selected.has(p)),null);
    for(const path of selected)if(path)drawRivers(ctx,view,[path],path.id,true);
  }
}
