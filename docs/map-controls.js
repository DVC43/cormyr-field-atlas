import {change,isDM} from './campaign.js';
import {escape as esc,show,run,settings,status} from './campaign-panel.js';
import {terrainNames} from './travel.js';
import {fromCanvasFraction,toCanvasFraction,canvasDistance,validPolygon} from './map-geometry.js';

const $=id=>document.getElementById(id);
const button=(id,label)=>'<button type="button" id="'+id+'" class="btn">'+esc(label)+'</button>';
const numberField=(id,label,value,min,max)=>'<label>'+label+'<input required type="number" step="any" id="'+id+'" min="'+min+'" max="'+max+'" value="'+esc(value)+'"></label>';
export class MapControls {
  constructor(api){this.api=api;this.capture=null}
  interrupted(){
    if(!this.capture)return;
    this.capture=null;this.toolbar();this.api.endCapture();
  }
  open(){
    this.interrupted();
    if(!isDM())return;
    const {art,map}=this.api.current();
    if(!map){
      show('Map setup','<p>Campaign map settings are unavailable. Check the Map Controls installation.</p>',()=>settings(this.api));
      return;
    }
    const bounds=numberField('minZoom','Minimum zoom (× fit)',map.min_zoom,.05,100)+numberField('maxZoom','Maximum zoom (× fit)',map.max_zoom,.05,100);
    const areas=map.areas.map((area,i)=>'<li>'+button('area-'+i,area.name)+' <small>'+esc(terrainNames[area.kind])+'</small></li>').join('');
    show('Map setup','<p>Base layer · <strong>'+esc(art?.name||'No visible layer')+'</strong></p><p class="hint">Terrain, scale, and zoom apply to the whole campaign across artwork changes.</p>'+
      '<fieldset><legend>Distance scale</legend><p>'+(map.miles_per_unit?'Scale set.':'Set the scale before measuring a route.')+'</p>'+button('measure','Calibrate with two points')+(map.miles_per_unit?button('clearScale','Clear scale'):'')+'</fieldset>'+
      '<form id="zoomForm"><fieldset><legend>Zoom limits</legend><div class="fieldrow">'+bounds+'</div><button class="btn" type="submit">Save zoom limits</button></fieldset></form>'+
      '<fieldset><legend>Terrain areas</legend><p class="hint">Draw an area to set its terrain. Where areas overlap, the last area listed takes priority.</p>'+
      '<label class="inlineCheck"><input type="checkbox" id="grid" '+(map.use_grid?'checked':'')+'>Use original Map B terrain beneath drawn areas</label>'+
      '<ul class="areaList">'+areas+'</ul>'+button('addArea','Draw terrain area')+(map.areas.length||map.use_grid?button('clearTerrain','Clear all terrain'):'')+'</fieldset>',()=>settings(this.api));
    run('measure',()=>this.begin(map,'scale'));
    if($('clearScale'))run('clearScale',async()=>{
      if(confirm('Clear the campaign scale? Route distances will be unavailable until you recalibrate.'))await this.save(map,{miles_per_unit:null});
    });
    if($('clearTerrain'))run('clearTerrain',async()=>{
      if(confirm('Remove all drawn terrain areas and turn off the original Map B grid?'))await this.save(map,{areas:[],use_grid:false});
    });
    run('addArea',()=>this.areaForm(map,-1));
    run('zoomForm',async()=>{
      const min_zoom=Number($('minZoom').value),max_zoom=Number($('maxZoom').value);
      if(max_zoom<min_zoom)throw new Error('Maximum zoom must be at least the minimum zoom.');
      await this.save(map,{min_zoom,max_zoom});
    },'submit');
    if($('grid'))$('grid').onchange=async e=>{
      const input=e.target;input.disabled=true;
      try{await this.save(map,{use_grid:input.checked})}catch(err){input.checked=map.use_grid;input.disabled=false;status(err.message)}
    };
    map.areas.forEach((a,i)=>run('area-'+i,()=>this.areaForm(map,i)));
  }
  async save(prior,fields){
    const now=this.api.current();
    if(now.map?.version!==prior.version)
      throw new Error('The campaign map settings changed. Reopen Map setup.');
    await change('atlas_map_profiles',fields,prior);
    await this.api.refresh();this.open();status('Map settings saved.');
  }
  areaForm(map,index,points=map.areas[index]?.points||[],name=map.areas[index]?.name||'',kind=map.areas[index]?.kind??1){
    const options=terrainNames.map((t,i)=>'<option value="'+i+'" '+(i===kind?'selected':'')+'>'+esc(t)+'</option>').join('');
    show(index<0?'New terrain area':'Edit terrain area','<form id="areaForm"><label>Area name<input id="areaName" maxlength="100" required value="'+esc(name)+'"></label>'+
      '<label>Terrain<select id="areaKind">'+options+'</select></label><p>'+points.length+' boundary points</p><div class="btnrow">'+button('outline',points.length?'Redraw boundary':'Draw boundary')+
      '<button class="btn primary" type="submit" '+(points.length<3?'disabled':'')+'>Save area</button></div></form>'+(index>=0?button('removeArea','Delete area'):''),()=>this.open());
    run('outline',()=>this.begin(map,'area',{index,name:$('areaName').value,kind:Number($('areaKind').value)}));
    run('areaForm',async()=>{
      if(!validPolygon(points))throw new Error('Draw a simple boundary with at least three corners.');
      const areas=map.areas.slice(),item={name:$('areaName').value.trim(),kind:Number($('areaKind').value),points};
      if(index<0)areas.push(item);else areas[index]=item;
      await this.save(map,{areas});
    },'submit');
    if(index>=0)run('removeArea',async()=>{
      if(confirm('Delete the terrain area '+map.areas[index].name+'?'))await this.save(map,{areas:map.areas.filter((_,i)=>i!==index)});
    });
  }
  begin(map,type,fields={}){
    this.capture={map,type,fields,points:[]};
    $('campaignDialog').close();this.api.startCapture();this.toolbar();
  }
  toolbar(){
    const el=$('mapEditToolbar'),c=this.capture;el.hidden=!c;
    if(!c){el.replaceChildren();return}
    el.innerHTML='<span>'+(c.type==='scale'?'Scale · select two landmarks':'Boundary · select corners')+' ('+c.points.length+')</span>'+
      button('undoCorner','Undo')+button('finishShape',c.type==='scale'?'Enter distance':'Use boundary')+button('cancelShape','Cancel');
    $('undoCorner').disabled=!c.points.length;
    $('finishShape').disabled=c.type==='scale'?c.points.length!==2:c.points.length<3;
    $('undoCorner').onclick=()=>{c.points.pop();this.toolbar();this.api.redraw()};
    $('cancelShape').onclick=()=>this.cancel();
    $('finishShape').onclick=()=>this.finish();
  }
  cancel(){this.capture=null;this.toolbar();this.api.endCapture();this.open()}
  add(point){
    const c=this.capture,p=toCanvasFraction(point,this.api.world());
    if(p.some(v=>v<0||v>1)){this.api.notify('Select a point on the map.');return}
    if(c.points.length===(c.type==='scale'?2:128)){this.api.notify('Finish the selection or undo a point.');return}
    c.points.push(p);this.toolbar();this.api.redraw();
  }
  finish(){
    const {type,points,map,fields}=this.capture;
    if(type==='area'&&!validPolygon(points)){this.api.notify('Use at least three distinct corners and avoid crossing edges.');return}
    const distance=type==='scale'?canvasDistance(points[0],points[1],this.api.world()):0;
    if(type==='scale'&&distance<1e-7){this.api.notify('Choose two different points.');return}
    this.capture=null;this.toolbar();this.api.endCapture();
    if(type==='area'){this.areaForm(map,fields.index,points,fields.name,fields.kind);return}
    show('Calibrate distance','<form id="scaleForm">'+numberField('knownMiles','Distance between the two landmarks (miles)','',.000001,100000000)+
      '<button class="btn primary" type="submit">Save scale</button></form>',()=>this.open());
    run('scaleForm',async()=>{
      const factor=Number($('knownMiles').value)/distance;
      if(factor<1e-8||factor>1e6)throw new Error('Choose points farther apart or check the distance in miles.');
      await this.save(map,{miles_per_unit:factor});
    },'submit');
  }
  draw(ctx,view){
    const c=this.capture;if(!c)return;
    const shape=(points,closed,active)=>{
      if(!points.length)return;
      const pixels=points.map(p=>view.project(...fromCanvasFraction(p,view.world)));
      ctx.beginPath();ctx.moveTo(...pixels[0]);for(const p of pixels.slice(1))ctx.lineTo(...p);
      if(closed){ctx.closePath();ctx.fillStyle=active?'#ffba4538':'#37795133';ctx.fill()}
      ctx.strokeStyle=active?'#a44011':'#276441';ctx.lineWidth=active?3:2;ctx.stroke();
      if(active)for(const p of pixels){ctx.beginPath();ctx.arc(...p,4,0,Math.PI*2);ctx.fillStyle='white';ctx.fill();ctx.stroke()}
    };
    ctx.save();if(c.type==='area')for(const area of c.map.areas)shape(area.points,true,false);
    shape(c.points,c.type==='area'&&c.points.length>=3,true);ctx.restore();
  }
}
