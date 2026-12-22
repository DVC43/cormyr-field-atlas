import {stageRowRemoval,bindImageRemoval} from './removals.js';
import {db,checked,isDM,assetURL} from './campaign.js';
import {escape as esc} from './campaign-panel.js';
import {imageTypes,uploadImage} from './media.js';
import {linkedNotes} from './links.js';

export const groups={
  npcs:{title:'NPCs',one:'NPC',summary:'Role'},
  taverns:{title:'Taverns',one:'tavern',summary:'Keeper',list:'Menu',categories:['Food','Drink','Special']},
  inns:{title:'Inns',one:'inn',summary:'Keeper',list:'Rooms & services',categories:['Room','Meal','Service']},
  merchants:{title:'Merchants',one:'merchant',summary:'Trade',list:'Goods & services',categories:['Goods','Service']}
};
const $=id=>document.getElementById(id);
const titleOf=e=>e.name||'Unnamed '+groups[e.kind].one;
const field=(label,key,value,max=150)=>'<label>'+esc(label)+'<input data-field="'+key+'" maxlength="'+max+'" value="'+esc(value)+'"></label>';
const textArea=(label,key,value,max)=>'<label>'+esc(label)+'<textarea data-field="'+key+'" maxlength="'+max+'">'+esc(value)+'</textarea></label>';
const button=(action,label)=>'<button type="button" class="btn" data-action="'+action+'">'+esc(label)+'</button>';

export async function entriesFor(place){
  // Read the related rows through the existing location API. PostgreSQL applies reveal rules before pagination.
  const entries=[],related={referencedTable:'atlas_place_entries'};
  for(let offset=0;;offset+=250){
    const row=checked(await db.from('atlas_places').select('id,atlas_place_entries(*)').eq('id',place.id)
      .order('kind',related).order('position',related).range(offset,offset+249,related).maybeSingle());
    const page=row?.atlas_place_entries??[];
    entries.push(...page.filter(e=>isDM()||e.revealed));
    if(page.length<250)return entries;
  }
}
export function entryList(kind,entries){
  if(!entries.length)return '';
  return '<section><h3>'+groups[kind].title+'</h3>'+entries.map(e=>'<button type="button" class="savedRow" data-entry="'+esc(e.id)+'"><span>'+
    '<span class="detailLink">'+esc(titleOf(e))+'</span>'+(e.summary?'<small>'+esc(e.summary)+'</small>':'')+'</span>'+(isDM()&&!e.revealed?'<small>DM only</small>':'')+'</button>').join('')+'</section>';
}
function offeringEditor(group,o={}){
  return '<fieldset data-offer><legend>Item or service</legend>'+field('Name','name',o.name)+
    '<label>Category<select data-field="category"><option value="">Select category</option>'+group.categories.map(c=>'<option '+(c===o.category?'selected':'')+'>'+c+'</option>').join('')+'</select></label>'+
    '<div class="fieldrow">'+field('Price','price',o.price)+field('Unit','unit',o.unit)+'</div>'+
    field('Availability','availability',o.availability)+textArea('Description','description',o.description,1500)+button('removeOffer','Remove item')+'</fieldset>';
}
function entryEditor(kind,e){
  const group=groups[kind];
  return '<details class="entryEditor" data-id="'+esc(e.id)+'" data-kind="'+kind+'" '+(e.new?'open':'')+'><summary>'+esc(titleOf(e))+'</summary>'+
    '<div class="entryFields">'+field('Name','name',e.name,500)+field(group.summary,'summary',e.summary,500)+textArea('Details','details',e.details,15000)+
    '<label class="inlineCheck"><input type="checkbox" data-reveal '+(e.revealed?'checked':'')+'>Reveal this '+group.one+' to players</label>'+
    '<label>'+ (kind==='npcs'?'Portrait':'Establishment image')+'<input type="file" data-upload accept="'+imageTypes+'"></label>'+
    (e.portrait_path?'<label class="inlineCheck"><input type="checkbox" data-clear-image>Remove current image</label>':'')+
    (group.list?'<h4>'+esc(group.list)+'</h4><div class="offerEditors">'+(e.offerings||[]).map(o=>offeringEditor(group,o)).join('')+'</div>'+button('addOffer','Add item or service'):'')+
    button('removeEntry','Remove '+group.one)+'</div></details>';
}
export function editEntries(kind,entries){
  return '<section data-edit-group="'+kind+'"><h3>'+groups[kind].title+'</h3><div class="entryEditors">'+entries.map(e=>entryEditor(kind,e)).join('')+'</div>'+
    button('addEntry','Add '+groups[kind].one)+'</section>';
}
export function bindEntryEditors(form){
  form.querySelectorAll('[data-clear-image]').forEach(box=>bindImageRemoval(box,box.closest('.entryEditor').querySelector('[data-upload]')));
  form.addEventListener('click',event=>{
    const control=event.target.closest('[data-action]'),section=control?.closest('[data-edit-group]');
    if(!section)return;
    const kind=section.dataset.editGroup,row=control.closest('.entryEditor');
    switch(control.dataset.action){
      case 'addEntry': {
        const list=section.querySelector('.entryEditors');
        list.insertAdjacentHTML('beforeend',entryEditor(kind,{kind,id:crypto.randomUUID(),new:true}));
        list.lastElementChild.querySelector('input').focus();break;
      }
      case 'addOffer':row.querySelector('.offerEditors').insertAdjacentHTML('beforeend',offeringEditor(groups[kind]));break;
      case 'removeOffer': {
        const offer=control.closest('[data-offer]');
        stageRowRemoval(offer,offer.querySelector('[data-field="name"]').value.trim()||'Item or service',control);break;
      }
      case 'removeEntry':stageRowRemoval(row,row.querySelector('summary').textContent,control);break;
    }
  });
  form.addEventListener('input',event=>{
    if(!event.target.matches('.entryFields > label > [data-field="name"]'))return;
    const row=event.target.closest('.entryEditor');
    row.querySelector('summary').textContent=titleOf({kind:row.dataset.kind,name:event.target.value.trim()});
  });
}
export async function readEntries(section,existing){
  const entries=[];
  for(const row of section.querySelectorAll('.entryEditor')){
    const get=key=>row.querySelector('[data-field="'+key+'"]').value.trim();
    const prior=existing.find(e=>e.id===row.dataset.id);
    const entry={id:row.dataset.id,name:get('name'),summary:get('summary'),details:get('details'),revealed:row.querySelector('[data-reveal]').checked,offerings:[]};
    if(!entry.name&&!prior)throw new Error('Enter a name for each new '+groups[row.dataset.kind].one+'.');
    for(const box of row.querySelectorAll('[data-offer]')){
      const offer=Object.fromEntries([...box.querySelectorAll('[data-field]')].map(input=>[input.dataset.field,input.value.trim()]));
      if(!offer.name)throw new Error('Enter an item or service name for '+titleOf({...entry,kind:row.dataset.kind})+'.');
      entry.offerings.push(offer);
    }
    const file=row.querySelector('[data-clear-image]')?.checked?null:row.querySelector('[data-upload]').files[0];
    entry.portrait_path=file?await uploadImage(file):row.querySelector('[data-clear-image]')?.checked?null:prior?.portrait_path??null;
    entries.push(entry);
  }
  return entries;
}
export function photo(path,label){
  return path?'<button type="button" class="photoButton" aria-label="Enlarge '+esc(label)+'" data-photo="'+esc(path)+'"><img data-media="'+esc(path)+'" alt="'+esc(label)+'" class="keyPhoto"></button>':'';
}
export function loadImages(root){
  for(const img of root.querySelectorAll('[data-media]')){
    assetURL(img.dataset.media).then(url=>{if(img.isConnected)img.src=url}).catch(()=>{if(img.isConnected)img.alt+=' (image unavailable)'});
  }
}
function offerings(group,rows){
  if(!rows?.length||!group.list)return '';
  const categories=[...new Set(rows.map(o=>o.category||''))];
  return '<section><h3>'+esc(group.list)+'</h3>'+categories.map(c=>(c?'<h4>'+esc(c)+'</h4>':'')+'<ul class="offerList">'+rows.filter(o=>(o.category||'')===c).map(o=>{
    const terms=[o.price,o.unit].filter(Boolean).join(' · ');
    return '<li><strong>'+esc(o.name)+'</strong>'+(terms?' <span>'+esc(terms)+'</span>':'')+(o.availability?'<small>'+esc(o.availability)+'</small>':'')+
      (o.description?'<p class="noteText">'+esc(o.description)+'</p>':'')+'</li>';
  }).join('')+'</ul>').join('')+'</section>';
}
export class EntryDetails {
  constructor(){
    this.dialog=$('entryDialog');this.viewer=$('photoDialog');this.frame=$('photoFrame');this.img=$('enlargedImage');
    $('entryClose').onclick=()=>this.dialog.close();
    $('photoClose').onclick=()=>this.viewer.close();
    this.viewer.onclose=()=>{if(!this.viewer.open){this.img.removeAttribute('src');this.path=null}};
    this.dialog.onclose=()=>{if(!this.dialog.open){this.entryId=null;if(this.viewer.open)this.viewer.close()}};
    for(const root of [$('referenceContent'),$('entryBody')])root.addEventListener('click',e=>{
      const btn=e.target.closest('[data-photo]');
      if(btn)this.openPhoto(btn.dataset.photo,btn.querySelector('img').alt);
    });
    $('photoFit').onclick=()=>this.zoom(1);
    $('photoIn').onclick=()=>this.zoom(this.scale*2);
    $('photoOut').onclick=()=>this.zoom(this.scale/2);
    this.img.onload=()=>this.zoom(1);
    new ResizeObserver(()=>{if(this.viewer.open)this.zoom(this.scale)}).observe(this.frame);
    this.frame.onpointerdown=e=>{
      if(e.pointerType!=='mouse'||e.button!==0||this.scale===1)return;
      this.frame.setPointerCapture(e.pointerId);
      const x=e.clientX,y=e.clientY,left=this.frame.scrollLeft,top=this.frame.scrollTop;
      this.frame.onpointermove=p=>this.frame.scrollTo(left+x-p.clientX,top+y-p.clientY);
    };
    this.frame.onlostpointercapture=()=>{this.frame.onpointermove=null};
  }
  zoom(scale){
    this.scale=Math.max(1,Math.min(8,scale||1));
    const img=this.img,frame=this.frame;
    if(img.naturalWidth&&frame.clientWidth){
      const fit=Math.min(frame.clientWidth/img.naturalWidth,frame.clientHeight/img.naturalHeight);
      img.style.width=Math.max(1,Math.floor(img.naturalWidth*fit*this.scale))+'px';
    }
    $('photoOut').disabled=this.scale===1;$('photoIn').disabled=this.scale===8;
  }
  openPhoto(path,label,source=assetURL(path)){
    this.path=path;this.scale=1;
    $('photoTitle').textContent=label;this.img.alt=label;this.img.removeAttribute('src');this.viewer.showModal();
    source.then(url=>{if(this.path===path&&this.viewer.open)this.img.src=url}).catch(()=>{if(this.path===path)this.img.alt=label+' (image unavailable)'});
  }
  open(entry){
    this.entryId=entry.id;const group=groups[entry.kind],name=titleOf(entry);
    $('entryTitle').textContent=name;
    $('entryBody').innerHTML=(entry.summary?'<p><strong>'+esc(group.summary)+'</strong> · '+esc(entry.summary)+'</p>':'')+
      photo(entry.portrait_path,name+(entry.kind==='npcs'?' portrait':' image'))+
      (entry.details?'<p class="noteText">'+linkedNotes(entry.details,esc)+'</p>':'')+offerings(group,entry.offerings);
    loadImages($('entryBody'));
    if(!this.dialog.open)this.dialog.showModal();
  }
  sync(entries,placePhoto){
    let active;
    if(this.dialog.open){
      active=entries.find(e=>e.id===this.entryId);
      if(!active){this.close();return}
      this.open(active);
    }
    if(this.viewer.open&&this.path!==(active?active.portrait_path:placePhoto))this.viewer.close();
  }
  close(){if(this.viewer.open)this.viewer.close();if(this.dialog.open)this.dialog.close()}
}
