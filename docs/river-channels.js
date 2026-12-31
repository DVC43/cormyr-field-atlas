// Each channel is an ordinary saved river geometry. Only branches carry a parent
// ID and junction positions, so older rivers keep their IDs and route behavior.
import {attachCrossings,placeCrossings,pointAt,projectPoint,riverPaths} from './rivers.js';
import {toCanvasFraction} from './map-geometry.js';

export function riverGroups(rivers){
  if(!rivers)return [];
  const groups=new Map(rivers.filter(r=>!r.main_river_id).map(main=>[main.id,{main,branches:[]}]));
  for(const r of rivers){
    if(r.main_river_id)groups.get(r.main_river_id)?.branches.push(r);
  }
  return [...groups.values()];
}
export function branchName(group){
  const names=new Set(group.branches.map(b=>b.name.toLowerCase()));
  let n=1;
  while(names.has('branch '+n))n++;
  return 'Branch '+n;
}
export function editSites(river){
  const sites=river.crossings.slice();
  for(const branch of river.branches||[]){
    for(const end of ['start_at','rejoin_at']){
      if(Number.isFinite(branch[end]))sites.push({branchId:branch.id,end,position:branch[end]});
    }
  }
  return sites;
}

// Crossings and junctions use the same reach-relative attachments during an
// edit. Start Over projects their former map positions onto the replacement.
export function reshapeRiver(river,editor,world){
  const updated={...river,points:editor.points,bends:editor.bends};
  const [after]=riverPaths({rivers:[updated]},world);
  if(!after.length)return updated;
  let sites=placeCrossings(editor,editor.sites,world);
  if(!sites.length && river.points.length>=2){
    const [before]=riverPaths({rivers:[river]},world);
    sites=editSites(river).map(site=>({...site,position:projectPoint(after,pointAt(before,site.position*before.length)).station/after.length}));
  }
  updated.crossings=sites.filter(s=>!s.branchId);
  if(river.branches?.length){
    updated.branches=river.branches.map(branch=>{
      const points=branch.points.slice(),next={...branch,points};
      for(const junction of sites.filter(s=>s.branchId===branch.id)){
        next[junction.end]=junction.position;
        const index=junction.end==='start_at'?0:points.length-1;
        points[index]=toCanvasFraction(pointAt(after,junction.position*after.length),world);
      }
      next.crossings=placeCrossings(next,attachCrossings(branch,world),world);
      return next;
    });
  }
  return updated;
}
export function saveChannel(rivers,draft){
  const {branches=[],...channel}=draft;
  const records=new Map([channel,...branches].map(r=>[r.id,r]));
  const result=rivers.map(r=>records.get(r.id)??r);
  if(!rivers.some(r=>r.id===channel.id))result.push(channel);
  return result;
}
