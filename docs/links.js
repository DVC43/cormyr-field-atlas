export function referenceURL(value){
  const text=String(value??'').trim();
  if(!text||/[\s\\]/.test(text))return null;
  const shorthand=/^www\./i.test(text);
  if(!shorthand&&!/^https?:\/\//i.test(text))return null;
  try{
    const url=new URL(shorthand?'https://'+text:text);
    if(!url.hostname||url.username||url.password||(shorthand&&!/^www\.[^.]+\..+/i.test(url.hostname)))return null;
    return url.href;
  }catch{return null}
}

export function linkedNotes(value,escape){
  const text=String(value??'');
  const pattern=/\[([^\]\n]+)\]\(((?:https?:\/\/|www\.)[^\s)]+)\)|\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;
  let html='',end=0;
  for(const match of text.matchAll(pattern)){
    html+=escape(text.slice(end,match.index));
    const raw=match[2]||match[0].replace(/[.,;:!?]+$/,'').replace(/\)+$/,tail=>{
      const unmatched=(match[0].match(/\)/g)||[]).length-(match[0].match(/\(/g)||[]).length;
      return tail.slice(0,Math.max(0,tail.length-Math.max(0,unmatched)));
    });
    const url=referenceURL(raw);
    const consumed=match[2]?match[0].length:raw.length;
    html+=url?'<a href="'+escape(url)+'" target="_blank" rel="noopener noreferrer">'+escape(match[1]||raw)+'</a>':escape(text.slice(match.index,match.index+consumed));
    end=match.index+consumed;
  }
  return html+escape(text.slice(end));
}
