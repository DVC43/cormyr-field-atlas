// Capture a control's identity before a shared panel is redrawn. Record IDs survive
// inserts and reordering. Leave focus alone if it is outside the panel.
export function focusAfterRefresh(root, fallback='h2'){
  const active=document.activeElement;
  if(!root.contains(active))return ()=>{};
  const key=['id','data-id','data-map-entry','data-place','data-locate','data-legend-key','data-edit-entry','data-act','aria-describedby','href']
    .find(attribute=>active.hasAttribute(attribute));
  const selector=key?active.localName+'['+key+'='+CSS.escape(active.getAttribute(key))+']':null;
  const caret=active.matches('textarea,input[type=text],input:not([type])')?[active.selectionStart,active.selectionEnd]:null;
  return ()=>{
    if(active.isConnected||document.activeElement!==document.body&&!root.contains(document.activeElement))return;
    let target=selector&&root.querySelector(selector);
    if(!target||target.disabled||!target.getClientRects().length)target=root.querySelector(fallback);
    if(!target)return;
    if(target.matches('h1,h2,h3'))target.tabIndex=-1;
    target.focus({preventScroll:true});
    if(caret&&selector&&target.matches(selector))target.setSelectionRange(...caret);
  };
}
