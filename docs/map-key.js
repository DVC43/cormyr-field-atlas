import {iconSize,bindIconSizeFields,setupIconSizeEditor} from './place-icon-size.js';
import {focusAfterRefresh} from './panel-focus.js';
import {confirmRemoval,bindImageRemoval} from './removals.js';
import {groups,entriesFor,entryDirectory,entryFields,readEntry,bindEntryEditor,loadImages,PhotoViewer,bindEntryDisclosures} from './place-entries.js?v=b88321db7886';
import {referenceURL,linkedNotes} from './links.js';
import {db, campaign, isDM, change, checked} from './campaign.js';
import {escape as esc,imageField,uploadFrom,helpInfo} from './campaign-panel.js';
import {accountLabel} from './usernames.js';

const $ = id => document.getElementById(id);
const options={...Object.fromEntries(Object.entries(groups).map(([id,g])=>[id,g.title])),image:'Location Image'};
const button = (id,label) => '<button type="button" class="btn" id="'+id+'">'+esc(label)+'</button>';
const textField = (id,label,value,max) => '<label>'+label+'<input required id="'+id+'" maxlength="'+max+'" value="'+esc(value)+'"></label>';
const area = (id,label,value,max) => '<label>'+label+'<textarea id="'+id+'" maxlength="'+max+'">'+esc(value)+'</textarea></label>';
const check = (id,label,on) => '<label class="inlineCheck"><input type="checkbox" id="'+id+'" '+(on?'checked':'')+'>'+esc(label)+'</label>';
const image = (path,label,css) => path?'<img data-media="'+esc(path)+'" class="'+css+'" alt="'+esc(label)+'">':'';
const prose = text => '<p class="noteText">'+linkedNotes(text,esc)+'</p>';
const compareName = field => (a,b)=>a[field].localeCompare(b[field]);

function bindKeySizeEditor(type) {
  const panel=$('keySizeRange'), toggle=$('adjustKeyIconSize'), file=$('keyIcon');
  const editor=bindIconSizeFields(panel,loadImages);
  let staged=type;
  const previewIcon=()=>editor.setImage(type?.icon_path,($('keyLabel').value.trim()||'Legend')+' map icon',file.files[0]);
  function setOpen(open) {
    panel.disabled=panel.hidden=!open;
    toggle.setAttribute('aria-expanded',String(open));
    if(open){
      editor.start(staged);
      previewIcon();
      panel.elements.zoomedOut.focus();
    }else toggle.focus();
  }
  toggle.onclick=()=>setOpen(panel.hidden);
  file.addEventListener('change',()=>{if(!panel.hidden)previewIcon()});
  $('cancelKeySize').onclick=()=>setOpen(false);
  const apply=$('applyKeySize');
  apply.onclick=()=>{
    for(const input of panel.querySelectorAll('input')){
      if(!input.reportValidity())return;
    }
    staged=editor.fields();
    setOpen(false);
  };
  panel.onkeydown=event=>{
    if(event.key==='Enter' && event.target.matches('input')){
      event.preventDefault();
      apply.click();
    }
  };
  // Saving the key also accepts a valid range while the editor is open.
  return ()=>panel.hidden
    ? {icon_min_px:staged?.icon_min_px??null,icon_max_px:staged?.icon_max_px??null}
    : editor.fields();
}

const detailsLimit=30000;
function playerDetails(place){
  // Legacy references were public. Surface them in the same editable text as new links.
  return [place.pc_details,referenceURL(place.reference)?place.reference.trim():''].filter(Boolean).join('\n\n');
}
function savedPlayerDetails(text,place){
  if(text.length<=detailsLimit)return {pc_details:text,reference:''};
  // An existing location could fill both database fields independently.
  const suffix='\n\n'+(place.reference||'').trim();
  if(place.reference&&text.endsWith(suffix)&&text.length-suffix.length<=detailsLimit){
    return {pc_details:text.slice(0,-suffix.length),reference:place.reference};
  }
  throw new Error('Player Details must be 30,000 characters or fewer to save an edited reference link.');
}

// The full-location RPC replaces each enabled section, including those outside the active editor.
// Carry its original snapshot and version together. Disabled sections are retained by the database.
function locationPayload(k,p,entries=[],dmDetails='',imagePath=null){
  const sections={image:imagePath};
  for(const kind of Object.keys(groups))sections[kind]=entries.filter(e=>e.kind===kind);
  return {entry_format:2,id:p.id||crypto.randomUUID(),type_id:k.id,x:p.x,y:p.y,name:p.name||'',
    revealed:p.revealed??false,pc_details:p.pc_details??'',reference:p.reference??'',
    dm_details:dmDetails,enabled_fields:p.enabled_fields??null,sections};
}

function placementList(places,editing){
  const rows=places.map(p=>'<li><div><button class="backbtn detailLink" type="button" data-place="'+esc(p.id)+'">'+esc(p.name)+'</button>'+
    (editing?'<small class="legendVisibility">'+(p.revealed?'Revealed':'DM Only')+'</small>':'')+'</div>'+
    '<button class="btn" type="button" data-locate="'+esc(p.id)+'" aria-label="Show '+esc(p.name)+' On Map">Show On Map</button></li>');
  return '<ul>'+rows.join('')+'</ul>';
}

function legendCard(k,places,filtered,expandedKey){
  const titleId='legendKey-'+esc(k.id),panelId='legendPlaces-'+esc(k.id);
  let disclosure='',panel='';
  if(places.length){
    const label='View Locations ('+places.length+')',list=placementList(places,true);
    if(filtered){
      disclosure='<details class="symbolLocations" open><summary id="locations-'+esc(k.id)+'">'+label+'</summary>'+list+'</details>';
    }else{
      const open=expandedKey===String(k.id);
      disclosure='<button type="button" class="backbtn detailLink legendDisclosure" aria-controls="'+panelId+'" aria-expanded="'+open+'" data-legend-key="'+esc(k.id)+'">'+label+'</button>';
      panel='<section class="legendPlacements symbolLocations" aria-labelledby="'+panelId+'-heading" id="'+panelId+'"'+(open?'':' hidden')+'>'+
        '<h4 id="'+panelId+'-heading">'+esc(k.label)+' Locations</h4>'+list+'</section>';
    }
  }
  return '<section class="legendCard" aria-labelledby="'+titleId+'"><header>'+image(k.icon_path,'','keyIcon')+
    '<h3 id="'+titleId+'">'+esc(k.label)+'</h3></header>'+(k.details?prose(k.details):'')+
    '<div class="legendActions">'+button('editType-'+esc(k.id),'Edit')+button('placeType-'+esc(k.id),'Place On Map')+'</div>'+disclosure+'</section>'+panel;
}

function listen(id,handler,event='click'){
  const el=$(id);
  el.addEventListener(event,async e=>{
    e.preventDefault();
    const owner=el.form||el;
    if(owner.dataset.busy)return;
    owner.dataset.busy='1';
    const submit=event==='submit'?el.querySelector('[type="submit"]'):el;
    try{const task=handler();submit.disabled=true;await task}catch(err){if(el.isConnected)$('keyStatus').textContent=err.message}
    finally{delete owner.dataset.busy;submit.disabled=false}
  });
}
function sectionsFor(place){
  return db.from('atlas_place_sections').select('kind,image_path').eq('place_id',place.id).then(checked);
}
async function notesFor(place){
  const notes=[];
  for(let i=0;;i+=500){
    const page=checked(await db.from('atlas_place_notes').select('*').eq('place_id',place.id).order('id').range(i,i+499));
    notes.push(...page);
    if(page.length<500)return notes.sort(compareName('author_name'));
  }
}
export class MapKey {
  constructor(api){
    this.api=api;
    this.syncIconSize=setupIconSizeEditor($('placeSizeControls'),loadImages,async (place,fields)=>{
      if(!isDM())throw new Error('Only the DM can adjust a map icon size.');
      const version=checked(await db.rpc('atlas_save_place',{place_id:place.id,expected_version:place.version,
        zoomed_out_px:fields.icon_min_px,zoomed_in_px:fields.icon_max_px}));
      const saved={...place,...fields,version};
      const index=this.places.findIndex(p=>p.id===place.id);
      if(index>=0&&this.places[index].version<=version)this.places[index]=saved;
      this.api.redraw();
      this.api.refresh().catch(err=>this.api.notify(err.message));
      return saved;
    });
    this.expanded=new Set();this.photos=new PhotoViewer();
    this.openEntries=new Set();bindEntryDisclosures($('referenceContent'),this.openEntries);
    $('referenceContent').addEventListener('toggle',e=>{
      if(e.target.isConnected&&e.target.matches('details[data-symbol]:not([data-filtered])')){
        if(e.target.open)this.expanded.add(e.target.dataset.symbol);else this.expanded.delete(e.target.dataset.symbol);
      }
    },true);
    this.types=[];
    this.typeById=new Map();
    this.places=[];
    this.icons=new Map();
    this.epoch=0;
    $('closeReference').onclick=()=>$('referenceDialog').close();
    $('referenceDialog').addEventListener('close',()=>{
      if(!$('referenceDialog').open){this.syncIconSize(null);this.page=null;this.searchText='';this.visibility='all';this.placeId=null;this.openEntries.clear();this.epoch++;this.photos.close()}
    });
  }
  sync(types,places){
    this.places=places.filter(p=>isDM()||p.revealed).sort(compareName('name'));
    const used=new Set(this.places.map(p=>p.type_id));
    this.types=types.filter(k=>isDM()||used.has(k.id)).sort(compareName('label'));
    this.typeById=new Map(this.types.map(k=>[k.id,k]));
    for(const k of this.types){
      if(this.icons.has(k.icon_path))continue;
      this.icons.set(k.icon_path,null);
      this.api.loadIcon(k.icon_path).then(img=>{this.icons.set(k.icon_path,img);this.api.redraw()}).catch(()=>this.icons.delete(k.icon_path));
    }
    if(!$('referenceDialog').open||$('removalDialog').open)return;
    if(this.page==='legend'&&this.listStamp!==this.stamp()){
      const restore=focusAfterRefresh($('referenceDialog'),'#legendSearch');this.legendResults();restore();
    }
    if(this.page==='detail'){
      if(!isDM())this.syncIconSize(null);
      const place=this.places.find(p=>p.id===this.placeId);
      if(!place){
        const restore=focusAfterRefresh($('referenceDialog'),'#legendSearch');
        this.list();restore();return;
      }
      this.detail(place,true).catch(err=>this.api.notify(err.message));
    }
  }
  show(page,title,body,back,heading=null){
    if(page!=='detail')this.photos.close();
    this.syncIconSize(heading?.sizePlace,heading?.keyType);
    this.page=page;
    this.epoch++;
    $('referenceDialog').classList.toggle('dmLegend',page==='legend'&&isDM());
    $('referenceDialog').classList.toggle('locationDetail',page==='detail');
    $('keyTitle').textContent=title;
    $('locationIcon').innerHTML=heading?image(heading.icon,'','keyIcon'):'';
    $('locationIcon').hidden=!heading?.icon;
    const preview=$('locationPreview');
    preview.hidden=!heading?.photo;
    preview.innerHTML=heading?.photo?image(heading.photo,'',''):'';
    if(heading?.photo){
      preview.dataset.photo=heading.photo;
      preview.dataset.photoTitle=title;
      preview.title='Enlarge '+title+' location image';
      preview.setAttribute('aria-label',preview.title);
    }else{
      delete preview.dataset.photo;
    }
    $('locationActions').innerHTML=heading?.actions||'';
    $('locationActions').hidden=!heading;
    $('locationType').textContent=heading?.type||'';
    $('locationMeta').hidden=!heading;
    $('locationImageAction').innerHTML=heading?.imageAction?'<button type="button" class="backbtn detailLink" id="editPlaceImage">'+heading.imageAction+'</button>':'';
    $('keyStatus').textContent='';
    $('keyBack').hidden=!back;
    $('keyBack').onclick=back||null;
    $('referenceContent').innerHTML=body;
    if(!$('referenceDialog').open)$('referenceDialog').showModal();
    loadImages($('referenceDialog'));
  }
  stamp(){
    return JSON.stringify([this.types.map(k=>[k.id,k.version]),this.places.map(p=>[p.id,p.version])]);
  }
  list(){
    const filters='<label>Find A Location<input type="search" id="legendSearch" autocomplete="off" value="'+esc(this.searchText)+'"></label>'+
      (isDM()?'<label>Visibility<select id="legendVisibility"><option value="all">All Locations</option><option value="revealed">Revealed</option><option value="hidden">DM Only</option></select></label>':'');
    this.show('legend','Map Legend','<div class="legendFilters">'+filters+
      (isDM()?button('newKey','New Key Entry'):'')+'</div><div id="legendResults"></div>');
    $('legendSearch').oninput=()=>{this.searchText=$('legendSearch').value;this.legendResults()};
    if(isDM()){
      $('legendVisibility').value=this.visibility||'all';
      $('legendVisibility').onchange=()=>{this.visibility=$('legendVisibility').value;this.legendResults()};
      listen('newKey',()=>this.editType());
    }
    this.legendResults();
  }
  legendResults(){
    const editing=isDM(),query=(this.searchText||'').trim().toLocaleLowerCase();
    const visibility=editing?(this.visibility||'all'):'all';
    const filtered=Boolean(query)||visibility!=='all';
    this.listStamp=this.stamp();
    const locationsByType=new Map();
    for(const p of this.places){
      if(!p.name.toLocaleLowerCase().includes(query)||(visibility!=='all'&&p.revealed!==(visibility==='revealed')))continue;
      if(!locationsByType.has(p.type_id))locationsByType.set(p.type_id,[]);
      locationsByType.get(p.type_id).push(p);
    }
    let body='';
    for(const k of this.types){
      const places=locationsByType.get(k.id)||[];
      if(filtered&&!places.length)continue;
      if(editing){
        body+=legendCard(k,places,filtered,this.expandedKey);
        continue;
      }
      if(!query&&k.show_in_player_legend===false)continue;
      const locations=places.length?'<details class="symbolLocations" data-symbol="'+esc(k.id)+'" '+
        (filtered?'open data-filtered':this.expanded.has(k.id)?'open':'')+'><summary id="locations-'+esc(k.id)+'">View Locations ('+places.length+')</summary>'+placementList(places,false)+'</details>':'';
      body+='<section class="keyItem">'+image(k.icon_path,'','keyIcon')+'<div><h3>'+esc(k.label)+'</h3>'+
        (k.details?prose(k.details):'')+locations+'</div></section>';
    }
    if(filtered&&!body)body='<p role="status">No matching locations.</p>';
    else if(!body)body=prose(editing?'Add a key entry to choose its icon and location fields.':'No icons are listed. Search for a revealed location by name.');
    const results=$('legendResults');results.innerHTML=body;loadImages(results);
    results.querySelectorAll('[data-place],[data-locate]').forEach(btn=>{
      btn.onclick=()=>{
        const p=this.places.find(v=>v.id===(btn.dataset.place||btn.dataset.locate));
        if(!p)return;
        if(btn.dataset.locate)this.locate(p);
        else this.detail(p).catch(err=>this.api.notify(err.message));
      };
    });
    if(!editing)return;
    for(const toggle of results.querySelectorAll('[data-legend-key]')){
      toggle.onclick=()=>{
        const open=toggle.getAttribute('aria-expanded')==='false';
        const previous=results.querySelector('[data-legend-key][aria-expanded="true"]');
        if(previous){
          previous.setAttribute('aria-expanded','false');
          $(previous.getAttribute('aria-controls')).hidden=true;
        }
        this.expandedKey=open?toggle.dataset.legendKey:null;
        toggle.setAttribute('aria-expanded',String(open));
        $(toggle.getAttribute('aria-controls')).hidden=!open;
      };
    }
    this.types.forEach(k=>{
      if(filtered&&!locationsByType.has(k.id))return;
      listen('editType-'+k.id,()=>this.editType(k));
      listen('placeType-'+k.id,()=>this.choose((x,y)=>this.editPlace(k,{x,y}),{type_id:k.id}));
    });
  }
  locate(place){
    $('referenceDialog').close();
    this.api.locate(place);
  }
  async choose(callback,place){
    if(!await this.api.canLeaveJournal())return;
    this.onPick=callback;
    $('referenceDialog').close();
    this.api.choosePoint(place);
  }
  pick(x,y){
    const fn=this.onPick;this.onPick=null;
    if(fn)Promise.resolve(fn(x,y)).catch(err=>this.api.notify(err.message));
  }
  editType(k){
    if(!isDM())return;
    const enabled=k?.enabled||[];
    const existingType=k??this.types[0];
    const sizeFields=!existingType||Object.hasOwn(existingType,'icon_min_px')?
      '<div><button type="button" class="backbtn detailLink" id="adjustKeyIconSize" aria-expanded="false" aria-controls="keySizeRange">Adjust Map Icon Size</button>'+
      '<fieldset id="keySizeRange" hidden disabled><legend>Default Map Icon Size</legend><div class="sizeContent" data-size-fields></div>'+
      '<div class="btnrow"><button type="button" id="applyKeySize" class="btn primary">Apply</button>'+button('cancelKeySize','Cancel')+
      '<button class="backbtn detailLink" type="button" data-reset-size>Use Atlas Default</button></div></fieldset></div>':'';
    const iconTip='For clear detail at high zoom, use an original icon at least 256 pixels on its longest side.';
    this.show('edit',k?'Edit Key Entry':'New Key Entry','<form id="keyForm">'+textField('keyLabel','Icon Label',k?.label,120)+
      image(k?.icon_path,'Current icon','keyIcon')+imageField('keyIcon',k?'Replace Icon (Optional)':'Icon Image',{required:!k,labelTip:iconTip})+
      sizeFields+area('keyDetails','Icon Details (Optional)',k?.details,15000)+
      '<div class="helpLine">'+check('showInPlayerLegend','Show In Player Legend',k?.show_in_player_legend??true)+
      helpInfo('playerLegendTip','About Show In Player Legend','Players can always search for revealed locations by name or open them on the map.')+'</div>'+
      '<fieldset><legend>Optional Location Fields</legend><div class="fieldChecks">'+Object.entries(options).map(([id,title])=>check('enable-'+id,title,enabled.includes(id))).join('')+'</div></fieldset>'+
      '<fieldset class="fieldGroup" id="keyDefault">'+image(k?.image_path,'Current default image','keyPhoto')+imageField('typeImage','Default Location Image (Optional)')+(k?.image_path?check('clearDefault','Remove Default Image',false):'')+'</fieldset>'+
      '<div class="btnrow"><button type="submit" class="btn primary">Save Key Entry</button>'+(k?button('deleteKey','Delete Key Type'):'')+'</div></form>',()=>this.list());
    const readSize=$('keySizeRange') && bindKeySizeEditor(k);
    bindImageRemoval($('clearDefault'),$('typeImage'));
    if(k)listen('deleteKey',()=>this.deleteType(k));
    const toggle=()=>$('keyDefault').disabled=$('keyDefault').hidden=!$('enable-image').checked;
    toggle();$('enable-image').onchange=toggle;
    listen('keyForm',async()=>{
      const icon=$('keyIcon').files[0],file=$('clearDefault')?.checked?null:$('typeImage').files[0];
      const fields={label:$('keyLabel').value.trim(),details:$('keyDetails').value,enabled:Object.keys(options).filter(id=>$('enable-'+id).checked)};
      if(readSize){
        const range=readSize();
        if(k || range.icon_min_px!=null)Object.assign(fields,range);
      }
      fields.show_in_player_legend=$('showInPlayerLegend').checked;
      const previous=$('clearDefault')?.checked?null:k?.image_path;
      fields.image_path=fields.enabled.includes('image')?(file?await uploadFrom($('typeImage')):previous||null):null;
      fields.icon_path=icon?await uploadFrom($('keyIcon')):k.icon_path;
      await change('atlas_key_types',fields,k);
      await this.api.refresh();this.list();
    },'submit');
  }
  async deleteType(k){
    if(!isDM())return;
    const placements=this.places.filter(p=>p.type_id===k.id);
    const count=placements.length;
    const scope=count?'This also deletes '+count+' placed '+(count===1?'location':'locations')+' and their location details, including establishment and NPC entries. Party notes move to the Field Journal under their original authors.':'This icon has no placed locations.';
    if(!await confirmRemoval({title:'Delete Map Legend type “'+k.label+'”?',action:'Delete Key Type',detail:scope,items:placements.map(p=>p.name)}))return;
    const expected=Object.fromEntries(placements.map(p=>[p.id,p.version]));
    const archived=checked(await db.rpc('atlas_delete_key_type',{key_id:k.id,expected_version:k.version,expected_places:expected}));
    await this.api.refresh();this.list();
    this.api.notify('Key deleted. '+count+' '+(count===1?'location':'locations')+' removed. '+archived+' party '+(archived===1?'note':'notes')+' moved to the field journal.');
  }
  async detail(place,background=false){
    const k=this.typeById.get(place.type_id);
    if(!k)return this.list();
    if(!background){
      if(this.placeId!==place.id)this.openEntries.clear();
      this.detailStamp=null;this.placeId=place.id;
      this.show('detail',place.name,'<p>Loading location…</p>',()=>this.list());
    }
    const token=++this.epoch;
    let records;
    try{
      records=await Promise.all([
        sectionsFor(place),
        isDM()?db.from('atlas_place_private').select('dm_details').eq('place_id',place.id).maybeSingle().then(checked):null,
        notesFor(place),entriesFor(place)
      ]);
    }catch(err){
      if(token!==this.epoch||!$('referenceDialog').open)return;
      if(!background){
        this.show('detail',place.name,prose('Location details could not be loaded.')+button('retryDetail','Retry'),()=>this.list());
        listen('retryDetail',()=>this.detail(place));
      }
      $('keyStatus').textContent=err.message;return;
    }
    const [sections,secret,notes,entries]=records;
    if(token!==this.epoch||!$('referenceDialog').open)return;
    const stamp=JSON.stringify([place.id,place.version,k.version,isDM(),entries,notes.map(n=>[n.id,n.version])]);
    if(background&&(this.detailStamp===stamp||$('removalDialog').open))return;
    this.detailStamp=stamp;
    const restore=background&&focusAfterRefresh($('referenceDialog'),'#locatePlace');
    const offerFocus=background&&document.activeElement?.closest('details[data-offer-key]')?.dataset.offerKey;
    const openOffers=new Set(background?[...$('referenceContent').querySelectorAll('details[data-offer-key][open]')].map(el=>el.dataset.offerKey):[]);
    const focused=background&&document.activeElement?.id==='locationNote';
    const cursor=focused?[$('locationNote').selectionStart,$('locationNote').selectionEnd]:null;
    // Preserve a player's pending edit and its original concurrency token during a refresh.
    const pending=background&&$('locationNote')&&$('locationNote').value!==$('locationNote').defaultValue?
      {text:$('locationNote').value,prior:this.notePrior}:null;
    const enabled=place.enabled_fields??k.enabled;
    const localImage=sections.find(s=>s.kind==='image')?.image_path||null;
    const placePhoto=enabled.includes('image')?(localImage||k.image_path):null;
    const heading={
      keyType:k,sizePlace:isDM()&&Object.hasOwn(place,'icon_min_px')?place:null,
      photo:placePhoto,imageAction:isDM()&&enabled.includes('image')?(localImage?'Edit Location Image':'Add Location Image'):'',
      icon:k.icon_path,type:k.label+(isDM()?' · '+(place.revealed?'Revealed':'DM Only'):''),
      actions:button('locatePlace','Show On Map')+(!campaign.preview?button('planFromPlace','Plan Trip From Here'):'')+
        (isDM()?button('editPlace','Edit')+button('movePlace','Move')+button('deletePlace','Delete'):'')
    };
    let body=prose(playerDetails(place))+(isDM()&&secret?.dm_details?'<h3>DM Only</h3>'+prose(secret.dm_details):'');
    const visibleEntries=entries.filter(e=>enabled.includes(e.kind)&&Object.hasOwn(groups,e.kind));
    body+=entryDirectory(enabled,visibleEntries,this.openEntries,openOffers);
    body+='<div class="helpLine partyNotesHeading"><h3>Party Notes</h3>'+helpInfo('partyNotesTip','About Party Notes','Each player can save one note per location. Edit your note and select Save My Note again to update it. Everyone in the party can read it.')+'</div>';
    for(const n of notes){
      const author=esc(accountLabel(n.author_name));
      // Keep paragraph breaks in the reader while the editor retains the player's full text.
      const displayBody=n.body.trim().replace(/\r\n?|[\u2028\u2029]/g,'\n').replace(/\n(?:[^\S\n]*\n){2,}/g,'\n\n');
      body+='<section class="partyNote"><div class="entryHeading"><strong>'+author+'</strong>'+
        (isDM()?'<div class="btnrow">'+button('editNote-'+n.id,'Edit')+button('removeNote-'+n.id,'Delete')+'</div>':'')+
        '</div>'+prose(displayBody)+'</section>';
    }
    if(!notes.length)body+=prose('No party notes yet.');
    const own=notes.find(n=>n.author_id===campaign.user.id);
    this.notePrior=pending?pending.prior:own;
    if(!isDM()&&!campaign.preview)body+='<form id="noteForm">'+area('locationNote','Your Note',this.notePrior?.body,15000)+'<div class="btnrow"><button class="btn primary" type="submit">Save My Note</button>'+(this.notePrior?button('deleteNote','Delete My Note'):'')+'</div></form>';
    this.show('detail',place.name,body,()=>this.list(),heading);
    this.photos.sync(visibleEntries,placePhoto);
    if(restore)restore();
    if(offerFocus){
      const offer=$('referenceContent').querySelector('details[data-offer-key="'+CSS.escape(offerFocus)+'"]');
      (offer?.querySelector('summary')||$('locatePlace'))?.focus({preventScroll:true});
    }
    if(pending)$('locationNote').value=pending.text;
    if(focused){$('locationNote').focus({preventScroll:true});$('locationNote').setSelectionRange(...cursor)}
    listen('locatePlace',()=>this.locate(place));
    if($('planFromPlace'))listen('planFromPlace',()=>this.api.planFrom(place));
    if(isDM()){
      for(const note of notes){
        const author=accountLabel(note.author_name);
        $('editNote-'+note.id).setAttribute('aria-label','Edit party note by '+author);
        $('removeNote-'+note.id).setAttribute('aria-label','Delete party note by '+author);
        listen('editNote-'+note.id,()=>this.editPartyNote(place,note));
        listen('removeNote-'+note.id,async()=>{
          if(!await confirmRemoval({title:'Delete the note by '+author+'?',action:'Delete Note',
            detail:'This permanently removes their party note on '+place.name+' for everyone in the campaign.'}))return;
          await change('atlas_place_notes',{},note,true);
          await this.returnToPlace(place.id);
        });
      }
      const payload=locationPayload(k,place,entries,secret?.dm_details,localImage);
      for(const kind of Object.keys(groups).filter(kind=>enabled.includes(kind))){
        listen('add-'+kind,()=>this.editPlaceEntry(k,place,payload,kind));
      }
      for(const btn of $('referenceContent').querySelectorAll('[data-edit-entry]')){
        const entry=visibleEntries.find(e=>e.id===btn.dataset.editEntry);
        btn.onclick=()=>this.editPlaceEntry(k,place,payload,entry.kind,entry);
      }
      if(enabled.includes('image'))listen('editPlaceImage',()=>this.editPlaceImage(k,place,payload));
      listen('editPlace',()=>this.editPlace(k,place,payload));
      listen('deletePlace',async()=>{
        const archive=notes.length===1?'1 party note moves':notes.length+' party notes move';
        if(!await confirmRemoval({title:'Delete location “'+place.name+'”?',action:'Delete Location',
          detail:'This removes the placement and its location details. The '+k.label+' icon stays in the Map Legend.'+
            (notes.length?' '+archive+' to the Field Journal with original authorship.':' This location has no party notes.'),
          items:entries.map(e=>groups[e.kind].one+' · '+(e.name||'Unnamed'))}))return;
        const archived=checked(await db.rpc('atlas_delete_place',{place:place.id,expected_version:place.version}));
        await this.api.refresh();this.list();
        this.api.notify('Location deleted. '+archived+' party '+(archived===1?'note':'notes')+' moved to the field journal.');
      });
      listen('movePlace',()=>this.choose((x,y)=>this.editPlace(k,place,{...payload,x,y}),place));
    }
    if($('noteForm')){
      const prior=this.notePrior;
      listen('noteForm',async()=>{
        const body=$('locationNote').value.trim();
        if(!body)throw new Error('Enter a note before saving.');
        await change('atlas_place_notes',prior?{body}:{place_id:place.id,body},prior);
        await this.detail(place);
      },'submit');
      if(prior)listen('deleteNote',async()=>{
        if(!await confirmRemoval({title:'Delete your note on “'+place.name+'”?',action:'Delete Note',
          detail:'This removes your saved note from this location for everyone in the party.'}))return;
        await change('atlas_place_notes',{},prior,true);await this.detail(place);
      });
    }
  }
  editPartyNote(place,note){
    const back=()=>this.returnToPlace(place.id);
    this.show('edit','Edit Party Note','<form id="partyNoteForm">'+
      area('partyNoteBody','Note by '+esc(accountLabel(note.author_name)),note.body,15000)+
      '<div class="btnrow"><button type="submit" class="btn primary">Save Note</button>'+button('cancelPartyNote','Cancel')+'</div></form>',back);
    $('cancelPartyNote').onclick=back;
    listen('partyNoteForm',async()=>{
      const body=$('partyNoteBody').value.trim();
      if(!body)throw new Error('Enter a note before saving.');
      await change('atlas_place_notes',{body},note);
      await back();
    },'submit');
  }
  returnToPlace(id){
    const current=this.places.find(p=>p.id===id);
    return current?this.detail(current).catch(err=>this.api.notify(err.message)):this.list();
  }
  async saveLocation(form,k,place,payload){
    if(payload.sections){
      const enabled=payload.enabled_fields??k.enabled;
      payload={...payload,sections:Object.fromEntries(enabled.map(kind=>[kind,payload.sections[kind]]))};
    }
    checked(await db.rpc('atlas_save_place',{payload,expected_version:place.version??null,expected_type_version:k.version}));
    await this.api.refresh();
    if(form.isConnected&&$('referenceDialog').open)await this.returnToPlace(payload.id);
  }
  editPlaceEntry(k,place,payload,kind,prior=null){
    if(!isDM())return;
    const group=groups[kind],entries=payload.sections[kind];
    if(!prior&&entries.length>=250)throw new Error('This location already has 250 entries in '+group.title+'.');
    const entry=prior||{id:crypto.randomUUID(),kind};
    const back=()=>this.returnToPlace(place.id);
    this.show('edit',prior?'Edit '+(prior.name||group.one):'Add '+group.one,'<form id="singleEntryForm"><div class="entryEditor" data-kind="'+kind+
      '" data-id="'+esc(entry.id)+'">'+entryFields(kind,entry)+'</div><div class="btnrow"><button type="submit" class="btn primary">Save '+group.one+
      '</button>'+(prior?button('removeEntry','Remove'):'')+button('cancelEntry','Cancel')+'</div></form>',back);
    const form=$('singleEntryForm'),row=form.querySelector('.entryEditor');
    bindEntryEditor(row);
    $('cancelEntry').onclick=back;
    if(prior)listen('removeEntry',async()=>{
      if(!await confirmRemoval({title:'Remove '+group.one+' “'+(prior.name||'Unnamed')+'”?',action:'Remove '+group.one,
        detail:'This permanently removes the entry from '+place.name+', including its details, portrait or image, and any offerings.',
        items:(prior.offerings||[]).map(o=>o.name)}))return;
      await this.saveLocation(form,k,place,{...payload,sections:{...payload.sections,[kind]:entries.filter(e=>e.id!==prior.id)}});
    });
    listen('singleEntryForm',async()=>{
      const edited=await readEntry(row,prior);
      const save=prior?{entry_format:2,id:place.id,type_id:k.id,edit_entry:{...edited,kind}}:
        {...payload,sections:{...payload.sections,[kind]:[...entries,edited]}};
      await this.saveLocation(form,k,place,save);
    },'submit');
  }
  editPlaceImage(k,place,payload){
    if(!isDM())return;
    const current=payload.sections.image,back=()=>this.returnToPlace(place.id);
    this.show('edit',current?'Edit Location Image':'Add Location Image','<form id="placeImageForm">'+
      image(current||k.image_path,'Current Location Image','keyPhoto')+imageField('placeImage',current?'Replace Location Image':'Location Image',{required:!current})+
      '<div class="btnrow"><button type="submit" class="btn primary">Save Image</button>'+(current?button('removeImage','Remove'):'')+button('cancelImage','Cancel')+'</div></form>',back);
    const form=$('placeImageForm');
    const save=path=>this.saveLocation(form,k,place,{...payload,sections:{...payload.sections,image:path}});
    $('cancelImage').onclick=back;
    if(current)listen('removeImage',async()=>{
      if(await confirmRemoval({title:'Remove location image from “'+place.name+'”?',action:'Remove Image',
        detail:k.image_path?'This location will use the default image from its Map Legend entry.':'This removes the image from this location.'}))await save(null);
    });
    listen('placeImageForm',async()=>{
      const input=$('placeImage');
      if(input.files.length)await save(await uploadFrom(input));else back();
    },'submit');
  }
  editPlace(k,p,payload=locationPayload(k,p)){
    if(!isDM())return;
    const kinds=Object.keys(options),enabled=p.enabled_fields??k.enabled;
    const details=playerDetails(p);
    const controls='<fieldset><legend>Optional Fields For This Location</legend>'+
      '<div class="helpLine">'+check('inheritFields','Use Map Legend Defaults',p.enabled_fields==null)+
      helpInfo('inheritFieldsTip','About Map Legend Defaults','Use the optional fields set for this icon type, including future changes. Changing a field here gives this location its own selection.')+'</div><div class="fieldChecks">'+kinds.map(kind=>check('field-'+kind,options[kind],enabled.includes(kind))).join('')+
      '</div><p class="hint">Turn a field off to hide it. Its saved contents return when you turn it on again.</p></fieldset>';
    const back=()=>this.returnToPlace(p.id);
    this.show('edit',p.id?'Edit Location':'Place '+k.label,'<form id="placeForm">'+textField('placeName','Location Name',p.name,150)+
      check('revealed','Reveal To Players',p.revealed)+area('pcDetails','Player Details',details,Math.max(detailsLimit,details.length))+area('dmDetails','DM-Only Details',payload.dm_details,30000)+
      controls+
      '<div class="btnrow"><button type="submit" class="btn primary">Save Location</button>'+button('cancelPlace','Cancel')+'</div></form>',back);
    const selected=()=>kinds.filter(kind=>$('field-'+kind).checked);
    $('inheritFields').onchange=()=>{
      if($('inheritFields').checked)for(const kind of kinds)$('field-'+kind).checked=k.enabled.includes(kind);
    };
    for(const kind of kinds)$('field-'+kind).onchange=()=>{$('inheritFields').checked=false};
    $('cancelPlace').onclick=back;
    const form=$('placeForm');
    listen('placeForm',async()=>{
      const changes={...payload,name:$('placeName').value.trim(),revealed:$('revealed').checked,
        ...savedPlayerDetails($('pcDetails').value,p),dm_details:$('dmDetails').value,enabled_fields:$('inheritFields').checked?null:selected()};
      if(!p.id)await entriesFor({id:payload.id});
      await this.saveLocation(form,k,p,changes);
    },'submit');
  }
  sizeAt(zoom,place){
    return iconSize(zoom,place,this.typeById.get(place.type_id));
  }
  draw(ctx,view,preview=null){
    ctx.save();
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    const transform=ctx.getTransform();
    const places=preview?[...this.places.filter(p=>p.id!==preview.id),preview]:this.places;
    for(const p of places){
      const size=this.sizeAt(view.cam.zoom,p),radius=size/2+1;
      const [x,y]=view.project(p.x*view.world.w,p.y*view.world.h);
      if(x < -radius||y < -radius||x>view.w+radius||y>view.h+radius)continue;
      const img=this.icons.get(this.typeById.get(p.type_id)?.icon_path);
      ctx.globalAlpha=p.revealed?1:0.62;
      if(img){
        const scale=size/Math.max(img.naturalWidth,img.naturalHeight),w=img.naturalWidth*scale,h=img.naturalHeight*scale;
        const left=Math.round((x-w/2)*transform.a)/transform.a,top=Math.round((y-h/2)*transform.d)/transform.d;
        ctx.drawImage(img,left,top,w,h);
      }else{ctx.beginPath();ctx.arc(x,y,size/4,0,2*Math.PI);ctx.fillStyle='#294d3f';ctx.fill();ctx.strokeStyle='#fff5d7';ctx.stroke()}
    }
    ctx.restore();
  }
  placeAt(x,y,view){
    const hit=p=>{
      const radius=this.sizeAt(view.cam.zoom,p)/2+1;
      const [sx,sy]=view.project(p.x*view.world.w,p.y*view.world.h);
      return Math.abs(sx-x)<=radius&&Math.abs(sy-y)<=radius;
    };
    const located=this.api.locatedPlaceId();
    const target=located&&this.places.find(p=>p.id===located);
    return target&&hit(target)?target:this.places.findLast(hit);
  }
  openAt(x,y,view){
    const p=this.placeAt(x,y,view);
    if(!p)return false;
    this.detail(p).catch(err=>this.api.notify(err.message));return true;
  }
}
