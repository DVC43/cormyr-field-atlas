import {accountLabel, playerAccount} from './usernames.js';
import {db,campaign,categories,symbols,checked,change,fileBlob,importPlate,isDM,rows} from './campaign.js';
const $=id=>document.getElementById(id);
export const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(id,text)=>'<button class="btn" type="button" id="'+id+'">'+escape(text)+'</button>';
const option=(value,label,selected)=>'<option value="'+escape(value)+'" '+(value===selected?'selected':'')+'>'+escape(label)+'</option>';
const options=(values,selected)=>Object.entries(values).map(([k,v])=>option(k,v,selected)).join('');
const check=(id,label,on)=>'<label class="inlineCheck"><input id="'+id+'" type="checkbox" '+(on?'checked':'')+'>'+escape(label)+'</label>';
const field=(id,label,value,max=150)=>'<label>'+escape(label)+'<input required id="'+id+'" maxlength="'+max+'" value="'+escape(value)+'"></label>';
export function status(text){$('campaignStatus').textContent=text}
function show(title,html){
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
  const url=new URL(location.href);url.search='';url.hash='';
  show(isDM()?'Campaign settings':'Your campaign','<p>'+escape(accountLabel(campaign.user.email))+' · '+(isDM()?'Dungeon Master':campaign.preview?'Player preview':'Player')+'</p><div class="btnrow">'+btn('copyLink','Copy player link')+(campaign.role==='dm'?btn('previewMode',campaign.preview?'Return to DM view':'Preview as player'):'')+btn('signOut','Sign out')+'</div>'+
    (isDM()?'<fieldset><legend>Available in player view</legend><p class="hint">A site appears after you reveal its entry and enable its category.</p>'+campaign.categories.map(c=>check('group-'+c.id,categories[c.id],c.visible)).join('')+'</fieldset><div class="btnrow">'+btn('artSettings','Artwork layers')+btn('partySettings','Manage players')+btn('bulkReveal','Reveal sites by category')+'</div>':'')+
    (!campaign.preview?'<fieldset><legend>Journal transfer</legend><p class="hint">Import a JSON export from the earlier Map B atlas. Matching entry IDs are skipped.</p><input type="file" id="legacyFile" accept=".json,application/json"></fieldset>':''));
  run('copyLink',async()=>{try{await navigator.clipboard.writeText(url.href);status('Player link copied.')}catch{status(url.href)}});
  run('signOut',signOut);
  if(campaign.role==='dm')run('previewMode',async()=>{sessionStorage.setItem('atlas-preview',campaign.preview?'':'1');location.reload()});
  if(!campaign.preview)run('legacyFile',async e=>{const file=e.target.files[0];if(!file)return;const count=await api.importJournal(JSON.parse(await file.text()));status(count+' entries imported.');},'change');
  if(!isDM())return;
  for(const c of campaign.categories)run('group-'+c.id,async e=>{
    try{checked(await db.from('atlas_categories').update({visible:e.target.checked}).eq('id',c.id).select().single());await api.refresh();status('Player view updated.')}
    catch(err){e.target.checked=!e.target.checked;throw err}
  },'change');
  run('artSettings',()=>artList(api));run('partySettings',()=>party(api));run('bulkReveal',()=>revealGroup(api));
}
function revealGroup(api){
  show('Reveal campaign entries','<form id="bulkForm"><label>Category<select id="cat">'+options(categories,'settlements')+'</select></label><p class="hint">Makes every existing entry in this category discoverable to players. DM directory text stays private.</p><button class="btn primary">Reveal entries</button></form>');
  run('bulkForm',async()=>{const id=$('cat').value;checked(await db.from('atlas_sites').update({revealed:true}).eq('category',id).eq('revealed',false));await api.refresh();status('Entries revealed.');},'submit')
}
async function party(api){
  const members=await rows('atlas_members');
  show('Campaign players','<form id="invite"><label>Player username<input required type="text" id="inviteName" autocapitalize="none" spellcheck="false" maxlength="32"></label><button class="btn primary">Grant player access</button></form><p class="hint">Grant a username, then issue its one-time code from the QNAP. Share the code privately with that player.</p>'+
    members.map((m,i)=>'<p>'+escape(accountLabel(m.email))+' · '+escape(m.role)+' '+(m.role==='player'?btn('revoke-'+i,'Remove access'):'')+'</p>').join(''));
  run('invite',async()=>{checked(await db.from('atlas_members').insert({email:playerAccount($('inviteName').value),role:'player'}));await party(api);status('Player access added.')},'submit');
  members.forEach((m,i)=>{if(m.role==='player')run('revoke-'+i,async()=>{if(!confirm('Remove campaign access for '+accountLabel(m.email)+'?'))return;checked(await db.from('atlas_members').delete().eq('email',m.email));await party(api)})});
}
export async function editSite(site,original,api){
  const privateNote=checked(await db.from('atlas_dm_notes').select('*').eq('site_id',site.id).maybeSingle());
  const sourceText=[original?.note,...(original?.fields||[]).map(f=>f.label+' — '+f.text)].filter(Boolean).join('\n\n');
  show('Edit map entry','<form id="featureForm">'+field('siteName','Map name',site.name)+field('kind','Site type',site.kind)+'<div class="fieldrow"><label>Symbol<select id="symbol">'+options(symbols,site.symbol)+'</select></label><label>Category<select id="category">'+options(categories,site.category)+'</select></label></div><label>Player-facing details<textarea id="siteNote" maxlength="15000">'+escape(site.player_note)+'</textarea></label>'+check('revealed','Reveal this entry to players',site.revealed)+'<button class="btn primary">Save map entry</button></form><hr><form id="dmForm"><label>DM-only details<textarea id="dmNote" maxlength="30000">'+escape(privateNote?.note??sourceText)+'</textarea></label><button class="btn">Save DM details</button></form>');
  run('featureForm',async()=>{site=await change('atlas_sites',{name:$('siteName').value.trim(),kind:$('kind').value.trim(),symbol:$('symbol').value,category:$('category').value,player_note:$('siteNote').value,revealed:$('revealed').checked},site);await api.refresh();status('Map entry saved.')},'submit');
  let prior=privateNote;
  run('dmForm',async()=>{prior=await change('atlas_dm_notes',prior?{note:$('dmNote').value}:{site_id:site.id,note:$('dmNote').value},prior);status('Private details saved.')},'submit');
}
function artList(api){
  show('Artwork layers','<p class="hint">Upload a PNG, JPEG, or WebP. Full-map artwork starts aligned to the edges of Map B. Adjust its size and position for a cropped overlay.</p>'+btn('addArt','Add artwork')+'<div class="artlist">'+campaign.artwork.map((a,i)=>btn('art-'+i,a.name+(a.revealed?' · Players':' · DM only'))).join('')+'</div>');
  run('addArt',()=>artEdit(null,api));campaign.artwork.forEach((a,i)=>run('art-'+i,()=>artEdit(a,api)));
}
function artEdit(art,api){
  const coords=[['x','Left offset (%)',0,-100,100],['y','Top offset (%)',0,-100,100],['width','Width (%)',100,.1,300],['height','Height (%)',100,.1,300],['opacity','Opacity (%)',100,0,100]];
  show(art?'Edit artwork':'Add artwork','<form id="artForm">'+field('artName','Layer name',art?.name||'')+(art?'':'<label>Image file<input required type="file" id="imageFile" accept="image/png,image/jpeg,image/webp"></label>')+'<div class="fieldrow">'+coords.map(([k,label,v,min,max])=>'<label>'+label+'<input type="number" id="art-'+k+'" required step="any" min="'+min+'" max="'+max+'" value="'+(art?(k==='opacity'?100*art[k]:art[k]):v)+'"></label>').join('')+'</div>'+check('artRevealed','Available in player view',art?.revealed)+'<button class="btn primary">Save artwork</button></form>');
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
