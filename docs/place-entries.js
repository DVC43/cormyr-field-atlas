import {stageRowRemoval,bindImageRemoval} from './removals.js';
import {db,checked,isDM,assetURL,rasterImageType} from './campaign.js';
import {escape as esc,imageField,uploadFrom} from './campaign-panel.js';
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
export function bindEntryDisclosures(root,expanded){
  root.addEventListener('click',event=>{
    const toggle=event.target.closest('[data-entry-toggle]');
    if(!toggle)return;
    const open=toggle.getAttribute('aria-expanded')!=='true';
    toggle.setAttribute('aria-expanded',String(open));
    const body=$(toggle.getAttribute('aria-controls'));body.hidden=!open;
    if(open){expanded.add(toggle.dataset.entryToggle);loadImages(body)}
    else expanded.delete(toggle.dataset.entryToggle);
  });
}
export function entryDirectory(enabled,entries,expanded,openOffers){
  const editing=isDM();
  const sections=Object.keys(groups).filter(kind=>enabled.includes(kind))
    .map(kind=>[kind,entries.filter(e=>e.kind===kind)]).filter(([,items])=>editing||items.length);
  if(!sections.length)return '';
  return '<div class="entryGroups">'+sections.map(([kind,items])=>
    '<section aria-labelledby="group-'+kind+'">'+
    '<div class="entryHeading"><h3 id="group-'+kind+'">'+groups[kind].title+'</h3>'+
    (editing?'<button type="button" class="backbtn detailLink entryAction" id="add-'+kind+'" aria-label="Add '+groups[kind].one+'">+ Add</button>':'')+'</div>'+
    entryList(kind,items,expanded,openOffers)+'</section>').join('')+'</div>';
}
function entryList(kind,entries,expanded,openOffers){
  const group=groups[kind];
  return entries.map(e=>{
    const open=expanded.has(e.id),name=titleOf(e),id=esc(e.id);
    const summary=(e.summary?'<small>'+esc(group.summary)+' · '+esc(e.summary)+'</small>':'')+(isDM()&&!e.revealed?'<small>DM Only</small>':'');
    return '<article class="entryView" aria-labelledby="name-'+id+'"><header class="entrySheetHead"><div class="entryHeading"><h4 class="entryName">'+
      '<button type="button" class="entryToggle" id="toggle-'+id+'" data-entry-toggle="'+id+'" aria-expanded="'+open+'" aria-controls="body-'+id+'"'+
      (summary?' aria-label="'+esc(name)+'" aria-describedby="summary-'+id+'"':'')+'><span id="name-'+id+'" class="detailLink">'+esc(name)+'</span></button></h4>'+
      (isDM()?'<button type="button" class="backbtn detailLink entryAction" data-edit-entry="'+id+'" aria-label="Edit '+esc(name)+'">Edit</button>':'')+'</div>'+
      (summary?'<label class="entrySummary" id="summary-'+id+'" for="toggle-'+id+'">'+summary+'</label>':'')+
      '</header><div class="entryContent" id="body-'+id+'"'+(open?'':' hidden')+'>'+
      photo(e.portrait_path,name+(kind==='npcs'?' portrait':' image'))+
      (e.details?'<p class="noteText">'+linkedNotes(e.details,esc)+'</p>':'')+offerings(group,e,openOffers)+
      (!e.portrait_path&&!e.details&&!e.offerings?.length?'<p class="hint">No additional details.</p>':'')+'</div></article>';
  }).join('');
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
  let target=row,returnFocus=row?.querySelector('[data-action="editOffer"]')||list.parentElement.querySelector('[data-action="addOffer"]');
  dialog.onclose=()=>{if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true})};
  function render(){
    const o=target?JSON.parse(target.dataset.offer):{};
    const categories=[...new Set([...group.categories,...(o.category?[o.category]:[])])];
    $('offerTitle').textContent=target?'Edit Item Or Service':'Add Item Or Service';
    form.innerHTML=field('Name','name',o.name)+'<label>Category<select data-field="category"><option value="">Select Category</option>'+
      categories.map(c=>'<option value="'+esc(c)+'" '+(c===o.category?'selected':'')+'>'+esc(categoryName(c))+'</option>').join('')+'</select></label>'+
      '<div class="fieldrow">'+field('Price','price',o.price)+field('Unit','unit',o.unit)+'</div>'+
      field('Availability','availability',o.availability)+textArea('Description','description',o.description,1500)+
      '<p class="hint">Save the entry to publish these changes.</p><div class="btnrow">'+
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
    imageField('portrait-'+e.id,kind==='npcs'?'Portrait':'Establishment Image')+
    (e.portrait_path?'<label class="inlineCheck"><input type="checkbox" data-clear-image>Remove Current Image</label>':'')+
    '<div class="entryHeading"><h4>'+esc(group.list)+'</h4>'+button('addOffer','Add Item Or Service')+'</div>'+
    '<div class="offerEditors">'+(e.offerings||[]).map(offerRow).join('')+'</div></div>';
}
export function bindEntryEditor(row){
  bindImageRemoval(row.querySelector('[data-clear-image]'),row.querySelector('[data-upload]'));
  row.addEventListener('click',event=>{
    const control=event.target.closest('[data-action]');
    if(!control)return;
    const offer=control.closest('[data-offer]');
    switch(control.dataset.action){
      case 'addOffer':case 'editOffer':editOffer(groups[row.dataset.kind],row.querySelector('.offerEditors'),offer);break;
      case 'removeOffer':stageRowRemoval(offer,JSON.parse(offer.dataset.offer).name,control);break;
    }
  });
}
export async function readEntry(row,prior){
  const get=key=>row.querySelector('[data-field="'+key+'"]').value.trim();
  const entry={id:row.dataset.id,name:get('name'),summary:get('summary'),details:get('details'),revealed:row.querySelector('[data-reveal]').checked,
    offerings:[...row.querySelectorAll('[data-offer]')].map(el=>JSON.parse(el.dataset.offer))};
  if(!entry.name&&!prior)throw new Error('Enter a name for each new '+groups[row.dataset.kind].one+'.');
  const clear=row.querySelector('[data-clear-image]')?.checked,file=row.querySelector('[data-upload]').files[0];
  entry.portrait_path=clear?null:file?await uploadFrom(row.querySelector('[data-upload]')):prior?.portrait_path??null;
  return entry;
}
export function photo(path,label){
  return path?'<button type="button" class="photoButton" aria-label="Enlarge '+esc(label)+'" data-photo="'+esc(path)+'"><img data-media="'+esc(path)+'" alt="'+esc(label)+'" class="keyPhoto"></button>':'';
}
export function loadImages(root){
  for(const img of root.querySelectorAll('[data-media]')){
    if(img.dataset.requested||img.closest('[hidden]'))continue;
    img.dataset.requested='1';
    assetURL(img.dataset.media).then(url=>{if(img.isConnected)img.src=url}).catch(()=>{if(img.isConnected)img.alt+=' (image unavailable)'});
  }
}
function offerings(group,entry,openOffers){
  const rows=entry.offerings;
  if(!rows?.length)return '';
  const categories=new Map(group.categories.map(c=>[c,[]]));
  rows.forEach((offer,i)=>{
    const category=offer.category||'';
    if(!categories.has(category))categories.set(category,[]);
    const terms=[offer.price,offer.unit,offer.availability].map(value=>String(value??'').trim()).filter(Boolean);
    let row='<strong>'+esc(offer.name)+'</strong>';
    if(terms.length){
      const fields=terms.map((value,index)=>'<span>'+(index?'·&nbsp;':'')+esc(value)+'</span>');
      row+='<span class="offerTerms">'+fields.join(' ')+'</span>';
    }
    if(offer.description?.trim()){
      const key=JSON.stringify([entry.id,i,category,offer.name]);
      row='<details data-offer-key="'+esc(key)+'"'+(openOffers.has(key)?' open':'')+'><summary>'+row+'</summary>'+
        '<p class="noteText">'+esc(offer.description)+'</p></details>';
    }
    categories.get(category).push('<li>'+row+'</li>');
  });
  return [...categories].filter(([,items])=>items.length).map(([category,items])=>
    '<div class="offeringGroup"><h5>'+esc(categoryName(category))+'</h5><ul class="offerList">'+items.join('')+'</ul></div>').join('');
}
const midpoint=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
export class PhotoViewer {
  constructor(){
    this.viewer=$('photoDialog');this.frame=$('photoFrame');this.img=$('enlargedImage');this.tab=$('photoTab');
    this.pointers=new Map();
    $('photoClose').onclick=()=>this.viewer.close();
    this.viewer.onclose=()=>{if(!this.viewer.open)this.reset()};
    $('referenceDialog').addEventListener('click',e=>{
      const btn=e.target.closest('[data-photo]');
      if(btn)this.openPhoto(btn.dataset.photo,btn.dataset.photoTitle||btn.querySelector('img').alt);
    });
    $('photoFit').onclick=()=>this.zoom(1);
    this.img.onload=()=>{
      if(!this.viewer.open||!this.img.naturalWidth)return;
      this.zoom(1);
      // Open only a raster image as a top-level document.
      if(rasterImageType(this.path)){this.tab.href=this.img.src;this.tab.hidden=false}
    };
    this.img.onerror=()=>{if(this.viewer.open&&this.img.hasAttribute('src'))this.unavailable()};
    new ResizeObserver(()=>{if(this.viewer.open)this.zoom(this.scale)}).observe(this.frame);
    this.frame.addEventListener('wheel',e=>{
      if(!e.deltaY)return;
      e.preventDefault();
      const unit=e.deltaMode===1?16:e.deltaMode===2?this.frame.clientHeight:1;
      const delta=Math.max(-240,Math.min(240,e.deltaY*unit));
      this.zoom(this.scale*Math.exp(-delta*.003),{x:e.clientX,y:e.clientY});
    },{passive:false});
    this.viewer.addEventListener('keydown',e=>{
      if(e.ctrlKey||e.metaKey||e.altKey)return;
      switch(e.key){
        case '+':case '=':this.zoom(this.scale*1.25);break;
        case '-':case '−':this.zoom(this.scale/1.25);break;
        case 'ArrowLeft':this.frame.scrollBy(-64,0);break;
        case 'ArrowRight':this.frame.scrollBy(64,0);break;
        case 'ArrowUp':this.frame.scrollBy(0,-64);break;
        case 'ArrowDown':this.frame.scrollBy(0,64);break;
        default:return;
      }
      e.preventDefault();
    });
    this.frame.onpointerdown=e=>{
      if(e.button!==0||!this.img.naturalWidth||this.pointers.size>=2)return;
      this.frame.focus({preventScroll:true});
      this.frame.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      this.frame.classList.add('dragging');
    };
    this.frame.onpointermove=e=>{
      const previous=this.pointers.get(e.pointerId);
      if(!previous)return;
      const next={x:e.clientX,y:e.clientY};
      if(this.pointers.size===2){
        const other=[...this.pointers.values()].find(point=>point!==previous);
        const before=Math.hypot(previous.x-other.x,previous.y-other.y),after=Math.hypot(next.x-other.x,next.y-other.y);
        if(before&&after)this.zoom(this.scale*after/before,midpoint(previous,other),midpoint(next,other));
      }else this.frame.scrollBy(previous.x-next.x,previous.y-next.y);
      this.pointers.set(e.pointerId,next);
    };
    this.frame.onlostpointercapture=e=>{
      this.pointers.delete(e.pointerId);
      this.frame.classList.toggle('dragging',this.pointers.size>0);
    };
  }
  zoom(scale,from,to=from){
    const img=this.img,frame=this.frame;
    if(!img.naturalWidth||!frame.clientWidth||!frame.clientHeight)return;
    const bounds=frame.getBoundingClientRect();
    const anchor=from||{x:bounds.left+frame.clientWidth/2,y:bounds.top+frame.clientHeight/2};
    const target=to||anchor,old=img.getBoundingClientRect();
    const x=(anchor.x-old.left)/old.width,y=(anchor.y-old.top)/old.height;
    this.scale=Math.max(1,Math.min(8,scale));
    const fit=Math.min(frame.clientWidth/img.naturalWidth,frame.clientHeight/img.naturalHeight);
    img.style.width=Math.max(1,Math.floor(img.naturalWidth*fit*this.scale))+'px';
    frame.classList.toggle('zoomed',this.scale>1);
    const current=img.getBoundingClientRect();
    frame.scrollBy(current.left+x*current.width-target.x,current.top+y*current.height-target.y);
  }
  reset(){
    this.path=null;this.scale=1;this.pointers.clear();
    this.frame.classList.remove('zoomed','dragging');
    this.tab.hidden=true;this.tab.removeAttribute('href');
    this.img.removeAttribute('src');this.img.style.removeProperty('width');
    $('photoStatus').hidden=true;
  }
  unavailable(){
    this.tab.hidden=true;this.tab.removeAttribute('href');
    $('photoStatus').textContent='This image could not be loaded.';$('photoStatus').hidden=false;
  }
  openPhoto(path,label,source=assetURL(path)){
    this.reset();this.path=path;
    $('photoTitle').textContent=label;this.img.alt=label;
    this.viewer.showModal();this.frame.focus({preventScroll:true});
    source.then(url=>{if(this.path===path&&this.viewer.open)this.img.src=url})
      .catch(()=>{if(this.path===path&&this.viewer.open)this.unavailable()});
  }
  sync(entries,placePhoto){
    if(this.viewer.open&&this.path!==placePhoto&&!entries.some(e=>e.portrait_path===this.path))this.close();
  }
  close(){if(this.viewer.open)this.viewer.close()}
}
