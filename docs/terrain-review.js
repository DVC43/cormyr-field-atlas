import {inArea} from './map-geometry.js';
import {sampledPath} from './path-shape.js';
import {originalTerrain} from './travel.js';

export class TerrainReview {
  constructor(map) {
    this.types=map.terrain_types??originalTerrain;
    this.areas=map.areas.map(area=>({...area,points:sampledPath(area,true)}));
    this.selected=-1;
    this.point=null;
    this.hits=[];
  }

  label(area) {
    return area.name+' · '+this.types[area.kind].name;
  }

  mount(root,{locate,edit,done,redraw}) {
    root.innerHTML='<label for="reviewRegion"><strong>Review Terrain Areas</strong></label>'+
      '<select id="reviewRegion"></select><p class="hint" role="status"></p>'+
      '<div class="btnrow"><button type="button" class="btn" data-edit>Edit Boundary</button>'+
      '<button type="button" class="btn" data-done>Done</button></div>';
    this.list=root.querySelector('select');
    this.status=root.querySelector('[role=status]');
    this.editButton=root.querySelector('[data-edit]');
    this.list.add(new Option(this.areas.length?'Choose A Terrain Area':'No Saved Terrain Areas','-1'));
    this.areas.forEach((area,i)=>this.list.add(new Option(this.label(area),String(i))));
    this.list.onchange=()=>{
      this.selected=Number(this.list.value);
      if(!this.hits.includes(this.selected)){this.point=null;this.hits=[]}
      if(this.selected>=0)locate(this.areas[this.selected].points);
      this.update();
      redraw();
    };
    this.editButton.onclick=()=>{if(this.selected>=0)edit(this.selected)};
    root.querySelector('[data-done]').onclick=done;
    this.update();
    this.list.focus({preventScroll:true});
  }

  inspect(point) {
    this.point=point;
    this.hits=[];
    this.areas.forEach((area,i)=>{if(inArea(point,area.points))this.hits.push(i)});
    // Travel uses the last containing polygon in saved order, including on curved boundaries.
    this.selected=this.hits.at(-1)??-1;
    this.update();
  }

  update() {
    this.list.value=String(this.selected);
    this.editButton.disabled=this.selected<0;
    let message;
    if(!this.point){
      message='Select a point on the map to inspect terrain. Where areas overlap, the last listed takes priority.';
    }else if(!this.hits.length){
      const ground=this.types[0];
      message='Unpainted ground · '+(ground.deleted?'Ordinary land (1×)':ground.name);
    }else{
      const labels=this.hits.map(i=>this.label(this.areas[i]));
      const winner=labels.pop();
      message=labels.length?winner+' takes priority here over '+labels.reverse().join(', ')+'.':'Terrain here · '+winner;
    }
    this.status.textContent=message;
  }
}
