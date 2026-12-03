const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
function range(s) {const start=(s.day_of_week-1)*1440+minutes(s.start_time);let duration=minutes(s.end_time)-minutes(s.start_time);if(duration<0)duration+=1440;return [start,start+duration];}
export function slotMatchesAvailability(slot,type,availability) {
  let start,end;
  if(type==='WEEKLY')[start,end]=range(slot);
  else {const d=new Date(Date.parse(slot.start_at)+7*3600000);start=((d.getUTCDay()||7)-1)*1440+d.getUTCHours()*60+d.getUTCMinutes()+d.getUTCSeconds()/60+d.getUTCMilliseconds()/60000;end=start+(Date.parse(slot.end_at)-Date.parse(slot.start_at))/60000;}
  return availability.some(s=>{const [a,b]=range(s);return [-10080,0,10080].some(shift=>a+shift<=start && end<=b+shift);});
}
export function canChooseSlot(job,slot,now) {
  if(job.schedule_type==='ONE_TIME')return new Date(slot.start_at)>now;
  if(job.schedule_type!=='WEEKLY')return false;
  const today=new Date(now.getTime()+7*3600000).toISOString().slice(0,10);
  const first=job.schedule_start_date>today?job.schedule_start_date:today;
  for(let offset=0;offset<8;offset++) {
    const d=new Date(first+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+offset);const date=d.toISOString().slice(0,10);
    if(job.schedule_end_date && date>job.schedule_end_date)break;
    if((d.getUTCDay()||7)===slot.day_of_week && new Date(date+'T'+slot.start_time+':00+07:00')>now)return true;
  }
  return false;
}
