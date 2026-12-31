import {confirmRemoval} from './removals.js';
import {PathEditor} from './path-editor.js';
import {RiverReview,TerrainReview} from './terrain-review.js';
import {bendAt,sampledPath,shapeFields} from './path-shape.js';
import {cartographySetup,borderForm,labelForm,roadForm} from './cartography.js';
import {roadNetwork,snapToRoad} from './roads.js';
import {riverGroups,channelDescendants,branchName,editSites,reshapeRiver,saveChannel} from './river-channels.js';
import {parentChannelId,riverPaths,projectPoint,attachCrossings,drawRivers} from './rivers.js';
import {change,isDM} from './campaign.js';
import {escape as esc,show,run,closeSettings,status,settingsList,helpInfo} from './campaign-panel.js';
import {originalTerrain,activeTerrainTypes,terrainLabel,waterKind} from './travel.js';
import {fromCanvasFraction,toCanvasFraction,canvasDistance,validPolygon} from './map-geometry.js';

const $=id=>document.getElementById(id);
const crossingTypes={bridge:'Bridge',ford:'Ford',ferry:'Ferry'};
const button=(id,label)=>'<button type="button" id="'+id+'" class="btn">'+esc(label)+'</button>';
const numberField=(id,label,value,min,max)=>'<label>'+label+'<input required type="number" step="any" id="'+id+'" min="'+min+'" max="'+max+'" value="'+esc(value)+'"></label>';
function savedMapLinks(items,prefix,form,detail){
  if(!items.length)return '';
  return '<ul class="savedMapLinks">'+items.map((item,i)=>'<li><a id="'+prefix+'-'+i+'" href="#'+form+'">'+esc(item.name)+'</a>'+
    ' <span class="hint">· '+esc(detail(item,i))+'</span></li>').join('')+'</ul>';
}
export class MapControls {
  constructor(api){this.api=api;this.capture=null}
  interrupted(){
    if(!this.capture)return;
    if($('roadConnectionForm')&&$('campaignDialog').open)closeSettings();
    this.drag=null;this.capture=null;this.toolbar();this.api.endCapture();
  }
  open(section='map'){
    this.interrupted();
    if(!isDM())return;
    this.section=section;
    const {art,map}=this.api.current(),back=closeSettings;
    if(!map){
      show({terrain:'Terrain Setup',map:'Map Setup',cartography:'Cartography'}[section],'<p>Campaign map settings are unavailable. Check the Map Controls installation.</p>',back);
      return;
    }
    if(section==='cartography'){cartographySetup(this,map,back);return}
    if(section==='terrain'){this.terrain(map,back);return}
    const bounds=numberField('minZoom','Minimum Zoom (× Fit)',map.min_zoom,.05,100)+numberField('maxZoom','Maximum Zoom (× Fit)',map.max_zoom,.05,100);
    const info=helpInfo('mapSetupHelp','About Map Setup','Terrain, scale, and zoom apply to the whole campaign across artwork changes.');
    show('Map Setup','<p>Base layer · <strong>'+esc(art?.name||'No visible layer')+'</strong></p>'+
      '<fieldset><legend>Distance Scale</legend>'+(map.miles_per_unit?'':'<p>Set the scale before measuring a route.</p>')+'<div class="btnrow">'+button('measure','Calibrate With Two Points')+(map.miles_per_unit?button('clearScale','Clear Scale'):'')+'</div></fieldset>'+
      '<form id="zoomForm"><fieldset><legend>Zoom Limits</legend><div class="fieldrow">'+bounds+'</div><button class="btn" type="submit">Save Zoom Limits</button></fieldset></form>',back,info);
    run('measure',()=>this.begin(map,'scale'));
    if($('clearScale'))run('clearScale',async()=>{
      if(await confirmRemoval({title:'Clear the campaign distance scale?',action:'Clear Scale',
        detail:'Route distances and travel estimates will be unavailable until you recalibrate. Saved routes keep their paths.'}))await this.save(map,{miles_per_unit:null});
    });
    run('zoomForm',async()=>{
      const min_zoom=Number($('minZoom').value),max_zoom=Number($('maxZoom').value);
      if(max_zoom<min_zoom)throw new Error('Maximum zoom must be at least the minimum zoom.');
      await this.save(map,{min_zoom,max_zoom});
    },'submit');
  }
  terrain(map,back){
    const types=map.terrain_types??originalTerrain;
    const areas=savedMapLinks(map.areas,'area','areaForm',a=>types[a.kind].name);
    const groups=riverGroups(map.rivers);
    const rivers=savedMapLinks(groups.map(g=>g.main),'river','riverForm',(r,i)=>r.width_ft+' ft'+(groups[i].branches.length?' · '+(groups[i].branches.length+1)+' channels':''));
    const catalog=map.terrain_types?button('manageTypes','Manage Terrain Types'):'<p class="hint">Install the Terrain Types update on the NAS to manage your own types.</p>';
    const ground=types[0].deleted?'ordinary land (1×)':types[0].name;
    const fallback=types[0].deleted?'Unpainted areas use ordinary land at 1×.':
      'Unpainted areas use '+(ground==='Open Lowland'?'Open lowland':ground)+' for terrain type.';
    const info=helpInfo('terrainSetupHelp','About Terrain Setup',fallback+' Where areas overlap, the last area listed takes priority.');
    show('Terrain Setup',catalog+'<fieldset><legend>Terrain Areas</legend>'+
      areas+'<div class="btnrow">'+button('addArea','Draw Terrain Area')+button('reviewAreas','Review Terrain Areas')+(map.areas.length?button('clearTerrain','Clear Terrain Areas'):'')+'</div></fieldset>'+
      '<fieldset><legend>Rivers</legend>'+rivers+(Array.isArray(map.rivers)?'<div class="btnrow">'+button('addRiver','Draw River')+button('reviewRivers','Review Rivers')+'</div>':'<p>Install the River Travel update on the NAS to draw rivers.</p>')+'</fieldset>',back,info);
    if($('clearTerrain'))run('clearTerrain',async()=>{
      if(await confirmRemoval({title:'Clear all terrain areas?',action:'Clear Terrain Areas',
        detail:'This removes '+map.areas.length+' mapped '+(map.areas.length===1?'area':'areas')+'. Routes will use '+ground+' for unpainted ground. Rivers keep their crossings.',
        items:map.areas.map(a=>a.name)}))await this.save(map,{areas:[]});
    });
    run('addArea',()=>this.areaForm(map,-1));
    run('reviewAreas',()=>{if(isDM())this.begin(this.api.current().map,'review')});
    if($('reviewRivers'))run('reviewRivers',()=>this.begin(this.api.current().map,'review',{rivers:true}));
    if(!activeTerrainTypes(types).length){
      $('addArea').disabled=true;
      $('addArea').parentElement.insertAdjacentHTML('beforebegin','<p>Add a terrain type before drawing an area.</p>');
    }
    if($('manageTypes'))run('manageTypes',()=>this.typeList(map));
    if($('addRiver'))run('addRiver',()=>this.riverForm(map,{id:crypto.randomUUID(),name:'',width_ft:50,points:[],crossings:[]}));
    groups.forEach(({main,branches},i)=>run('river-'+i,()=>{this.riverForm(map,{...main,branches});$('riverName').focus()}));
    map.areas.forEach((a,i)=>run('area-'+i,()=>{this.areaForm(map,i);$('areaName').focus()}));
  }
  typeList(map){
    const types=activeTerrainTypes(map.terrain_types);
    show('Terrain Types',settingsList(types,'type',t=>terrainLabel(t,t.kind))+button('addType','Add Terrain Type'),()=>this.open('terrain'));
    $('addType').disabled=types.length>=128;
    run('addType',()=>this.typeForm(map,map.terrain_types.length));
    types.forEach((t,i)=>run('type-'+i,()=>this.typeForm(map,t.kind)));
  }
  typeForm(map,i){
    const prior=map.terrain_types[i],type=prior??{name:'',difficult:false};
    const difficulty=waterKind(i)?'<p class="hint">Water terrain uses water travel mode costs.</p>':
      '<label class="inlineCheck"><input type="checkbox" id="difficult" '+(type.difficult?'checked':'')+'>Difficult Terrain (2× Land Travel)</label>'+
      '<p class="hint">Ordinary terrain costs 1×. A travel mode can override either default.</p>';
    show(prior?'Edit Terrain Type':'Add Terrain Type','<form id="typeForm"><label>Terrain Name<input id="typeName" required maxlength="60" value="'+esc(type.name)+'"></label>'+
      difficulty+(i===0?'<p class="hint">This is the terrain for all unpainted ground.</p>':'')+
      '<div class="btnrow"><button type="submit" class="btn primary">Save Terrain Type</button>'+
      (prior&&Array.isArray(map.retired_terrain_kinds)?button('deleteType','Delete Terrain Type'):'')+'</div></form>',()=>this.typeList(map));
    if($('deleteType'))run('deleteType',()=>this.confirmTypeDeletion(map,i));
    run('typeForm',async()=>{
      const name=$('typeName').value.trim();
      if(!name)throw new Error('Enter a terrain name.');
      if(map.terrain_types.some((t,j)=>!t.deleted&&j!==i&&t.name.toLowerCase()===name.toLowerCase()))throw new Error('Choose a unique terrain name.');
      const terrain_types=map.terrain_types.slice();
      terrain_types[i]={name,difficult:$('difficult')?.checked??false};
      await this.save(map,{terrain_types},()=>this.typeList(this.api.current().map));
    },'submit');
  }
  async confirmTypeDeletion(map,kind){
    const name=map.terrain_types[kind].name,affected=map.areas.filter(a=>a.kind===kind);
    const details=[affected.length?'This also deletes '+affected.length+' mapped '+(affected.length===1?'area.':'areas.'):'No mapped areas use this type.',
      'Travel modes will drop this type’s override. Saved routes keep their waypoints and recalculate using the remaining terrain.'];
    if(kind===0)details.push('Unpainted ground will cost 1× for land travel.');
    if(kind===6)details.push('River travel by boat will use a 1× terrain cost.');
    if(waterKind(kind)&&map.terrain_types[kind===6?7:6].deleted)details.push('This is the last type available for painting water areas. Boats can still follow drawn rivers.');
    if(!await confirmRemoval({title:'Delete terrain type “'+name+'”?',action:'Delete Terrain Type',
      detail:details.join(' '),items:affected.map(a=>a.name)}))return;
    const terrain_types=map.terrain_types.slice();
    terrain_types[kind]={deleted:true};
    await this.save(map,{terrain_types,areas:map.areas.filter(a=>a.kind!==kind)},()=>this.typeList(this.api.current().map));
  }
  async save(prior,fields,reopen=()=>this.open(this.section)){
    const now=this.api.current();
    if(now.map?.version!==prior.version)
      throw new Error('The campaign map settings changed. Reopen the settings and try again.');
    await change('atlas_map_profiles',fields,prior);
    await this.api.refresh();reopen();status('Settings saved.');
  }
  areaForm(map,index,points=map.areas[index]?.points||[],name=map.areas[index]?.name||'',kind=map.areas[index]?.kind??1,bends=map.areas[index]?.bends){
    const options=activeTerrainTypes(map.terrain_types??originalTerrain).map(t=>'<option value="'+t.kind+'" '+(t.kind===kind?'selected':'')+'>'+esc(terrainLabel(t,t.kind))+'</option>').join('');
    show(index<0?'New Terrain Area':'Edit Terrain Area','<form id="areaForm"><label>Area Name<input id="areaName" maxlength="100" required value="'+esc(name)+'"></label>'+
      '<label>Terrain<select id="areaKind">'+options+'</select></label><p>'+points.length+' boundary points</p><div class="btnrow">'+button('outline',points.length?'Edit Boundary':'Draw Boundary')+
      '<button class="btn primary" type="submit" '+(points.length<3?'disabled':'')+'>Save Area</button>'+(index>=0?button('removeArea','Delete Area'):'')+'</div></form>',()=>this.open('terrain'));
    run('outline',()=>this.begin(map,'area',{index,name:$('areaName').value,kind:Number($('areaKind').value),shape:shapeFields(points,bends)}));
    run('areaForm',async()=>{
      if(!validPolygon(points,bends))throw new Error('Draw a simple boundary with at least three corners.');
      const areas=map.areas.slice(),item={name:$('areaName').value.trim(),kind:Number($('areaKind').value),...shapeFields(points,bends)};
      if(index<0)areas.push(item);else areas[index]=item;
      await this.save(map,{areas});
    },'submit');
    if(index>=0)run('removeArea',async()=>{
      if(await confirmRemoval({title:'Delete terrain area “'+map.areas[index].name+'”?',action:'Delete Area',
        detail:'Routes through this area will recalculate using any remaining terrain underneath or the unpainted-ground default.'}))await this.save(map,{areas:map.areas.filter((_,i)=>i!==index)});
    });
  }
  riverForm(map,river){
    const existing=(map.rivers||[]).find(r=>r.id===river.id);
    const branch=Boolean(river.main_river_id);
    const parent=branch && map.rivers.find(r=>r.id===parentChannelId(river));
    const rejoinLabel=river.parent_channel_id?'Rejoins '+esc(parent.name):'Rejoins Main Channel';
    const sites=settingsList(river.crossings,'site',s=>(s.removed?'Undo Removal · ':'')+(crossingTypes[s.type]??s.type)+' · '+s.delay_min+' min');
    show(branch?(existing?'Edit Branch':'Add Branch'):(existing?'Edit River':'Draw River'),'<form id="riverForm">'+
      (branch?'<p class="hint">Branches from '+esc(parent.name)+' · '+(Number.isFinite(river.rejoin_at)?rejoinLabel:'Open Branch')+'</p>':'')+
      '<label>'+(branch?'Branch Name':'River Name')+'<input '+(branch?'':'required ')+'maxlength="100" id="riverName" value="'+esc(river.name)+'"></label>'+
      numberField('riverWidth','Bank-To-Bank Width (Feet)',river.width_ft,.01,1000000)+
      '<p>'+river.points.length+' centerline points</p>'+
      '<fieldset><legend>Crossings</legend>'+sites+(river.points.length?button('addSite','Add Crossing'):'<p>Draw the river to place a crossing.</p>')+'</fieldset>'+
      '<div class="btnrow">'+button('drawLine',river.points.length?'Edit Centerline':'Draw Centerline')+'<button class="btn primary" type="submit" '+(river.points.length<2?'disabled':'')+'>'+(branch?'Save Branch':'Save River')+'</button>'+
      (existing?button('deleteRiver',branch?'Delete Branch':'Delete River'):'')+'</div></form>',()=>this.open('terrain'));
    const read=()=>({...river,name:$('riverName').value.trim(),width_ft:Number($('riverWidth').value)});
    run('drawLine',()=>this.begin(map,'river',{river:read()}));
    if($('addSite'))run('addSite',()=>this.crossingForm(map,read(),-1));
    river.crossings.forEach((site,i)=>run('site-'+i,()=>{
      if(!site.removed){this.crossingForm(map,read(),i);return}
      const restored=read();
      restored.crossings=restored.crossings.map((s,j)=>{
        if(i!==j)return s;
        const {removed,...original}=s;return original;
      });
      this.riverForm(map,restored);
      $('site-'+i).focus();
    }));
    run('riverForm',async()=>{
      const item=read();
      if(!isDM())throw new Error('Only the DM can save rivers.');
      if(branch && !item.name)item.name=branchName(riverGroups(map.rivers).find(g=>g.main.id===river.main_river_id));
      if(!item.name)throw new Error('Enter a river name.');
      item.crossings=item.crossings.filter(site=>!site.removed);
      const rivers=saveChannel(map.rivers,item);
      await this.save(map,{rivers});
    },'submit');
    if(existing)run('deleteRiver',async()=>{
      const children=channelDescendants(map.rivers,existing.id);
      const affected=new Set([existing.id,...children.map(r=>r.id)]);
      const items=existing.crossings.map(site=>site.type+' · '+site.delay_min+' min');
      for(const child of children)items.push(child.name+' · '+child.crossings.length+' marked crossings');
      const noun=branch?'Branch':'River';
      if(await confirmRemoval({title:'Delete '+noun.toLowerCase()+' “'+existing.name+'”?',action:'Delete '+noun,items,
        detail:(children.length?'This removes this channel, every branch listed below, and their crossings. ':'This removes this channel and its marked crossings. ')+
          'Saved routes keep their paths and recalculate their travel estimates.'})){
        await this.save(map,{rivers:map.rivers.filter(r=>!affected.has(r.id))});
      }
    });
  }
  crossingForm(map,river,index,site=river.crossings[index]||{type:'bridge',delay_min:0,position:null}){
    const choices=Object.entries(crossingTypes).map(([type,label])=>'<option value="'+type+'" '+(type===site.type?'selected':'')+'>'+label+'</option>').join('');
    show(index<0?'New Crossing':'Edit Crossing','<form id="siteForm"><label>Crossing Type<select id="siteType">'+choices+'</select></label>'+
      numberField('siteDelay','Delay Per Crossing (Minutes)',site.delay_min,0,10080)+
      '<div class="btnrow">'+button('locateSite',site.position===null?'Place On River':'Move On River')+
      '<button class="btn primary" type="submit" '+(site.position===null?'disabled':'')+'>Use Crossing</button>'+
      (index>=0?button('deleteSite','Remove Crossing'):'')+'</div></form>',()=>this.riverForm(map,river));
    const read=()=>({...site,type:$('siteType').value,delay_min:Number($('siteDelay').value)});
    run('locateSite',()=>this.begin(map,'crossing',{river,index,site:read()}));
    run('siteForm',()=>{
      const crossings=river.crossings.slice();crossings[index<0?crossings.length:index]=read();
      this.riverForm(map,{...river,crossings});
    },'submit');
    if(index>=0)run('deleteSite',()=>{
      const crossings=river.crossings.slice();
      crossings[index]={...read(),removed:true};
      this.riverForm(map,{...river,crossings});
      status('Crossing will be removed when you save the '+(river.main_river_id?'branch.':'river.'));
      $('site-'+index).focus();
    });
  }
  begin(map,type,fields={}){
    if(['review','river','crossing'].includes(type)&&(!isDM()||!map))return;
    const shape={road:fields.item,border:fields.item,area:fields.shape,river:fields.river,route:fields.shape}[type];
    const editor=shape?new PathEditor(shape,{
      closed:type==='area'||type==='border',limit:type==='route'?4000:128,
      sites:type==='river'?attachCrossings({...fields.river,crossings:editSites(fields.river)},this.api.world()):[]
    }):null;
    this.capture={map,type,fields,editor,points:[]};
    if(type==='river' && fields.river.main_river_id){
      const parent=map.rivers.find(r=>r.id===parentChannelId(fields.river));
      this.capture.parentPath=riverPaths({...map,rivers:[parent]},this.api.world())[0];
    }
    if(type==='review')this.capture.review=fields.rivers?new RiverReview(map,this.api.world()):new TerrainReview(map);
    $('campaignDialog').close();this.api.startCapture(type);this.toolbar();this.api.redraw();
  }
  toolbar(){
    const el=$('mapEditToolbar'),c=this.capture;el.hidden=!c;
    el.classList.toggle('terrainReview',Boolean(c?.review));
    el.setAttribute('aria-label',c?.review?(c.fields.rivers?'River review':'Terrain area review'):'Map drawing controls');
    if(!c){el.replaceChildren();return}
    if(c.review){
      const current=()=>isDM() && this.capture===c && c.map.version===this.api.current().map?.version;
      c.review.mount(el,{
        locate:this.api.locateTerrain,redraw:this.api.redraw,
        done:()=>this.cancel(),
        addBranch:(group,parent)=>{
          if(!current()||!group||!parent)return;
          if(c.map.rivers.length>=200){this.api.notify('This map has reached its limit of 200 river channels.');return}
          this.begin(c.map,'river',{river:{id:crypto.randomUUID(),main_river_id:group.main.id,
            ...(parent.id===group.main.id?{}:{parent_channel_id:parent.id}),name:branchName(group),
            width_ft:parent.width_ft,points:[],crossings:[]},newBranch:true});
        },
        channel:river=>{
          if(!current())return;
          this.interrupted();this.riverForm(c.map,river);
        },
        edit:index=>{
          if(!isDM()||this.capture!==c)return;
          if(c.map.version!==this.api.current().map?.version){this.open('terrain');return}
          if(c.fields.rivers){this.begin(c.map,'river',{river:c.review.pathDraft()});return}
          const area=c.map.areas[index];
          this.begin(c.map,'area',{index,name:area.name,kind:area.kind,shape:shapeFields(area.points,area.bends)});
        }
      });
      return;
    }
    const labels={road:['Road',2],border:['Border',3],area:['Terrain area',3],river:['River',2],route:['Route',2],
      label:['Label · select an anchor',1],scale:['Scale · select two landmarks',2],crossing:['Crossing · select a point on the river',1]};
    const [prompt,minimum]=labels[c.type],editor=c.editor,points=editor?.points||c.points;
    const finish=c.type==='scale'?'Enter Distance':'Accept';
    let drawingTip='Click to add a point. Drag a circle to move it or a diamond to bend. Select a diamond to insert or straighten.';
    if(c.parentPath){
      if(!points.length)drawingTip='Click the highlighted parent channel to start the branch.';
      else if(points.length>1 && this.junctionAt(c,points.at(-1))!==null)drawingTip='Rejoined the parent channel. Accept the branch, or move its end to continue drawing.';
      else drawingTip='Click to extend the branch. Click the highlighted parent channel to rejoin, or accept an open end. Drag a circle to move it or a diamond to bend.';
    }
    el.innerHTML='<strong>'+(c.parentPath?'Branch · '+esc(c.parentPath.name):prompt)+' ('+points.length+')</strong>'+
      (editor?'<small>'+drawingTip+'</small>'+
        button('insertPoint','Insert Point')+button('straighten','Straighten')+
        (c.type==='road'?button('connectRoadPoint','Connect To Location'):'')+
        (c.type!=='route'?button('redrawPath','Start Over'):''):'')+
      button('undoCorner','Undo')+button('finishShape',finish)+button('cancelShape','Cancel');
    if(c.type==='road'){
      $('connectRoadPoint').disabled=!points.length;
      $('connectRoadPoint').onclick=()=>this.connectRoadPoint();
    }
    if(editor){
      if($('redrawPath')){
        $('redrawPath').disabled=!points.length;
        $('redrawPath').onclick=async()=>{
          const n=points.length,river=c.type==='river';
          if(!await confirmRemoval({title:'Start this '+(river?'river':c.type==='road'?'road':'outline')+' over?',action:'Start Over',
            detail:'Clear '+n+' drawn '+(n===1?'point':'points')+' and their bends from this draft. Undo restores them before you accept the drawing.'+
              (river&&c.fields.river.crossings.some(s=>!s.removed)?' Marked crossings will move to the replacement centerline.':'')}))return;
          if(this.capture!==c)return;
          editor.remember();editor.points=[];editor.bends={};editor.sites=[];editor.selected=null;c.pointIndex=null;this.changed();
        };
      }
      $('insertPoint').disabled=editor.selected===null||points.length>=editor.limit;
      $('straighten').disabled=editor.selected===null||!bendAt(editor,editor.selected);
      $('insertPoint').onclick=()=>{
        if(c.type==='road')c.pointIndex=editor.selected+1;
        editor.split();this.changed();
      };
      $('straighten').onclick=()=>{editor.straighten();this.changed()};
    }
    $('undoCorner').disabled=editor?!editor.history.length:!points.length;
    $('finishShape').disabled=points.length<minimum;
    $('undoCorner').onclick=()=>{if(editor)editor.undo();else points.pop();c.pointIndex=null;this.changed()};
    $('cancelShape').onclick=()=>this.cancel();
    $('finishShape').onclick=()=>this.finish();
  }
  connectRoadPoint(){
    const capture=this.capture;
    if(capture?.type!=='road'||!isDM())return;
    const editor=capture.editor,places=this.api.locations();
    const pointOptions=editor.points.map((p,i)=>{
      const label=i===0?'Start':i===editor.points.length-1?'End':'Intermediate';
      return '<option value="'+i+'">Point '+(i+1)+' · '+label+'</option>';
    }).join('');
    const placeOptions=places.map(place=>'<option value="'+esc(place.id)+'">'+esc(place.name)+(place.revealed?'':' · DM Only')+'</option>').join('');
    show('Connect To Location','<form id="roadConnectionForm"><label>Road Point<select id="connectionPoint" required><option value="">Choose A Point</option>'+pointOptions+'</select></label>'+
      '<label>Map Location<select id="connectionLocation" required><option value="">Choose A Placed Icon</option>'+placeOptions+'</select></label>'+
      (places.length?'':'<p class="hint">Place a Map Legend icon on the map first.</p>')+
      '<div class="btnrow"><button class="btn primary" type="submit" '+(places.length?'':'disabled')+'>Snap To Center</button>'+button('cancelConnection','Cancel')+'</div></form>');
    if(capture.pointIndex!=null)$('connectionPoint').value=String(capture.pointIndex);
    run('cancelConnection',closeSettings);
    run('roadConnectionForm',()=>{
      if(capture!==this.capture||!isDM())throw new Error('Reopen the road editor to connect this point.');
      const pointIndex=Number($('connectionPoint').value);
      const place=this.api.locations().find(p=>p.id===$('connectionLocation').value);
      if(!place)throw new Error('That location is no longer available. Reopen the list to choose another.');
      const center=[place.x,place.y],same=p=>p&&p[0]===center[0]&&p[1]===center[1];
      if(same(editor.points[pointIndex-1])||same(editor.points[pointIndex+1]))
        throw new Error('An adjacent road point already occupies this center. Choose another point or location.');
      if(!same(editor.points[pointIndex])){
        editor.remember();editor.move({kind:'point',index:pointIndex},center);
      }
      capture.pointIndex=pointIndex;editor.selected=null;
      closeSettings();this.changed();$('connectRoadPoint').focus();
      this.api.notify('Point '+(pointIndex+1)+' is at the center of '+place.name+'.');
    },'submit');
  }
  changed(){this.toolbar();this.api.redraw()}
  startHandle(pixel,view,touch){
    const editor=this.capture?.editor;
    if(!editor)return false;
    const hit=editor.hit(pixel,p=>view.project(...fromCanvasFraction(p,view.world)),touch?16:10);
    if(!hit)return false;
    this.drag={...hit,editor,moving:false};
    if(this.capture.type==='road')this.capture.pointIndex=hit.kind==='point'?hit.index:null;
    editor.selected=hit.kind==='segment'?hit.index:null;
    this.changed();return true;
  }
  moveHandle(pixel,view){
    const drag=this.drag;
    if(!drag||drag.editor!==this.capture?.editor)return;
    if(!drag.moving){drag.editor.remember();drag.moving=true}
    const point=toCanvasFraction(view.worldAt(...pixel),view.world).map(n=>Math.max(0,Math.min(1,n)));
    const c=this.capture,last=drag.editor.points.length-1;
    let target=point;
    if(c.parentPath && drag.kind==='point' && (drag.index===0 || drag.index===last)){
      const hit=this.snapToParent(c,fromCanvasFraction(point,view.world));
      if(drag.index===0 && !hit)return;
      if(hit)target=toCanvasFraction(hit.point,view.world);
    }
    drag.editor.move(drag,target);
    this.api.redraw();
  }
  endHandle(cancel=false){
    const drag=this.drag;
    if(!drag)return false;
    this.drag=null;
    if(drag.editor===this.capture?.editor){
      if(cancel&&drag.moving)drag.editor.undo();
      this.changed();
    }
    return true;
  }
  cancel(){
    const {map,type,fields}=this.capture;this.interrupted();
    if(type==='review'){this.open('terrain');$(fields.rivers?'reviewRivers':'reviewAreas')?.focus()}
    else if(type==='route')fields.done();
    else if(type==='area')this.areaForm(map,fields.index,fields.shape.points,fields.name,fields.kind,fields.shape.bends||{});
    else if(type==='road')roadForm(this,map,fields.item);
    else if(type==='border')borderForm(this,map,fields.item);
    else if(type==='label')labelForm(this,map,fields.item);
    else if(type==='river' && fields.newBranch)this.begin(map,'review',{rivers:true});
    else if(type==='river')this.riverForm(map,fields.river);
    else if(type==='crossing')this.crossingForm(map,fields.river,fields.index,fields.site);
    else this.open(this.section);
  }
  snapToParent(c,point){
    const hit=projectPoint(c.parentPath,point);
    return hit && hit.distance<=Math.max(12/this.api.scale(),c.parentPath.radius)?hit:null;
  }
  junctionAt(c,point){
    if(!point)return null;
    const hit=projectPoint(c.parentPath,fromCanvasFraction(point,this.api.world()));
    return hit && hit.distance<1e-7?hit.station/c.parentPath.length:null;
  }
  add(point){
    const c=this.capture,world=this.api.world();
    if(c.type==='road'){
      point=snapToRoad(roadNetwork(c.map.roads,world),point,this.api.scale(),c.fields.item.id);
    }
    if(c.parentPath){
      const points=c.editor.points,hit=this.snapToParent(c,point);
      if(points.length>1 && this.junctionAt(c,points.at(-1))!==null){this.api.notify('The branch has rejoined. Accept it or move its end to continue.');return}
      if(!points.length && !hit){this.api.notify('Start the branch on the highlighted parent channel.');return}
      if(hit)point=hit.point;
    }
    const p=toCanvasFraction(point,world);
    if(p.some(v=>v<0||v>1)){this.api.notify('Select a point on the map.');return}
    if(c.review){c.review.inspect(p,this.api.scale());this.api.redraw();return}
    if(c.editor){
      if(c.editor.points.some(q=>q[0]===p[0]&&q[1]===p[1])&&c.type!=='route'){this.api.notify('Choose a different point.');return}
      if(!c.editor.append(p)){this.api.notify('The limit is '+c.editor.limit+' points.');return}
      if(c.type==='road')c.pointIndex=c.editor.points.length-1;
      this.changed();return;
    }
    if(c.type==='label'){c.points=[p];this.changed();return}
    if(c.type==='crossing'){
      const path=riverPaths({...c.map,rivers:[c.fields.river]},this.api.world())[0],hit=projectPoint(path,point);
      if(hit.distance>Math.max(path.radius,12/this.api.scale())){this.api.notify('Select the highlighted river.');return}
      c.fields.position=hit.station/path.length;c.points=[toCanvasFraction(hit.point,this.api.world())];
      this.changed();return;
    }
    if(c.points.length===2){this.api.notify('Finish the selection or undo a point.');return}
    c.points.push(p);this.changed();
  }
  editedRiver(c,world){
    if(c.geometryRevision===c.editor.revision)return c.geometry;
    const updated=reshapeRiver(c.fields.river,c.editor,world);
    if(c.parentPath){
      updated.start_at=this.junctionAt(c,updated.points[0]);
      updated.rejoin_at=this.junctionAt(c,updated.points.at(-1));
    }
    c.geometryRevision=c.editor.revision;c.geometry=updated;
    return updated;
  }
  finish(){
    const c=this.capture,{type,map,fields,editor}=c,points=editor?.points||c.points,bends=editor?.bends;
    if(editor?.closed&&!validPolygon(points,bends)){this.api.notify('Keep the boundary on the map and avoid crossing edges.');return}
    if((type==='river'||type==='road')&&(points.some((p,i)=>i>0&&p[0]===points[i-1][0]&&p[1]===points[i-1][1])||
       sampledPath(editor).some(p=>p.some(v=>v<0||v>1)))){
      this.api.notify('Keep the path on the map and give each anchor a distinct position.');return;
    }
    if(type==='river'){
      const item=this.editedRiver(c,this.api.world());
      if(c.parentPath && (item.start_at===null || (item.rejoin_at!==null && Math.abs(item.start_at-item.rejoin_at)<1e-9))){
        this.api.notify('Start on the parent channel and choose a different point to rejoin it.');return;
      }
      if((item.branches||[]).some(branch=>branch.points.some((p,i)=>i && canvasDistance(p,branch.points[i-1],this.api.world())<1e-8) ||
          sampledPath(branch).some(p=>p.some(v=>v<0||v>1)) ||
          (Number.isFinite(branch.rejoin_at)&&Math.abs(branch.start_at-branch.rejoin_at)<1e-9))){
        this.api.notify('This edit would collapse a branch or move it outside the map. Adjust the channel and try again.');return;
      }
    }
    const distance=type==='scale'?canvasDistance(points[0],points[1],this.api.world()):0;
    if(type==='scale'&&distance<1e-7){this.api.notify('Choose two different points.');return}
    this.drag=null;this.capture=null;this.toolbar();this.api.endCapture();
    if(type==='route'){fields.done(shapeFields(points,bends));return}
    if(type==='road'){roadForm(this,map,{...fields.item,points,bends});return}
    if(type==='border'){borderForm(this,map,{...fields.item,points,bends});return}
    if(type==='label'){labelForm(this,map,{...fields.item,point:points[0]});return}
    if(type==='river'){
      const updated=this.editedRiver(c,this.api.world());
      this.riverForm(map,updated);return;
    }
    if(type==='crossing'){this.crossingForm(map,fields.river,fields.index,{...fields.site,position:fields.position});return}
    if(type==='area'){this.areaForm(map,fields.index,points,fields.name,fields.kind,bends);return}
    show('Calibrate Distance','<form id="scaleForm">'+numberField('knownMiles','Distance Between The Two Landmarks (Miles)','',.000001,100000000)+
      '<button class="btn primary" type="submit">Save Scale</button></form>',()=>this.open());
    run('scaleForm',async()=>{
      const factor=Number($('knownMiles').value)/distance;
      if(factor<1e-8||factor>1e6)throw new Error('Choose points farther apart or check the distance in miles.');
      await this.save(map,{miles_per_unit:factor});
    },'submit');
  }
  drawRiverGuides(ctx,view){
    const c=this.capture;
    const draft=c.fields.river,preview=c.type==='river' && c.editor.points.length>=2;
    const replaced=new Set(preview?draft.branches?.map(r=>r.id):[]);
    const rivers=(c.map?.rivers||[]).filter(r=>r.id!==draft?.id && !replaced.has(r.id));
    if(c.type==='crossing')rivers.push(c.fields.river);
    if(preview){
      const edited=this.editedRiver(c,view.world);
      rivers.push(edited,...(edited.branches||[]));
    }
    const paths=riverPaths({...c.map,rivers},view.world);
    for(const path of paths)path.crossings=path.crossings.filter(site=>!site.removed);
    if(c.parentPath){
      const other=paths.filter(path=>path.id!==c.parentPath.id && path.id!==draft.id);
      drawRivers(ctx,view,other,null);
      drawRivers(ctx,view,[c.parentPath],c.parentPath.id,true);
      drawRivers(ctx,view,paths.filter(path=>path.id===draft.id),draft.id);
    }else drawRivers(ctx,view,paths,draft?.id);
  }
  draw(ctx,view){
    const c=this.capture;if(!c)return;
    if(c.review && c.fields.rivers){c.review.draw(ctx,view);return}
    const shape=(points,closed,active)=>{
      if(!points.length)return;
      const pixels=points.map(p=>view.project(...fromCanvasFraction(p,view.world)));
      ctx.beginPath();ctx.moveTo(...pixels[0]);for(const p of pixels.slice(1))ctx.lineTo(...p);
      if(closed){ctx.closePath();ctx.fillStyle=active?'#ffba4538':'#37795133';ctx.fill()}
      ctx.strokeStyle=active?'#a44011':'#276441';ctx.lineWidth=active?3:2;ctx.stroke();
      if(active&&!c.editor&&!c.review)for(const p of pixels){ctx.beginPath();ctx.arc(...p,4,0,Math.PI*2);ctx.fillStyle='white';ctx.fill();ctx.stroke()}
    };
    if(c.review){
      const {areas,selected,point}=c.review;
      ctx.save();
      areas.forEach((a,i)=>{if(i!==selected)shape(a.points,true,false)});
      if(selected>=0)shape(areas[selected].points,true,true);
      if(point){
        const [x,y]=view.project(...fromCanvasFraction(point,view.world));
        ctx.beginPath();ctx.arc(x,y,4,0,2*Math.PI);
        ctx.fillStyle='#253d33';ctx.fill();ctx.strokeStyle='#fff9df';ctx.lineWidth=2;ctx.stroke();
      }
      ctx.restore();return;
    }
    if(c.type!=='road')this.drawRiverGuides(ctx,view);
    ctx.save();
    if(c.type==='area')c.map.areas.forEach((a,i)=>{if(i!==c.fields.index)shape(sampledPath(a,true),true,false)});
    if(c.editor){
      if(c.type==='route')c.fields.draw(c.editor);
      else if(c.type==='area'||c.type==='border')shape(sampledPath(c.editor,c.editor.closed),c.editor.closed&&c.editor.points.length>=3,true);
      c.editor.draw(ctx,p=>view.project(...fromCanvasFraction(p,view.world)),c.type==='road'?c.pointIndex:null);
    }else shape(c.points,false,true);
    ctx.restore();
  }
}
