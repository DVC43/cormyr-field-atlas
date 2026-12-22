import {roadKinds} from './roads.js';
import {confirmRemoval} from './removals.js';
import {sampledPath} from './path-shape.js';
import {colorField,bindColorField} from './atlas-dialogs.js';
import {escape as esc,show,run,settingsList,helpInfo} from './campaign-panel.js';

const $=id=>document.getElementById(id);
const button=(id,label)=>'<button class="btn" type="button" id="'+id+'">'+esc(label)+'</button>';
const field=(label,id,value,attributes)=>'<label>'+label+'<input id="'+id+'" value="'+esc(value)+'" '+attributes+'></label>';
const submit=(text,enabled)=>'<button type="submit" class="btn primary" '+(enabled?'':'disabled')+'>'+text+'</button>';
const limits={size:[6,96],spacing:[-10,100],opacity:[0,100],curve:[-100,100],rotation:[-180,180]};
const measurement=document.createElement('canvas').getContext('2d');

// Work in a 1,000-unit wide map. The SVG viewBoxes track the artwork camera,
// so lettering, its curve, and its anchor stay together through pan and zoom.
function letterSpacing(label){
  const value=label.spacing;
  return Number.isInteger(value)&&value>=limits.spacing[0]&&value<=limits.spacing[1]?value:0;
}
function lettering(label,id,x,y){
  const {size,curve,rotation,color,opacity}=label;
  measurement.font='italic 600 '+size+'px "Atlas Lettering", Georgia, serif';
  const tracking=size*letterSpacing(label)/100;
  // Use the same tracking for measuring the curved path and painting its text.
  let measured;
  if('letterSpacing' in measurement){
    measurement.letterSpacing=tracking+'px';
    measured=measurement.measureText(label.name).width;
  }else{
    measured=measurement.measureText(label.name).width+Array.from(label.name).length*tracking;
  }
  const width=Math.max(size,measured)*1.15;
  const rise=curve*width/200;
  return '<g transform="translate('+x+' '+y+') rotate('+rotation+')" opacity="'+opacity/100+'">'+
    '<path id="'+id+'" fill="none" stroke="none" d="M '+(-width/2)+' '+rise+' Q 0 '+(-rise)+' '+width/2+' '+rise+'"/>'+
    '<text class="mapLettering" fill="'+esc(color)+'" font-size="'+size+'" letter-spacing="'+tracking+'" text-anchor="middle"><textPath href="#'+id+'" startOffset="50%">'+esc(label.name)+'</textPath></text></g>';
}
export class CartographyLayers {
  constructor(){
    this.stamp=null;
    document.fonts.load('italic 600 20px "Atlas Lettering"').then(()=>{this.stamp=null;this.redraw?.()});
  }
  draw(view,map,editingBorder){
    const borders=$('borderLayer'),labels=$('labelLayer');
    const w=1000,h=w*view.world.h/view.world.w;
    if(!view.w||!view.h)return;
    const [x,y]=view.worldAt(0,0),unit=w/view.world.w;
    const bounds=[x*unit,y*unit,view.w*unit/view.scale,view.h*unit/view.scale].join(' ');
    for(const svg of [borders,labels])if(svg.getAttribute('viewBox')!==bounds)svg.setAttribute('viewBox',bounds);
    borders.style.display=view.layers.borders?'':'none';
    labels.style.display=view.layers.labels?'':'none';
    const stamp=[map?.version,h,editingBorder].join('/');
    if(stamp===this.stamp)return;
    this.stamp=stamp;
    borders.innerHTML=(map?.borders||[]).filter(b=>b.id!==editingBorder).map(b=>{
      const coords=sampledPath(b,true).map(([x,y])=>[x*w,y*h]),[x,y]=coords[0];
      return '<g><title>'+esc(b.name)+'</title><polygon points="'+coords.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="'+esc(b.color)+
        '" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" '+(b.kind==='city-state'?'stroke-dasharray="5 3"':'')+'/>'+
        '<text class="borderName" x="'+x+'" y="'+y+'" dy="-.4em" fill="'+esc(b.color)+'">'+esc(b.name)+'</text></g>';
    }).join('');
    labels.innerHTML=(map?.map_labels||[]).map((label,i)=>lettering(label,'atlas-label-'+i,label.point[0]*w,label.point[1]*h)).join('');
  }
}
export function cartographySetup(editor,map,back){
  if(!Array.isArray(map.borders)||!Array.isArray(map.map_labels)){
    show('Cartography','<p>Install the Cartography Setup update on the NAS to manage borders and map labels.</p>',back);return;
  }
  const roads=Array.isArray(map.roads)?settingsList(map.roads,'road',r=>r.name+' · '+roadKinds[r.kind])+button('newRoad','Draw Road'):'<p class="hint">Install the Road Network update on the NAS to draw roads.</p>';
  const bordersHelp=helpInfo('bordersHelp','About Borders','Kingdoms have solid outlines. Independent city-states have dashed outlines.');
  show('Cartography','<fieldset><legend>Road network</legend>'+roads+'</fieldset><fieldset><legend><span class="helpLine cartographyHelp">Borders'+bordersHelp+'</span></legend>'+
    settingsList(map.borders,'border')+button('addBorder','Draw Border')+'</fieldset><fieldset><legend>Map Labels</legend>'+
    settingsList(map.map_labels,'label')+button('addLabel','Add Map Label')+'</fieldset>',back);
  if(Array.isArray(map.roads)){
    run('newRoad',()=>{
      if(map.roads.length>=250)throw new Error('The campaign can hold up to 250 roads.');
      roadForm(editor,map,{id:crypto.randomUUID(),name:'',kind:'road',points:[]});
    });
    map.roads.forEach((r,i)=>run('road-'+i,()=>roadForm(editor,map,r)));
  }
  run('addBorder',()=>borderForm(editor,map,{id:crypto.randomUUID(),name:'',kind:'kingdom',color:'#785a78',points:[]}));
  run('addLabel',()=>labelForm(editor,map,{id:crypto.randomUUID(),name:'',color:'#315a66',opacity:90,size:22,curve:0,rotation:0,point:null}));
  map.borders.forEach((b,i)=>run('border-'+i,()=>borderForm(editor,map,b)));
  map.map_labels.forEach((l,i)=>run('label-'+i,()=>labelForm(editor,map,l)));
}
function saveItem(editor,map,key,item){
  if(!item.name)throw new Error('Enter a name.');
  const items=map[key].slice(),index=items.findIndex(i=>i.id===item.id);
  if(index<0)items.push(item);else items[index]=item;
  return editor.save(map,{[key]:items});
}
function bindDelete(editor,map,key,item){
  if($('removeFeature'))run('removeFeature',async()=>{
    const border=key==='borders',kind=border?'Border':'Map Label';
    if(await confirmRemoval({title:'Delete '+kind+' “'+map[key].find(i=>i.id===item.id).name+'”?',action:'Delete '+kind,
      detail:border?'This removes the territory outline and its name from the party’s map. Travel estimates stay the same.':'This removes the lettering from the party’s map.'})){
      await editor.save(map,{[key]:map[key].filter(i=>i.id!==item.id)});
    }
  });
}
export function borderForm(editor,map,b){
  const existing=map.borders.some(i=>i.id===b.id);
  show(existing?'Edit Border':'Draw Border','<form id="borderForm">'+field('Territory Name','territory',b.name,'required maxlength="100"')+
    '<label>Territory Type<select id="borderType"><option value="kingdom">Kingdom</option><option value="city-state">Independent City-State</option></select></label>'+
    colorField('borderColor','Border Color',b.color)+'<p>'+b.points.length+' boundary points</p><div class="btnrow">'+button('drawBorder',b.points.length?'Edit Outline':'Draw Outline')+
    submit('Save Border',b.points.length>=3)+(existing?button('removeFeature','Delete Border'):'')+'</div></form>',()=>editor.open('cartography'));
  bindColorField('borderColor');
  $('borderType').value=b.kind;
  const read=()=>({...b,name:$('territory').value.trim(),kind:$('borderType').value,color:$('borderColor').value});
  run('drawBorder',()=>editor.begin(map,'border',{item:read()}));
  run('borderForm',()=>saveItem(editor,map,'borders',read()),'submit');
  bindDelete(editor,map,'borders',b);
}
export function labelForm(editor,map,label){
  const existing=map.map_labels.some(i=>i.id===label.id);
  const names={size:'Font Size (At 1,000 px Map Width)',spacing:'Letter Spacing (% Of Font Size)',opacity:'Opacity (%)',curve:'Curvature (−100 To 100)',rotation:'Rotation (Degrees)'};
  const controls=Object.entries(limits).map(([key,[min,max]])=>field(names[key],key,key==='spacing'?letterSpacing(label):label[key],'type="number" required step="1" min="'+min+'" max="'+max+'"')).join('');
  show(existing?'Edit Map Label':'Add Map Label','<form id="labelForm">'+field('Label Text','labelText',label.name,'required maxlength="100"')+colorField('labelColor','Label Color',label.color)+
    '<div class="fieldrow">'+controls+'</div><svg id="labelPreview" role="img" aria-label="Label preview" viewBox="-150 -55 300 110"></svg>'+
    '<div class="btnrow">'+button('placeLabel',label.point?'Move Label':'Place Label')+submit('Save Label',!!label.point)+(existing?button('removeFeature','Delete Label'):'')+'</div></form>',()=>editor.open('cartography'));
  const read=()=>({...label,name:$('labelText').value.trim(),color:$('labelColor').value,...Object.fromEntries(Object.keys(limits).map(k=>[k,$(k).valueAsNumber]))});
  const preview=()=>{
    const l=read();
    if(Object.entries(limits).some(([k,[lo,hi]])=>!Number.isFinite(l[k])||l[k]<lo||l[k]>hi))return;
    $('labelPreview').innerHTML=lettering({...l,name:l.name||'Map label'},'preview-curve',0,0);
    const svg=$('labelPreview'),box=svg.firstElementChild.getBBox(),angle=l.rotation*Math.PI/180;
    const width=Math.abs(box.width*Math.cos(angle))+Math.abs(box.height*Math.sin(angle));
    const height=Math.abs(box.width*Math.sin(angle))+Math.abs(box.height*Math.cos(angle));
    const scale=Math.max(1,width/280,height/100);
    svg.setAttribute('viewBox',[-150*scale,-60*scale,300*scale,120*scale].join(' '));
  };
  bindColorField('labelColor',preview);
  $('labelForm').oninput=preview;preview();
  run('placeLabel',()=>{
    for(const k of Object.keys(limits))if(!$(k).reportValidity())return;
    editor.begin(map,'label',{item:read()});
  });
  run('labelForm',()=>saveItem(editor,map,'map_labels',read()),'submit');
  bindDelete(editor,map,'map_labels',label);
}

export function roadForm(editor,map,road){
  const existing=map.roads.find(r=>r.id===road.id);
  const typeHelp=helpInfo('roadTypeHelp','About Road Types','Highways are solid, roads dashed, and trails dotted. Paths that meet or cross form a junction or crossroads.');
  show(existing?'Edit Road':'Draw Road','<form id="roadForm">'+field('Name','roadName',road.name,'required maxlength="100"')+
    '<div class="helpLine"><label for="roadKind">Type</label>'+typeHelp+'</div><select id="roadKind">'+Object.entries(roadKinds).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select>'+
    '<div class="btnrow">'+
    button('drawRoad',road.points.length?'Edit Path':'Draw Path')+(road.points.length?button('roadConnection','Connect To Location'):'')+submit('Save Road',road.points.length>=2)+
    (existing?button('deleteRoad','Delete Road'):'')+'</div></form>',()=>editor.open('cartography'));
  $('roadKind').value=road.kind;
  const read=()=>({...road,name:$('roadName').value.trim(),kind:$('roadKind').value});
  const editPath=()=>editor.begin(map,'road',{item:read()});
  run('drawRoad',editPath);
  if($('roadConnection'))run('roadConnection',()=>{editPath();editor.connectRoadPoint()});
  run('roadForm',()=>{
    const total=map.roads.reduce((n,r)=>n+(r.id===road.id?0:r.points.length),road.points.length);
    if(total>8192)throw new Error('The road network can hold up to 8,192 anchors. Simplify this or another road.');
    return saveItem(editor,map,'roads',read());
  },'submit');
  if(existing)run('deleteRoad',async()=>{
    if(await confirmRemoval({title:'Delete '+roadKinds[existing.kind].toLowerCase()+' “'+existing.name+'”?',action:'Delete Road',
      detail:'This removes this path from the party’s map and trip planner. Saved routes keep their paths. Travel estimates use the remaining roads and terrain.'})){
      await editor.save(map,{roads:map.roads.filter(r=>r.id!==road.id)});
    }
  });
}
