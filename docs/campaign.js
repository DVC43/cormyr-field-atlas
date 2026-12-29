import {shapeFields} from './path-shape.js';
import {journey,rates,oldModes} from './travel.js';
import {referenceURL} from './links.js';
import {supabaseUrl, publishableKey} from './config.js';

export const configured = /^https:\/\//.test(supabaseUrl) && Boolean(publishableKey);
export const db = configured ? window.supabase.createClient(supabaseUrl, publishableKey) : null;
export const campaign = {user:null, role:null, preview:false, artwork:[], modes:[]};
export const isDM = () => campaign.role === 'dm' && !campaign.preview;
export function checked(result) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}
export async function rows(table) {
  const data=[];
  for(let offset=0;;offset+=500){
    let part;
    try{part=checked(await db.from(table).select('*').order('id').range(offset,offset+499))}
    catch(err){throw new Error('Could not load '+table+' from the campaign API. '+err.message)}
    data.push(...part);
    if(part.length<500) return data;
  }
}
export async function currentMember(){
  const {data,error}=await db.auth.getUser();
  if(error||!data.user) return null;
  const member=checked(await db.from('atlas_members').select('role').eq('email',data.user.email.toLowerCase()).maybeSingle());
  campaign.user=data.user;
  return member?.role||null;
}
export async function fileBlob(path){
  if(!path.startsWith('uploads/')){
    const chunks=checked(await db.from('atlas_plate').select('part,content').eq('path',path).order('part'));
    if(chunks.length && chunks.at(-1).content===''){
      const types={json:'application/json',svg:'image/svg+xml',jpg:'image/jpeg',png:'image/png',webp:'image/webp'};
      const parts=chunks.map((row,i)=>{
        if(row.part!==i)throw new Error('A map file is incomplete.');
        return Uint8Array.from(atob(row.content),c=>c.charCodeAt(0));
      });
      return new Blob(parts,{type:types[path.split('.').pop()]||'application/octet-stream'});
    }
  }
  return checked(await db.storage.from('atlas').download(path));
}
const cache=new Map();
export function rasterImageType(path){
  const extension=path.split(/[?#]/,1)[0].toLowerCase().match(/\.(png|jpe?g|webp)$/)?.[1];
  return extension?'image/'+(extension==='jpg'?'jpeg':extension):null;
}
export function assetURL(path){
  if(!cache.has(path)) cache.set(path,fileBlob(path).then(blob=>{
    const type=rasterImageType(path);
    return URL.createObjectURL(type&&type!==blob.type?blob.slice(0,blob.size,type):blob);
  }).catch(e=>{cache.delete(path);throw e}));
  return cache.get(path);
}
export async function change(table,fields,prior,remove=false){
  let query;
  if(remove||prior){
    query=(remove?db.from(table).delete():db.from(table).update(fields)).eq('id',prior.id).eq('version',prior.version);
  } else query=db.from(table).insert(fields);
  const row=checked(await query.select().maybeSingle());
  if(!row) throw new Error('This entry changed or access was removed. Reopen it to see the latest version.');
  return row;
}
const hexColor=(value,fallback)=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)?value.toLowerCase():fallback;
export const markerColor=value=>hexColor(value,'#365a47');
export const routeColor=value=>hexColor(value,'#81523b');
const point=p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<=10000);
// Existing notes and markers may also have a 3,000-character reference URL.
export const noteLimits={notes:18002,markers:13002};
export function journalData(kind,data,reading=false){
  if(!data||typeof data.name!=='string'||!data.name.trim()||data.name.length>150) throw new Error('Enter a title of 1–150 characters.');
  const record={name:data.name.trim(),note:String(data.note||'')};
  if(kind==='notes'||kind==='markers'){
    const oldLink=String(data.url||'').trim();
    if(reading&&oldLink&&!record.note.split('\n').some(line=>line.trim()===oldLink)){
      record.note+=(record.note?'\n\n':'')+oldLink;
    }
    if(!reading&&record.note.length>noteLimits[kind])throw new Error('The note is too long to save.');
    if(kind==='notes'&&data.created_at)record.created_at=data.created_at;
  }else if(data.url){
    record.url=referenceURL(data.url)||String(data.url);
  }
  if(kind==='markers' && point(data.point)) return {...record,point:data.point,color:markerColor(data.color)};
  if(kind==='routes'&&Array.isArray(data.points)&&data.points.length>=2&&data.points.length<=4000&&data.points.every(point)){
    const bends={};
    for(const [key,value] of Object.entries(data.bends||{})){
      if(!/^(0|[1-9]\d*)$/.test(key)||Number(key)>=data.points.length-1||!point(value)){
        if(reading)continue;
        throw new Error('The route contains an invalid bend.');
      }
      bends[key]=value;
    }
    const shape={...shapeFields(data.points,bends),color:routeColor(data.color)};
    if(data.journey){
      const saved=journey(data.journey.profile,data.journey.pace,data.journey.extra);
      return {...record,...shape,journey:saved,mode:saved.profile.id,pace:rates(saved).hour};
    }
    if(Object.hasOwn(oldModes,data.mode)&&Number(data.pace)>=0.1&&Number(data.pace)<=100)
      return {...record,...shape,pace:Number(data.pace),mode:data.mode};
  }
  if(kind==='notes') return record;
  throw new Error('The map coordinates or travel settings are invalid.');
}
export async function loadRecords(){
  const [art,journal,types,places,modes,profiles]=await Promise.all(['atlas_artwork','atlas_journal','atlas_key_types','atlas_places','atlas_travel_modes','atlas_map_profiles'].map(rows));
  const result={markers:[],routes:[],notes:[]};
  for(const row of journal){
    if(campaign.preview&&!row.player_entry)continue;
    try{
      const data=journalData(row.kind,row.data,true);
      if(row.kind==='notes'&&row.created_at)data.created_at=row.created_at;
      if(data.journey){
        const current=modes.find(mode=>mode.id===data.mode);
        if(current){
          data.journey=journey(current,data.journey.pace,data.journey.extra);
          data.pace=rates(data.journey).hour;
        }
      }
      result[row.kind].push({...data,id:row.id,version:row.version,owner_id:row.owner_id,owner_email:row.owner_email});
    }
    catch{ /* Skip malformed legacy entries so the remaining journal can open. */ }
  }
  art.sort((a,b)=>(a.layer_order??0)-(b.layer_order??0)||a.id.localeCompare(b.id));
  modes.sort((a,b)=>(Number(b.id==='walk')-Number(a.id==='walk')||a.name.localeCompare(b.name)||a.id.localeCompare(b.id)));
  return {art,journal:result,types,places,modes,mapSettings:profiles[0]};
}
export async function importPlate(fileList,report){
  const files=[...fileList].map(file=>({file,path:file.webkitRelativePath.split('/').slice(1).join('/')}));
  if(!files.some(f=>f.path==='common/catalog.json'))throw new Error('Choose the extracted folder containing common/catalog.json.');
  const names=new Set(['catalog.json','model.json','artwork.webp','terrain-detail.svg'].map(name=>'common/'+name));
  const assets=files.filter(({path})=>names.has(path));
  // Put the catalog last so the initial map becomes available after every dependency exists.
  assets.sort((a,b)=>Number(a.path==='common/catalog.json')-Number(b.path==='common/catalog.json'));
  for(const [i,{file,path}] of assets.entries()){
    report('Uploading '+(i+1)+' of '+assets.length+' map files…');
    checked(await db.storage.from('atlas').upload(path,file,{upsert:true,contentType:file.type||'application/octet-stream'}));
  }
}
