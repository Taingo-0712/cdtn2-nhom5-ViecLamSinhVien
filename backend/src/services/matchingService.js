'use strict';
const {weeklyRange}=require('./scheduleRules');
const {futureSlots,eligibleForList}=require('./jobVisibility');
const {summary}=require('../repositories/jobRepository');
function slotMatches(slot,type,availability) {
  let start,end;
  if(type==='WEEKLY')[start,end]=weeklyRange(slot);
  else {
    const date=new Date(Date.parse(slot.start_at)+7*3600000);
    start=((date.getUTCDay()||7)-1)*1440+date.getUTCHours()*60+date.getUTCMinutes()+date.getUTCSeconds()/60+date.getUTCMilliseconds()/60000;
    end=start+(Date.parse(slot.end_at)-Date.parse(slot.start_at))/60000;
  }
  return availability.some(s=>{
    const [a,b]=weeklyRange(s);
    return [-10080,0,10080].some(shift=>a+shift<=start && end<=b+shift);
  });
}
function recommend(jobs,availability,q,now=new Date()) {
  const items=[];
  for(const job of availability.length?jobs:[]) {
    if(!job.schedule_type || !eligibleForList(job,'RECRUITING',now) || q.city && job.city.toLocaleLowerCase('vi')!==q.city.toLocaleLowerCase('vi'))continue;
    const slots=futureSlots(job,now),matched=slots.filter(s=>slotMatches(s,job.schedule_type,availability));
    if(!slots.length || !matched.length || job.schedule_mode==='ALL' && matched.length!==slots.length)continue;
    items.push({job:summary(job),schedule_mode:job.schedule_mode,matched_slots:matched,matched_slots_count:matched.length,total_slots_count:slots.length,match_percent:Math.round(100*matched.length/slots.length)});
  }
  items.sort((a,b)=>b.match_percent-a.match_percent || Date.parse(b.job.created_at)-Date.parse(a.job.created_at) || (BigInt(a.job.job_id)<BigInt(b.job.job_id)?1:-1));
  return {data:items.slice((q.page-1)*q.size,q.page*q.size),meta:{page:q.page,size:q.size,total_elements:items.length,total_pages:Math.ceil(items.length/q.size)}};
}
module.exports={recommend,slotMatches};
