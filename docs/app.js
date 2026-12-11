import {World,MODES,clamp,lengthOf,hours,segDistance} from './world.js';
import {MapRenderer} from './renderer.js';
import {searchPlaces} from './map-b.js';
import {db,configured,campaign,categories,glyphs,visibleSites,assetURL,fileBlob,isDM,checked,change,loadRecords,currentMember,journalData} from './campaign.js';
import {settings,editSite,seedInput,signOut} from './campaign-panel.js';
const $=id=>document.getElementById(id),ic=window.atlasIcon;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const validUrl=s=>{try{const u=new URL(s);return ['http:','https:'].includes(u.protocol)?u.href:null}catch{return null}};
function linkedNotes(s){let html='',pos=0;const re=/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s<>]+)/g;for(const match of s.matchAll(re)){html+=esc(s.slice(pos,match.index));const dest=match[2]||match[3],url=validUrl(dest);html+=url?'<a rel="noopener noreferrer" target="_blank" href="'+esc(url)+'">'+esc(match[1]||dest)+'</a>':esc(match[0]);pos=match.index+match[0].length}return html+esc(s.slice(pos))}
const canvas=$('vectors'),vp=$('viewport'),panel=$('panel'),overlay=canvas.getContext('2d');
let catalog, directory, searchIndex = [], inspectedEntry = null;
const artCache = new Map();
const openSections = new Set();
const layerIcons = {
  'regional-borders':'map','kingdom-borders':'flag',roads:'road',rivers:'water',symbols:'pin',
  biome:'forest',forms:'mountain',contour:'contour'
};
function switchRow(key, text) {
  return '<button role="switch" aria-checked="'+Boolean(view?.layers[key])+'" class="layerRow" data-layer="'+esc(key)+'">'+
    ic(layerIcons[key] || 'map')+esc(text)+'<span class="switch"></span></button>';
}
function layerSection() {
  if (!catalog || !view) return '';
  const illustrated=view.base==='artwork';
  const summary=(id,title,content,extra='')=>'<details data-section="'+id+'" '+(openSections.has(id)?'open':'')+'><summary>'+esc(title)+extra+'</summary><div class="subLayers">'+content+'</div></details>';
  return '<section class="section mapSettings"><div class="headingPair"><h3>Cartography</h3>'+(isDM()?'<button class="keyButton" data-act="mapKey">'+ic('book')+'Map key</button>':'')+'</div>'+
    '<div class="basemap" aria-label="Base map"><button data-base="artwork" aria-pressed="'+illustrated+'">Map B artwork</button><button data-base="terrain" aria-pressed="'+!illustrated+'">Shaded relief</button></div>'+
    catalog.layers.map(l=>switchRow(l.id,l.title)).join('')+
    summary('features','Map entries',Object.entries(categories).map(([k,v])=>switchRow(k,v)).join('')+switchRow('names','Names'))+
    (view.overlays?.length?summary('art','Campaign artwork',view.overlays.map(a=>switchRow(a.id,a.name)).join('')):'')+
    '</section><section class="section terrainSection"><h3>Read the terrain</h3>'+
    (illustrated?'':switchRow('biome','Biome colors'))+switchRow('forms','Landform bands')+switchRow('contour','Elevation contours')+
    (view.layers.forms?'<div class="legendGrid formLegend">'+[['Lowlands','#dbd29e'],['Foothills','#ce9b58'],['Mountains','#9a7d86'],['Escarpments','#a95435']].map(([n,c])=>'<span class="legendItem"><i class="legendSwatch" style="background:'+c+'"></i>'+n+'</span>').join('')+'</div>':'')+
    '<p class="metaNote">Click a symbol for its campaign entry. Click open ground for biome and inferred elevation.</p></section>';
}
let world,view,screen='atlas',draft,selected,action=null,moved=false,firstSize=true,queued=false,bgDirty=true,inspectPoint=null,hover=null,storageIssue='',journal={markers:[],routes:[],notes:[]},draftStats=null;
const isMobile=()=>matchMedia('(max-width:690px)').matches;
function mobilePanel(on){document.body.classList.toggle('showPanel',on&&isMobile());$('toolsBtn').setAttribute('aria-expanded',String(on&&isMobile()))}
function notify(msg){const el=$('toast');el.textContent=msg;el.hidden=false;clearTimeout(notify.t);notify.t=setTimeout(()=>el.hidden=true,2800)}
async function saveItem(type,item,remove=false){
 if(campaign.preview){notify('Return to DM view to edit the campaign.');return false}
 try{
   const prior=item.version?item:null;
   const data=remove?null:journalData(type,item);
   await change('atlas_journal',remove?{}:prior?{data}:{id:item.id,kind:type,data},prior,remove);
   await refreshCampaign();return true;
 }catch(e){notify(e.message);return false}
}
function setScreen(next){screen=next;action=null;inspectPoint=null;hover=null;draft=null;selected=null;draftStats=null;renderPanel();invalidate(false)}
function iconBtn(id,icon,label,css=''){return '<button class="btn '+css+'" data-act="'+id+'">'+ic(icon)+esc(label)+'</button>'}
function toolBtn(id,icon,label,primary=false){return '<button class="btn '+(primary?'primary':'')+'" data-act="'+id+'">'+ic(icon)+esc(label)+'<span class="chev">'+ic('chevron')+'</span></button>'}
const mobileClose='<button class="iconbutton mobileClose" aria-label="Close atlas tools" data-act="hide">'+ic('x')+'</button>';
function editHead(title,text,back='Atlas'){return '<div class="editHead">'+mobileClose+'<button class="backbtn" data-act="back">'+ic('back')+back+'</button><h2>'+esc(title)+'</h2>'+(text?'<p class="hint">'+esc(text)+'</p>':'')+'</div>'}
function regionHead(){return '<div class="panelHead">'+mobileClose+'<p class="overline">Forgotten Realms</p><h1>Cormyr</h1><div class="regionMeta"><span class="era">c. 1353 DR</span><span>'+(isDM()?'DM field atlas':campaign.preview?'Player preview':'Player field atlas')+' · Map B</span></div><div class="finder"><label for="findPlace" class="sr">Find a place</label><span class="finderIcon">⌕</span><input id="findPlace" autocomplete="off" placeholder="Find a site, region, or route…" aria-controls="found"><div id="found" hidden></div></div></div>'}
function getSelected(){return selected?journal[selected.type].find(r=>r.id===selected.id):null}
function updatePrompt(){const el=$('mapPrompt');el.classList.remove('interactive');const messages={place:'Click the map to place your marker.',move:'Click the new marker location.',route:'Click along the journey to trace a route.'};el.hidden=!action;el.textContent=messages[action]||'';canvas.classList.toggle('drawing',!!action)}
function renderPanel(){
 const count=journal.markers.length+journal.routes.length+journal.notes.length;$('countBadge').textContent=count;$('countBadge').hidden=!count;
 const jt=screen==='journal'||screen==='detail';for(const [id,active] of [['atlasTab',!jt],['journalTab',jt]]){$(id).classList.toggle('active',active);$(id).setAttribute('aria-pressed',String(active))}
 if(screen==='atlas'){
  panel.innerHTML=regionHead()+'<section class="section campaignTools"><h3>Campaign tools</h3><div class="toolBtns">'+
    (campaign.preview?'<p class="hint">Previewing the map available to an invited player.</p>':toolBtn('newRoute','route','Trace a route',true)+toolBtn('newMarker','pin','Add a marker'))+'</div></section>'+layerSection();
 }
 else if(screen==='journal'){
   let html=editHead('Field journal',isDM()?'Campaign entries from you and your players.':'Your entries are saved to this campaign.');
   for(const [type,title,icon,act] of [['markers','Markers','pin','newMarker'],['routes','Routes','route','newRoute'],['notes','Notes','book','newNote']]){
     html+='<section class="section"><h3>'+title+'</h3>';
     if(!journal[type].length)html+='<p class="hint empty">No saved '+type+' yet.</p>';
     for(const item of journal[type])html+='<button class="savedRow" data-open="'+type+'" data-id="'+esc(item.id)+'">'+ic(icon)+'<span>'+esc(item.name)+'<small>'+esc(isDM()?item.owner_email:type==='routes'?lengthOf(item.points).toFixed(1)+' mi':title)+'</small></span>'+ic('chevron')+'</button>';
     html+=(campaign.preview?'':'<div class="btnrow">'+iconBtn(act,'plus',{markers:'Add marker',routes:'Trace route',notes:'Write note'}[type])+'</div>')+'</section>';
   }
   panel.innerHTML=html;
 }
 else if(screen==='note'){
   panel.innerHTML=editHead(draft.id?'Edit note':'Write a note','Saved in your field journal.')+'<form class="editor"><label>Title<input id="itemName" required maxlength="100" value="'+esc(draft.name)+'"></label><label>Journal note<textarea id="annotation" maxlength="10000">'+esc(draft.note)+'</textarea></label><label>Reference link<input id="reference" type="url" value="'+esc(draft.url)+'"></label><div class="btnrow"><button class="btn primary" type="submit">Save note</button>'+iconBtn('cancel','x','Cancel')+'</div></form>';
 }
 else if(screen==='marker'){panel.innerHTML=editHead(draft.id?'Edit marker':'Add a marker',draft.point?'Add a name, notes, and links.':'Choose a location on the map.')+'<form class="editor" id="markerForm"><label>Marker name<input id="itemName" required maxlength="100" placeholder="e.g. Old watchtower" value="'+esc(draft.name)+'"></label><label>Annotation<textarea id="annotation" maxlength="10000" placeholder="Campaign notes or links…">'+esc(draft.note)+'</textarea></label><label>Reference link <span class="hint">Optional</span><input id="reference" type="url" maxlength="3000" placeholder="https://…" value="'+esc(draft.url)+'"></label><div class="resultBox"><p class="sectionTitle">Location</p><div class="hint">'+(draft.point?esc(world.inspect(draft.point).name)+(world.inside(...draft.point)?' · ≈ '+feet(world.z(...draft.point))+' ft':''):'Awaiting map point')+'</div><div class="btnrow">'+iconBtn('setPosition','crosshair',draft.point?'Move marker':'Choose on map')+'</div></div><div class="btnrow"><button class="btn primary" type="submit" '+(!draft.point?'disabled':'')+'>'+ic('save')+'Save marker</button>'+iconBtn('cancel','x','Cancel')+'</div></form>'}
 else if(screen==='route'){panel.innerHTML=editHead(draft.id?'Edit route':'Trace a route','Click the map at each bend or junction.')+'<form class="editor" id="routeForm"><label>Route name<input id="itemName" required maxlength="100" placeholder="e.g. The northern ride" value="'+esc(draft.name)+'"></label><div class="fieldrow"><label>Travel mode<select id="mode">'+Object.entries(MODES).map(([k,v])=>'<option value="'+k+'" '+(k===draft.mode?'selected':'')+'>'+v.name+'</option>').join('')+'</select></label><label>Pace (mph)<input type="number" id="pace" min="0.1" max="100" step="0.1" required value="'+esc(draft.pace)+'"></label></div><div class="btnrow">'+iconBtn('traceMap','route','Add points')+('<button class="btn" data-act="undo" '+(!draft.points.length?'disabled':'')+'>'+ic('undo')+'Undo point</button>')+'</div><div id="routeStats"></div><div class="btnrow"><button id="saveRoute" class="btn primary" type="submit" '+(draft.points.length<2?'disabled':'')+'>'+ic('save')+'Save route</button>'+iconBtn('cancel','x','Cancel')+'</div></form>';updateStats()}
 else if(screen==='detail'){const item=getSelected();if(!item){setScreen('journal');return}const route=selected.type==='routes';let html=editHead(route?'Saved route':selected.type==='notes'?'Journal note':'Saved marker','', 'Field journal')+'<div class="editor"><h3 class="coverName">'+esc(item.name)+'</h3>';
  if(route){const stats=world.estimate(item.points,item.mode,item.pace);html+='<p class="hint">'+esc(MODES[item.mode].name)+' · '+esc(item.pace)+' mph</p>'+statsBox(stats,item.points,item.mode)}
  else{if(selected.type==='markers'){const site=world.inspect(item.point);html+='<p class="hint">'+esc(site.name)+(site.z===null?'':' · ≈ '+feet(site.z)+' ft')+'</p>'}if(item.note)html+='<p class="noteText">'+linkedNotes(item.note)+'</p>';if(validUrl(item.url))html+='<p><a href="'+esc(validUrl(item.url))+'" target="_blank" rel="noopener noreferrer">'+ic('link')+' Open reference</a></p>'}
  panel.innerHTML=html+'<div class="btnrow">'+iconBtn('edit','edit','Edit')+(selected.type==='markers'?iconBtn('moveSaved','crosshair','Move'):'')+(selected.type==='notes'?'':iconBtn('locate','fit','Locate'))+'</div><hr class="divider"><div class="btnrow">'+iconBtn('remove','trash','Delete','danger')+'</div><div id="confirmBox" hidden><p class="warn">Delete this '+(route?'route':selected.type==='notes'?'note':'marker')+' from this journal?</p><div class="btnrow">'+iconBtn('deleteYes','trash','Delete','danger')+iconBtn('deleteNo','x','Keep')+'</div></div></div>';if(route)drawProfile(world.estimate(item.points,item.mode,item.pace).profile)
 }
 panel.querySelectorAll('form button[data-act]').forEach(b=>b.type='button');updatePrompt();
}
const feet=n=>(Math.round(n/25)*25).toLocaleString('en-US');
function statsBox(s,points,mode){return '<div class="resultBox"><p class="sectionTitle">Journey estimate</p><div class="metric"><span>Distance</span><b>'+s.distance.toFixed(1)+' mi</b></div><div class="metric"><span>Base travel</span><b>'+hours(s.base)+'</b></div><div class="metric"><span>Terrain adjustment</span><b>'+(s.valid?'+'+hours((Math.round(s.total*60)-Math.round(s.base*60))/60):'—')+'</b></div><div class="metric total"><span>Total travel</span><b>'+(s.valid?hours(s.total):'—')+'</b></div>'+(s.outside>0?'<p class="warn">'+s.outside.toFixed(1)+' mi beyond Map B. Relief and terrain time cover only the mapped region.</p>':'')+(s.unmatched>=.02?'<p class="warn">'+s.unmatched.toFixed(1)+' mi '+(mode==='boat'?'over land. Trace the waterway or split the journey.':'across open water. Split the crossing into a boat leg.')+'</p>':'')+'</div>'+(points.length>=2&&s.outside<.02?'<p class="sectionTitle">Elevation profile</p><svg class="profile" id="profile" aria-label="Elevation along the route" viewBox="0 0 240 62" preserveAspectRatio="none"></svg><div class="ends hint"><span>Start</span><span>Peak ≈ '+feet(s.profile.reduce((max,p)=>Math.max(max,p[1]),0))+' ft</span><span>End</span></div>':'')+'<p class="metaNote">'+points.length+' waypoint'+(points.length===1?'':'s')+' · Moving time, excluding stops.</p>'}
function drawProfile(points){const el=$('profile');if(!el||points.length<2)return;const end=points.at(-1)[0]||1;let max=1;for(const p of points)max=Math.max(max,p[1]);const step=Math.max(1,Math.ceil(points.length/170)),reduced=points.filter((_,i)=>i%step===0);if(reduced.at(-1)!==points.at(-1))reduced.push(points.at(-1));const line=reduced.map(([d,h],i)=>(i?'L':'M')+(240*d/end).toFixed(1)+' '+(60-54*h/max).toFixed(1)).join(' ');el.innerHTML='<path d="'+line+' L240 61 H0 Z" fill="#c2d0ad"/><path d="'+line+'" fill="none" stroke="#577052" stroke-width="1.6"/>'}
function updateStats(){if(screen!=='route'||!$('routeStats'))return;const pace=Number(draft.pace),good=pace>=.1&&pace<=100;if(!good){$('routeStats').innerHTML='<p class="warn">Set a pace between 0.1 and 100 mph.</p>';return}draftStats=world.estimate(draft.points,draft.mode,pace);$('routeStats').innerHTML=statsBox(draftStats,draft.points,draft.mode);drawProfile(draftStats.profile)}
function syncDraft(){if(!draft)return;if($('itemName'))draft.name=$('itemName').value;if((screen==='marker'||screen==='note')&&$('annotation')){draft.note=$('annotation').value;draft.url=$('reference').value}else if(screen==='route'&&$('pace')){draft.mode=$('mode').value;draft.pace=$('pace').value}}
function detail(type,id,locate=false){screen='detail';selected={type,id};action=null;draft=null;inspectPoint=null;if(locate)centerItem();renderPanel();invalidate(false)}
function centerItem(){const item=getSelected();if(!item||selected.type==='notes')return;if(selected.type==='markers'){view.cam.x=item.point[0];view.cam.y=item.point[1];view.cam.zoom=Math.max(2,view.cam.zoom)}
 else{const xs=item.points.map(p=>p[0]),ys=item.points.map(p=>p[1]),xmin=Math.min(...xs),xmax=Math.max(...xs),ymin=Math.min(...ys),ymax=Math.max(...ys);view.cam.x=(xmax+xmin)/2;view.cam.y=(ymax+ymin)/2;view.cam.zoom=clamp(.73*Math.min(view.w/Math.max(20,xmax-xmin),view.h/Math.max(20,ymax-ymin))/view.scaleBase,.55,9);view.cam.pitch=0;view.cam.yaw=0}setViewButtons();invalidate()}
// Start editors without rendering until their draft exists.
function start(type,item=null){screen=type;inspectPoint=null;draftStats=null;draft=item?structuredClone(item):type!=='route'?{name:'',note:'',url:'',point:null}:{name:'',mode:'walk',pace:3,points:[]};action=type==='note'?null:type==='route'?'route':draft.point?null:'place';renderPanel();invalidate(false);if(action&&isMobile())mobilePanel(false)}
panel.addEventListener('toggle',e=>{const section=e.target.dataset?.section;if(section&&e.target.isConnected){if(e.target.open)openSections.add(section);else openSections.delete(section)}},true);
panel.addEventListener('input',e=>{if(!draft)return;syncDraft();if(e.target.id==='pace')updateStats()});
panel.addEventListener('change',e=>{if(e.target.id==='mode'){draft.mode=e.target.value;draft.pace=MODES[draft.mode].pace;$('pace').value=draft.pace;updateStats()}});
panel.addEventListener('submit',async e=>{e.preventDefault();syncDraft();if(!draft||!draft.name.trim()){notify('Enter a name to save.');return}const isRoute=screen==='route';if((isRoute&&draft.points.length<2)||(screen==='marker'&&!draft.point))return;if(!isRoute&&draft.url&&!validUrl(draft.url)){notify('Use an http or https reference link.');return}
 const item={...draft,id:draft.id||crypto.randomUUID(),name:draft.name.trim()};if(isRoute)item.pace=Number(item.pace);const type=isRoute?'routes':screen==='note'?'notes':'markers';if(e.target.dataset.saving)return;e.target.dataset.saving='1';const saved=await saveItem(type,item);delete e.target.dataset.saving;if(saved){detail(type,item.id);notify(isRoute?'Route saved to field journal.':'Entry saved to field journal.')}});
panel.addEventListener('click',async e=>{const btn=e.target.closest('button');if(!btn||!world)return;const act=btn.dataset.act;
 if (btn.dataset.base) {view.base=btn.dataset.base; refreshLayers();return}
 if (btn.dataset.layer) {const k=btn.dataset.layer;view.layers[k]=!view.layers[k];refreshLayers();return}
 if (act==='mapKey') {openReference('key');return}
 if(btn.dataset.open){detail(btn.dataset.open,btn.dataset.id,true);return}const it=getSelected();
 switch(act){case 'hide':mobilePanel(false);break;case 'back':case 'cancel':if(screen==='detail'||draft?.id)setScreen('journal');else setScreen('atlas');break;case 'newNote':start('note');break;case 'newRoute':start('route');break;case 'newMarker':start('marker');break;case 'setPosition':action=draft.point?'move':'place';updatePrompt();mobilePanel(false);break;case 'traceMap':action='route';updatePrompt();mobilePanel(false);break;
 case 'undo':syncDraft();draft.points.pop();renderPanel();invalidate(false);break;case 'edit':start({routes:'route',markers:'marker',notes:'note'}[selected.type],it);break;case 'moveSaved':start('marker',it);action='move';updatePrompt();mobilePanel(false);break;case 'locate':centerItem();mobilePanel(false);break;case 'remove':$('confirmBox').hidden=false;break;case 'deleteNo':$('confirmBox').hidden=true;break;case 'deleteYes':if(await saveItem(selected.type,it,true)){setScreen('journal');notify('Deleted from field journal.')}break}
});
function workspaceTab(next){if(!world)return;if(next==='atlas'&&['marker','route'].includes(screen)&&isMobile()){mobilePanel(true);return}if(screen!==next)setScreen(next);mobilePanel(true)}
$('atlasTab').onclick=()=>workspaceTab('atlas');$('journalTab').onclick=()=>workspaceTab('journal');$('toolsBtn').onclick=()=>mobilePanel(true);
function entryTitle(entry) {
  const base=entry.periodName || entry.name;
  return entry.variant ? base+' · '+entry.variant : base;
}
function entryKind(entry) {
  return String(entry.kind || 'Mapped feature').replace(/^./, c=>c.toUpperCase());
}
function locateFeature(i){
  const entry=searchIndex[i];
  if(!entry)return;
  const p=entry.point;
  view.cam.x=p[0];view.cam.y=p[1];view.cam.zoom=Math.max(view.cam.zoom,2.5);
  $('found').hidden=true;$('findPlace').value=entryTitle(entry);mobilePanel(false);inspect(p,entry);invalidate();
}
panel.addEventListener('input',e=>{
 if(e.target.id!=='findPlace'||!world)return;
 const rows=searchPlaces(searchIndex,e.target.value),box=$('found');
 box.hidden=!e.target.value.trim();
 box.innerHTML=rows.length?rows.map(({entry,i})=>'<button type="button" data-find="'+i+'">'+esc(entryTitle(entry))+'<small>'+esc(entryKind(entry))+'</small></button>').join(''):'<p class="hint">No matching places.</p>';
});
panel.addEventListener('keydown',e=>{
 if(e.target.id!=='findPlace')return;
 if(e.key==='Escape')$('found').hidden=true;
 if(e.key==='Enter'){const [hit]=searchPlaces(searchIndex,e.target.value);if(hit){e.preventDefault();locateFeature(hit.i)}}
 if(e.key==='ArrowDown')$('found').querySelector('button')?.focus();
});
panel.addEventListener('click',e=>{const btn=e.target.closest('[data-find]');if(btn)locateFeature(Number(btn.dataset.find))});
function invalidate(background=true){bgDirty||=background;if(!view||queued)return;queued=true;requestAnimationFrame(()=>{queued=false;if(bgDirty){view.draw();bgDirty=false}drawOverlay();updateMapChrome()})}
function sizeMap(){if(!view)return;const {width,height}=vp.getBoundingClientRect();if(!width||!height)return;const dpr=Math.min(devicePixelRatio||1,2);view.resize(width,height,dpr);canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);if(firstSize){view.home(true);firstSize=false}invalidate()}
function drawPath(points,color,width,dash=[]){if(points.length<2)return;const c=overlay;c.beginPath();c.lineJoin='round';c.lineCap='round';c.lineWidth=width;c.strokeStyle=color;c.setLineDash(dash);
 for(let i=0;i<points.length;i++){if(!i){c.moveTo(...view.project(...points[i]));continue}const a=points[i-1],b=points[i],n=view.cam.pitch?Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/1):1;for(let k=1;k<=n;k++){const p=k/n;c.lineTo(...view.project(a[0]+(b[0]-a[0])*p,a[1]+(b[1]-a[1])*p))}}
 c.stroke();c.setLineDash([])}
function pin(point,active){const [x,y]=view.project(...point),c=overlay;c.save();c.translate(x,y);c.fillStyle=active?'#a95630':'#365a47';c.strokeStyle='#fff6d7';c.lineWidth=1.7;c.beginPath();c.moveTo(0,0);c.bezierCurveTo(-2,-5,-8,-9,-8,-14);c.arc(0,-14,8,Math.PI,2*Math.PI);c.bezierCurveTo(8,-9,2,-5,0,0);c.fill();c.stroke();c.beginPath();c.arc(0,-14,2.3,0,Math.PI*2);c.fillStyle='#f7e5b9';c.fill();c.restore()}
function drawOverlay(){const c=overlay;c.setTransform(view.dpr,0,0,view.dpr,0,0);c.clearRect(0,0,view.w,view.h);drawSites(c);for(const r of journal.routes){if(screen==='route'&&r.id===draft.id)continue;const sel=selected?.id===r.id;c.globalAlpha=sel?1:.8;drawPath(r.points,'#faf3d5',sel?5:3.8);drawPath(r.points,sel?'#aa4e2b':'#81523b',sel?2.6:1.9,[6,3])}c.globalAlpha=1;
 if(screen==='route'){drawPath(draft.points,'#fff2c5',5);drawPath(draft.points,'#a84c28',2.8);if(hover&&draft.points.length&&action==='route')drawPath([draft.points.at(-1),hover],'#824a35',1.5,[4,4]);for(const p of draft.points){const [x,y]=view.project(...p);c.beginPath();c.arc(x,y,4,0,2*Math.PI);c.fillStyle='#ac5734';c.fill();c.strokeStyle='#fff9df';c.lineWidth=1.6;c.stroke()}}
 for(const m of journal.markers)if(!(screen==='marker'&&draft.id===m.id))pin(m.point,selected?.id===m.id);if(screen==='marker'&&draft.point)pin(draft.point,true);
 if(inspectPoint){const [x,y]=view.project(...inspectPoint);c.strokeStyle='#294f42';c.fillStyle='#fff4d8';c.lineWidth=1.5;c.beginPath();c.arc(x,y,4,0,Math.PI*2);c.fill();c.stroke()}
}
function updateMapChrome(){const c=view.cam,s=view.scale;const candidates=[.5,1,2,5,10,20,25,50,100,200];const measure=candidates.filter(d=>d*s<=98).at(-1)||.25;$('scaleText').textContent=measure+' mi';$('scaleLine').style.width=(measure*s)+'px';$('scale').title='Horizontal map scale';$('north').querySelector('svg').style.transform='rotate('+(Math.atan2(Math.sin(c.yaw),Math.cos(c.yaw)*Math.cos(c.pitch))*180/Math.PI)+'deg)';
 if(hover){const b=world.surface(...hover)||'Terrain';$('readout').querySelector('span').textContent=b+' · ≈ '+feet(world.z(...hover))+' ft'}else $('readout').querySelector('span').textContent='Click terrain to inspect';
 const card=$('pointerCard');card.hidden=!inspectPoint;if(inspectPoint){const [x,y]=view.project(...inspectPoint);if(x<0||x>view.w||y<0||y>view.h){card.hidden=true;return}card.style.left=clamp(x+12,6,view.w-220)+'px';card.style.top=clamp(y-70,65,view.h-(card.offsetHeight||88)-13)+'px'}
}
function inspect(p,entry=null){
 inspectPoint=p;inspectedEntry=entry;
 const site=world.inspect(p),name=entry?entryTitle(entry):site.name;
 const dm=Boolean(entry);
 const detail = dm ? '<button class="backbtn" id="openDM">'+ic('book')+'Read entry</button>' : '';
 $('pointerCard').innerHTML='<button class="iconbutton" id="dismissInspect" aria-label="Close terrain inspection">'+ic('x')+'</button>'+
   (dm?'<p class="cardKind">'+esc(entryKind(entry))+'</p>':'')+'<strong>'+esc(name)+'</strong>'+
   '<p class="hint">'+esc(world.surface(...p))+' · ≈ '+feet(site.z)+' ft</p><hr><div class="inspectorActions">'+detail+
   (campaign.preview?'':'<button class="backbtn" id="pinInspect">'+ic('pin')+'Mark this location</button>')+'</div>';
 $('dismissInspect').onclick=()=>{inspectPoint=null;inspectedEntry=null;invalidate(false)};
 if($('openDM'))$('openDM').onclick=()=>openEntry(entry);
 if($('pinInspect'))$('pinInspect').onclick=()=>{const point=inspectPoint;start('marker');draft.point=point;if(entry)draft.name=entryTitle(entry);action=null;renderPanel();mobilePanel(true);invalidate(false)};
 invalidate(false);
}
function drawSites(ctx){
 ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';
 for(const entry of searchIndex){
   if(!view.layers[entry.category])continue;
   const [x,y]=view.project(...entry.point);
   if(x< -80||x>view.w+80||y< -12||y>view.h+12)continue;
   ctx.font='bold 15px Georgia, serif';ctx.lineWidth=2.5;ctx.strokeStyle='#fff4da';ctx.fillStyle=entry.symbol==='ruin'?'#873e29':'#25392f';
   const key=catalog.symbolKey,slot=key?.keys.indexOf(entry.symbol)??-1;
   if(slot>=0 && view.images.symbolKey){
    const size=clamp(20*view.scale/catalog.unitsPerMile,10,55);
    ctx.drawImage(view.images.symbolKey,slot*40,0,40,40,x-size/2,y-size/2,size,size);
   }else{const glyph=glyphs[entry.symbol]||'●';ctx.strokeText(glyph,x,y);ctx.fillText(glyph,x,y)}
   if(view.layers.names){ctx.font='13px Georgia, serif';ctx.strokeText(entry.name,x,y-13);ctx.fillText(entry.name,x,y-13)}
 }
 ctx.restore();
}
function hitSourceFeature(sx,sy){
 let best=null,distance=13;
 for(const e of searchIndex){
  if(!view.layers[e.category])continue;
  const [x,y]=view.project(...e.point),d=Math.hypot(sx-x,sy-y);
  if(d<distance){best=e;distance=d}
 }
 return best;
}
function activate(sx,sy){if($('found'))$('found').hidden=true;const p=view.worldAt(sx,sy);if(!view.inside(p)){inspectPoint=null;invalidate(false);return}if(action==='route'){syncDraft();if(!draft.points.length||Math.hypot(p[0]-draft.points.at(-1)[0],p[1]-draft.points.at(-1)[1])>.05)draft.points.push(p);renderPanel();if(isMobile()){$('mapPrompt').textContent=draft.points.length+' point'+(draft.points.length===1?'':'s')+' · Review route';$('mapPrompt').classList.add('interactive')}invalidate(false);return}
 if(action==='place'||action==='move'){syncDraft();draft.point=p;action=null;renderPanel();mobilePanel(true);if(!draft.name)$('itemName').focus();invalidate(false);return}
 for(const m of [...journal.markers].reverse()){const [x,y]=view.project(...m.point);if(Math.hypot(sx-x,sy-y+10)<13){detail('markers',m.id);mobilePanel(true);return}}
 const entry=hitSourceFeature(sx,sy);inspect(entry?.anchor==='symbol'?entry.point:p,entry);
}
$('mapPrompt').onclick=()=>{if(isMobile()&&screen==='route')mobilePanel(true)};
function setViewButtons(){if(!view)return;const tilted=!!view.cam.pitch;for(const [id,active] of [['flatBtn',!tilted],['tiltBtn',tilted]]){$(id).classList.toggle('selected',active);$(id).setAttribute('aria-pressed',String(active))}$('orbitbar').hidden=!tilted;$('pitch').value=Math.round(view.cam.pitch*180/Math.PI)}
function setTilt(on){if(!view)return;view.cam.pitch=on?Math.PI*48/180:0;if(!on)view.cam.yaw=0;setViewButtons();invalidate()}
$('flatBtn').onclick=()=>setTilt(false);$('tiltBtn').onclick=()=>setTilt(true);$('pitch').oninput=e=>{view.cam.pitch=Number(e.target.value)*Math.PI/180;invalidate()};$('leftBtn').onclick=()=>{view.cam.yaw-=Math.PI/8;invalidate()};$('rightBtn').onclick=()=>{view.cam.yaw+=Math.PI/8;invalidate()};$('northBtn').onclick=()=>{if(view){view.cam.yaw=0;invalidate()}};
$('plus').onclick=()=>{view?.zoom(1.35);invalidate()};$('minus').onclick=()=>{view?.zoom(1/1.35);invalidate()};$('fit').onclick=()=>{if(view){view.home();setViewButtons();inspectPoint=null;invalidate()}};
const contacts=new Map();let primary=null,rotating=false,gestureUsed=false;
function pos(e){const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]}
canvas.addEventListener('pointerdown',e=>{if(!view)return;canvas.setPointerCapture(e.pointerId);const p=pos(e);contacts.set(e.pointerId,p);if(contacts.size===1){primary={x:p[0],y:p[1],id:e.pointerId};moved=false;gestureUsed=false;rotating=e.button===2||e.shiftKey}else{gestureUsed=true;moved=true}canvas.focus({preventScroll:true})});
canvas.addEventListener('pointermove',e=>{if(!view)return;const p=pos(e),old=contacts.get(e.pointerId);
 if(old){contacts.set(e.pointerId,p);if(contacts.size===2){const other=[...contacts.entries()].find(([id])=>id!==e.pointerId)[1];const d0=Math.hypot(old[0]-other[0],old[1]-other[1]),d1=Math.hypot(p[0]-other[0],p[1]-other[1]);if(d0>4&&d1>4){view.zoom(d1/d0,(p[0]+other[0])/2,(p[1]+other[1])/2);view.pan((p[0]-old[0])/2,(p[1]-old[1])/2)}invalidate();return}
  if(primary&&Math.hypot(p[0]-primary.x,p[1]-primary.y)>3)moved=true;
  if(moved){canvas.classList.add('moving');if(rotating&&view.cam.pitch){view.cam.yaw+=(p[0]-old[0])*.009;view.cam.pitch=clamp(view.cam.pitch+(p[1]-old[1])*.006,.14,1.205);setViewButtons()}else view.pan(p[0]-old[0],p[1]-old[1]);hover=null;invalidate()}return}
 const w=view.worldAt(...p);hover=view.inside(w)?w:null;invalidate(false)
});
canvas.addEventListener('pointerup',e=>{const p=pos(e);if(view&&contacts.has(e.pointerId)&&!moved&&!gestureUsed&&e.button===0)activate(...p);contacts.delete(e.pointerId);if(!contacts.size){primary=null;canvas.classList.remove('moving')}});canvas.addEventListener('pointercancel',e=>{contacts.delete(e.pointerId);gestureUsed=true;if(!contacts.size)primary=null;canvas.classList.remove('moving')});
canvas.addEventListener('pointerleave',()=>{hover=null;invalidate(false)});canvas.addEventListener('contextmenu',e=>e.preventDefault());canvas.addEventListener('wheel',e=>{if(!view)return;e.preventDefault();view.zoom(Math.exp(-clamp(e.deltaY*(e.deltaMode===1?14:1),-250,250)*.0035),...pos(e));invalidate()},{passive:false});
canvas.addEventListener('keydown',e=>{if(!view)return;const pan={ArrowUp:[0,48],ArrowDown:[0,-48],ArrowLeft:[48,0],ArrowRight:[-48,0]};if(pan[e.key])view.pan(...pan[e.key]);else if(e.key==='+'||e.key==='=')view.zoom(1.3);else if(e.key==='-')view.zoom(1/1.3);else if(e.key==='Enter')activate(view.w/2,view.h/2);else if(e.key==='Escape'){inspectPoint=null;if(action){action=null;updatePrompt();mobilePanel(true)}}else return;e.preventDefault();invalidate()});
async function openReference(tab){
 if(!isDM())return;
 try{
  const key=tab==='key',path=await assetURL('dm/'+(key?'key.webp':'sheet.webp'));
  $('referenceContent').innerHTML='<a target="_blank" rel="noopener" href="'+esc(path)+'"><img src="'+esc(path)+'" alt="'+(key?'Map B key':'Complete DM sheet')+'"></a>';
  if(!$('referenceDialog').open)$('referenceDialog').showModal();
 }catch(e){notify(e.message)}
}
const originalById=new Map();
async function openEntry(entry){
 const original=isDM()?originalById.get(entry.id):null;
 $('entryTitle').textContent=entry.name;$('entryKind').textContent=entry.kind;
 const box=$('entryBody');
 box.innerHTML=(entry.player_note?'<p class="noteText">'+linkedNotes(entry.player_note)+'</p>':'<p class="hint">No player-facing description yet.</p>')+
   (isDM()?'<button id="changeSite" class="btn">Edit site and visibility</button><div id="privateDetails"></div>':'');
 if(!$('entryDialog').open)$('entryDialog').showModal();
 if(!isDM())return;
 $('changeSite').onclick=async()=>{try{await editSite(entry,original,api);$('entryDialog').close()}catch(e){notify(e.message)}};
 const target=$('privateDetails');
 try{
   const row=checked(await db.from('atlas_dm_notes').select('*').eq('site_id',entry.id).maybeSingle());
   const note=row?.note??[original?.note,...(original?.fields||[]).map(f=>f.label+' — '+f.text)].filter(Boolean).join('\n\n');
   target.innerHTML='<h3>DM details</h3><p class="hint">'+(entry.revealed?'Marked for player view':'Unrevealed')+'</p><p class="noteText">'+linkedNotes(note||'No private details yet.')+'</p>';
 }catch(e){target.textContent=e.message}
}
for(const id of ['closeEntry','closeReference','closeNotes'])$(id).onclick=()=>$(id).closest('dialog').close();
$('showKey').onclick=()=>openReference('key');$('showSheet').onclick=()=>openReference('sheet');
$('aboutBtn').onclick=()=>{
 $('notesBody').innerHTML='<p>Map B depicts Cormyr circa 1353 DR. The illustrated base credits Adam Whitehead (2022). Elevations are inferred. The 3D view exaggerates relief 1.8× for readability.</p><h3>Travel</h3><p>Trace a route at each turn. The atlas calculates base travel from distance and pace, then adjusts for terrain and uphill grade.</p><h3>Field journal</h3><p>Markers, routes, notes, and reference links are saved to your campaign account. The DM can review and edit player entries.</p>';
 $('notesDialog').showModal();
};
async function getAsset(name,type='json'){
 const file=await fileBlob('common/'+name);
 return type==='json'?JSON.parse(await file.text()):file.arrayBuffer();
}
async function loadArt(file,prefix='common/'){
 const path=prefix+file;
 if(!artCache.has(path)){
   const loading=assetURL(path).then(url=>new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(new Error('Unable to open map image'));img.src=url})).catch(e=>{artCache.delete(path);throw e});
   artCache.set(path,loading);
 }
 return artCache.get(path);
}
async function refreshLayers() {
 const focused=document.activeElement;
 const selector=focused?.dataset.layer?'[data-layer="'+focused.dataset.layer+'"]':focused?.dataset.base?'[data-base="'+focused.dataset.base+'"]':null;
 const query=$('findPlace')?.value;
 const files={};
 const base=view.base==='artwork'?'artwork':view.layers.biome?'terrain':'relief';
 files[base]={artwork:catalog.artwork,terrain:'terrain.jpg',relief:'relief.jpg'}[base];
 if(view.layers.forms)files.forms='landforms.png';
 if(view.layers.contour)files.contour='contours.png';
 for(const layer of catalog.layers)if(view.layers[layer.id])files[layer.id]=layer.file;
 renderPanel();
 if(query&&$('findPlace'))$('findPlace').value=query;
 if(selector)panel.querySelector(selector)?.focus({preventScroll:true});
 let failure=false;
 await Promise.all(Object.entries(files).map(async ([key,file])=>{
   if(view.images[key])return;
   try{view.images[key]=await loadArt(file)}catch{failure=true;if(key==='terrain'||key==='relief')view.base='artwork';else view.layers[key]=false}
 }));
 if(failure){if(screen==='atlas')renderPanel();notify('A layer could not load. Select it to retry.')}
 view.compose();invalidate();
}
function indexSites(){
 const normalize=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
 searchIndex=visibleSites().map(site=>({...site,anchor:'symbol',terms:[site.name,...(isDM()?originalById.get(site.id)?.aliases||[]:[])].map(normalize)}));
}
async function updateArtwork(){
 const entries=campaign.artwork.filter(a=>isDM()||a.revealed);
 const loaded=await Promise.all(entries.map(async a=>({...a,image:await loadArt(a.path,'')})));
 view.overlays=loaded;
 for(const a of loaded)if(view.layers[a.id]===undefined)view.layers[a.id]=true;
}
let readEpoch=0;
async function refreshCampaign(){
 const epoch=++readEpoch;
 const next=await loadRecords();
 if(epoch!==readEpoch)return;
 Object.assign(campaign,{sites:next.sites,categories:next.groups,artwork:next.art});
 journal=next.journal;indexSites();
 if(!view)return;
 await updateArtwork();
 if(epoch!==readEpoch)return;
 view.compose();
 if(inspectedEntry && inspectPoint){
  const fresh=searchIndex.find(e=>e.id===inspectedEntry.id);
  if(fresh)inspect(inspectPoint,fresh);else{inspectPoint=null;inspectedEntry=null}
 }
 if(screen==='atlas'||screen==='journal'||screen==='detail')renderPanel();
 invalidate();
}
async function importJournal(raw){
 if(!Array.isArray(raw.markers)||!Array.isArray(raw.routes))throw new Error('Choose a Map B journal export.');
 const batch=[];
 for(const kind of ['markers','routes','notes']){
  for(const item of raw[kind]||[]){
   if(!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(item.id))throw new Error('Entry has an invalid ID.');
   batch.push({id:item.id,kind,data:journalData(kind,item)});
  }
 }
 let count=0;
 for(const row of batch){
   if(journal[row.kind].some(item=>item.id===row.id))continue;
   const {error}=await db.from('atlas_journal').insert(row);
   if(error&&error.code!=='23505')throw error;
   if(!error)count++;
 }
 await refreshCampaign();return count;
}
const api={refresh:refreshCampaign,importJournal};
$('campaignBtn').onclick=()=>settings(api).catch(e=>notify(e.message));
function gate(message){$('gate').hidden=false;document.querySelector('main').hidden=true;$('gateText').textContent=message}
function addGateButton(title,fn){
 const btn=document.createElement('button');btn.className='btn';btn.textContent=title;btn.onclick=fn;$('gateActions').append(btn);
}
async function boot(){
 if(!configured){gate('The campaign has not been connected yet. The DM can activate it with the Supabase project settings.');return}
 const {data,error}=await db.auth.getSession();if(error)throw error;
 if(!data.session){
   gate('Sign in with the email address your DM invited.');$('loginForm').hidden=false;
   $('loginMethod').onclick=()=>{
    const show=$('passwordLabel').hidden;$('passwordLabel').hidden=!show;$('loginPassword').required=show;
    $('loginMethod').textContent=show?'Use an email link':'Use a password';
    $('loginSubmit').textContent=show?'Sign in':'Email me a sign-in link';
   };
   $('loginForm').onsubmit=async e=>{
    e.preventDefault();const submit=e.target.querySelector('button');submit.disabled=true;
    try{
     if(!$('passwordLabel').hidden){
      checked(await db.auth.signInWithPassword({email:$('loginEmail').value.trim(),password:$('loginPassword').value}));location.reload();return;
     }
     const url=new URL(location.href);url.search='';url.hash='';
     checked(await db.auth.signInWithOtp({email:$('loginEmail').value.trim(),options:{emailRedirectTo:url.href}}));
     $('gateText').textContent='Check your email for a sign-in link. Open it to enter the campaign.';
    }catch(err){$('gateText').textContent=err.message}finally{submit.disabled=false}
   };return;
 }
 db.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'||(campaign.user&&session&&session.user.id!==campaign.user.id))location.reload()});
 const role=await currentMember();
 if(!role){gate('This account has no campaign access. Ask the DM to invite your email address.');addGateButton('Use another account',signOut);return}
 campaign.role=role;campaign.preview=role==='dm'&&sessionStorage.getItem('atlas-preview')==='1';
 let model,z,b,lf,geo;
 try{
  [catalog,geo,model,z,b,lf]=await Promise.all([getAsset('catalog.json'),getAsset('geography.json'),getAsset('model.json'),getAsset('elevation.bin','array'),getAsset('biomes.bin','array'),getAsset('landforms.bin','array')]);
 }catch(err){
  gate('Map B could not be opened. '+err.message);
  if(role==='dm')seedInput($('gateActions'),gate);addGateButton('Retry',()=>location.reload());addGateButton('Sign out',signOut);return;
 }
 if(z.byteLength!==model.cols*model.rows*2||b.byteLength!==model.cols*model.rows||lf.byteLength!==b.byteLength)throw Error('The terrain grid is incomplete.');
 if(isDM()){
   directory=JSON.parse(await (await fileBlob('dm/index.json')).text());
   for(const entry of directory.entries)originalById.set(entry.id,entry);
 }
 world=new World(geo,model,new Uint16Array(z),new Uint8Array(b),new Uint8Array(lf));
 await refreshCampaign();
 const files={artwork:catalog.artwork};
 if(catalog.symbolKey)files.symbolKey=catalog.symbolKey.file;
 if(catalog.artworkDetail)files.artworkDetail=catalog.artworkDetail.file;
 for(const layer of catalog.layers)files[layer.id]=layer.file;
 const images=Object.fromEntries(await Promise.all(Object.entries(files).map(async([key,file])=>[key,await loadArt(file)])));
 view=new MapRenderer($('terrain'),world,images,catalog);
 for(const category of Object.keys(categories))view.layers[category]=true;
 await updateArtwork();view.compose();
 $('gate').hidden=true;document.querySelector('main').hidden=false;
 $('load').hidden=true;$('campaignBtn').hidden=false;
 renderPanel();sizeMap();new ResizeObserver(sizeMap).observe(vp);
 // Refresh shared records on return to the atlas and between turns at the table.
 let checking=false;
 const sync=async()=>{
  if(document.hidden||checking)return;
  checking=true;
  try{if((await currentMember())!==campaign.role){location.reload();return}await refreshCampaign()}
  catch(err){notify('Campaign sync failed. '+err.message)}finally{checking=false}
 };
 document.addEventListener('visibilitychange',sync);setInterval(sync,45000);
}
boot().catch(e=>{gate('The campaign could not open. '+e.message);addGateButton('Retry',()=>location.reload());if(db)addGateButton('Sign out',signOut)});
