export const terrainNames=['Open lowland','Woodland','Moorland','Marsh','Foothills','Mountain','Fresh water','Inland sea','Escarpment','Desert','Road','Trail'];
export const landCosts=[1,2,1,2,1,2,1,1,2,1,1,1];
export const oldModes={walk:'On foot',ride:'Horseback',boat:'Boat'};
export const paces={
  slow:{name:'Slow',hourly:2,daily:18,effect:'The party can use stealth.'},
  normal:{name:'Normal',hourly:3,daily:24},
  fast:{name:'Fast',hourly:4,daily:30,effect:'Subtract 5 from passive Wisdom (Perception).'}
};
export function copyMode(mode){
  const costs=mode?.costs;
  if(!mode||typeof mode.id!=='string'||!/^[a-z0-9-]{1,50}$/.test(mode.id)||typeof mode.name!=='string'||!mode.name.trim()||mode.name.length>60||
      !['land','water'].includes(mode.medium)||typeof mode.use_paces!=='boolean'||!Number.isFinite(mode.mph)||mode.mph<0.1||mode.mph>100||
      !Array.isArray(costs)||costs.length!==terrainNames.length||!costs.every(c=>Number.isFinite(c)&&c>=1&&c<=10))
    throw new Error('Invalid travel mode. Reopen the campaign travel settings.');
  return {id:mode.id,name:mode.name,mph:mode.mph,medium:mode.medium,use_paces:mode.use_paces,costs:[...costs]};
}
export function journey(mode,pace='normal',extra=0){
  const profile=copyMode(mode);
  if(!Object.hasOwn(paces,pace)||!Number.isInteger(extra)||extra<0||extra>16)throw new Error('Choose a valid pace and travel day.');
  return {profile,pace:profile.use_paces?pace:'normal',extra:profile.use_paces?extra:0};
}
export function rates(plan){
  const row=paces[plan.pace],scale=plan.profile.mph/3;
  return {hour:row.hourly*scale,day:row.daily*scale};
}

// Each mile of difficult ground consumes two ordinary miles of the day's allowance at 2×.
// For daily planning, prorate the printed Day distance over the first eight hours.
// Extra hours use the Hour column as the 2014 forced-march rule specifies.
export function itinerary(workMiles,dayMiles,hourMiles,extraHours){
  const hoursPerDay=8+extraHours;
  const capacity=dayMiles+extraHours*hourMiles;
  let fullDays=Math.floor(workMiles/capacity);
  const remainder=Math.max(0,workMiles-fullDays*capacity);
  const exactHours=Math.min(remainder/dayMiles,1)*8+Math.max(0,remainder-dayMiles)/hourMiles;
  // The 31st completed minute rounds up. Allow for floating-point noise at the boundary.
  const minutes=Math.floor(exactHours*60+1e-8);
  let lastHours=Math.floor((minutes+29)/60);
  if(lastHours===hoursPerDay){
    fullDays++;
    lastHours=0;
  }
  const days=Math.max(workMiles>0?1:0,fullDays+(lastHours>0?1:0));
  return {fullDays,lastHours,lastSaves:Math.max(0,lastHours-8),days};
}

// Walk the itinerary in order. Waiting consumes the day's time budget; only
// hours spent moving count toward a traveler's Constitution saves.
export function crossingItinerary(workMiles,rate,extra,events){
  const budget=8+extra,capacity=rate.day+rate.hour*extra,checks=[];
  let fullDays=0,elapsed=0,moving=0;
  const rounded=h=>Math.floor((Math.floor(h*60+1e-8)+29)/60);
  function record(first,count,saves){
    if(!saves||!count)return;
    const last=checks.at(-1);
    if(last&&last.last===first-1&&last.saves===saves)last.last+=count;
    else checks.push({first,last:first+count-1,saves});
  }
  function advance(amount,waiting){
    while(amount>1e-10){
      if(!elapsed){
        const perDay=waiting?budget:capacity,whole=Math.floor(amount/perDay);
        if(whole){
          if(!waiting)record(fullDays+1,whole,extra);
          fullDays+=whole;amount-=whole*perDay;continue;
        }
      }
      const speed=waiting?1:moving<8-1e-10?rate.day/8:rate.hour;
      const available=Math.min(budget-elapsed,!waiting&&moving<8-1e-10?8-moving:Infinity);
      const used=Math.min(available,amount/speed);
      elapsed+=used;if(!waiting)moving+=used;
      amount-=used*speed;
      if(elapsed>=budget-1e-10){
        record(fullDays+1,1,Math.max(0,rounded(moving)-8));fullDays++;elapsed=0;moving=0;
      }
    }
  }
  let done=0;
  for(const event of events){
    if(!event.minutes)continue;
    const target=Math.min(workMiles,Math.max(done,event.workMiles));
    advance(target-done,false);advance(event.minutes/60,true);done=target;
  }
  advance(workMiles-done,false);
  record(fullDays+1,1,Math.max(0,rounded(moving)-8));
  const days=fullDays+Number(elapsed>1e-10),lastHours=rounded(elapsed);
  return {days,fullDays:fullDays+Number(lastHours===budget),lastHours:lastHours===budget?0:lastHours,checks};
}
