import {focusAfterRefresh} from './panel-focus.js';
import {MapTokens,loadTokens} from './map-tokens.js';
import {roadInk,roadNetwork,planTrip,snapToRoad} from './roads.js';
import {confirmChoice,confirmRemoval} from './removals.js';
import {sampledPath,transformShape} from './path-shape.js';
import {CartographyLayers} from './cartography.js';
import {riverGroups} from './river-channels.js';
import {riverPaths,pointAt,projectPoint,followRiver,drawRivers} from './rivers.js';
import {setupAbout,colorField,bindColorField} from './atlas-dialogs.js';
import {MapControls} from './map-controls.js';
import {estimateOnMap,toCanvasFraction,fromCanvasFraction} from './map-geometry.js';
import {copyMode,journey,rates,oldModes,paces,itinerary,crossingItinerary} from './travel.js';
import {linkedNotes} from './links.js';
import {MapKey} from './map-key.js?v=63adbe8fd3ee';
import {accountLabel} from './usernames.js';
import {World,clamp,lengthOf,hours} from './world.js';
import {MapRenderer} from './renderer.js';
import {showLogin} from './players.js';
import {markerColor,routeColor,db,configured,campaign,assetURL,fileBlob,isDM,change,loadRecords,currentMember,journalData,noteLimits} from './campaign.js';
import {renderLayerList,setupCampaignNav,seedInput,signOut,show,run,helpInfo,closeHelpTip} from './campaign-panel.js';
const $=id=>document.getElementById(id),ic=window.atlasIcon;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const canvas=$('vectors'),vp=$('viewport'),panel=$('panel'),overlay=canvas.getContext('2d');
let catalog,tokenJourney=null;
const artCache = new Map();
const layerDialog=$('layerDialog');
function toggleLayer(id){
 const visible=!view.layers[id];
 rememberVisibility(layerPrefix,hiddenLayers,id,visible);
 view.layers[id]=visible;
 applyMap();view.compose();invalidate();
}
$('closeLayers').onclick=()=>layerDialog.close();
layerDialog.addEventListener('close',()=>panel.querySelector('[data-act="mapLayers"]')?.focus({preventScroll:true}));
let removedRoutePoints=[],displayedEstimate=null,originalDraft,lastEditorField;
let placementIcon=null,iconDrag=null;
let world,view,screen='atlas',workspace='atlas',draft,selected,action=null,moved=false,firstSize=true,queued=false,bgDirty=true,hover=null,journal={markers:[],routes:[],notes:[]};
// Store one key per hidden entry so simultaneous changes in other tabs stay independent.
const hiddenJournalIds=new Set(),hiddenLayers=new Set();
let journalPrefix,layerPrefix;
function loadHidden(prefix,hidden){
 try{
   const keys=Object.keys(localStorage);
   hidden.clear();
   for(const key of keys)if(key.startsWith(prefix))hidden.add(key.slice(prefix.length));
 }catch{ /* Keep this tab's choices when storage is unavailable. */ }
}
function rememberVisibility(prefix,hidden,id,visible){
 if(visible)hidden.delete(id);else hidden.add(id);
 try{
   if(visible)localStorage.removeItem(prefix+id);else localStorage.setItem(prefix+id,'1');
 }catch{notify('Visibility changed for this tab. Browser storage is unavailable.')}
}
function setJournalVisible(id,visible){
 rememberVisibility(journalPrefix,hiddenJournalIds,id,visible);
 syncJournalVisibility();
}
function applyLayerVisibility(){
 for(const id of ['borders','roads','labels',...view.overlays.map(a=>a.id)])view.layers[id]=!hiddenLayers.has(id);
}
function syncJournalVisibility(){
 for(const input of panel.querySelectorAll('[data-map-entry]'))input.checked=!hiddenJournalIds.has(input.dataset.mapEntry);
 const locate=panel.querySelector('[data-act="locate"]');
 if(locate&&selected)locate.disabled=hiddenJournalIds.has(selected.id);
 invalidate(false);
}
window.addEventListener('storage',e=>{
 if(!journalPrefix||e.storageArea!==localStorage)return;
 if(e.key===null||e.key.startsWith(journalPrefix)){
   loadHidden(journalPrefix,hiddenJournalIds);syncJournalVisibility();
 }
 if(e.key===null||e.key.startsWith(layerPrefix)){
   loadHidden(layerPrefix,hiddenLayers);
   if(!view)return;
   applyLayerVisibility();applyMap();view.compose();invalidate();
   const list=document.querySelector('dialog[open] .layerList');
   if(list)renderLayerList(list,api);
 }
});
function mapVisibilityControl(item){
 return '<label class="journalVisibility"><input type="checkbox" data-map-entry="'+esc(item.id)+'" aria-label="Show '+esc(item.name)+' On My Map" '+
   (hiddenJournalIds.has(item.id)?'':'checked')+'> Show On My Map</label>';
}
const canEditJournal=item=>!campaign.preview && (isDM() || item?.owner_id===campaign.user?.id);
const isMobile=()=>matchMedia('(max-width:690px)').matches;
function mobilePanel(on){document.body.classList.toggle('showPanel',on&&isMobile());$('toolsBtn').setAttribute('aria-expanded',String(on&&isMobile()))}
function notify(msg){const el=$('toast');el.textContent=msg;el.hidden=false;clearTimeout(notify.t);notify.t=setTimeout(()=>el.hidden=true,2800)}
async function saveItem(type,item,remove=false){
 if(campaign.preview){notify('Return to DM view to edit the campaign.');return false}
 try{
   const prior=item.version?item:null;
   if(prior&&!canEditJournal(prior))throw new Error('Only the author or DM may change this entry.');
   const data=remove?null:journalData(type,item);
   if(type==='notes'&&!remove&&!prior)data.created_at=new Date().toISOString();
   await change('atlas_journal',remove?{}:prior?{data}:{id:item.id,kind:type,data},prior,remove);
   if(remove&&hiddenJournalIds.has(item.id))setJournalVisible(item.id,true);
   await refreshCampaign();return true;
 }catch(e){notify(e.message);return false}
}
function setScreen(next){tokenBack=null;tokenJourney=null;tokens.picking=null;tokens.drag=null;tokens.proposal=null;workspace=screen=next;action=null;hover=null;draft=null;selected=null;renderPanel();invalidate(false)}
function iconBtn(id,icon,label,css=''){return '<button type="button" class="btn '+css+'" data-act="'+id+'">'+(icon?ic(icon):'')+esc(label)+'</button>'}
function toolBtn(id,icon,label){return '<button type="button" class="btn primary" data-act="'+id+'">'+ic(icon)+esc(label)+'<span class="chev">'+ic('chevron')+'</span></button>'}
const mobileClose='<button class="iconbutton mobileClose" aria-label="Close Atlas Tools" data-act="hide">'+ic('x')+'</button>';
const traceHelp='Trace a route by clicking on the map to set points. Press ESC when done tracing the route. You can name and save a traced route for use later.';
const paceHelp='After 8 hours of travel you can continue traveling by adding extra hours (forced march).';
const marchHelp='Each traveler makes a Constitution save for each additional hour of travel. On a failure, they gain one level of exhaustion.';
function panelBack(label){
 return mobileClose+'<button type="button" class="backbtn" data-act="back">'+ic('back')+esc(label)+'</button>';
}
function editHead(title,text,back='Atlas',info=''){
 const heading='<h2>'+esc(title)+'</h2>';
 return '<div class="editHead">'+panelBack(back)+
   (info?'<div class="helpLine">'+heading+info+'</div>':heading)+(text?'<p class="hint">'+esc(text)+'</p>':'')+'</div>';
}
function regionHead(){
 const meta='<div class="regionMeta"><span class="era">c. 1353 DR</span>'+(campaign.preview?'<span>Player preview</span>':'')+'</div>';
 return '<div class="panelHead">'+mobileClose+'<p class="overline">Forgotten Realms</p>'+
   '<div class="regionTitle"><div><h1>Cormyr</h1>'+meta+'</div>'+
   '<button type="button" class="photoButton" data-act="crest" aria-label="Enlarge The Crest Of Cormyr" aria-haspopup="dialog">'+
   '<img src="./assets/cormyr-crest.webp?v=eb4f1992c992" alt="Crest of Cormyr" width="190" height="222"></button></div></div>';
}
const collections={
 markers:{kind:'Marker',title:'Markers',icon:'pin',action:'newMarker',button:'Add A Marker',help:'Add custom markers with notes to the map. After adding they can be edited and moved by the creator.'},
 routes:{kind:'Route',title:'Routes',icon:'route',action:'newRoute',button:'Trace A Route',help:'Add custom routes to the map. After adding they can be edited and moved by the creator.'},
 notes:{kind:'Journal Entry',title:'Field Journal',icon:'book',action:'newNote',button:'Add A Journal',help:'Add notes to keep track of events and details. After adding the creator can edit or delete them.'}
};
function workspaceTitle(){return collections[workspace]?.title||'Atlas'}
const noteDateFormat=new Intl.DateTimeFormat(undefined,{dateStyle:'medium'});
function noteDate(item){
 const date=new Date(item.created_at||NaN);
 if(!Number.isFinite(date.getTime()))return 'Creation date unavailable';
 return 'Created <time datetime="'+date.toISOString()+'">'+esc(noteDateFormat.format(date))+'</time>';
}
function collectionPanel(type){
 const {title,icon,action,button,help}=collections[type];
 let html=editHead(title,'','Atlas',helpInfo('collectionHelp','About '+title,help))+'<section class="section">';
 if(!journal[type].length)html+='<p class="hint empty">No saved '+type+' yet.</p>';
 for(const item of journal[type]){
   const meta=[esc(accountLabel(item.owner_email))];
   if(type==='routes')meta.push(routeDistanceLabel(item));
   if(type==='notes')meta.push(noteDate(item));
   const entry='<button class="savedRow" data-open="'+type+'" data-id="'+esc(item.id)+'">'+ic(icon)+'<span><span class="detailLink">'+esc(item.name)+'</span><small>'+meta.join(' · ')+'</small></span>'+ic('chevron')+'</button>';
   html+=type==='notes'?entry:'<div class="journalMapRow">'+entry+mapVisibilityControl(item)+'</div>';
 }
 if(!campaign.preview)html+='<div class="btnrow">'+iconBtn(action,'plus',button)+'</div>';
 return html+'</section>';
}
function sheetHeader({title,icon,metadata,shared,edits,preference=''},back){
 return '<header class="editHead recordHead">'+panelBack(back)+
   '<div class="locationIdentity">'+icon+'<h2 id="recordTitle" tabindex="-1">'+esc(title)+'</h2></div>'+
   '<p class="hint">'+metadata+'</p>'+
   (shared?'<div class="btnrow">'+shared+'</div>':'')+
   (edits?'<div class="btnrow">'+edits+'</div>':'')+preference+'</header>';
}
function journalSheet(type,item){
 const note=type==='notes',marker=type==='markers',canEdit=canEditJournal(item);
 const metadata=[collections[type].kind,esc(accountLabel(item.owner_email)),note?noteDate(item):'',
   campaign.preview?'Player Preview':'',canEdit?'':'Read Only'].filter(Boolean).join(' · ');
 const shared=note?'':iconBtn('locate',null,'Show On Map')+
   (marker&&!campaign.preview?iconBtn('planFromMarker',null,'Plan Trip From Here'):'');
 const edits=canEdit?iconBtn('edit',null,'Edit')+(marker?iconBtn('moveSaved',null,'Move'):'')+
   iconBtn('remove',null,'Delete','danger'):'';
 const header=sheetHeader({title:item.name,icon:ic(collections[type].icon),metadata,shared,edits,
   preference:note?'':mapVisibilityControl(item)},collections[type].title);
 let body='';
 if(type==='routes'){
   displayedEstimate=estimate(item);
   const mode=item.journey?.profile.name||oldModes[item.mode];
   body='<p class="hint">'+esc(mode)+' · '+number(item.pace)+' mph</p>'+
     routeResults(displayedEstimate,item)+tokenMoveAction(item);
 }else if(item.note){
   body=(marker?'<h3>Notes</h3>':'')+'<p class="noteText">'+linkedNotes(item.note,esc)+'</p>';
 }
 return '<article aria-labelledby="recordTitle">'+header+
   (body?'<div class="editor recordBody">'+body+'</div>':'')+'</article>';
}
function getSelected(){return selected?journal[selected.type].find(r=>r.id===selected.id):null}
function updatePrompt(){const el=$('mapPrompt');el.classList.remove('interactive');const messages={tokenPick:tokens.picking?'Select a map position for '+tokens.picking.name+'. Press Escape to cancel.':'Choose a map position.',follow:followStart===null?'Select the boarding point on the river.':'Select the landing point on the same river.',keyPlace:'Drag the icon or select a destination. Press Escape to cancel.',place:'Click the map to place your marker.',move:'Click the new marker location.',route:'Click along the journey to trace a route.'};el.hidden=!action;el.textContent=messages[action]||'';
 if(action==='tokenPick'&&isMobile()){el.textContent='Select a map position · Cancel';el.classList.add('interactive')}
 if(action!=='keyPlace'){placementIcon=null;iconDrag=null}
 canvas.classList.toggle('drawing',!!action&&action!=='keyPlace')}
// Retain live controls (including open tooltips and dialog launchers) on an unchanged refresh.
const readContent=new WeakMap();
function setReadContent(root,html){
 const previous=readContent.get(root);
 if(previous?.html===html&&previous.first===root.firstChild)return;
 const restore=focusAfterRefresh(root);
 root.innerHTML=html;readContent.set(root,{html,first:root.firstChild});
 restore();
}
function renderPanel(){
 for(const tab of workspaceButtons){
   const active=tab.dataset.workspace===workspace;
   tab.classList.toggle('active',active);
   tab.setAttribute('aria-pressed',String(active));
 }
 $('campaignNav').hidden=screen!=='atlas'||campaign.role!=='dm';
 if(screen==='atlas'){
  const mapButtons=isDM()?'':toolBtn('mapLegend','book','Map Legend')+toolBtn('mapLayers','layers','Map Layers');
  const tools=campaign.preview?'<p class="hint">Previewing the map available to a player.</p>':
    toolBtn('newRoute','route','Trace A Route')+toolBtn('newMarker','pin','Add A Marker')+toolBtn('newNote','book','Add A Journal');
  setReadContent(panel,regionHead()+'<section class="section campaignTools"><h3>Quick Tools</h3><div class="toolBtns">'+mapButtons+tools+toolBtn('mapTokens','flag','Map Tokens')+'</div></section>');
 }
 else if(collections[screen])setReadContent(panel,collectionPanel(screen));
 else if(screen==='note'){
   panel.innerHTML=editHead(draft.id?'Edit Journal Entry':'Add A Journal','',workspaceTitle())+'<form class="editor"><label>Journal Title<input id="itemName" required maxlength="150" placeholder="e.g. Bandit Camp" value="'+esc(draft.name)+'"></label><label>Journal Details<textarea id="annotation" placeholder="e.g. Bandit leader escaped northward." maxlength="'+noteLimits.notes+'">'+esc(draft.note)+'</textarea></label><div class="btnrow"><button class="btn primary" type="submit">Save Journal Entry</button>'+iconBtn('cancel','x','Cancel')+'</div></form>';
 }
 else if(screen==='marker'){panel.innerHTML=editHead(draft.id?'Edit Marker':'Add A Marker',draft.id?'Add a name, notes, and links.':'',workspaceTitle())+'<form class="editor" id="markerForm"><label>Marker Name<input id="itemName" required maxlength="100" placeholder="e.g. Old watchtower" value="'+esc(draft.name)+'"></label>'+colorField('markerColor','Marker Color',draft.color)+'<label>Notes<textarea id="annotation" maxlength="'+noteLimits.markers+'" placeholder="Campaign notes or links…">'+esc(draft.note)+'</textarea></label><div class="resultBox"><p class="sectionTitle">Location</p><div class="hint">'+(draft.point?'Position selected':'Awaiting map point')+'</div><div class="btnrow">'+iconBtn('setPosition','crosshair',draft.point?'Move Marker':'Place On Map')+'</div></div><div class="btnrow"><button class="btn primary" type="submit" '+(!draft.point?'disabled':'')+'>'+ic('save')+'Save Marker</button>'+iconBtn('cancel','x','Cancel')+'</div></form>'}
 else if(screen==='route'){
   panel.innerHTML=editHead(draft.id?'Edit Route':'Trace A Route','',workspaceTitle(),helpInfo('traceHelp','How To Trace A Route',traceHelp))+
     '<form class="editor" id="routeForm"><label>Route Name<input id="itemName" required maxlength="100" placeholder="e.g. The northern ride" value="'+esc(draft.name)+'"></label>'+
     routeFields(draft)+'<div class="btnrow routeActions">'+iconBtn('traceMap','route','Add Points')+
     '<button type="button" class="btn" data-act="undo" '+(!draft.points.length?'disabled':'')+'>'+ic('undo')+'Undo Point</button>'+(draft.points.length>=2?iconBtn('editPath','route','Edit Path'):'')+
     (!waterRoute(draft)&&Array.isArray(campaign.mapSettings?.roads)?iconBtn('planTrip','route','Plan Trip'):'')+'</div>'+
     (removedRoutePoints.length?'<div class="pendingRemoval">Route point removed. '+iconBtn('restorePoint','undo','Restore Point')+'</div>':'')+
     boatControls(draft)+'<div id="routeStats"></div><div class="btnrow"><button id="saveRoute" class="btn primary" type="submit" '+(draft.points.length<2?'disabled':'')+'>'+
     ic('save')+'Save Route</button>'+iconBtn('cancel','x','Cancel')+'</div>'+tokenMoveAction(draft)+'</form>';
   updateStats();
 }
 else if(screen==='detail'){
   const item=getSelected();
   if(!item){setScreen(workspace);return}
   setReadContent(panel,journalSheet(selected.type,item));
   const locate=panel.querySelector('[data-act="locate"]');
   if(locate)locate.disabled=hiddenJournalIds.has(item.id);
 }
 if(screen==='marker'||screen==='route')bindColorField(screen+'Color',color=>{draft.color=color;invalidate(false)});
 panel.querySelectorAll('form button[data-act]').forEach(b=>b.type='button');updatePrompt();
}
let followStart=null,riverId='';
function waterRoute(route){return route.journey?route.journey.profile.medium==='water':route.mode==='boat'}
function boatControls(route){
 const rivers=campaign.mapSettings?.rivers||[];
 if(!waterRoute(route)||!rivers.length)return '';
 if(!rivers.some(r=>r.id===riverId))riverId=rivers[0].id;
 const option=(r,label)=>'<option value="'+esc(r.id)+'" '+(r.id===riverId?'selected':'')+'>'+esc(label)+'</option>';
 const choices=riverGroups(rivers).map(({main,branches,labels})=>branches.length
   ?'<optgroup label="'+esc(main.name)+'">'+option(main,'Main Channel')+branches.map(r=>option(r,labels.get(r.id))).join('')+'</optgroup>'
   :option(main,main.name));
 return '<label>River<select id="riverChoice">'+choices.join('')+
   '</select></label><div class="btnrow">'+iconBtn('followRiver','route','Follow River')+'</div>';
}
function tripStops(tokenRows=tokens.items){
 const places=mapKey.places.map(p=>({id:'place-'+p.id,name:p.name,point:[p.x*world.w,p.y*world.h],group:'Map Locations'}));
 const markers=journal.markers.map(m=>({id:'marker-'+m.id,name:m.name,point:m.point,group:'Journal Markers'}));
 const tokenStops=tokenRows.map(t=>({id:'token-'+t.id,name:t.name,point:fromCanvasFraction([t.x,t.y],world),
   group:t.kind==='party'?'Party Tokens':'Other Tokens',token:t}));
 return [...places,...markers,...tokenStops];
}
function fillTripSelect(select,stops){
 const groups=['Party Tokens','Map Locations','Journal Markers','Other Tokens'].map(group=>{
   const choices=stops.filter(s=>s.group===group).sort((a,b)=>a.name.localeCompare(b.name));
   return choices.length?'<optgroup label="'+group+'">'+choices.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>').join('')+'</optgroup>':'';
 }).join('');
 if(select.tripGroups===groups)return;
 const previous=select.value;
 select.innerHTML='<option value="">Select An Endpoint</option>'+groups;
 select.value=stops.some(s=>s.id===previous)?previous:'';
 select.tripGroups=groups;
}
function updateTripChoices(stops=tripStops()){
 const from=$('tripFrom');
 const destinations=()=>fillTripSelect($('tripTo'),stops.filter(s=>s.id!==from?.value));
 if(from){
   fillTripSelect(from,stops.filter(s=>!s.token||s.token.kind==='party'));
   from.onchange=destinations;
 }
 destinations();
}
function landModeHelp(){return isDM()?'Add a land travel mode in DM Tools → Travel Settings to plan a trip.':'Ask the DM to add a land travel mode to enable trip planning.'}
function landMode(){return campaign.modes.find(mode=>mode.medium==='land')}
function newRoute(mode){
 const plan=journey(mode);
 return {name:'',color:routeColor(),mode:mode.id,pace:rates(plan).hour,journey:plan,points:[]};
}
function openTripPlanner(originId=null,back=null){
 const info=helpInfo('planTripHelp','About Plan Trip','Connected highways, roads, and trails are used whenever possible. You can edit your journeys path before saving.');
 const showPlanner=body=>show('Plan Trip',body,back,info);
 if(originId){
   if(campaign.preview)return;
   if(draft){showPlanner('<p>Save or cancel the current edit before starting a new trip.</p>');return}
   if(!landMode()){showPlanner('<p>'+landModeHelp()+'</p>');return}
 }else syncDraft();
 const last=originId?null:draft.points.at(-1);
 const fromField=last?'<p>From the last point on this route</p>':'<label>From<select id="tripFrom" required></select></label>';
 showPlanner('<form id="tripForm">'+fromField+'<label>To<select id="tripTo" required></select></label>'+
   '<div class="btnrow"><button class="btn primary" type="submit">'+(last?'Append Trip':'Build Trip')+'</button></div></form>');
 const form=$('tripForm'),fromSelect=$('tripFrom'),toSelect=$('tripTo');
 updateTripChoices();
 if(originId){fromSelect.value=originId;fromSelect.onchange()}
 (originId||last?toSelect:fromSelect).focus();
 run('tripForm',async()=>{
   const fromId=fromSelect?.value,toId=toSelect.value;
   let available;
   if([fromId,toId].some(id=>id?.startsWith('token-'))){
     // Tokens can move or be concealed while the planner is open.
     const latest=await loadTokens();
     if(!form.isConnected||!$('campaignDialog').open)return;
     if(latest.error)throw new Error('Could not refresh token positions. Try building the trip again.');
     available=tripStops(latest.items);
     if(fromSelect?.value!==fromId||toSelect.value!==toId)throw new Error('The endpoints changed. Review your selections.');
     updateTripChoices(available);
   }else available=tripStops();
   const from=last?{point:last}:available.find(s=>s.id===fromId&&(!s.token||s.token.kind==='party'));
   const to=available.find(s=>s.id===toId&&s.id!==fromId);
   if(!to||!from)throw new Error('An endpoint is no longer available. Choose the endpoints again.');
   const network=roadNetwork(campaign.mapSettings?.roads,world);
   const points=planTrip(network,from.point,to.point);
   const addition=last?points.slice(1):points;
   if((originId?0:draft.points.length)+addition.length>4000)throw new Error('Save this trip in shorter legs. The route limit is 4,000 points.');
   if(originId){
     const mode=landMode();
     if(!mode)throw new Error('This trip needs an available land travel mode.');
     draft=newRoute(mode);originalDraft=draftSignature(draft);screen='route';selected=null;
     if(workspace!=='atlas')workspace='routes';
     if($('referenceDialog').open)$('referenceDialog').close();
   }
   if(!last)tokenJourney=isDM()&&from.token?{token:from.token}:null;
   draft.points.push(...addition);removedRoutePoints=[];
   if(!draft.name&&from.name)draft.name=(from.name+' to '+to.name).slice(0,100);
   action=null;hover=null;$('campaignDialog').close();renderPanel();mobilePanel(true);invalidate(false);
   notify(network.edges.length?'Trip added. Review the path before saving.':'No roads mapped. Review the direct off-road leg.');
 },'submit');
}
function followClick(p){
 const river=riverPaths(campaign.mapSettings,world).find(r=>r.id===riverId);
 if(!river){action=null;renderPanel();return}
 const hit=projectPoint(river,p);
 if(hit.distance>Math.max(river.radius,14/view.scale)){notify('Choose a point on '+river.name+'.');return}
 if(followStart===null){followStart=hit.station;updatePrompt();invalidate(false);return}
 if(Math.abs(hit.station-followStart)<1e-8){notify('Choose a different landing point.');return}
 const leg=followRiver(river,followStart,hit.station,world);
 const joins=draft.points.length&&Math.hypot(...leg.points[0].map((v,i)=>v-draft.points.at(-1)[i]))<1e-8;
 const offset=draft.points.length-(joins?1:0);
 if(offset+leg.points.length>4000){notify('This route exceeds 4,000 points. Save it in separate legs.');return}
 syncDraft();
 for(const [i,bend] of Object.entries(leg.bends||{})){
   draft.bends??={};draft.bends[offset+Number(i)]=bend;
 }
 removedRoutePoints=[];draft.points.push(...leg.points.slice(joins?1:0));followStart=null;action=null;
 renderPanel();invalidate(false);mobilePanel(true);
}
function snapLandPoint(p){
 let nearest=p,best=Infinity;
 for(const river of riverPaths(campaign.mapSettings,world))for(const site of river.crossings){
   const point=pointAt(river,site.position*river.length),d=Math.hypot(p[0]-point[0],p[1]-point[1]);
   if(Math.max(Math.abs(p[0]-point[0]),Math.abs(p[1]-point[1]))<=river.markerHalf&&d<best){best=d;nearest=point}
 }
 return nearest===p&&view.layers.roads?snapToRoad(roadNetwork(campaign.mapSettings?.roads,world),p,view.scale):nearest;
}
const crossingLabel=e=>e.river+' · '+(e.type?e.type+' · '+e.minutes+' min':'Unmarked crossing — DM ruling required');
function crossingResult(s,pace){
 if(!s.events.length)return '';
 const minutes=s.events.reduce((sum,e)=>sum+(e.minutes||0),0);
 const list=s.events.map(e=>'<li>'+esc(crossingLabel(e))+'</li>').join('');
 const unknown=s.events.some(e=>e.minutes===null);
 return '<h4>River crossings</h4><ul>'+list+'</ul><div class="metric"><span>Known crossing delays</span><b>'+hours(minutes/60)+'</b></div>'+
   (s.valid?'<div class="metric"><span>Travel and known delays at hourly rate</span><b>'+hours((s.distance+s.extraMiles)/pace+minutes/60)+'</b></div>':'')+
   (unknown?'<p class="warn">Estimates exclude delays awaiting a DM ruling.</p>':'');
}

function statsBox(s,water,pace){
 const roadHelp=helpInfo('offRoadHelp','About Off-Road Sections','Dashed route sections are off road. Use Edit path to adjust them.');
 const metric=(label,value,info='')=>'<div><dt class="helpLine">'+label+info+'</dt><dd>'+value+'</dd></div>';
 const roads=s.showRoadMileage?metric('On Road',s.roadMiles.toFixed(1)+' mi')+
   metric('Off Road',Math.max(0,s.distance-s.roadMiles).toFixed(1)+' mi',roadHelp):'';
 const terrainHelp=s.difficultSegments.length?helpInfo('difficultTerrainHelp','About Difficult Terrain','Amber outline · difficult terrain'):'';
 return '<div class="resultBox routeCard"><h3 id="journeyEstimate">Journey Estimate</h3>'+
   '<div class="metric"><span>Distance</span><b>'+s.distance.toFixed(1)+' mi</b></div>'+
   '<dl class="journeyMetrics">'+roads+metric('Base Travel',hours(s.distance/pace))+
   metric('Difficult Terrain',s.valid?'+'+hours(s.extraMiles/pace):'—',terrainHelp)+'</dl>'+
   (s.outside>0?'<p class="warn">'+s.outside.toFixed(1)+' mi beyond the base map. Terrain estimates cover the mapped region.</p>':'')+
   (s.unmatched>=.02?'<p class="warn">'+s.unmatched.toFixed(1)+' mi '+(water?'over land. Trace the waterway or split the journey.':'across open water. Split the crossing into a boat leg.')+'</p>':'')+
   crossingResult(s,pace)+(s.distance>0?'<a class="summaryLink" href="#journeyEstimate" data-act="copyTravel">Copy Travel Summary</a>':'')+'</div>';
}
const number=n=>Number(n.toFixed(2)).toLocaleString('en-US');
function routeFields(route){
 const plan=route.journey;
 const profile=plan?.profile;
 const available=campaign.modes;
 const same=profile&&available.some(m=>m.id===profile.id&&JSON.stringify(copyMode(m))===JSON.stringify(profile));
 const choices=available.map(m=>'<option value="'+esc(m.id)+'" '+(same&&m.id===profile.id?'selected':'')+'>'+esc(m.name)+'</option>').join('');
 const saved=same?'':'<option value="stored" selected>'+esc(profile?.name||oldModes[route.mode])+' (Saved Settings)</option>';
 let html='<div class="fieldrow routeModeColor"><label>Travel Mode<select id="mode">'+saved+choices+'</select></label>'+
   colorField('routeColor','Route Color',route.color)+'</div>';
 if(!plan)return html+'<label>Saved Pace (mph)<input type="number" id="pace" min="0.1" max="100" step="any" required value="'+esc(route.pace)+'"></label>';
 if(profile.use_paces){
   const options=Object.entries(paces).map(([k,v])=>'<option value="'+k+'" '+(plan.pace===k?'selected':'')+'>'+v.name+'</option>').join('');
   const extra=Array.from({length:17},(_,i)=>'<option value="'+i+'" '+(plan.extra===i?'selected':'')+'>'+i+'</option>').join('');
   const paceField='<label for="travelPace">Travel Pace</label>'+helpInfo('paceHelp','About Travel Pace',paceHelp);
   const marchField='<label for="marchHours">Forced March</label>'+helpInfo('marchHelp','About Forced March Hours',marchHelp);
   html+='<div class="fieldrow routeFields"><div><div class="helpLine">'+paceField+'</div><select id="travelPace">'+options+'</select></div>'+
     '<div><div class="helpLine">'+marchField+'</div><select id="marchHours">'+extra+'</select></div></div>';

 }
 return html;
}
function currentMap(){
 const art=view?.baseArtwork;
 return {art,map:campaign.mapSettings};
}
function applyMap(){
 const {map}=currentMap();
 view.setLimits(map?.min_zoom??.52,map?.max_zoom??14);
}
function estimate(route){
 return estimateOnMap(world,route.points,route.mode,route.journey?.profile,campaign.mapSettings,route.bends);
}
function editRoutePath(){
 syncDraft();action=null;hover=null;updatePrompt();
 const shape=transformShape(draft,p=>toCanvasFraction(p,world));
 let preview;
 mapControls.begin(campaign.mapSettings,'route',{shape,draw(editor){
   // Reuse measured stretches while panning or zooming the same drawing.
   if(!preview||preview.revision!==editor.revision||preview.map!==campaign.mapSettings||preview.profile!==draft.journey?.profile){
     const edited=transformShape(editor,p=>fromCanvasFraction(p,world));
     const route={...draft,points:edited.points,bends:edited.bends};
     preview={revision:editor.revision,map:campaign.mapSettings,profile:route.journey?.profile,points:sampledPath(route,false,world),stats:estimate(route)};
   }
   drawMeasuredRoute(preview.points,draft.color,preview.stats);
 },done(result){
   if(result){
     const edited=transformShape(result,p=>fromCanvasFraction(p,world));
     removedRoutePoints=[];draft.points=edited.points;draft.bends=edited.bends;
   }
   renderPanel();invalidate(false);mobilePanel(true);
 }});
}
function routeDistanceLabel(route){
 const scale=campaign.mapSettings?.miles_per_unit;
 return scale?(lengthOf(sampledPath(route,false,world))*scale).toFixed(1)+' mi':'Scale unset';
}
function dailyTravelPlan(stats,plan){
 const rate=rates(plan);
 const work=stats.distance+stats.extraMiles;
 const schedule=stats.events.some(e=>e.minutes>0)?crossingItinerary(work,rate,plan.extra,stats.events):itinerary(work,rate.day,rate.hour,plan.extra);
 const {fullDays,lastHours,lastSaves,days}=schedule;
 const parts=[];
 if(fullDays)parts.push(fullDays+' full '+(fullDays===1?'day':'days'));
 if(lastHours||!fullDays)parts.push(lastHours+(lastHours===1?' hr':' hrs'));
 else if(days>fullDays)parts.push('less than 1 hr');
 const checks=[];
 function addChecks(day,count){
   if(count)checks.push({day,saves:Array.from({length:count},(_,i)=>'end of hr '+(9+i)+' (DC '+(11+i)+')')});
 }
 if(schedule.checks){
   for(const {first,last,saves} of schedule.checks)addChecks(first===last?'Day '+first:'Days '+first+'–'+last,saves);
 }else{
   if(fullDays)addChecks('Each full day',plan.extra);
   addChecks('Day '+(fullDays+1),lastSaves);
 }
 return {days:days+' travel '+(days===1?'day':'days'),duration:parts.join(' + '),checks,
   showNoSaves:plan.extra&&!schedule.checks&&!fullDays&&!lastSaves};
}
function routeResults(stats,route){
 if(!stats)return '<p class="warn">'+(isDM()?'Set the distance scale in DM Tools → Map Setup to measure this route.':'Ask the DM to set the distance scale so this route can be measured.')+'</p>';
 const plan=route.journey,water=plan?plan.profile.medium==='water':route.mode==='boat';
 const metrics=statsBox(stats,water,route.pace);
 if(!plan)return metrics;
 const rate=rates(plan);
 const pace=plan.profile.use_paces?paces[plan.pace]:null;
 const effect=pace?.effect?helpInfo('paceEffect','About '+pace.name+' Pace',pace.effect):'';
 let html='<div class="resultBox routeCard"><div class="helpLine paceHeading"><h3>'+(pace?pace.name+' Pace':'Fixed Speed')+'</h3>'+effect+
   '</div><p>'+number(rate.day)+' miles per 8-hour day</p></div>';
 if(!stats.valid||!stats.distance)return html+metrics;
 const day=dailyTravelPlan(stats,plan);
 html+='<div class="resultBox routeCard dailyPlan"><h3>Daily Travel Plan</h3>'+
   '<p class="travelDays">'+day.days+'</p><p>'+day.duration+'</p>';
 for(const {day:label,saves} of day.checks){
   html+='<p class="marchDay">'+label+'</p><ul class="marchChecks">'+saves.map(text=>'<li>'+text+'</li>').join('')+'</ul>';
 }
 if(day.showNoSaves)html+='<p>No forced-march saves on this itinerary.</p>';
 return html+'</div>'+metrics;
}
function travelSummary(route,stats){
 const plan=route.journey;
 const heading=[route.name.trim()||'Traced route',stats.distance.toFixed(1)+' mi'];
 const lines=[];
 if(plan&&stats.valid){
   const {duration,days,checks}=dailyTravelPlan(stats,plan);
   heading.push(days,duration);
   for(const {day,saves} of checks)lines.push('Forced march · '+day+' · '+saves.join(', '));
 }else if(stats.valid){
   const delays=stats.events.reduce((sum,e)=>sum+(e.minutes||0),0);
   heading.push(hours((stats.distance+stats.extraMiles)/route.pace+delays/60)+' at saved hourly rate');
 }else{
   lines.push('Incomplete estimate · '+[stats.outside>=.02?'Route leaves the mapped area.':'',
     stats.unmatched>=.02?(waterRoute(route)?'Boat route crosses land.':'Land route crosses open water.'):''].filter(Boolean).join(' '));
 }
 const mode=plan?.profile.name||oldModes[route.mode];
 const pace=plan?.profile.use_paces?paces[plan.pace].name+' pace':number(Number(route.pace))+' mph';
 const details=[mode,pace];
 if(stats.showRoadMileage)details.push(stats.roadMiles.toFixed(1)+' mi on road',Math.max(0,stats.distance-stats.roadMiles).toFixed(1)+' mi off road');
 for(const event of stats.events)lines.push(crossingLabel(event));
 if(stats.events.some(e=>e.minutes===null))lines.push('Estimate excludes delays awaiting a DM ruling.');
 return [heading.join(' · '),details.join(' · '),...lines].join('\n');
}
async function copyTravelSummary(route){
 if(!route)return;
 const stats=estimate(route);
 if(!stats?.distance||!(Number(route.pace)>0)){notify('A measured route is needed to copy a summary.');return}
 const text=travelSummary(route,stats);
 try{
   await navigator.clipboard.writeText(text);
   notify('Travel summary copied.');
 }catch{
   show('Copy Travel Summary','<label>Select And Copy The Travel Summary<textarea id="summaryText" rows="7" readonly>'+esc(text)+'</textarea></label>');
   $('summaryText').select();
 }
}
function updateStats(){
 if(screen!=='route'||!$('routeStats'))return;
 displayedEstimate=estimate(draft);
 setReadContent($('routeStats'),Number(draft.pace)>0?routeResults(displayedEstimate,draft):'Enter a travel rate.');
}
function draftSignature(item){
 return JSON.stringify([item.name,item.note??'',item.point,item.points,item.bends&&Object.keys(item.bends).length?item.bends:null,
   item.color||null,item.mode,item.journey?.pace,item.journey?.extra,item.journey?null:Number(item.pace)]);
}
async function canLeaveJournal(){
 if(!draft)return true;
 if(panel.querySelector('form[data-saving]'))return false;
 syncDraft();
 const capture=mapControls.capture;
 const editingPath=capture?.type==='route'&&capture.editor.revision>0&&
   (JSON.stringify(capture.editor.points)!==JSON.stringify(capture.fields.shape.points)||
    JSON.stringify(capture.editor.bends)!==JSON.stringify(capture.fields.shape.bends||{}));
 if(!editingPath&&draftSignature(draft)===originalDraft)return true;
 const kind={note:'journal entry',marker:'marker',route:'route'}[screen];
 const inDialog=document.activeElement?.closest('dialog[open]');
 const field=lastEditorField?.isConnected?lastEditorField:$('itemName');
 const returnFocus=inDialog?document.activeElement:(panel.inert||!panel.getClientRects().length?canvas:field);
 return confirmChoice({returnFocus,title:'Discard '+kind+' draft?',detail:'Your unsaved changes to this '+kind+' will be lost.',
   cancel:'Keep Editing',action:'Discard Draft'});
}
function syncDraft(){
 if(!draft)return;
 if($('itemName'))draft.name=$('itemName').value;
 if($('annotation'))draft.note=$('annotation').value;
 if(screen==='route'&&$('pace'))draft.pace=$('pace').value;
}
function detail(type,id,locate=false){
 if(tokenJourney?.routeId!==id)tokenJourney=null;
 workspace=type;screen='detail';selected={type,id};action=null;draft=null;
 if(locate&&!hiddenJournalIds.has(id))centerItem();
 renderPanel();invalidate(false);
 const heading=$('recordTitle');
 if(heading){
   mobilePanel(true);$('sidebar').scrollTop=0;
   heading.focus({preventScroll:true});
 }
}
function centerItem(highlight=false){const item=getSelected();if(!item||selected.type==='notes')return;if(selected.type==='markers'){
   if(highlight)markLocated('marker',item.id);
   view.centerOn(...item.point,Math.max(2,view.cam.zoom));
 }
 else fitPoints(sampledPath(item,false,world));
 invalidate()}
function fitPoints(points){
 if(!points.length)return;
 let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
 for(const [x,y] of points){xmin=Math.min(xmin,x);xmax=Math.max(xmax,x);ymin=Math.min(ymin,y);ymax=Math.max(ymax,y)}
 view.centerOn((xmax+xmin)/2,(ymax+ymin)/2,clamp(.73*Math.min(view.w/Math.max(20,xmax-xmin),view.h/Math.max(20,ymax-ymin))/view.scaleBase,.55,9));
}
// Start editors without rendering until their draft exists.
function start(type,item=null){
 if(type==='route'&&!item&&!campaign.modes.length){notify(isDM()?'Add a travel mode in DM Tools → Travel Settings.':'Ask the DM to add a travel mode to enable route tracing.');return}
 tokenJourney=null;screen=type;removedRoutePoints=[];
 if(item)draft=structuredClone(item);
 else if(type==='route')draft=newRoute(campaign.modes[0]);
 else draft={name:'',note:'',point:null};
 originalDraft=draftSignature(draft);
 action=null;
 if(type==='route'&&!item)action='route';
 if(type==='marker'&&!draft.point)action='place';
 renderPanel();invalidate(false);if(action&&isMobile())mobilePanel(false);
}
panel.addEventListener('focusin',e=>{
 if(draft&&e.target.matches('input,textarea,select'))lastEditorField=e.target;
});
panel.addEventListener('input',e=>{if(!draft)return;syncDraft();if(e.target.id==='pace'){updateStats()}});
panel.addEventListener('change',e=>{
 const entry=e.target.dataset.mapEntry;
 if(entry){setJournalVisible(entry,e.target.checked);return}
 if(screen!=='route')return;
 if(e.target.id==='riverChoice'){riverId=e.target.value;followStart=null;updatePrompt();invalidate(false);return}
 if(e.target.id==='mode'){
   if(action==='follow'){action=null;followStart=null}
   const profile=campaign.modes.find(m=>m.id===e.target.value);
   if(!profile){renderPanel();return}
   draft.journey=journey(profile,draft.journey?.pace,draft.journey?.extra);
   draft.mode=profile.id;draft.pace=rates(draft.journey).hour;renderPanel();invalidate(false);return;
 }
 if(e.target.id==='travelPace'||e.target.id==='marchHours'){
   draft.journey=journey(draft.journey.profile,$('travelPace').value,Number($('marchHours').value));
   draft.pace=rates(draft.journey).hour;updateStats();
 }
});
panel.addEventListener('submit',async e=>{if(e.defaultPrevented)return;e.preventDefault();syncDraft();if(!draft||!draft.name.trim()){notify('Enter a name to save.');return}const isRoute=screen==='route';if((isRoute&&draft.points.length<2)||(screen==='marker'&&!draft.point))return;
 const item={...draft,id:draft.id||crypto.randomUUID(),name:draft.name.trim()};if(isRoute)item.pace=Number(item.pace);const type=isRoute?'routes':screen==='note'?'notes':'markers';if(e.target.dataset.saving)return;e.target.dataset.saving='1';const saved=await saveItem(type,item);delete e.target.dataset.saving;if(saved&&e.target.isConnected){if(isRoute&&tokenJourney)tokenJourney.routeId=item.id;detail(type,item.id);notify(({routes:'Route saved.',markers:'Marker saved.',notes:'Journal entry saved.'})[type])}});
panel.addEventListener('click',async e=>{const btn=e.target.closest('button,a[data-act]');if(!btn||!world)return;const act=btn.dataset.act;
 if(btn.closest('.atlasHelp'))return;
 if(screen==='tokens'&&act==='back'){tokenBack?.();return}
 if(act==='crest'){
   const src='./assets/cormyr-crest-full.webp?v=b930f3538347';
   mapKey.photos.openPhoto(src,'Crest of Cormyr',Promise.resolve(src));
   $('photoDialog').addEventListener('close',()=>panel.querySelector('[data-act="crest"]')?.focus({preventScroll:true}),{once:true});
   return;
 }
 if((act==='back'||act==='cancel')&&!await canLeaveJournal())return;
 if(mapControls.capture)mapControls.interrupted();
 if(act==='mapTokens'){tokens.list();return}
 if(act==='moveJourneyToken'){await moveJourneyToken(btn);return}
 if(act==='mapLayers'){renderLayerList($('layerList'),api);layerDialog.showModal();return}
 if (act==='mapLegend') {mapKey.list();return}
 if(btn.dataset.open){detail(btn.dataset.open,btn.dataset.id,true);return}const it=getSelected();
 if((act==='edit'||act==='moveSaved')&&(!it||!canEditJournal(it)))return;
 if(act==='moveSaved'&&selected.type!=='markers')return;
 if(act==='back'&&screen==='detail'){
   const {type,id}=selected;
   setScreen(type);panel.querySelector('[data-open][data-id="'+CSS.escape(id)+'"]')?.focus();return;
 }
 switch(act){case 'hide':mobilePanel(false);break;case 'back':case 'cancel':setScreen(screen===workspace?'atlas':workspace);break;case 'newNote':start('note');break;case 'newRoute':start('route');break;case 'newMarker':start('marker');break;case 'setPosition':action=draft.point?'move':'place';updatePrompt();mobilePanel(false);break;case 'planTrip':openTripPlanner();break;case 'followRiver':followStart=null;action='follow';updatePrompt();mobilePanel(false);invalidate(false);break;case 'traceMap':action='route';updatePrompt();mobilePanel(false);invalidate(false);break;
 case 'planFromMarker':if(selected?.type==='markers'&&it)openTripPlanner('marker-'+it.id);break;
 case 'copyTravel':e.preventDefault();await copyTravelSummary(screen==='route'?draft:it);break;
 case 'editPath':editRoutePath();break;
 case 'undo':
   syncDraft();
   removedRoutePoints.push({bend:draft.bends?.[draft.points.length-2],point:draft.points.at(-1)});
   draft.points.pop();
   if(draft.bends)delete draft.bends[draft.points.length-1];
   renderPanel();invalidate(false);break;
 case 'restorePoint':{
   const last=removedRoutePoints.pop();if(!last)break;
   syncDraft();
   if(last.bend){draft.bends??={};draft.bends[draft.points.length-1]=last.bend}
   draft.points.push(last.point);renderPanel();invalidate(false);break;
 }
 case 'edit':start({routes:'route',markers:'marker',notes:'note'}[selected.type],it);break;case 'moveSaved':start('marker',it);action='move';updatePrompt();mobilePanel(false);break;case 'locate':centerItem(true);mobilePanel(false);break;case 'remove':{
   if(!it||btn.disabled||!canEditJournal(it))break;
   const type=selected.type,kind={routes:'Route',markers:'Marker',notes:'Journal Entry'}[type];
   const choice=confirmRemoval({title:'Delete '+kind+' “'+it.name+'”?',action:'Delete '+kind,
     detail:'This removes the saved '+kind.toLowerCase()+' from '+collections[type].title+(type==='notes'?'.':' and its '+(type==='routes'?'path':'pin')+' from the map.')});
   btn.disabled=true;
   try{if(await choice&&await saveItem(type,it,true)){if(screen==='detail'&&selected?.id===it.id)setScreen(type);notify(kind+' deleted.')}}
   finally{btn.disabled=false}
   break;
 }}
});
async function workspaceTab(next){
 if(!world)return;
 const reopenEditor=!mapControls.capture&&next===workspace&&['marker','route','tokens'].includes(screen)&&isMobile()&&!document.body.classList.contains('showPanel');
 if(!reopenEditor&&screen!==next){
   if(!await canLeaveJournal())return;
   mapControls.interrupted();setScreen(next);
 }else if(!reopenEditor)mapControls.interrupted();
 mobilePanel(true);
}
const workspaceButtons=document.querySelectorAll('[data-workspace]');
for(const tab of workspaceButtons)tab.onclick=()=>workspaceTab(tab.dataset.workspace);
$('toolsBtn').onclick=()=>mobilePanel(true);
function invalidate(background=true){bgDirty||=background;if(!view||queued)return;queued=true;requestAnimationFrame(()=>{queued=false;if(bgDirty){view.draw();bgDirty=false}drawOverlay();updateMapChrome()})}
function sizeMap(){
 if(!view)return;
 const {width,height}=vp.getBoundingClientRect();
 if(!width||!height)return;
 const ratio=devicePixelRatio||1;
 view.resize(width,height,Math.min(ratio,2));
 // Keep the icon overlay crisp on dense displays without enlarging the artwork canvas.
 const overlayRatio=Math.min(ratio,3,Math.sqrt(16777216/(width*height)));
 canvas.width=Math.round(width*overlayRatio);canvas.height=Math.round(height*overlayRatio);
 if(firstSize){view.home(true);firstSize=false}invalidate();
}
const routeOutline='#fff2c5';
function projectedPath(points){
 const path=new Path2D();
 path.moveTo(...view.project(...points[0]));
 for(let i=1;i<points.length;i++)path.lineTo(...view.project(...points[i]));
 return path;
}
function strokePath(path,color,width,dash=[]){
 const c=overlay;c.lineJoin='round';c.lineCap='round';c.lineWidth=width;c.strokeStyle=color;
 c.setLineDash(dash);c.stroke(path);c.setLineDash([]);
}
function drawPath(points,color,width,dash=[]){
 if(points.length>=2)strokePath(projectedPath(points),color,width,dash);
}
const roadStyles={highway:[3,[]],road:[2.5,[8,5]],trail:[2,[.1,5]]};
function drawRoadOverlay(){
 const edit=mapControls.capture?.type==='road'?mapControls.capture:null;
 if(!view.layers.roads&&!edit)return;
 if(edit)mapControls.drawRiverGuides(overlay,view);
 const strokes=[];
 function addRoad(kind,points){
   if(points.length<2)return;
   const [width,dash]=roadStyles[kind],path=projectedPath(points);
   strokePath(path,routeOutline,width+2);
   strokes.push({path,width,dash});
 }
 for(const {road,points} of roadNetwork(campaign.mapSettings?.roads,world).paths){
   if(road.id!==edit?.fields.item.id)addRoad(road.kind,points);
 }
 if(edit)addRoad(edit.fields.item.kind,sampledPath(edit.editor).map(p=>fromCanvasFraction(p,world)));
 // Paint purple over all outlines so a crossing reads as a single junction.
 for(const {path,width,dash} of strokes)strokePath(path,roadInk,width,dash);
}
function drawMeasuredRoute(points,color,stats){
 for(const stretch of stats?.difficultSegments||[])drawPath(stretch,'#a45c0c',9);
 drawPath(points,routeOutline,5);
 drawPath(points,color,2.8);
 for(const stretch of stats?.offRoadSegments||[]){
   drawPath(stretch,routeOutline,3.5);
   drawPath(stretch,color,2.8,[5,4]);
 }
}
function pin(point,active,color){const [x,y]=view.project(...point),c=overlay;c.save();c.translate(x,y);c.fillStyle=markerColor(color);c.strokeStyle=active?'#ffda78':'#fff6d7';c.lineWidth=active?3:1.7;c.beginPath();c.moveTo(0,0);c.bezierCurveTo(-2,-5,-8,-9,-8,-14);c.arc(0,-14,8,Math.PI,2*Math.PI);c.bezierCurveTo(8,-9,2,-5,0,0);c.fill();c.stroke();c.beginPath();c.arc(0,-14,2.3,0,Math.PI*2);c.fillStyle='#f7e5b9';c.fill();c.restore()}
const decorations=new CartographyLayers();
decorations.redraw=()=>invalidate(false);
let located=null,locatorTimer;
function markLocated(kind,id){
 clearTimeout(locatorTimer);located={kind,id};
 locatorTimer=setTimeout(()=>{located=null;invalidate(false)},2500);
}
function drawLocator(ctx){
 if(!located)return;
 const {kind,id}=located;
 let point,radius,offsetY=0;
 if(kind==='marker'){
   if(hiddenJournalIds.has(id)||(screen==='marker'&&draft?.id===id))return;
   const marker=journal.markers.find(m=>m.id===id);
   if(!marker)return;
   point=marker.point;radius=18;offsetY=-11;
 }else{
   const isPlace=kind==='place';
   const item=(isPlace?mapKey.places:tokens.items).find(item=>item.id===id);
   if(!item)return;
   point=fromCanvasFraction([item.x,item.y],world);
   radius=isPlace?mapKey.sizeAt(view.cam.zoom,item)/2+6:24;
 }
 const [x,y]=view.project(...point);
 ctx.save();ctx.beginPath();ctx.arc(x,y+offsetY,radius,0,2*Math.PI);
 ctx.strokeStyle='#253d33';ctx.lineWidth=5;ctx.stroke();
 ctx.strokeStyle='#ffda78';ctx.lineWidth=3;ctx.stroke();ctx.restore();
}
function drawOverlay(){decorations.draw(view,campaign.mapSettings,mapControls.capture?.type==='border'?mapControls.capture.fields.item.id:null);const c=overlay;c.setTransform(canvas.width/view.w,0,0,canvas.height/view.h,0,0);c.clearRect(0,0,view.w,view.h);
 if(screen==='route'&&mapControls.capture?.type!=='route'){
   const rivers=riverPaths(campaign.mapSettings,world);
   drawRivers(c,view,rivers,action==='follow'?riverId:null);
   const chosen=action==='follow'&&rivers.find(r=>r.id===riverId);
   if(chosen&&followStart!==null){const p=view.project(...pointAt(chosen,followStart));c.beginPath();c.arc(...p,6,0,2*Math.PI);c.fillStyle='#f0a935';c.fill();c.stroke()}
 }
 drawRoadOverlay();
 for(const route of journal.routes){
   if(hiddenJournalIds.has(route.id)||(screen==='route'&&route.id===draft.id))continue;
   const selectedRoute=screen==='detail'&&selected?.type==='routes'&&selected.id===route.id,points=sampledPath(route,false,world);
   c.globalAlpha=selectedRoute?1:.8;
   if(selectedRoute)drawMeasuredRoute(points,route.color,displayedEstimate);
   else{drawPath(points,'#faf3d5',3.8);drawPath(points,route.color,1.9)}
 }
 c.globalAlpha=1;
 if(screen==='route'&&mapControls.capture?.type!=='route'){
   const points=sampledPath(draft,false,world);
   drawMeasuredRoute(points,draft.color,displayedEstimate);
   if(action==='route'){
     if(hover&&draft.points.length)drawPath([draft.points.at(-1),hover],draft.color,1.5,[4,4]);
     for(const p of draft.points){
       const [x,y]=view.project(...p);
       c.beginPath();c.arc(x,y,4,0,2*Math.PI);c.fillStyle=draft.color;c.fill();
       c.strokeStyle='#fff9df';c.lineWidth=1.6;c.stroke();
     }
   }
 }
 for(const m of journal.markers){
   if(hiddenJournalIds.has(m.id)||(screen==='marker'&&draft.id===m.id))continue;
   pin(m.point,selected?.id===m.id,m.color);
 }
 if(screen==='marker'&&draft.point)pin(draft.point,true,draft.color);
 mapKey.draw(c,view,iconDrag?.preview??placementIcon);tokens.draw(view);mapControls.draw(c,view);drawLocator(c);updateMarkerTip();
}
function updateMapChrome(){
 const factor=campaign.mapSettings?.miles_per_unit;
 $('scaleText').textContent=factor?'':'Scale unset';$('scaleLine').hidden=!factor;
 if(!factor)return;
 const pxPerMile=view.scale/factor;
 const target=98/pxPerMile,decade=10**Math.floor(Math.log10(target));
 const miles=([1,2,5].filter(n=>n*decade<=target).at(-1)||1)*decade;
 $('scaleText').textContent=Number(miles.toPrecision(3))+' mi';$('scaleLine').style.width=(miles*pxPerMile)+'px';
}
let pointerPosition=null;
const markerTip=$('markerTooltip');
function journalMarkerAt(x,y){
  return journal.markers.findLast(m=>{
    if(hiddenJournalIds.has(m.id)||(screen==='marker'&&draft?.id===m.id))return false;
    const [sx,sy]=view.project(...m.point);
    return Math.hypot(x-sx,y-sy+10)<13;
  });
}
function updateMarkerTip(){
  if(!pointerPosition||mapControls.capture||document.querySelector('dialog[open]')){markerTip.hidden=true;return}
  const [x,y]=pointerPosition;
  const token=!draft&&!action&&tokens.hit(x,y,view);
  const item=token||journalMarkerAt(x,y);
  if(!item||(!token&&mapKey.placeAt(x,y,view))){markerTip.hidden=true;return}
  if(markerTip.textContent!==item.name)markerTip.textContent=item.name;
  markerTip.hidden=false;
  const width=markerTip.offsetWidth,height=markerTip.offsetHeight;
  markerTip.style.left=clamp(x+12,4,view.w-width-4)+'px';
  markerTip.style.top=clamp(y>height+12?y-height-10:y+14,4,view.h-height-4)+'px';
}
function clearMarkerTip(){pointerPosition=null;markerTip.hidden=true}
async function activate(sx,sy){let p=view.worldAt(sx,sy);if(!view.inside(p)){invalidate(false);return}if(mapControls.capture){mapControls.add(p);return}if(action==='tokenPick'&&tokens.picking){tokens.propose(tokens.picking,tokenTarget(sx,sy));return}if(action==='keyPlace'){action=null;updatePrompt();mapKey.pick(p[0]/world.w,p[1]/world.h);invalidate(false);return}if(action==='follow'){followClick(p);return}if(action==='route'){if(draft.points.length>=4000){notify('This route has reached 4,000 points.');return}if(!waterRoute(draft))p=snapLandPoint(p);syncDraft();if(!draft.points.length||Math.hypot(p[0]-draft.points.at(-1)[0],p[1]-draft.points.at(-1)[1])>.05){draft.points.push(p);removedRoutePoints=[]}renderPanel();if(isMobile()){$('mapPrompt').textContent=draft.points.length+' point'+(draft.points.length===1?'':'s')+' · Review Route';$('mapPrompt').classList.add('interactive')}invalidate(false);return}
 if(action==='place'||action==='move'){syncDraft();draft.point=p;action=null;renderPanel();mobilePanel(true);if(!draft.name)$('itemName').focus();invalidate(false);return}
 if(screen==='tokens'&&($('tokenForm')||tokens.proposal))return;
 const token=!draft&&tokens.hit(sx,sy,view);if(token){tokens.details(token);return}
 if(mapKey.openAt(sx,sy,view))return;
 const marker=journalMarkerAt(sx,sy);if(marker&&await canLeaveJournal()){detail('markers',marker.id)}
}
function reviewRoute(){
 action=null;hover=null;followStart=null;updatePrompt();mobilePanel(true);
 $('itemName')?.focus({preventScroll:true});invalidate(false);
}
$('mapPrompt').onclick=()=>{if(action==='tokenPick')tokens.cancelPick();else if(isMobile()&&screen==='route'&&action==='route')reviewRoute()};
$('plus').onclick=()=>{view?.zoom(1.35);invalidate()};$('minus').onclick=()=>{view?.zoom(1/1.35);invalidate()};$('fit').onclick=()=>{if(view){view.home();invalidate()}};
const contacts=new Map();let primary=null,gestureUsed=false,pendingMapTap=null;
function pos(e){const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]}
canvas.addEventListener('pointerdown',e=>{
 if(!view)return;
 pendingMapTap=null;clearMarkerTip();canvas.setPointerCapture(e.pointerId);
 const p=pos(e);contacts.set(e.pointerId,p);
 if(contacts.size===1){
   primary={x:p[0],y:p[1],id:e.pointerId};moved=false;gestureUsed=false;
   if(e.button===0){
     if(action==='keyPlace'){
       const [x,y]=view.project(placementIcon.x*world.w,placementIcon.y*world.h);
       const radius=mapKey.sizeAt(view.cam.zoom,placementIcon)/2+1;
       if(Math.abs(x-p[0])<=radius&&Math.abs(y-p[1])<=radius){
         iconDrag={offset:[x-p[0],y-p[1]],preview:placementIcon};
         canvas.classList.add('moving');
       }
     }
     mapControls.startHandle(p,view,e.pointerType==='touch');
     const token=isDM()&&!draft&&!action&&!mapControls.capture&&!$('tokenForm')&&!tokens.proposal&&tokens.hit(...p,view);
     if(token)tokens.drag={token};
   }
 }else{
   tokens.drag=null;iconDrag=null;mapControls.endHandle(true);gestureUsed=true;moved=true;invalidate(false);
 }
 canvas.focus({preventScroll:true});
});
canvas.addEventListener('pointermove',e=>{if(!view)return;const p=pos(e),old=contacts.get(e.pointerId);
 if(old){contacts.set(e.pointerId,p);if(contacts.size===2){const other=[...contacts.entries()].find(([id])=>id!==e.pointerId)[1];const d0=Math.hypot(old[0]-other[0],old[1]-other[1]),d1=Math.hypot(p[0]-other[0],p[1]-other[1]);if(d0>4&&d1>4){view.zoom(d1/d0,(p[0]+other[0])/2,(p[1]+other[1])/2);view.pan((p[0]-old[0])/2,(p[1]-old[1])/2)}invalidate();return}
  if(primary&&Math.hypot(p[0]-primary.x,p[1]-primary.y)>3)moved=true;
  if(iconDrag){if(moved){iconDrag.preview=draggedIcon(p);invalidate(false)}return}
  if(tokens.drag){if(moved){tokens.drag.target=tokenTarget(...p);invalidate(false)}return}
  if(mapControls.drag){if(moved)mapControls.moveHandle(p,view);return}
  if(moved){canvas.classList.add('moving');view.pan(p[0]-old[0],p[1]-old[1]);hover=null;invalidate()}return}
 pointerPosition=e.pointerType==='touch'||e.buttons?null:p;updateMarkerTip();
 if(action!=='route')return;const w=view.worldAt(...p);hover=view.inside(w)?w:null;invalidate(false)
});
function draggedIcon(point){
 const [x,y]=view.worldAt(point[0]+iconDrag.offset[0],point[1]+iconDrag.offset[1]);
 return {...placementIcon,x:clamp(x/world.w,0,1),y:clamp(y/world.h,0,1)};
}
canvas.addEventListener('pointerup',e=>{
 if(iconDrag){
   if(!gestureUsed&&action==='keyPlace'&&(moved||!placementIcon.id)){
     const source=placementIcon,drop=draggedIcon(pos(e));
     // Open the existing review form after the release gesture has finished.
     setTimeout(()=>{
       if(action!=='keyPlace'||placementIcon!==source)return;
       action=null;updatePrompt();mapKey.pick(drop.x,drop.y);invalidate(false);
     },0);
   }
   iconDrag=null;gestureUsed=true;invalidate(false);
 }
 const drag=tokens.drag;tokens.drag=null;
 if(drag&&moved&&!gestureUsed){
   const target=tokenTarget(...pos(e));
   if(target)tokens.propose(drag.token,target);
   else notify('Drop the token inside the map.');
   invalidate(false);
 }
 const handled=mapControls.endHandle();
 if(!handled&&view&&contacts.has(e.pointerId)&&!moved&&!gestureUsed&&e.button===0)pendingMapTap=pos(e);
 contacts.delete(e.pointerId);
 if(!contacts.size){primary=null;canvas.classList.remove('moving')}
});
// Opening a modal on pointerup lets the same touch click a newly displayed button.
canvas.addEventListener('click',()=>{
 const point=pendingMapTap;pendingMapTap=null;
 if(point)activate(...point);
});
canvas.addEventListener('pointercancel',e=>{
 pendingMapTap=null;tokens.drag=null;iconDrag=null;invalidate(false);mapControls.endHandle(true);contacts.delete(e.pointerId);gestureUsed=true;
 if(!contacts.size)primary=null;
 canvas.classList.remove('moving');
});
canvas.addEventListener('pointerleave',()=>{clearMarkerTip();hover=null;invalidate(false)});canvas.addEventListener('contextmenu',e=>e.preventDefault());canvas.addEventListener('wheel',e=>{if(!view)return;e.preventDefault();view.zoom(Math.exp(-clamp(e.deltaY*(e.deltaMode===1?14:1),-250,250)*.0035),...pos(e));invalidate()},{passive:false});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){
   clearMarkerTip();
   if(action==='keyPlace'&&!document.querySelector('dialog[open]')){
     e.preventDefault();e.stopPropagation();gestureUsed=true;pendingMapTap=null;
     const id=placementIcon.id;action=null;mapKey.onPick=null;updatePrompt();invalidate(false);
     mapKey.returnToPlace(id);return;
   }
   if(!document.querySelector('dialog[open]')&&(tokens.picking||tokens.drag)){e.preventDefault();gestureUsed=true;tokens.cancelPick();return}
   if(closeHelpTip()){e.preventDefault();e.stopPropagation();return}
   if(screen==='tokens'&&tokens.proposal&&!document.querySelector('dialog[open]')){e.preventDefault();e.stopPropagation();tokenBack();return}
   if(mapControls.capture&&!document.querySelector('dialog[open]')){e.preventDefault();e.stopPropagation();mapControls.cancel();return}
 }
 if(e.key!=='Escape'||screen!=='route'||document.querySelector('dialog[open]'))return;
 if(action!=='route'&&action!=='follow')return;
 e.preventDefault();e.stopPropagation();reviewRoute();
},true);
canvas.addEventListener('keydown',e=>{if(!view)return;const pan={ArrowUp:[0,48],ArrowDown:[0,-48],ArrowLeft:[48,0],ArrowRight:[-48,0]};if(pan[e.key])view.pan(...pan[e.key]);else if(e.key==='+'||e.key==='=')view.zoom(1.3);else if(e.key==='-')view.zoom(1/1.3);else if(e.key==='Enter')activate(view.w/2,view.h/2);else if(e.key==='Escape'){if(mapControls.capture){mapControls.cancel();return}if(action){action=null;updatePrompt();mobilePanel(true)}}else return;e.preventDefault();invalidate()});
const syncAbout=setupAbout();
async function getAsset(name){
 const file=await fileBlob('common/'+name);
 return JSON.parse(await file.text());
}
async function loadArt(file,prefix='common/'){
 const path=prefix+file;
 if(!artCache.has(path)){
   const loading=assetURL(path).then(url=>new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(new Error('Unable to open map image'));img.src=url})).catch(e=>{artCache.delete(path);throw e});
   artCache.set(path,loading);
 }
 return artCache.get(path);
}
let originalPlate;
async function artworkImage(path){
 if(path!=='common/artwork.webp'||!catalog.artworkDetail)return loadArt(path,'');
 if(!originalPlate)originalPlate=(async()=>{
   const [base,detail]=await Promise.all([loadArt(path,''),loadArt(catalog.artworkDetail.file)]);
   const sheet=document.createElement('canvas');sheet.width=base.naturalWidth;sheet.height=base.naturalHeight;
   const ctx=sheet.getContext('2d');ctx.drawImage(base,0,0);
   const [x,y,w,h]=catalog.artworkDetail.bounds,[left,top]=catalog.origin;
   const sx=sheet.width/catalog.size[0],sy=sheet.height/catalog.size[1];
   ctx.drawImage(detail,(x-left)*sx,(y-top)*sy,w*sx,h*sy);
   return sheet;
 })().catch(err=>{originalPlate=null;throw err});
 return originalPlate;
}
async function updateArtwork(epoch=readEpoch){
 const entries=campaign.artwork.filter(a=>!a.deleting&&(isDM()||a.revealed));
 const results=await Promise.allSettled(entries.map(async a=>({...a,image:await artworkImage(a.path)})));
 if(epoch!==readEpoch)return;
 const loaded=results.filter(r=>r.status==='fulfilled').map(r=>r.value);
 if(loaded.length!==entries.length)notify('An artwork image could not load. Other layers are available.');
 view.overlays=loaded;
 applyLayerVisibility();
 applyMap();
 const pending=mapControls.capture;
 if(pending&&pending.type!=='route'&&pending.map?.version!==currentMap().map?.version){
   mapControls.interrupted();
   notify(pending.review?'Map settings changed. Reopen the review from Terrain Setup to see the updated map.':'Campaign settings changed. Reopen the editor to continue drawing.');
 }
}
const mapKey=new MapKey({
  planFrom:p=>openTripPlanner('place-'+p.id),
  refresh:refreshCampaign, notify, loadIcon:path=>loadArt(path,''), redraw:()=>invalidate(false),
  canLeaveJournal,
  choosePoint(place){
    setScreen('atlas');
    action='keyPlace';
    placementIcon=place.id?place:{...place,x:clamp(view.cam.x/world.w,0,1),y:clamp(view.cam.y/world.h,0,1)};
    if(place.id){
      const [x,y]=view.project(place.x*world.w,place.y*world.h);
      if(x<0||y<0||x>view.w||y>view.h)view.centerOn(place.x*world.w,place.y*world.h);
    }
    updatePrompt();mobilePanel(false);canvas.focus();invalidate();
  },
  locatedPlaceId:()=>located?.kind==='place'?located.id:null,
  locate(p){markLocated('place',p.id);view.centerOn(p.x*world.w,p.y*world.h,Math.max(2,view.cam.zoom));mobilePanel(false);invalidate()}
});
function tokenTarget(sx,sy){
 const p=view.worldAt(sx,sy);
 if(!view.inside(p))return null;
 const place=mapKey.placeAt(sx,sy,view);
 if(place)return {x:place.x,y:place.y,name:place.name};
 const marker=journalMarkerAt(sx,sy);
 const [x,y]=toCanvasFraction(marker?.point||p,world);
 return {x,y,name:marker?.name};
}
function tokenMoveAction(route){
 if(!isDM()||!tokenJourney||route.points.length<2)return '';
 const t=tokenJourney.token;
 return '<div class="btnrow">'+iconBtn('moveJourneyToken','flag',t.kind==='party'?'Move Party Here':'Move Group Here')+'</div>';
}
async function moveJourneyToken(btn){
 const route=screen==='route'?draft:getSelected();
 if(!isDM()||!route||!tokenJourney||btn.disabled)return;
 const t=tokenJourney.token;
 const [x,y]=toCanvasFraction(route.points.at(-1),world);
 if(Math.hypot(x-t.x,y-t.y)<1e-9){notify('The token is already at this destination.');return}
 btn.disabled=true;
 try{
   await tokens.saveMove(t,{x,y});tokenJourney=null;syncDraft();renderPanel();invalidate(false);notify('Token moved to the journey destination.');
 }catch(err){notify(err.message)}finally{btn.disabled=false}
}
let tokenBack=null;
const tokenStatus='<p class="hint" role="status" id="tokenStatus"></p>';
function renderTokenPanel(html,back,background){
 const restore=background&&focusAfterRefresh(panel);
 workspace='atlas';screen='tokens';tokenBack=back;
 selected=null;draft=null;action=null;hover=null;tokenJourney=null;
 panel.innerHTML=html;
 renderPanel();invalidate(false);
 if(background){
   restore();
 }else{
   mobilePanel(true);$('sidebar').scrollTop=0;
   const heading=panel.querySelector('h2');heading.tabIndex=-1;heading.focus({preventScroll:true});
 }
}
const tokens=new MapTokens({
 showPanel(title,body,back,backLabel,background=false){
   renderTokenPanel(editHead(title,'',backLabel)+'<section id="tokenPanel" class="editor">'+body+tokenStatus+'</section>',back,background);
 },
 showSheet(record,back,background){
   renderTokenPanel('<article id="tokenDetails" data-id="'+esc(record.id)+'" aria-labelledby="recordTitle">'+
     sheetHeader(record,'Map Tokens')+tokenStatus+'</article>',back,background);
 },
 home:()=>setScreen('atlas'),
 planFrom:t=>openTripPlanner('token-'+t.id,()=>$('campaignDialog').close()),
 refresh:refreshCampaign,redraw:()=>invalidate(false),notify,
 locate(t){markLocated('token',t.id);view.centerOn(t.x*world.w,t.y*world.h);mobilePanel(false);invalidate()},
 choose(t){mapControls.interrupted();tokens.picking=t;action='tokenPick';updatePrompt();mobilePanel(false);canvas.focus()},
 endPick(){action=null;updatePrompt()},
 plan(t,target){
   const mode=landMode();
   if(!mode)throw new Error(landModeHelp());
   const points=planTrip(roadNetwork(campaign.mapSettings?.roads,world),fromCanvasFraction([t.x,t.y],world),fromCanvasFraction([target.x,target.y],world));
   const route=newRoute(mode);originalDraft=draftSignature(route);route.points=points;
   setScreen('atlas');draft=route;draft.name=(t.name+' to '+(target.name||'destination')).slice(0,100);
   tokenJourney={token:t};removedRoutePoints=[];screen='route';
   renderPanel();mobilePanel(true);invalidate(false);
 }
});
let readEpoch=0;
async function refreshCampaign(){
 const epoch=++readEpoch;
 const [next,tokenData]=await Promise.all([loadRecords(),loadTokens()]);
 if(epoch!==readEpoch)return;
 const riversChanged=JSON.stringify(campaign.mapSettings?.rivers)!==JSON.stringify(next.mapSettings?.rivers);
 const networkInstalled=Array.isArray(campaign.mapSettings?.roads)!==Array.isArray(next.mapSettings?.roads);
 const modesChanged=JSON.stringify(campaign.modes)!==JSON.stringify(next.modes);
 campaign.artwork=next.art;campaign.modes=next.modes;campaign.mapSettings=next.mapSettings;
 syncAbout(next.mapSettings);
 if(screen==='route'&&(modesChanged||riversChanged||networkInstalled)){
   syncDraft();if(action==='follow'){action=null;followStart=null}
   const mode=draft.journey&&next.modes.find(m=>m.id===draft.mode);
   if(mode){draft.journey=journey(mode,draft.journey.pace,draft.journey.extra);draft.pace=rates(draft.journey).hour}
   const restore=focusAfterRefresh(panel);renderPanel();restore();
 }
 journal=next.journal;tokens.sync(tokenData);
 mapKey.sync(next.types,next.places);
 if($('tripForm')&&$('campaignDialog').open)updateTripChoices();
 if(!view)return;
 await updateArtwork(epoch);
 if(epoch!==readEpoch)return;
 view.compose();
 if(screen==='route')updateStats();
 const layerList=document.querySelector('dialog[open] .layerList');
 if(layerList)renderLayerList(layerList,api);
 if(!$('removalDialog').open&&(screen==='atlas'||collections[screen]||screen==='detail'))renderPanel();
 invalidate();
}
const api={layerState:()=>({overlays:view.overlays,visible:view.layers,baseId:view.baseArtwork?.id}),toggleLayer,openLegend:()=>mapKey.list(),refresh:refreshCampaign,endDrawing:()=>mapControls.interrupted(),mapSetup:section=>mapControls.open(section),world:()=>world,scale:()=>view.scale,current:currentMap,locations:()=>mapKey.places,notify,redraw:()=>invalidate(false),
 locateTerrain(points){fitPoints(points.map(p=>fromCanvasFraction(p,world)));invalidate()},
 startCapture(type){if(type==='route')panel.inert=true;else setScreen('atlas');mobilePanel(false);canvas.classList.toggle('drawing',type!=='review');canvas.focus()},
 endCapture(){panel.inert=false;canvas.classList.remove('drawing');invalidate(false)}
};
const mapControls=new MapControls(api);
$('atlasSignOut').onclick=()=>{
 show('Sign Out?', '<p>Sign out of the atlas on this browser?</p><div class="btnrow"><button id="staySignedIn" class="btn">Cancel</button><button id="confirmSignOut" class="btn primary">Sign Out</button></div>');
 $('staySignedIn').onclick=()=>$('campaignDialog').close();
 $('staySignedIn').focus();
 run('confirmSignOut',async()=>{if(await canLeaveJournal())await signOut();else $('campaignDialog').close()});
};
function gate(message){$('gate').hidden=false;document.querySelector('main').hidden=true;$('gateText').textContent=message}
function addGateButton(title,fn){
 const btn=document.createElement('button');btn.className='btn';btn.textContent=title;btn.onclick=fn;$('gateActions').append(btn);
}
async function boot(){
 if(!configured){gate('The campaign has not been connected yet. The DM can activate it with the Supabase project settings.');return}
 const {data,error}=await db.auth.getSession();if(error)throw error;
 if(!data.session){
   await showLogin();return;
 }
 db.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'||(campaign.user&&session&&session.user.id!==campaign.user.id))location.reload()});
 const role=await currentMember();
 if(!role){gate('This account has no campaign access. Ask the DM to grant your username access.');addGateButton('Use Another Account',signOut);return}
 const viewer=new URL('.',import.meta.url).pathname+':'+campaign.user.id+':';
 journalPrefix='atlas:journal-hidden:'+viewer;layerPrefix='atlas:layer-hidden:'+viewer;
 loadHidden(journalPrefix,hiddenJournalIds);loadHidden(layerPrefix,hiddenLayers);
 campaign.role=role;campaign.preview=role==='dm'&&sessionStorage.getItem('atlas-preview')==='1';
 let model;
 try{
  [catalog,model]=await Promise.all([getAsset('catalog.json'),getAsset('model.json')]);
 }catch(err){
  gate('Map B could not be opened. '+err.message);
  if(role==='dm')seedInput($('gateActions'),gate);addGateButton('Retry',()=>location.reload());addGateButton('Sign Out',signOut);return;
 }
 world=new World(model);
 await refreshCampaign();
 view=new MapRenderer($('terrain'),world);
 await updateArtwork();view.compose();
 $('gate').hidden=true;document.querySelector('main').hidden=false;
 $('load').hidden=true;
 $('atlasSignOut').hidden=false;setupCampaignNav(api);
 renderPanel();sizeMap();new ResizeObserver(sizeMap).observe(vp);
 // Refresh shared records on return to the atlas and between turns at the table.
 let checking=false;
 const sync=async()=>{
  if(document.hidden||checking)return;
  checking=true;
  try{if((await currentMember())!==campaign.role){location.reload();return}await refreshCampaign()}
  catch(err){notify('Campaign sync failed. '+err.message)}finally{checking=false}
 };
 document.addEventListener('visibilitychange',sync);setInterval(sync,15000);
}
boot().catch(e=>{gate('The campaign could not open. '+e.message);addGateButton('Retry',()=>location.reload());if(db)addGateButton('Sign Out',signOut)});
