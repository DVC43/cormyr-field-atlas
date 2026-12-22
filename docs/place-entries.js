import {stageRowRemoval,bindImageRemoval} from './removals.js';
import {db,checked,isDM,assetURL} from './campaign.js';
import {escape as esc} from './campaign-panel.js';
import {imageTypes,uploadImage} from './media.js';
import {linkedNotes} from './links.js';

export const groups={
  npcs:{title:'NPCs',one:'NPC',summary:'Role',list:'Goods & Services',categories:['Goods','Service']},
  taverns:{title:'Taverns',one:'Tavern',summary:'Keeper',list:'Menu',categories:['Food','Drink','Special']},
  inns:{title:'Inns',one:'Inn',summary:'Keeper',list:'Rooms & Services',categories:['Room','Meal','Service']},
  merchants:{title:'Merchants',one:'Merchant',summary:'Trade',list:'Goods & Services',categories:['Goods','Service']}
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
  return '<section><h3>'+groups[kind].title+'</h3>'+entries.map(e=>'<div class="entryItem"><button type="button" class="savedRow" data-entry="'+esc(e.id)+'"><span>'+
    '<span class="detailLink">'+esc(titleOf(e))+'</span>'+(e.summary?'<small>'+esc(e.summary)+'</small>':'')+'</span>'+(isDM()&&!e.revealed?'<small>DM Only</small>':'')+'</button>'+
    (isDM()?'<button type="button" class="btn" data-edit-entry="'+esc(e.id)+'" aria-label="Edit '+esc(titleOf(e))+'">Edit</button>':'')+'</div>').join('')+'</section>';
}
const categoryNames={Goods:'Goods',Service:'Services',Food:'Food',Drink:'Drinks',Special:'Specials',Room:'Rooms',Meal:'Meals'};
const categoryName=c=>Object.hasOwn(categoryNames,c)?categoryNames[c]:c||'Other offerings';
function offerRow(o){
  return '<div class="offerRow" data-offer="'+esc(JSON.stringify(o))+'"><button type="button" class="savedRow" data-action="editOffer"><span>'+
    '<span class="detailLink">'+esc(o.name)+'</span><small>'+esc([categoryName(o.category),o.price,o.unit].filter(Boolean).join(' · '))+'</small></span></button>'+
    button('removeOffer','Remove')+'</div>';
}
function editOffer(group,list,row){
  const dialog=$('offerDialog'),form=$('offerForm');
  let target=row,returnFocus=row?.querySelector('[data-action="editOffer"]')||list.nextElementSibling;
  dialog.onclose=()=>{if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true})};
  function render(){
    const o=target?JSON.parse(target.dataset.offer):{};
    const categories=[...new Set([...group.categories,...(o.category?[o.category]:[])])];
    $('offerTitle').textContent=target?'Edit Item Or Service':'Add Item Or Service';
    form.innerHTML=field('Name','name',o.name)+'<label>Category<select data-field="category"><option value="">Select Category</option>'+
      categories.map(c=>'<option value="'+esc(c)+'" '+(c===o.category?'selected':'')+'>'+esc(categoryName(c))+'</option>').join('')+'</select></label>'+
      '<div class="fieldrow">'+field('Price','price',o.price)+field('Unit','unit',o.unit)+'</div>'+
      field('Availability','availability',o.availability)+textArea('Description','description',o.description,1500)+
      '<p class="hint">Save the parent entry or location to publish these changes.</p><div class="btnrow">'+
      '<button class="btn primary" type="submit">Save</button><button class="btn" type="submit" value="another">Save &amp; Add Another</button>'+button('cancelOffer','Cancel')+'</div>';
    const name=form.querySelector('[data-field="name"]');name.required=true;name.focus();
    form.querySelector('[data-action="cancelOffer"]').onclick=()=>dialog.close();
  }
  $('offerClose').onclick=()=>dialog.close();
  form.onsubmit=event=>{
    event.preventDefault();
    const offer=Object.fromEntries([...form.querySelectorAll('[data-field]')].map(el=>[el.dataset.field,el.value.trim()]));
    const name=form.querySelector('[data-field="name"]');
    if(!offer.name){name.value='';name.reportValidity();return}
    if(!target&&list.querySelectorAll('[data-offer]').length>=250){
      name.setCustomValidity('This entry already has 250 offerings.');name.reportValidity();name.setCustomValidity('');return;
    }
    if(target){
      target.insertAdjacentHTML('afterend',offerRow(offer));
      returnFocus=target.nextElementSibling.querySelector('[data-action="editOffer"]');target.remove();
    }else list.insertAdjacentHTML('beforeend',offerRow(offer));
    if(event.submitter?.value==='another'){target=null;render()}else dialog.close();
  };
  render();dialog.showModal();form.querySelector('[data-field="name"]').focus();
}
export function entryFields(kind,e){
  const group=groups[kind];
  return '<div class="entryFields">'+field('Name','name',e.name,500)+field(group.summary,'summary',e.summary,500)+textArea('Details','details',e.details,15000)+
    '<label class="inlineCheck"><input type="checkbox" data-reveal '+(e.revealed?'checked':'')+'>Reveal This '+group.one+' To Players</label>'+
    '<label>'+(kind==='npcs'?'Portrait':'Establishment Image')+'<input type="file" data-upload accept="'+imageTypes+'"></label>'+
    (e.portrait_path?'<label class="inlineCheck"><input type="checkbox" data-clear-image>Remove Current Image</label>':'')+
    '<h4>'+esc(group.list)+'</h4><div class="offerEditors">'+(e.offerings||[]).map(offerRow).join('')+'</div>'+button('addOffer','Add Item Or Service')+'</div>';
}
function entryEditor(kind,e){
  return '<details class="entryEditor" data-id="'+esc(e.id)+'" data-kind="'+kind+'" '+(e.new?'open':'')+'><summary>'+esc(titleOf(e))+'</summary>'+
    entryFields(kind,e)+button('removeEntry','Remove '+groups[kind].one)+'</details>';
}
export function editEntries(kind,entries){
  return '<section data-edit-group="'+kind+'"><h3>'+groups[kind].title+'</h3><div class="entryEditors">'+entries.map(e=>entryEditor(kind,e)).join('')+'</div>'+
    button('addEntry','Add '+groups[kind].one)+'</section>';
}
export function bindEntryEditors(form){
  form.querySelectorAll('[data-clear-image]').forEach(box=>bindImageRemoval(box,box.closest('.entryEditor').querySelector('[data-upload]')));
  form.addEventListener('click',event=>{
    const control=event.target.closest('[data-action]');
    if(!control)return;
    const row=control.closest('.entryEditor');
    switch(control.dataset.action){
      case 'addEntry': {
        const section=control.closest('[data-edit-group]'),kind=section.dataset.editGroup,list=section.querySelector('.entryEditors');
        list.insertAdjacentHTML('beforeend',entryEditor(kind,{kind,id:crypto.randomUUID(),new:true}));
        list.lastElementChild.querySelector('input').focus();break;
      }
      case 'addOffer':case 'editOffer':editOffer(groups[row.dataset.kind],row.querySelector('.offerEditors'),control.closest('[data-offer]'));break;
      case 'removeOffer': {
        const offer=control.closest('[data-offer]');
        stageRowRemoval(offer,JSON.parse(offer.dataset.offer).name,control);break;
      }
      case 'removeEntry':stageRowRemoval(row,row.querySelector('summary').textContent,control);break;
    }
  });
  form.addEventListener('input',event=>{
    if(!event.target.matches('.entryFields > label > [data-field="name"]'))return;
    const row=event.target.closest('.entryEditor'),summary=row.querySelector('summary');
    if(summary)summary.textContent=titleOf({kind:row.dataset.kind,name:event.target.value.trim()});
  });
}
export async function readEntry(row,prior){
  const get=key=>row.querySelector('[data-field="'+key+'"]').value.trim();
  const entry={id:row.dataset.id,name:get('name'),summary:get('summary'),details:get('details'),revealed:row.querySelector('[data-reveal]').checked,
    offerings:[...row.querySelectorAll('[data-offer]')].map(el=>JSON.parse(el.dataset.offer))};
  if(!entry.name&&!prior)throw new Error('Enter a name for each new '+groups[row.dataset.kind].one+'.');
  const clear=row.querySelector('[data-clear-image]')?.checked,file=row.querySelector('[data-upload]').files[0];
  entry.portrait_path=clear?null:file?await uploadImage(file):prior?.portrait_path??null;
  return entry;
}
export async function readEntries(section,existing){
  const entries=[];
  for(const row of section.querySelectorAll('.entryEditor'))entries.push(await readEntry(row,existing.find(e=>e.id===row.dataset.id)));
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
  if(!rows?.length)return '';
  const categories=[...new Set([...group.categories,...rows.map(o=>o.category||'')])];
  return categories.flatMap(c=>{
    const offers=rows.filter(o=>(o.category||'')===c);
    if(!offers.length)return [];
    return '<section class="offeringGroup"><h3>'+esc(categoryName(c))+'</h3><ul class="offerList">'+offers.map(o=>{
      const terms=[o.price,o.unit].filter(Boolean).join(' · ');
      return '<li><strong>'+esc(o.name)+'</strong>'+(terms?' <span>'+esc(terms)+'</span>':'')+(o.availability?'<small>'+esc(o.availability)+'</small>':'')+
        (o.description?'<p class="noteText">'+esc(o.description)+'</p>':'')+'</li>';
    }).join('')+'</ul></section>';
  }).join('');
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
