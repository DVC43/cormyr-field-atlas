import {change,isDM,markerColor} from './campaign.js';

const byId=id=>document.getElementById(id);

export function setupAbout(){
  const dialog=byId('notesDialog'),defaults=byId('aboutDefault'),text=byId('aboutText');
  const form=byId('aboutForm'),input=byId('aboutInput'),edit=byId('editAbout'),status=byId('aboutStatus');
  const originalText=Array.from(defaults.children,el=>el.textContent).join('\n\n');
  let profile,editing,saving=false;

  function render(){
    const custom=profile?.about_text;
    const installed=profile&&Object.hasOwn(profile,'about_text');
    defaults.hidden=Boolean(editing)||custom!=null;
    text.hidden=Boolean(editing)||custom==null;
    text.textContent=custom??'';
    edit.hidden=Boolean(editing)||!isDM()||!installed;
    form.hidden=!editing;
    if(isDM()&&profile&&!installed)status.textContent='Install the About update on the NAS to edit this text.';
  }
  function sync(row){
    if(!profile||!row||row.version>=profile.version)profile=row;
    if(dialog.open&&!editing)render();
  }
  byId('aboutBtn').onclick=()=>{
    editing=null;
    status.textContent='';
    render();
    dialog.showModal();
  };
  byId('closeNotes').onclick=()=>{if(!saving)dialog.close()};
  dialog.oncancel=e=>{if(saving)e.preventDefault()};
  edit.onclick=()=>{
    if(!isDM()||!profile||!Object.hasOwn(profile,'about_text'))return;
    editing=profile;
    input.value=editing.about_text??originalText;
    status.textContent='';
    render();
    input.focus();
  };
  byId('cancelAbout').onclick=()=>{
    editing=null;
    status.textContent='';
    render();
    edit.focus();
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    if(!editing||!isDM()||saving)return;
    saving=true;
    const controls=[...form.elements,byId('closeNotes')];
    controls.forEach(el=>el.disabled=true);
    status.textContent='Saving…';
    try{
      const saved=await change('atlas_map_profiles',{about_text:input.value},editing);
      sync(saved);
      editing=null;
      render();
      status.textContent='About text saved.';
      edit.focus();
    }catch(err){
      status.textContent=err.message+' Your draft is still here.';
    }finally{
      saving=false;
      controls.forEach(el=>el.disabled=false);
    }
  };
  return sync;
}

const swatches=[
  ['Forest green','#365a47'],['Teal','#167d80'],['Blue','#3765ad'],['Purple','#79549a'],
  ['Red','#b14946'],['Orange','#c36c2d'],['Gold','#bd982a'],['Charcoal','#45494a']
];
const colorDialog=byId('colorDialog'),presets=byId('colorPresets'),hex=byId('colorHex');

function selectedHex(){
  const digits=hex.value.replace(/^#/,'');
  return /^[0-9a-f]{6}$/i.test(digits)?'#'+digits.toLowerCase():null;
}
function previewColor(){
  const color=selectedHex();
  hex.style.setProperty('--swatch',color??'#ddd');
  for(const button of presets.children)button.setAttribute('aria-pressed',String(button.value===color));
}
for(const [name,color] of swatches){
  const button=document.createElement('button');
  button.type='button';
  button.title=name;
  button.setAttribute('aria-label',name);
  button.style.setProperty('--swatch',color);
  button.value=color;
  button.onclick=()=>{hex.value=color;previewColor()};
  presets.append(button);
}
hex.oninput=previewColor;
byId('cancelColor').onclick=()=>colorDialog.close();
byId('colorForm').onsubmit=e=>{
  e.preventDefault();
  const color=selectedHex();
  if(color)colorDialog.close(color);
};
// All three editors share the button, palette, hex validation, and commit/cancel flow.
export function colorField(id,title,value){
  const color=markerColor(value);
  return '<div class="atlasColorField"><span>'+title+'</span><button class="btn" type="button" id="'+id+'" value="'+color+
    '" aria-label="Change '+title.toLowerCase()+'" aria-haspopup="dialog"><span class="colorChip" style="background-color:'+color+
    '"></span><span class="colorValue">'+color+'</span></button></div>';
}
export function bindColorField(id,onChange){
  const button=byId(id);
  button.onclick=async()=>{
    const title=button.parentElement.firstElementChild.textContent;
    byId('colorTitle').textContent=title;
    const color=await chooseColor(button.value);
    if(!color||!button.isConnected)return;
    button.value=color;
    button.querySelector('.colorChip').style.backgroundColor=color;
    button.querySelector('.colorValue').textContent=color;
    onChange?.(color);
  };
}
function chooseColor(current){
  hex.value=current;
  previewColor();
  // Escape and Cancel must discard even after a previous visit saved a color.
  colorDialog.returnValue='';
  const choice=new Promise(resolve=>{
    colorDialog.addEventListener('close',()=>resolve(colorDialog.returnValue||null),{once:true});
  });
  colorDialog.showModal();
  return choice;
}
