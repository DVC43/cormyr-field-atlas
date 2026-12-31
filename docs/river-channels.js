// Channels are stored as separate geometries. Branches share a root river ID
// and keep their junction positions on the immediate parent.
import {parentChannelId,attachCrossings,placeCrossings,pointAt,projectPoint,riverPaths} from './rivers.js';
import {toCanvasFraction} from './map-geometry.js';

function childrenByParent(rivers){
  const children=new Map();
  for(const channel of rivers){
    const parent=parentChannelId(channel);
    if(!parent)continue;
    if(!children.has(parent))children.set(parent,[]);
    children.get(parent).push(channel);
  }
  return children;
}
function descendants(children,id){
  const result=[],seen=new Set([id]);
  function visit(parent){
    for(const child of children.get(parent)||[]){
      if(seen.has(child.id))continue;
      seen.add(child.id);result.push(child);visit(child.id);
    }
  }
  visit(id);
  return result;
}
export function channelDescendants(rivers,id){
  return descendants(childrenByParent(rivers),id);
}
export function riverGroups(rivers){
  if(!rivers)return [];
  const children=childrenByParent(rivers);
  return rivers.filter(r=>!r.main_river_id).map(main=>{
    const branches=descendants(children,main.id),labels=new Map();
    for(const branch of branches){
      const prefix=labels.get(parentChannelId(branch));
      labels.set(branch.id,prefix?prefix+' › '+branch.name:branch.name);
    }
    return {main,branches,labels};
  });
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
    if(parentChannelId(branch)!==river.id)continue;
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
    const children=childrenByParent(river.branches),moved=[];
    function moveChildren(parent,path,attachments){
      for(const branch of children.get(parent.id)||[]){
        const points=branch.points.slice(),next={...branch,points};
        for(const junction of attachments.filter(s=>s.branchId===branch.id)){
          next[junction.end]=junction.position;
          const index=junction.end==='start_at'?0:points.length-1;
          points[index]=toCanvasFraction(pointAt(path,junction.position*path.length),world);
        }
        moved.push(next);
        const childSites=editSites({...branch,branches:children.get(branch.id)});
        const attached=attachCrossings({...branch,crossings:childSites},world);
        const placed=placeCrossings(next,attached,world);
        next.crossings=placed.filter(s=>!s.branchId);
        if(children.has(branch.id)){
          const [nextPath]=riverPaths({rivers:[next]},world);
          // A collapsed preview will be rejected before it can be accepted.
          if(nextPath.length)moveChildren(next,nextPath,placed);
        }
      }
    }
    moveChildren(river,after,sites);
    updated.branches=moved;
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
