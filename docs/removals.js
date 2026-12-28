// Keep the editor mounted underneath so Cancel preserves its draft and files.
export {confirmChoice as confirmRemoval};

export function confirmChoice({title,detail,action,items=[],cancel='Cancel',returnFocus=document.activeElement}){
  const dialog=document.getElementById('removalDialog');
  if(dialog.open)return Promise.resolve(false);
  document.getElementById('removalTitle').textContent=title;
  document.getElementById('removalDetail').textContent=detail;
  const list=document.getElementById('removalItems');
  list.replaceChildren(...items.map(text=>{
    const li=document.createElement('li');li.textContent=text;return li;
  }));
  list.hidden=!items.length;
  document.getElementById('acceptRemoval').textContent=action;
  document.getElementById('cancelRemoval').textContent=cancel;
  dialog.returnValue='';
  const result=new Promise(resolve=>{
    dialog.addEventListener('close',()=>{
      const accepted=dialog.returnValue==='accept';
      resolve(accepted);
      // The caller unlocks its action button after the promise settles.
      if(!accepted)requestAnimationFrame(()=>{
        if(returnFocus?.isConnected&&!dialog.open&&!returnFocus.closest('dialog:not([open])'))returnFocus.focus({preventScroll:true});
      });
    },{once:true});
  });
  dialog.showModal();
  document.getElementById('cancelRemoval').focus({preventScroll:true});
  return result;
}

// Keep the original nodes, including selected files and nested pending edits.
// The save code only reads rows still in the form.
export function stageRowRemoval(row,label,control){
  const notice=document.createElement('div'),undo=document.createElement('button');
  notice.className='pendingRemoval';
  undo.type='button';undo.className='btn';undo.textContent='Undo';
  undo.setAttribute('aria-label','Undo Removal Of '+label);
  notice.append(document.createTextNode(label+' will be removed on save. '),undo);
  row.replaceWith(notice);undo.focus();
  undo.onclick=()=>{notice.replaceWith(row);control.focus()};
}

export function bindImageRemoval(checkbox,upload){
  if(!checkbox)return;
  const undo=document.createElement('button');
  undo.type='button';undo.className='btn';undo.textContent='Undo Image Removal';undo.hidden=true;
  checkbox.closest('label').after(undo);
  const group=upload.closest('.imageUpload'),format=group.querySelector('[data-format]');
  checkbox.onchange=()=>{
    undo.hidden=!checkbox.checked;
    upload.disabled=group.hidden=checkbox.checked;
    format.disabled=checkbox.checked||!upload.files.length;
  };
  undo.onclick=()=>{checkbox.checked=false;checkbox.onchange();checkbox.focus()};
}
