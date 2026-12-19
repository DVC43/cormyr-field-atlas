import {landCosts,terrainNames} from './travel.js';
import {uploadImage,imageTypes} from './media.js';
import {playerRequest} from './players.js';
import {accountLabel, playerAccount} from './usernames.js';
import {db,campaign,checked,change,importPlate,isDM} from './campaign.js';
const $=id=>document.getElementById(id);
export const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(id,text)=>'<button class="btn" type="button" id="'+id+'">'+escape(text)+'</button>';
const check=(id,label,on)=>'<label class="inlineCheck"><input id="'+id+'" type="checkbox" '+(on?'checked':'')+'>'+escape(label)+'</label>';
const field=(id,label,value,max=150)=>'<label>'+escape(label)+'<input required id="'+id+'" maxlength="'+max+'" value="'+escape(value)+'"></label>';
export function status(text){$('campaignStatus').textContent=text}
function show(title,html,back){
  const nav=$('campaignBack');nav.hidden=!back;nav.onclick=back?()=>Promise.resolve(back()).catch(e=>status(e.message)):null;
  $('campaignTitle').textContent=title;$('campaignBody').innerHTML=html;status('');
  if(!$('campaignDialog').open)$('campaignDialog').showModal();
}
function run(id,fn,event='click'){
  $(id).addEventListener(event,async e=>{
    e.preventDefault();const el=e.currentTarget,buttons=el.matches('form')?[...el.querySelectorAll('button')]:[el];
    buttons.forEach(b=>b.disabled=true);status('');
    try{await fn(e)}catch(err){status(err.message)}
    finally{buttons.forEach(b=>b.disabled=false)}
  });
}
$('closeCampaign').onclick=()=>$('campaignDialog').close();
export async function signOut(){
  const {error}=await db.auth.signOut({scope:'local'});if(error)throw error;location.reload();
}
export function seedInput(target,report){
  const label=document.createElement('label');label.className='btn';label.textContent='Import private Map B folder';
  const input=document.createElement('input');input.type='file';input.webkitdirectory=true;input.multiple=true;input.hidden=true;label.append(input);target.append(label);
  input.onchange=async()=>{input.disabled=true;try{await importPlate(input.files,report);location.reload()}catch(e){report(e.message);input.disabled=false;input.value=''}};
}
export async function settings(api){
  show(isDM()?'Campaign settings':'Your campaign','<p>'+escape(accountLabel(campaign.user.email))+' · '+(isDM()?'Dungeon Master':campaign.preview?'Player preview':'Player')+'</p><div class="btnrow">'+(campaign.role==='dm'?btn('previewMode',campaign.preview?'Return to DM view':'Preview as player'):'')+btn('signOut','Sign out')+'</div>'+
    (isDM()?'<div class="btnrow">'+btn('artSettings','Artwork layers')+btn('partySettings','Manage players')+btn('travelSettings','Travel settings')+'</div>':'')+
    (!campaign.preview?'<fieldset><legend>Journal transfer</legend><p class="hint">Import a JSON export from the earlier Map B atlas. Matching entry IDs are skipped.</p><input type="file" id="legacyFile" accept=".json,application/json"></fieldset>':''));
  run('signOut',signOut);
  if(campaign.role==='dm')run('previewMode',async()=>{sessionStorage.setItem('atlas-preview',campaign.preview?'':'1');location.reload()});
  if(!campaign.preview)run('legacyFile',async e=>{const file=e.target.files[0];if(!file)return;const count=await api.importJournal(JSON.parse(await file.text()));status(count+' entries imported.');},'change');
  if(!isDM())return;
  run('travelSettings',()=>travelList(api));
  run('artSettings',()=>artList(api));run('partySettings',()=>party(api));
}
async function party(api){
  const members=await playerRequest('manage',{},true);
  show('Manage players','<form id="addPlayer"><label>Player username<input id="newName" required minlength="3" maxlength="32" autocapitalize="none" spellcheck="false"></label><button class="btn primary">Add player</button></form>'+
    '<p class="hint">New players choose their name at sign-in. They can set a password or leave it blank.</p><div class="playerList">'+
    members.map((m,i)=>btn('player-'+i,accountLabel(m.email)+(m.protected?' · Password set':m.id?' · Name only':' · Setup needed'))).join('')+'</div>',()=>settings(api));
  run('addPlayer',async()=>{
    const name=accountLabel(playerAccount($('newName').value));
    await playerRequest('add',{name},true);await party(api);status('Player added.');
  },'submit');
  members.forEach((m,i)=>run('player-'+i,()=>managePlayer(m,api)));
}
function managePlayer(member,api){
  const who=accountLabel(member.email),target={email:member.email,id:member.id};
  show(who,'<form id="passwordForm"><label>New player password<input id="newPassword" type="password" required minlength="8" maxlength="72" autocomplete="new-password"></label><button class="btn primary">Set password</button></form><div class="btnrow">'+
    (member.protected||!member.id?btn('clearPassword',member.id?'Remove password':'Enable name-only access'):'')+btn('removePlayer','Remove player')+'</div>',()=>party(api));
  async function update(value){
    await playerRequest('password',{...target,password:value},true);await party(api);
    status(value?'Password updated.':'Player can now enter by name.');
  }
  run('passwordForm',()=>update($('newPassword').value),'submit');
  if($('clearPassword'))run('clearPassword',()=>{if(confirm('Allow anyone who selects '+who+' to enter as this player?'))return update('')});
  run('removePlayer',async()=>{
    if(!confirm('Remove '+who+'? Their journal entries will remain in the shared journal.'))return;
    await playerRequest('remove',target,true);await api.refresh();await party(api);status('Player removed.');
  });
}
function artList(api){
  const layers=campaign.artwork;
  const list=layers.map((art,i)=>{
    const label=art.deleting?'Removal pending':art.revealed?'Players and DM':'DM only';
    return '<li><div>'+btn('art-'+i,art.name)+'<small>'+(i===0?'Base · ':'')+label+'</small></div><div class="btnrow">'+
      (i>0?btn('lower-'+i,'Move down'):'')+(i+1<layers.length?btn('raise-'+i,'Move up'):'')+'</div></li>';
  }).reverse().join('');
  show('Artwork layers','<p class="hint">The lowest visible layer is the base. Transparent areas show the artwork underneath.</p>'+
    btn('addArt','Add artwork')+'<ul class="artStack">'+list+'</ul>',()=>settings(api));
  run('addArt',()=>artEdit(null,api));
  async function move(index,delta){
    const expected=layers.map(a=>a.id),ordered=expected.slice();
    [ordered[index],ordered[index+delta]]=[ordered[index+delta],ordered[index]];
    try{checked(await db.rpc('atlas_order_artwork',{expected,ordered}))}
    finally{await api.refresh();artList(api)}
  }
  layers.forEach((art,i)=>{
    run('art-'+i,()=>artEdit(art,api));
    if(i>0)run('lower-'+i,()=>move(i,-1));
    if(i+1<layers.length)run('raise-'+i,()=>move(i,1));
  });
}
function artEdit(art,api){
  const coords=[['x','Left offset (%)',0,-100,100],['y','Top offset (%)',0,-100,100],['width','Width (%)',100,.1,300],['height','Height (%)',100,.1,300],['opacity','Opacity (%)',100,0,100]];
  const back=()=>artList(api);
  const form='<form id="artForm">'+field('artName','Layer name',art?.name||'')+'<label>'+(art?'Replace image (optional)':'Image file')+'<input '+(art?'':'required')+' type="file" id="imageFile" accept="'+imageTypes+'"></label>' +'<div class="fieldrow">'+coords.map(([k,label,v,min,max])=>'<label>'+label+'<input type="number" id="art-'+k+'" required step="any" min="'+min+'" max="'+max+'" value="'+(art?(k==='opacity'?100*art[k]:art[k]):v)+'"></label>').join('')+'</div>'+check('artRevealed','Available in player view',art?.revealed)+'<button class="btn primary">Save artwork</button></form>';
  show(art?'Edit artwork':'Add artwork',(art?.deleting?'':form)+(art?btn('deleteArt',art.deleting?'Finish removing artwork':'Delete artwork'):''),back);
  if(art)run('deleteArt',async()=>{
    if(!art.deleting&&!confirm('Delete '+art.name+' and its image?'))return;
    if(!art.deleting)art=await change('atlas_artwork',{deleting:true,revealed:false},art);
    if(art.path.startsWith('uploads/'))checked(await db.storage.from('atlas').remove([art.path]));
    await change('atlas_artwork',{},art,true);await api.refresh();artList(api);status('Artwork removed.');
  });
  if(art?.deleting)return;
  run('artForm',async()=>{
    const fields={name:$('artName').value.trim(),revealed:$('artRevealed').checked};
    for(const [k] of coords)fields[k]=Number($('art-'+k).value)/(k==='opacity'?100:1);
    const file=$('imageFile').files[0];
    if(file)fields.path=await uploadImage(file);
    if(!art)fields.id=crypto.randomUUID();
    await change('atlas_artwork',fields,art);
    if(file&&art?.path.startsWith('uploads/'))await db.storage.from('atlas').remove([art.path]);
    await api.refresh();artList(api);status('Artwork saved.');
  },'submit');
}

function travelList(api){
  const modes=campaign.modes;
  show('Travel settings','<div class="playerList">'+modes.map((m,i)=>btn('travel-'+i,m.name+' · '+m.mph+' mph')).join('')+
    '</div>'+btn('addMode','Add travel mode'),()=>settings(api));
  run('addMode',()=>editMode(null,api));
  modes.forEach((m,i)=>run('travel-'+i,()=>editMode(m,api)));
}
function editMode(prior,api){
  const mode=prior||{name:'',mph:3,medium:'land',costs:landCosts,use_paces:true};
  const costs=terrainNames.map((name,i)=>'<label>'+escape(name)+'<input id="cost-'+i+'" type="number" min="1" max="10" step="any" required value="'+mode.costs[i]+'"></label>').join('');
  show(prior?'Edit travel mode':'Add travel mode','<form id="modeForm">'+field('modeName','Mode name',mode.name,60)+
    '<label>Normal travel rate (mph)<input id="modeRate" type="number" min="0.1" max="100" step="any" required value="'+mode.mph+'"></label>'+
    '<label>Travels on<select id="modeMedium"><option value="land">Land</option><option value="water">Water</option></select></label>'+
    check('usePaces','Use slow, normal and fast paces and forced-march saves',mode.use_paces)+
    '<fieldset><legend>Terrain cost multipliers</legend><p class="hint">1× is ordinary travel. 2× costs twice as much movement. On land, roads and trails take priority. Off-road, use the higher ground-cover or landform cost.</p><div class="fieldrow">'+costs+'</div></fieldset>'+
    '<button class="btn primary" type="submit">Save travel mode</button></form>'+(prior?btn('deleteMode','Delete travel mode'):''),()=>travelList(api));
  const medium=$('modeMedium');
  medium.value=mode.medium;
  function showCosts(){terrainNames.forEach((_,i)=>{
    $('cost-'+i).closest('label').hidden=medium.value==='water'&&i!==6&&i!==7;
  })}
  medium.onchange=showCosts;showCosts();
  run('modeForm',async()=>{
    const fields={name:$('modeName').value.trim(),mph:Number($('modeRate').value),medium:medium.value,use_paces:$('usePaces').checked,
      costs:terrainNames.map((_,i)=>Number($('cost-'+i).value))};
    if(!prior)fields.id=crypto.randomUUID();
    await change('atlas_travel_modes',fields,prior);await api.refresh();travelList(api);status('Travel mode saved.');
  },'submit');
  if(prior)run('deleteMode',async()=>{
    if(!confirm('Remove '+prior.name+' from new routes? Saved routes will keep their travel settings.'))return;
    await change('atlas_travel_modes',{},prior,true);await api.refresh();travelList(api);
  });
}
