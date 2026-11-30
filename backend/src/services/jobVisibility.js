'use strict';
// API-09 eligibility and API-10 read access are intentionally separate.
// Production does not mount job routes until D02/D07A/D15B/D07 integrate.
function isPublicJob(job) {
  return job.moderation_status === 'APPROVED' && job.employer_role === 'EMPLOYER' && job.account_status === 'ACTIVE';
}
function hasFutureSlot(job, now = new Date()) {
  if (job.schedule_type === null) return true; // Approved legacy only; never infer from work_time.
  if (job.schedule_type === 'ONE_TIME') return job.time_slots.some(slot => new Date(slot.start_at)>now);
  if (job.schedule_type !== 'WEEKLY') return false;
  const local = new Date(now.getTime()+7*3600000);
  const today = local.toISOString().slice(0,10);
  const first = job.schedule_start_date>today ? job.schedule_start_date : today;
  if (!first || (job.schedule_end_date && first>job.schedule_end_date)) return false;
  for (let offset=0;offset<8;offset++) {
    const day = new Date(first+'T00:00:00Z'); day.setUTCDate(day.getUTCDate()+offset);
    const date=day.toISOString().slice(0,10);
    if (job.schedule_end_date && date>job.schedule_end_date) break;
    if (job.time_slots.some(slot => slot.day_of_week === (day.getUTCDay()||7) && new Date(date+'T'+slot.start_time+':00+07:00')>now)) return true;
  }
  return false;
}
function eligibleForList(job, status='RECRUITING', now=new Date()) {
  return isPublicJob(job) && job.status === status && (status!=='RECRUITING' || hasFutureSlot(job,now));
}
// Authenticated owner/student-history branches belong to D02/D15 integration.
// Never interpret unverified client claims here.
function canReadPublicDetail(job) { return isPublicJob(job); }
module.exports={ isPublicJob, hasFutureSlot, eligibleForList, canReadPublicDetail };
