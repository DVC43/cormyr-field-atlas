import {supabaseUrl, publishableKey} from './config.js';

export const configured = /^https:\/\//.test(supabaseUrl) && Boolean(publishableKey);
export const db = configured ? window.supabase.createClient(supabaseUrl, publishableKey) : null;
export const campaign = {user:null, role:null, preview:false, sites:[], categories:[], artwork:[], members:[]};
export const isDM = () => campaign.role === 'dm' && !campaign.preview;
export const categories = {settlements:'Settlements',sites:'Other sites',regions:'Regions'};
// Original map imports also contain categories retired from the viewer.
const storedCategories = new Set([...Object.keys(categories), 'waters', 'routes', 'borders']);
export const symbols = {site:'Village',town:'Town',independent:'Independent city',large:'City','city-state':'City-state',capital:'Capital',ruin:'Ruin',fort:'Fortress',mountain:'Mountain',lair:'Lair',inn:'Inn',mine:'Mine',religious:'Religious site',temple:'Temple',magical:'Magical site',shipwreck:'Shipwreck',underdark:'Underdark city',undersea:'Undersea city',waterfall:'Waterfall',regions:'Region',routes:'Route',waters:'Waterway',borders:'Border',sites:'Site',settlements:'Settlement'};
export const glyphs = {ruin:'⚒',fort:'♜',mountain:'▲',capital:'★',lair:'◆',town:'■',large:'▣',temple:'✦',inn:'⌂',mine:'◇',waterfall:'≈',magical:'✧',shipwreck:'⚓',religious:'✚',regions:'◇',routes:'·',waters:'≈',borders:'·'};
export function checked(result) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}
export async function rows(table) {
  const data=[];
  for(let offset=0;;offset+=500){
    const key={atlas_categories:'id',atlas_members:'email',atlas_dm_notes:'site_id'}[table]||'id';
    let query=db.from(table).select('*');
    if(table==='atlas_sites')query=query.in('category',Object.keys(categories));
    if(table==='atlas_categories')query=query.in('id',Object.keys(categories));
    const part=checked(await query.order(key).range(offset,offset+499));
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
export function assetURL(path){
  if(!cache.has(path)) cache.set(path,fileBlob(path).then(blob=>URL.createObjectURL(blob)).catch(e=>{cache.delete(path);throw e}));
  return cache.get(path);
}
export async function change(table,fields,prior,remove=false){
  let query;
  if(remove||prior){
    const key=table==='atlas_dm_notes'?'site_id':'id';
    query=(remove?db.from(table).delete():db.from(table).update(fields)).eq(key,prior[key]).eq('version',prior.version);
  } else query=db.from(table).insert(fields);
  const row=checked(await query.select().maybeSingle());
  if(!row) throw new Error('This entry changed or access was removed. Reopen it to see the latest version.');
  return row;
}
const point=p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<=10000);
export function journalData(kind,data){
  if(!data||typeof data.name!=='string'||!data.name.trim()||data.name.length>150) throw new Error('Enter a title of 1–150 characters.');
  const record={name:data.name.trim(),note:String(data.note||'').slice(0,10000),url:String(data.url||'').slice(0,3000)};
  if(record.url&&!/^https?:\/\//i.test(record.url)) throw new Error('Use an HTTP or HTTPS reference link.');
  if(kind==='markers' && point(data.point)) return {...record,point:data.point};
  if(kind==='routes' && Array.isArray(data.points)&&data.points.length>=2&&data.points.length<=4000&&data.points.every(point)&&['walk','ride','boat'].includes(data.mode)&&Number(data.pace)>=0.1&&Number(data.pace)<=100)
    return {...record,points:data.points,pace:Number(data.pace),mode:data.mode};
  if(kind==='notes') return record;
  throw new Error('The map coordinates or travel settings are invalid.');
}
export function visibleSites(){
  return campaign.sites.filter(s=>isDM() || (s.revealed && campaign.categories.some(c=>c.id===s.category && c.visible)));
}
export async function loadRecords(){
  const [sites,groups,art,journal]=await Promise.all(['atlas_sites','atlas_categories','atlas_artwork','atlas_journal'].map(rows));
  const result={markers:[],routes:[],notes:[]};
  for(const row of journal){
    if(campaign.preview)continue;
    try{result[row.kind].push({...journalData(row.kind,row.data),id:row.id,version:row.version,owner_email:row.owner_email})}
    catch{ /* Skip malformed legacy entries so the remaining journal can open. */ }
  }
  return {sites,groups,art,journal:result};
}
export async function importPlate(fileList,report){
  const files=[...fileList].map(file=>({file,path:file.webkitRelativePath.split('/').slice(1).join('/')}));
  const seed=files.find(f=>f.path==='sites.json');
  if(!seed||!files.some(f=>f.path==='common/catalog.json')||!files.some(f=>f.path==='dm/index.json'))throw new Error('Choose the extracted folder containing sites.json, common and dm.');
  const sites=JSON.parse(await seed.file.text());
  if(!Array.isArray(sites)||!sites.length||!sites.every(s=>s.id&&point(s.point)&&storedCategories.has(s.category)))throw new Error('The site index is invalid.');
  const assets=files.filter(f=>/^(common|dm)\/[a-zA-Z0-9._-]+$/.test(f.path));
  // Put the catalog last so the initial map becomes available after every dependency exists.
  assets.sort((a,b)=>Number(a.path==='common/catalog.json')-Number(b.path==='common/catalog.json'));
  for(const [i,{file,path}] of assets.entries()){
    report('Uploading '+(i+1)+' of '+assets.length+' map files…');
    checked(await db.storage.from('atlas').upload(path,file,{upsert:true,contentType:file.type||'application/octet-stream'}));
  }
  for(let i=0;i<sites.length;i+=75){
    const subset=sites.slice(i,i+75);
    checked(await db.from('atlas_sites').upsert(subset,{onConflict:'id',ignoreDuplicates:true}));
  }
}
