import {db,checked} from './campaign.js';
import {supabaseUrl} from './config.js';
import {playerAccount,signInAccount} from './usernames.js';

export async function playerRequest(action,body={},admin=false){
  const headers={'Content-Type':'application/json'};
  if(admin){
    const {session}=checked(await db.auth.getSession());
    if(!session)throw new Error('Sign in as the DM.');
    headers.Authorization='Bearer '+session.access_token;
  }
  const response=await fetch(supabaseUrl+'/players/'+action,{method:'POST',headers,body:JSON.stringify(body),cache:'no-store'});
  const result=await response.json().catch(()=>null);
  if(!response.ok||result===null)throw new Error(result?.error||'The player service is unavailable.');
  return result;
}

export async function showLogin(){
  const el=id=>document.getElementById(id);
  const select=el('atlasUser'),pass=el('loginPassword'),manual=el('loginName');
  const message=el('gateText'),form=el('loginForm'),submit=el('loginSubmit');
  const legacy={id:'existing',label:'Other existing account',mode:'password'};
  let users=[];
  function fields(){
    const user=users.find(row=>row.id===select.value);
    const manualEntry=user===legacy;
    el('manualLabel').hidden=!manualEntry;manual.required=manualEntry;
    const showPassword=Boolean(user&&user.mode!=='name');
    el('passwordField').hidden=!showPassword;pass.disabled=!showPassword;
    pass.value='';pass.required=user?.mode==='password';
    pass.autocomplete=pass.required?'current-password':'new-password';
    el('passwordLabel').textContent=pass.required?'Password':'Set a password (optional)';
    message.textContent=user?.mode==='optional'?'Leave the password blank to enter by name.':'';
    submit.disabled=!user;
  }
  async function loadUsers(keep=''){
    let unavailable=false;
    try{users=[...await playerRequest('users'),legacy]}catch{users=[legacy];unavailable=true}
    select.replaceChildren(new Option('Select a user',''),...users.map(u=>new Option(u.label,u.id)));
    select.value=unavailable?legacy.id:users.some(u=>u.id===keep)?keep:'';
    fields();
    if(unavailable)message.textContent='The user list is unavailable. Enter your existing account and password.';
  }
  select.onchange=fields;
  form.onsubmit=async event=>{
    event.preventDefault();
    const user=users.find(row=>row.id===select.value);
    if(!user||submit.disabled)return;
    submit.disabled=true;select.disabled=true;
    try{
      if(user===legacy){
        checked(await db.auth.signInWithPassword({email:signInAccount(manual.value),password:pass.value}));
      }else if(user.id.startsWith('dm:')){
        const tokens=await playerRequest('dm-enter',{id:user.id.slice(3),password:pass.value});
        checked(await db.auth.setSession(tokens));
      }else{
        const name=user.id.slice('player:'.length);
        if(user.mode==='password')checked(await db.auth.signInWithPassword({email:playerAccount(name),password:pass.value}));
        else checked(await db.auth.setSession(await playerRequest('enter',{name,password:user.mode==='optional'?pass.value:''})));
      }
      location.reload();
    }catch(err){
      await loadUsers(user.id);message.textContent=err.message;
    }finally{select.disabled=false;submit.disabled=!select.value}
  };
  form.hidden=false;
  await loadUsers();
}
