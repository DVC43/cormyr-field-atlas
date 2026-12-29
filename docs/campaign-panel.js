import {confirmRemoval} from './removals.js';
import {landCosts,originalTerrain,activeTerrainTypes,terrainDefault,terrainOverrides,waterKind} from './travel.js';
import {uploadImage,imageTypes} from './media.js';
import {playerRequest} from './players.js';
import {accountLabel, playerAccount} from './usernames.js';
import {db,campaign,checked,change,importPlate,isDM} from './campaign.js';
const $=id=>document.getElementById(id);
export const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function helpInfo(id,label,text){
  return '<span class="atlasHelp"><button type="button" aria-label="'+escape(label)+'" aria-describedby="'+id+'">'+window.atlasIcon('info')+
    '</button><span class="atlasTip" role="tooltip" id="'+id+'" hidden>'+escape(text)+'</span></span>';
}
// Each upload has its own format. Optional replacements keep their controls tucked away until selected.
export function imageField(id,label,{required=false,emblem=false,labelTip=''}={}){
  const note=emblem?'The atlas compares a 64-pixel badge with the original and keeps the smaller file.':
    'Both keep the original dimensions and use the original file when it is smaller.';
  const tip=helpInfo(id+'Tip','About File Format','WebP Lossy uses Photo quality 75 for painted artwork and photos. WebP Lossless preserves lettering and fine lines. '+note);
  const caption='<label for="'+id+'">'+escape(label)+'</label>';
  return '<div class="imageUpload">'+(labelTip?'<div class="helpLine">'+caption+helpInfo(id+'LabelTip','About '+label,labelTip)+'</div>':caption)+
    '<input type="file" id="'+id+'" data-upload accept="'+imageTypes+'" '+(required?'required':'')+'>'+
    (required?'':'<button type="button" class="btn" data-undo-upload hidden>Undo Replacement</button>')+
    '<div data-format-field'+(required?'':' hidden')+'><div class="helpLine"><label for="'+id+'Format">File Format</label>'+tip+'</div>'+
    '<select id="'+id+'Format" data-format required'+(required?'':' disabled')+'><option value="">Select File Format</option>'+
    '<option value="relief">WebP Lossy</option><option value="lettering">WebP Lossless</option></select></div></div>';
}
document.addEventListener('change',e=>{
  if(!e.target.matches('.imageUpload [data-upload]'))return;
  const file=e.target,group=file.closest('.imageUpload'),undo=group.querySelector('[data-undo-upload]');
  if(!undo)return;
  const pending=Boolean(file.files.length),format=group.querySelector('[data-format]');
  undo.hidden=!pending;group.querySelector('[data-format-field]').hidden=!pending;
  format.disabled=!pending;format.value='';
});
document.addEventListener('click',e=>{
  const undo=e.target.closest('[data-undo-upload]');
  if(!undo)return;
  const file=undo.closest('.imageUpload').querySelector('[data-upload]');
  file.value='';file.dispatchEvent(new Event('change',{bubbles:true}));file.focus();
});
export function uploadFrom(input){
  return uploadImage(input.files[0],input.closest('.imageUpload').querySelector('[data-format]').value);
}
export function closeHelpTip(){
  const tip=document.querySelector('.atlasTip:not([hidden])');
  if(tip)tip.hidden=true;
  return Boolean(tip);
}
function openHelpTip(group){
  closeHelpTip();
  group.querySelector('.atlasTip').hidden=false;
}
document.addEventListener('pointerover',e=>{
  const group=e.target.closest('.atlasHelp');
  if(group&&e.pointerType!=='touch'&&!group.contains(e.relatedTarget))openHelpTip(group);
});
document.addEventListener('pointerout',e=>{
  const group=e.target.closest('.atlasHelp');
  if(group&&e.pointerType!=='touch'&&!group.contains(e.relatedTarget)&&!group.contains(document.activeElement))group.querySelector('.atlasTip').hidden=true;
});
document.addEventListener('focusin',e=>{
  const group=e.target.closest('.atlasHelp');
  if(group)openHelpTip(group);
});
document.addEventListener('focusout',e=>{
  const group=e.target.closest('.atlasHelp');
  if(group)group.querySelector('.atlasTip').hidden=true;
});
document.addEventListener('click',e=>{
  const button=e.target.closest('.atlasHelp button');
  if(button)openHelpTip(button.parentElement);
});
document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('.atlasHelp'))closeHelpTip();
},true);
const btn=(id,text)=>'<button class="btn" type="button" id="'+id+'">'+escape(text)+'</button>';
export function settingsList(items,prefix,label=item=>item.name){
  if(!items.length)return '';
  const rows=items.map((item,i)=>'<li>'+btn(prefix+'-'+i,label(item,i))+'</li>');
  return '<ul class="settingsList">'+rows.join('')+'</ul>';
}
const check=(id,label,on)=>'<label class="inlineCheck"><input id="'+id+'" type="checkbox" '+(on?'checked':'')+'>'+escape(label)+'</label>';
const field=(id,label,value,max=150)=>'<label>'+escape(label)+'<input required id="'+id+'" maxlength="'+max+'" value="'+escape(value)+'"></label>';
export function status(text){$('campaignStatus').textContent=text}
export function show(title,html,back,titleHelp=''){
  const nav=$('campaignBack');nav.hidden=!back;nav.onclick=back?()=>Promise.resolve(back()).catch(e=>status(e.message)):null;
  $('campaignTitle').textContent=title;
  const help=$('campaignTitleHelp');help.innerHTML=titleHelp;help.hidden=!titleHelp;
  $('campaignBody').innerHTML=html;status('');
  if(!$('campaignDialog').open)$('campaignDialog').showModal();
}
export function run(id,fn,event='click',output=$('campaignStatus')){
  $(id).addEventListener(event,async e=>{
    e.preventDefault();const el=e.currentTarget,buttons=el.matches('form')?[...el.querySelectorAll('button')]:[el];
    output.textContent='';
    try{const task=fn(e);buttons.forEach(b=>b.disabled=true);await task}catch(err){output.textContent=err.message}
    finally{buttons.forEach(b=>b.disabled=false)}
  });
}
export function closeSettings(){$('campaignDialog').close()}
$('closeCampaign').onclick=closeSettings;
export async function signOut(){
  const {error}=await db.auth.signOut({scope:'local'});if(error)throw error;location.reload();
}
export function seedInput(target,report){
  const label=document.createElement('label');label.className='btn';label.textContent='Import Private Map B Folder';
  const input=document.createElement('input');input.type='file';input.webkitdirectory=true;input.multiple=true;input.hidden=true;label.append(input);target.append(label);
  input.onchange=async()=>{input.disabled=true;try{await importPlate(input.files,report);location.reload()}catch(e){report(e.message);input.disabled=false;input.value=''}};
}
export function setupCampaignNav(api){
  if(campaign.role!=='dm')return;
  $('dmTools').hidden=!isDM();
  const preview=$('previewMode');
  preview.textContent=campaign.preview?'Return To DM View':'Player Preview';
  preview.onclick=()=>{
    sessionStorage.setItem('atlas-preview',campaign.preview?'':'1');location.reload();
  };
  if(!isDM())return;
  $('legendToolHelp').innerHTML=helpInfo('legendHelp','About The Map Legend','Use the map legend to create reusable icons. After placement they can be edited and moved.');
  const actions={dmLegend:api.openLegend,artSettings:()=>artList(api),partySettings:()=>party(api),travelSettings:()=>travelList(api),
    mapSetup:()=>api.mapSetup('map'),terrainSetup:()=>api.mapSetup('terrain'),cartographySetup:()=>api.mapSetup('cartography')};
  for(const [id,open] of Object.entries(actions)){
    $(id).onclick=async()=>{
      api.endDrawing();
      try{await open()}catch(err){api.notify(err.message)}
    };
  }
}
async function party(api){
  show('Manage Players','<p role="status">Loading players…</p>',closeSettings);
  const loading=$('campaignBody').firstElementChild;
  let members;
  try{members=await playerRequest('manage',{},true)}catch(err){
    if(loading.isConnected&&$('campaignDialog').open)loading.textContent=err.message;
    return;
  }
  if(!loading.isConnected||!$('campaignDialog').open)return;
  const usernameTip=helpInfo('playerUsernameTip','About Player Username','New players choose their name at sign-in. They can set a password or leave it blank.');
  const players=settingsList(members,'player',m=>accountLabel(m.email)+(m.protected?' · Password Set':m.id?' · Name Only':' · Setup Needed'));
  show('Manage Players','<form id="addPlayer"><div class="helpLine"><label for="newName">Player Username</label>'+usernameTip+'</div>'+
    '<input id="newName" required minlength="3" maxlength="32" autocapitalize="none" spellcheck="false"><button class="btn primary">Add Player</button></form>'+
    '<section class="currentPlayers"><h3>Current Players</h3>'+(players||'<p>No players yet.</p>')+'</section>',closeSettings);
  run('addPlayer',async()=>{
    const name=accountLabel(playerAccount($('newName').value));
    await playerRequest('add',{name},true);await party(api);status('Player added.');
  },'submit');
  members.forEach((m,i)=>run('player-'+i,()=>managePlayer(m,api)));
}
function managePlayer(member,api){
  const who=accountLabel(member.email),target={email:member.email,id:member.id};
  show(who,'<form id="passwordForm"><label>New Player Password<input id="newPassword" type="password" required minlength="8" maxlength="72" autocomplete="new-password"></label><div class="btnrow"><button class="btn primary">Set Password</button>'+
    (member.protected||!member.id?btn('clearPassword',member.id?'Remove Password':'Enable Name-Only Access'):'')+btn('removePlayer','Remove Player')+'</div></form>',()=>party(api));
  async function update(value){
    await playerRequest('password',{...target,password:value},true);await party(api);
    status(value?'Password updated.':'Player can now enter by name.');
  }
  run('passwordForm',()=>update($('newPassword').value),'submit');
  if($('clearPassword'))run('clearPassword',async()=>{
    const action=member.id?'Remove Password':'Enable Name-Only Access';
    if(await confirmRemoval({title:action+' for '+who+'?',action,detail:'Anyone who selects this name will be able to enter the atlas and act as this player.'}))await update('');
  });
  run('removePlayer',async()=>{
    if(!await confirmRemoval({title:'Remove player “'+who+'”?',action:'Remove Player',
      detail:'This removes their campaign access. Their journal entries stay under their original name.'}))return;
    await playerRequest('remove',target,true);await api.refresh();await party(api);status('Player removed.');
  });
}
function artList(api){
  const info=helpInfo('mapLayersHelp','About Map Layers','The lowest visible layer is treated as the base map. Transparent areas of layers added above the base will show the map artwork underneath.');
  show('Map Layers','<div class="artListHeading"><h3>Manage Artwork Layers</h3>'+btn('addArt','Add Artwork')+'</div><div class="layerList" id="dmLayerList"></div>',closeSettings,info);
  renderLayerList($('dmLayerList'),api);
  run('addArt',()=>artEdit(null,api));
}
function orderArrow(id,name,up,disabled){
  const direction=up?'Up':'Down',label=escape('Move '+name+' '+direction);
  return '<button type="button" class="layerArrow" id="'+direction+'-'+id+'" data-layer-action="'+direction+'" aria-label="'+label+'" title="'+label+'"'+
    (disabled?' disabled':'')+'>'+(up?'&uarr;':'&darr;')+'</button>';
}
export function renderLayerList(list,api){
  const manage=isDM()&&list.id==='dmLayerList';
  const {overlays,visible,baseId}=api.layerState(),loaded=new Set(overlays.map(a=>a.id));
  const artwork=manage?campaign.artwork:overlays;
  const artworkRows=artwork.map((art,index)=>{
    const available=loaded.has(art.id)&&!art.deleting;
    let name=escape(art.name),arrows='';
    if(manage){
      const audience=art.deleting?'Removal pending':art.revealed?'Players and DM':'DM Only';
      name='<button type="button" class="backbtn detailLink layerName" id="art-'+escape(art.id)+'" data-layer-action="edit">'+name+'</button>'+
        '<small>'+(art.id===baseId?'Base · ':'')+audience+(!available&&!art.deleting?' · Image unavailable':'')+'</small>';
      const id=escape(art.id);
      arrows=orderArrow(id,art.name,true,index===artwork.length-1)+orderArrow(id,art.name,false,index===0);
    }
    return layerRow(art,name,arrows,available,visible);
  });
  if(manage)artworkRows.reverse();
  const overlayRows=[];
  for(const [id,name,items] of [['roads','Highways, Roads, And Trails',campaign.mapSettings?.roads],['borders','Borders',campaign.mapSettings?.borders],['labels','Map Labels',campaign.mapSettings?.map_labels]]){
    if(!items?.length)continue;
    const label=id==='roads'?'<div class="helpLine"><span>'+name+'</span>'+
      helpInfo(list.id+'-roads-tip','About the road overlay','Hide this overlay to remove the road lines from your map. Plan Trip still uses the road network.')+'</div>':name;
    overlayRows.push(layerRow({id,name},label,'',true,visible));
  }
  const focused=list.contains(document.activeElement)?document.activeElement:null;
  const switchHeading='<div class="visibilityHeading">Show On My Map</div>';
  let html='';
  if(artworkRows.length){
    html=(manage?'':'<h3>Artwork Layers</h3>')+switchHeading+'<ul>'+artworkRows.join('')+'</ul>';
  }else if(manage&&overlayRows.length){
    html='<p class="hint">No artwork layers are available.</p>';
  }
  if(overlayRows.length){
    html+='<section aria-label="Map Overlays"><h3>Map Overlays</h3>'+(artworkRows.length?'':switchHeading)+'<ul>'+overlayRows.join('')+'</ul></section>';
  }
  list.innerHTML=html||'<p class="hint">No map layers are available.</p>';
  if(focused){
    const previous=focused.id?list.querySelector('#'+CSS.escape(focused.id)):
      list.querySelector('button[aria-describedby='+CSS.escape(focused.getAttribute('aria-describedby'))+']');
    const target=previous&&!previous.disabled?previous:previous?.closest('li')?.querySelector('.layerName')||list.closest('dialog').querySelector('.dialogHead .iconbutton');
    target.focus({preventScroll:true});
  }
  list.onclick=async event=>{
    const control=event.target.closest('button[data-layer-action]');
    if(!control||control.disabled)return;
    const id=control.closest('[data-layer-id]').dataset.layerId,action=control.dataset.layerAction;
    if(action==='toggle'){api.toggleLayer(id);renderLayerList(list,api);return}
    if(!manage||!isDM())return;
    const index=artwork.findIndex(art=>art.id===id);
    if(index<0)return;
    if(action==='edit'){artEdit(artwork[index],api);return}
    await moveArtwork(list,api,artwork,index,action==='Up'?1:-1);
  };
}
async function moveArtwork(list,api,artwork,index,delta){
  const expected=artwork.map(a=>a.id),ordered=expected.slice(),next=index+delta;
  if(list.getAttribute('aria-busy')==='true'||next<0||next>=ordered.length)return;
  [ordered[index],ordered[next]]=[ordered[next],ordered[index]];
  list.setAttribute('aria-busy','true');status('');
  try{checked(await db.rpc('atlas_order_artwork',{expected,ordered}))}
  catch(err){if(list.isConnected)status(err.message)}
  finally{
    try{await api.refresh()}catch(err){if(list.isConnected)status(err.message)}
    list.removeAttribute('aria-busy');
  }
}
function layerRow(layer,nameHTML,arrows,available,visible){
  const id=escape(layer.id),name=escape(layer.name);
  return '<li class="layerRow" data-layer-id="'+id+'">'+window.atlasIcon('map')+'<div class="layerInfo">'+nameHTML+'</div>'+arrows+
    '<button type="button" class="layerToggle" role="switch" id="visibility-'+id+'" data-layer-action="toggle" aria-label="Show '+name+' on my map" aria-checked="'+
    Boolean(available&&visible[layer.id])+'"'+(available?'':' disabled')+'><span class="switch" aria-hidden="true"></span></button></li>';
}
function artEdit(art,api){
  const coords=[['x','Left Offset (%)',0,-100,100],['y','Top Offset (%)',0,-100,100],['width','Width (%)',100,.1,300],['height','Height (%)',100,.1,300],['opacity','Opacity (%)',100,0,100]];
  const back=()=>artList(api);
  const remove=art?btn('deleteArt',art.deleting?'Finish Removing Artwork':'Delete Artwork'):'';
  const form='<form id="artForm">'+field('artName','Layer Name',art?.name||'')+imageField('imageFile',art?'Replace Image (Optional)':'Image File',{required:!art})+
    '<div class="fieldrow">'+coords.map(([k,label,v,min,max])=>'<label>'+label+'<input type="number" id="art-'+k+'" required step="any" min="'+min+'" max="'+max+'" value="'+(art?(k==='opacity'?100*art[k]:art[k]):v)+'"></label>').join('')+'</div>'+
    check('artRevealed','Available To Players',art?.revealed)+'<div class="btnrow"><button class="btn primary">Save Artwork</button>'+remove+'</div></form>';
  show(art?'Edit Artwork':'Add Map Layers',art?.deleting?remove:form,back);
  if(art)run('deleteArt',async()=>{
    const action=art.deleting?'Finish Removal':'Delete Layer';
    const image=art.path.startsWith('uploads/')?' Its uploaded image will also be deleted.':'';
    const base=api.current().art?.id===art.id?' The next visible layer, if any, becomes the base.':'';
    if(!await confirmRemoval({title:action+' “'+art.name+'”?',action,detail:'This removes the artwork layer from the campaign map.'+image+base}))return;
    if(!art.deleting)art=await change('atlas_artwork',{deleting:true,revealed:false},art);
    if(art.path.startsWith('uploads/'))checked(await db.storage.from('atlas').remove([art.path]));
    await change('atlas_artwork',{},art,true);await api.refresh();artList(api);status('Artwork removed.');
  });
  if(art?.deleting)return;
  run('artForm',async()=>{
    const fields={name:$('artName').value.trim(),revealed:$('artRevealed').checked};
    for(const [k] of coords)fields[k]=Number($('art-'+k).value)/(k==='opacity'?100:1);
    const file=$('imageFile').files[0];
    const replacingUpload=file&&art?.path.startsWith('uploads/');
    if(replacingUpload&&!await confirmRemoval({title:'Replace the image for “'+art.name+'”?',action:'Replace Image',
      detail:'Saving this layer will delete its previous uploaded image and display '+file.name+' in its place.'}))return;
    if(file){
      status('Preparing and uploading layer…');
      fields.path=await uploadFrom($('imageFile'));
    }
    if(!art)fields.id=crypto.randomUUID();
    await change('atlas_artwork',fields,art);
    if(replacingUpload)await db.storage.from('atlas').remove([art.path]);
    await api.refresh();artList(api);status('Artwork saved.');
  },'submit');
}

function travelList(api){
  const modes=campaign.modes;
  show('Travel Settings',settingsList(modes,'travel',m=>m.name+' · '+m.mph+' mph')+
    '<div class="btnrow">'+btn('addMode','Add Travel Mode')+'</div>',closeSettings);
  run('addMode',()=>editMode(null,api));
  modes.forEach((m,i)=>run('travel-'+i,()=>editMode(m,api)));
}
function editMode(prior,api){
  const mode=prior||{name:'',mph:3,medium:'land',costs:landCosts,use_paces:true};
  const catalog=campaign.mapSettings?.terrain_types,types=activeTerrainTypes(catalog??originalTerrain);
  const values=catalog?terrainOverrides(mode):mode.costs;
  const costs=types.map(type=>'<label>'+escape(type.name)+'<input id="cost-'+type.kind+'" type="number" min="1" max="10" step="any" '+
    (catalog?'placeholder="Default · '+terrainDefault(type,waterKind(type.kind)?'water':'land')+'×"':'required')+' value="'+escape(values[type.kind]??'')+'"></label>').join('');
  show(prior?'Edit Travel Mode':'Add Travel Mode','<form id="modeForm">'+field('modeName','Mode Name',mode.name,60)+
    '<label>Normal Travel Rate (mph)<input id="modeRate" type="number" min="0.1" max="100" step="any" required value="'+mode.mph+'"></label>'+
    '<label>Travels On<select id="modeMedium"><option value="land">Land</option><option value="water">Water</option></select></label>'+
    check('usePaces','Use Slow, Normal And Fast Paces And Forced-March Saves',mode.use_paces)+
    '<fieldset><legend>Terrain Cost Multipliers</legend><p class="hint">'+(catalog?'Leave a cost blank to follow the terrain default. Enter a multiplier to override it for this mode.':'1× is ordinary travel. 2× costs twice as much movement.')+'</p><div class="fieldrow">'+costs+'</div></fieldset>'+
    '<div class="btnrow"><button class="btn primary" type="submit">Save Travel Mode</button>'+(prior?btn('deleteMode','Delete Travel Mode'):'')+'</div></form>',()=>travelList(api));
  const medium=$('modeMedium');
  medium.value=mode.medium;
  function showCosts(){types.forEach(({kind:i})=>{
    $('cost-'+i).closest('label').hidden=(medium.value==='water')!==waterKind(i);
  })}
  medium.onchange=showCosts;showCosts();
  run('modeForm',async()=>{
    const fields={name:$('modeName').value.trim(),mph:Number($('modeRate').value),medium:medium.value,use_paces:$('usePaces').checked};
    if(catalog){
      fields.terrain_overrides={};
      types.forEach(({kind:i})=>{
        const input=$('cost-'+i);
        if(input.value!=='')fields.terrain_overrides[i]=input.valueAsNumber;
      });
      fields.costs=originalTerrain.map((type,i)=>catalog[i].deleted?1:(fields.terrain_overrides[i]??terrainDefault(type,fields.medium)));
    }else fields.costs=types.map((_,i)=>Number($('cost-'+i).value));
    if(!prior)fields.id=crypto.randomUUID();
    await change('atlas_travel_modes',fields,prior);await api.refresh();travelList(api);status('Travel mode saved.');
  },'submit');
  if(prior)run('deleteMode',async()=>{
    if(!await confirmRemoval({title:'Delete travel mode “'+prior.name+'”?',action:'Delete Travel Mode',
      detail:'New routes will lose this travel option. Saved routes keep their stored travel settings.'}))return;
    await change('atlas_travel_modes',{},prior,true);await api.refresh();travelList(api);
  });
}
