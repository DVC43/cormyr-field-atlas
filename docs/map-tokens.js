import {campaign,change,isDM,rows} from './campaign.js';
import {escape,run as bindAction,imageField} from './campaign-panel.js';
import {confirmRemoval} from './removals.js';
import {prepareImage,smallerWebP} from './image-optimizer.js';

const $=id=>document.getElementById(id);
const run=(id,fn,event)=>bindAction(id,fn,event,$('tokenStatus'));
const frames={
  party:{name:'Party',fill:'#663f79',rim:'#e8bb61',ink:'#f2ecfa',path:'M5 5Q16 7 20 3Q25 7 35 5V18Q35 30 20 37Q5 30 5 18Z',symbol:'star'},
  enemy:{name:'Enemy Group',fill:'#902e37',rim:'#493134',ink:'#fff1da',path:'M20 2L38 20L20 38L2 20Z',symbol:'blades'},
  npc:{name:'NPC Group',fill:'#286a67',rim:'#c19560',ink:'#fff2ca',path:'M20 3a17 17 0 1 0 .01 0Z',symbol:'pennant'},
  unknown:{name:'Unidentified Group',fill:'#65675d',rim:'#b5ae94',ink:'#fff3d4',path:'M20 3a17 17 0 1 0 .01 0Z',symbol:'pennant'}
};
const symbols={
  star:'<path d="m20 9 2.6 7.8 7.9 3.2-7.9 2.6L20 31l-2.6-8.4L9.5 20l7.9-3.2Z"/>',
  blades:'<path d="m12 10 4 2 10 12-2 2-11-12Zm16 0-4 2-10 12 2 2 11-12Z"/><path d="m12 23 5 5m6 0 5-5m-14 3-3 3m15-3 3 3" fill="none" stroke="currentColor" stroke-width="2"/>',
  pennant:'<path d="M14 10h2v20h-2zm3 1q4-3 8 0l4-1-3 6 3 2q-4 2-8-1l-4 1Z"/>',
  wolf:'<path d="m10 11 8 3h4l8-3-2 12-8 8-8-8Zm5 9 3 3v-3Zm10 0h-3v3Z" fill-rule="evenodd"/>',
  hand:'<path d="M13 23 10 19q-1-3 2-2l3 3-1-10q1-2 3 0l1 8V8q1-2 3 0v10l1-9q2-2 3 0l-1 10 2-7q2-2 3 1l-2 12q-1 5-6 6h-3Z"/>'
};
const emblemNames={default:'Group Default',star:'Compass Star',blades:'Crossed Blades',pennant:'Pennant',wolf:'Wolf',hand:'Hand',custom:'Custom Image'};
const visibilityNames={hidden:'Hidden',unidentified:'Unidentified',revealed:'Revealed'};
const button=(id,label,style='')=>'<button type="button" class="btn '+style+'" id="'+id+'">'+escape(label)+'</button>';
const options=(names,selected)=>Object.entries(names).map(([id,name])=>'<option value="'+id+'" '+(id===selected?'selected':'')+'>'+escape(name)+'</option>').join('');
function badge(token){
  const f=frames[token.kind]||frames.unknown;
  const custom=token.emblem==='custom'&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(token.image||'');
  const design=custom?'<image x="10" y="10" width="20" height="20" href="'+escape(token.image)+'"/>':
    symbols[token.emblem]||symbols[f.symbol];
  return '<svg viewBox="0 0 40 40" class="tokenBadge" aria-hidden="true"><path d="'+f.path+'" stroke="#fff2ce" stroke-width="4" fill="'+f.fill+'"/><path d="'+f.path+'" fill="none" stroke="'+f.rim+'" stroke-width="1.8"/><g fill="'+f.ink+'" color="'+f.ink+'">'+design+'</g></svg>';
}
async function emblemImage(file,format){
  const bitmap=await prepareImage(file,5);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=64;
  try{
    const scale=64/Math.max(bitmap.width,bitmap.height),w=bitmap.width*scale,h=bitmap.height*scale;
    canvas.getContext('2d').drawImage(bitmap,(64-w)/2,(64-h)/2,w,h);
  }finally{bitmap.close()}
  const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if(!png)throw new Error('Could not prepare this emblem image.');
  const thumbnail=await smallerWebP(png,await createImageBitmap(canvas),{fromCanvas:true,photo:format==='relief'});
  const smallest=file.size<=thumbnail.size?file:thumbnail;
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(new Error('Could not read this emblem image.'));
    reader.readAsDataURL(smallest);
  });
}

export async function loadTokens(){
  try{return {items:await rows(isDM()?'atlas_group_tokens':'atlas_visible_tokens')}}
  catch(e){return {items:[],error:e.message}}
}

export class MapTokens {
  constructor(api){
    this.api=api;this.items=[];this.nodes=new Map();this.layer=$('tokenLayer');
  }
  sync({items,error}){
    const changed=error!==this.error||JSON.stringify(items)!==JSON.stringify(this.items);
    this.error=error;
    this.items=items;
    if(!changed)return;
    const ids=new Set(items.map(t=>t.id));
    for(const [id,node] of this.nodes)if(!ids.has(id)){node.remove();this.nodes.delete(id)}
    for(const t of items){
      let node=this.nodes.get(t.id);
      if(!node){
        node=document.createElement('span');node.className='mapToken';
        this.nodes.set(t.id,node);this.layer.append(node);
      }
      const prior=node.token;
      if(!prior||prior.kind!==t.kind||prior.emblem!==t.emblem||prior.image!==t.image)node.innerHTML=badge(t);
      node.token=t;
    }
    if($('tokenList'))this.list(true);
    if($('tokenDetails')&&!$('removalDialog').open){
      const item=items.find(t=>t.id===$('tokenDetails').dataset.id);
      if(item)this.details(item,true);else this.list(true);
    }
  }
  list(background=false){
    this.proposal=null;
    const items=this.items.slice().sort((a,b)=>a.name.localeCompare(b.name));
    const list=items.map(t=>'<li>'+button('tokenRow'+t.id,t.name+(isDM()?' · '+visibilityNames[t.visibility]:''))+'</li>').join('');
    this.api.showPanel('Map Tokens','<div id="tokenList">'+(this.error?'<p role="status">Map tokens could not load. '+escape(isDM()?this.error:'Try reopening the atlas.')+'</p>':
      (list?'<ul class="settingsList">'+list+'</ul>':'<p>No map tokens yet.</p>')+(isDM()?button('newToken','Add Token','primary'):''))+'</div>',this.api.home,'Atlas',background);
    if($('newToken'))run('newToken',()=>this.editor());
    items.forEach(t=>{if($('tokenRow'+t.id))run('tokenRow'+t.id,()=>this.details(t))});
  }
  details(t,background=false){
    this.proposal=null;
    const canPlan=t.kind==='party'&&!campaign.preview;
    const group=t.kind==='unknown'?'Map Token':frames[t.kind].name;
    const metadata=[group,isDM()?visibilityNames[t.visibility]:'',campaign.preview?'Player Preview · Read Only':''].filter(Boolean).join(' · ');
    this.api.showSheet({id:t.id,title:t.name,icon:badge(t),metadata,
      shared:button('tokenLocate','Show On Map')+(canPlan?button('tokenPlanFrom','Plan Trip From Here'):''),
      edits:isDM()?button('tokenEdit','Edit')+button('tokenMove','Move')+button('tokenDelete','Delete','danger'):''
    },()=>{this.list();$('tokenRow'+t.id)?.focus()},background);
    run('tokenLocate',()=>this.api.locate(t));
    if(canPlan)run('tokenPlanFrom',()=>this.api.planFrom(t));
    if(!isDM())return;
    run('tokenMove',()=>this.pick(t));
    run('tokenEdit',()=>this.editor(t));
    run('tokenDelete',async()=>{
      if(!await confirmRemoval({title:'Delete “'+t.name+'”?',action:'Delete Token',detail:'This removes the group token from the map. Saved journal routes are kept.'}))return;
      await change('atlas_group_tokens',{},t,true);await this.api.refresh();
    });
  }
  editor(prior,draft){
    const t=prior||draft||{name:'',kind:'party',visibility:'revealed',emblem:'default',image:null};
    this.proposal=null;
    this.api.showPanel(prior?'Edit Token':'Add Token','<form id="tokenForm"><label>Group Name<input id="tokenName" required maxlength="100" value="'+escape(t.name)+'"></label>'+
      '<label>Group Type<select id="tokenKind">'+options({party:'Party',enemy:'Enemy Group',npc:'NPC Group'},t.kind)+'</select></label>'+
      '<label>Player Visibility<select id="tokenVisibility">'+options(visibilityNames,t.visibility)+'</select></label>'+
      '<label>Emblem<select aria-label="Emblem" id="tokenEmblem">'+options(emblemNames,t.emblem)+'</select></label>'+
      '<fieldset class="fieldGroup" id="tokenFileField">'+imageField('tokenFile','Emblem Image',{emblem:true})+'</fieldset>'+
      '<div class="tokenIdentity" id="tokenSample"></div><div class="btnrow"><button class="btn primary">'+(prior?'Save Changes':'Place On Map')+'</button></div></form>',()=>prior?this.openDetails(prior.id):this.list(),prior?prior.name:'Map Tokens');
    let image=t.image;
    const fields=()=>({name:$('tokenName').value.trim(),kind:$('tokenKind').value,visibility:$('tokenVisibility').value,emblem:$('tokenEmblem').value,image:$('tokenEmblem').value==='custom'?image:null});
    const sample=()=>{
      $('tokenSample').innerHTML=badge(fields());
      $('tokenFileField').disabled=$('tokenFileField').hidden=$('tokenEmblem').value!=='custom';
    };
    let pickedVisibility=Boolean(prior||draft);
    $('tokenVisibility').onchange=()=>{pickedVisibility=true};
    $('tokenKind').onchange=()=>{if(!pickedVisibility)$('tokenVisibility').value=$('tokenKind').value==='party'?'revealed':'hidden';sample()};
    $('tokenEmblem').onchange=sample;sample();
    const fileInput=$('tokenFile'),format=$('tokenFileFormat');
    let loading=Promise.resolve(),revision=0;
    fileInput.onchange=()=>{
      revision++;loading=Promise.resolve();fileInput.setCustomValidity('');
      image=fileInput.files.length?null:t.image;sample();
    };
    format.onchange=()=>{
      const current=++revision,file=fileInput.files[0];
      image=null;fileInput.setCustomValidity('');sample();
      loading=file&&format.value?emblemImage(file,format.value).then(result=>{
        if(fileInput.isConnected&&current===revision){image=result;sample()}
      }).catch(err=>{
        if(fileInput.isConnected&&current===revision){fileInput.setCustomValidity(err.message);fileInput.reportValidity()}
      }):Promise.resolve();
    };
    run('tokenForm',async()=>{
      const current=revision;await loading;if(!fileInput.isConnected||current!==revision)return;
      const data=fields();
      if(!data.name)throw new Error('Enter a group name.');
      if(data.emblem==='custom'&&!data.image)throw new Error('Choose an emblem image.');
      if(!prior){this.pick(data);return}
      await change('atlas_group_tokens',data,prior);await this.api.refresh();if(fileInput.isConnected)this.list();
    },'submit');
  }
  openDetails(id){
    const current=this.items.find(t=>t.id===id);
    if(current)this.details(current);else this.list();
  }
  pick(token){
    if(!isDM())return;
    const back=()=>this.cancelPick();
    this.api.showPanel(token.id?'Move '+token.name:'Place '+token.name,'<p>Select a position on the map.</p>'+button('cancelTokenPick','Cancel'),back,token.id?token.name:'Add Token');
    run('cancelTokenPick',back);this.api.choose(token);
  }
  cancelPick(){
    const t=this.picking;this.picking=null;this.proposal=null;this.drag=null;this.api.redraw();
    if(t){
      this.api.endPick();
      if(t.id)this.openDetails(t.id);else this.editor(null,t);
    }
  }
  hit(x,y,view){
    return this.items.findLast(t=>{const [sx,sy]=view.project(t.x*view.world.w,t.y*view.world.h);return Math.hypot(x-sx,y-sy)<=19});
  }
  propose(t,target){
    if(!isDM())return;
    const {x,y,name}=target;
    if(t.id&&Math.hypot(t.x-x,t.y-y)<1e-9){this.api.notify('Choose a different destination.');return}
    this.picking=null;this.drag=null;this.api.endPick();
    const proposal={token:t,x,y};this.proposal=proposal;this.api.redraw();
    const moving=Boolean(t.id);
    const back=()=>moving?this.openDetails(t.id):this.editor(null,t);
    this.api.showPanel(moving?'Move '+t.name+'?':'Place '+t.name+'?', '<p>'+escape(name?'Destination · '+name:'Selected map position')+'</p><div class="btnrow">'+
      button('tokenAccept',moving?'Move Here':'Place Token','primary')+(moving?button('tokenPlan','Plan Journey'):'')+button('tokenCancel','Cancel')+'</div>',back,moving?t.name:'Add Token');
    run('tokenCancel',back);
    run('tokenAccept',async()=>{
      if(moving)await this.saveMove(t,{x,y});
      else{await change('atlas_group_tokens',{...t,x,y},null);await this.api.refresh()}
      if(this.proposal===proposal)this.list();
      this.api.notify(moving?'Token moved.':'Token placed.');
    });
    if(moving)run('tokenPlan',()=>this.api.plan(t,target));
  }
  async saveMove(t,point){
    if(!isDM())throw new Error('Only the DM can move a token.');
    await change('atlas_group_tokens',point,t);await this.api.refresh();
  }
  draw(view){
    for(const t of this.items)this.position(this.nodes.get(t.id),t,view);
    const ghost=this.drag?.target?{token:this.drag.token,...this.drag.target}:this.proposal;
    if(ghost){
      if(!this.ghost){this.ghost=document.createElement('span');this.ghost.className='mapToken proposedToken';this.layer.append(this.ghost)}
      if(this.ghost.source!==ghost.token){this.ghost.innerHTML=badge(ghost.token);this.ghost.source=ghost.token}
      this.position(this.ghost,ghost,view);
    }else if(this.ghost){this.ghost.remove();this.ghost=null}
  }
  position(node,t,view){
    const [x,y]=view.project(t.x*view.world.w,t.y*view.world.h);
    node.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%)';
  }
}
