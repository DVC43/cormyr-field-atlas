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
    (isDM()?'<div class="btnrow">'+btn('artSettings','Artwork layers')+btn('partySettings','Manage players')+'</div>':'')+
    (!campaign.preview?'<fieldset><legend>Journal transfer</legend><p class="hint">Import a JSON export from the earlier Map B atlas. Matching entry IDs are skipped.</p><input type="file" id="legacyFile" accept=".json,application/json"></fieldset>':''));
  run('signOut',signOut);
  if(campaign.role==='dm')run('previewMode',async()=>{sessionStorage.setItem('atlas-preview',campaign.preview?'':'1');location.reload()});
  if(!campaign.preview)run('legacyFile',async e=>{const file=e.target.files[0];if(!file)return;const count=await api.importJournal(JSON.parse(await file.text()));status(count+' entries imported.');},'change');
  if(!isDM())return;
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
    return '<li><div>'+btn('art-'+i,art.name)+'<small>'+label+'</small></div><div class="btnrow">'+
      (i>0?btn('lower-'+i,'Move down'):'')+(i+1<layers.length?btn('raise-'+i,'Move up'):'')+'</div></li>';
  }).reverse().join('');
  show('Artwork layers','<p class="hint">The top layer is drawn above the others. Open a layer to change its position, size, or visibility.</p>'+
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
  const form='<form id="artForm">'+field('artName','Layer name',art?.name||'')+(art?'':'<label>Image file<input required type="file" id="imageFile" accept="image/png,image/jpeg,image/webp"></label>')+'<div class="fieldrow">'+coords.map(([k,label,v,min,max])=>'<label>'+label+'<input type="number" id="art-'+k+'" required step="any" min="'+min+'" max="'+max+'" value="'+(art?(k==='opacity'?100*art[k]:art[k]):v)+'"></label>').join('')+'</div>'+check('artRevealed','Available in player view',art?.revealed)+'<button class="btn primary">Save artwork</button></form>';
  show(art?'Edit artwork':'Add artwork',(art?.deleting?'':form)+(art?btn('deleteArt',art.deleting?'Finish removing artwork':'Delete artwork'):''),back);
  if(art)run('deleteArt',async()=>{
    if(!art.deleting&&!confirm('Delete '+art.name+' and its image?'))return;
    if(!art.deleting)art=await change('atlas_artwork',{deleting:true,revealed:false},art);
    checked(await db.storage.from('atlas').remove([art.path]));
    await change('atlas_artwork',{},art,true);await api.refresh();artList(api);status('Artwork removed.');
  });
  if(art?.deleting)return;
  let uploaded=null;
  run('artForm',async()=>{
    const fields={name:$('artName').value.trim(),revealed:$('artRevealed').checked};
    for(const [k] of coords)fields[k]=Number($('art-'+k).value)/(k==='opacity'?100:1);
    if(!art){
      const file=$('imageFile').files[0],ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[file?.type];
      if(!ext||file.size>25*1024*1024)throw new Error('Choose a PNG, JPEG, or WebP up to 25 MB.');
      const bitmap=await createImageBitmap(file);bitmap.close();
      if(!uploaded||uploaded.file!==file){const id=crypto.randomUUID(),path='uploads/'+id+'.'+ext;
        checked(await db.storage.from('atlas').upload(path,file,{contentType:file.type}));uploaded={id,path,file}}
      Object.assign(fields,{id:uploaded.id,path:uploaded.path});
    }
    await change('atlas_artwork',fields,art);await api.refresh();artList(api);status('Artwork saved.');
  },'submit');
}
