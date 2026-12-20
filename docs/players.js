import {db,checked} from './campaign.js';
import {supabaseUrl} from './config.js';
import {playerAccount} from './usernames.js';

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
  const select=el('atlasUser'),pass=el('loginPassword');
  const message=el('gateText'),form=el('loginForm'),submit=el('loginSubmit'),retry=el('retryUsers');
  let users=[];
  function fields(){
    const user=users.find(row=>row.id===select.value);
    const showPassword=Boolean(user&&user.mode!=='name');
    el('passwordField').hidden=!showPassword;pass.disabled=!showPassword;
    pass.value='';pass.required=user?.mode==='password';
    pass.autocomplete=pass.required?'current-password':'new-password';
    el('passwordLabel').textContent=pass.required?'Password':'Set a password (optional)';
    message.textContent=user?.mode==='optional'?'Leave the password blank to enter by name.':'';
    submit.disabled=!user;
  }
  async function loadUsers(keep=''){
    users=[];select.disabled=true;retry.hidden=true;
    select.replaceChildren(new Option('Select a user',''));fields();
    message.textContent='Loading users…';
    try{
      users=await playerRequest('users');
      for(const user of users)select.add(new Option(user.label,user.id));
      if(users.length){
        select.value=users.some(u=>u.id===keep)?keep:'';
        select.disabled=false;fields();return true;
      }
      message.textContent='No campaign users are available yet.';
    }catch{
      message.textContent='The atlas could not load the user list. Retry after the campaign API is available.';
    }
    retry.hidden=false;
    return false;
  }
  retry.onclick=()=>loadUsers();
  select.onchange=fields;
  form.onsubmit=async event=>{
    event.preventDefault();
    const user=users.find(row=>row.id===select.value);
    if(!user||submit.disabled)return;
    submit.disabled=true;select.disabled=true;
    try{
      const [kind,id]=user.id.split(':');
      if(kind==='player'&&user.mode==='password'){
        checked(await db.auth.signInWithPassword({email:playerAccount(id),password:pass.value}));
      }else{
        const account=kind==='player'?{name:id}:{id};
        const tokens=await playerRequest(kind==='dm'?'dm-enter':'enter',{...account,password:pass.disabled?'':pass.value});
        checked(await db.auth.setSession(tokens));
      }
      location.reload();
    }catch(err){
      if(await loadUsers(user.id))message.textContent=err.message;
    }
  };
  form.hidden=false;
  await loadUsers();
}
