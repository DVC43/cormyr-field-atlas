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
  const select=el('playerName'),pass=el('loginPassword'),manual=el('loginName');
  const message=el('gateText'),form=el('loginForm');
  form.hidden=false;
  let roster=[],useManual=false;
  function fields(){
    const player=roster.find(p=>p.name===select.value);
    const protectedAccount=useManual||Boolean(player?.protected);
    el('playerLabel').hidden=useManual;select.required=!useManual;
    el('manualLabel').hidden=!useManual;manual.required=useManual;
    pass.value='';pass.required=protectedAccount;
    pass.autocomplete=protectedAccount?'current-password':'new-password';
    el('passwordLabel').textContent=protectedAccount?'Password':'Set a password (optional)';
    el('loginMode').textContent=useManual?'Choose a player':'DM or existing account';
    message.textContent=useManual?'Enter your account and password.':player&&!protectedAccount?'Leave the password blank to enter by name, or set one for future visits.':'Choose your player name.';
  }
  select.onchange=fields;
  el('loginMode').onclick=()=>{useManual=!useManual;fields()};
  form.onsubmit=async event=>{
    event.preventDefault();const submit=el('loginSubmit');submit.disabled=true;
    try{
      const player=roster.find(p=>p.name===select.value);
      if(useManual||player?.protected){
        const email=useManual?signInAccount(manual.value):playerAccount(player.name);
        checked(await db.auth.signInWithPassword({email,password:pass.value}));
      }else if(player){
        const tokens=await playerRequest('enter',{name:player.name,password:pass.value});
        checked(await db.auth.setSession(tokens));
      }else throw new Error('Select a player name.');
      location.reload();
    }catch(err){message.textContent=err.message}finally{submit.disabled=false}
  };
  fields();
  try{
    roster=await playerRequest('roster');
    for(const p of roster)select.add(new Option(p.name,p.name));
    if(!roster.length)message.textContent='The DM can add players in Campaign settings.';
  }catch{useManual=true;fields();message.textContent='The player list is unavailable. Existing accounts can still sign in.'}
}
