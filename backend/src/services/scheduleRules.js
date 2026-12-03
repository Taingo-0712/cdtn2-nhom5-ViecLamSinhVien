'use strict';
const {ApiError}=require('../middleware/errorHandler');
const MINUTE=60000, DAY=86400000, WEEK=7*1440;
const clock=value=>typeof value==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const minutes=value=>Number(value.slice(0,2))*60+Number(value.slice(3));
const validDate=value=>typeof value==='string' && /^[0-9]{4}-\d{2}-\d{2}$/.test(value) && value>='0001-01-01' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
function timestamp(value) {
  if(typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value) || !validDate(value.slice(0,10)))return null;
  const date=new Date(value);return Number.isFinite(date.getTime())?date.toISOString():null;
}
function fail(field,reason) {throw new ApiError(400,'VALIDATION_ERROR','Vui lòng kiểm tra lịch ca.',[{field,reason}]);}
function weeklyRange(slot) {
  const start=(slot.day_of_week-1)*1440+minutes(slot.start_time);
  let duration=minutes(slot.end_time)-minutes(slot.start_time);if(duration<0)duration+=1440;
  return [start,start+duration];
}
function hasWeeklyOccurrence(job) {
  const start=new Date(job.schedule_start_date+'T00:00:00Z');
  return job.time_slots.some(s=>{
    const date=new Date(start.getTime()+((s.day_of_week-(start.getUTCDay()||7)+7)%7)*DAY).toISOString().slice(0,10);
    return !job.schedule_end_date || date<=job.schedule_end_date;
  });
}
function validateSchedule(input,{now=new Date(),requireFuture=false}={}) {
  const {schedule_type:type}=input;
  if(!['WEEKLY','ONE_TIME'].includes(type))fail('schedule_type','Chọn lịch WEEKLY hoặc ONE_TIME.');
  const mode=input.schedule_mode===undefined?'ANY':input.schedule_mode;
  if(!['ANY','ALL'].includes(mode))fail('schedule_mode','Chọn ANY hoặc ALL.');
  const start=input.schedule_start_date??null,end=input.schedule_end_date??null;
  if(type==='WEEKLY' && (!validDate(start) || end!==null && (!validDate(end) || end<start)))fail('schedule_start_date','Ngày hiệu lực không hợp lệ.');
  if(type==='ONE_TIME' && (start!==null || end!==null))fail('schedule_start_date','Lịch ngày cụ thể không dùng ngày hiệu lực tuần.');
  if(!Array.isArray(input.time_slots) || input.time_slots.length<1 || input.time_slots.length>21)fail('time_slots','Nhập từ 1 đến 21 ca logic.');
  const slots=input.time_slots.map((s,i)=>{
    const fields=type==='WEEKLY'?['day_of_week','start_time','end_time']:['start_at','end_at'];
    if(!s || typeof s!=='object' || Array.isArray(s))fail(`time_slots.${i}`,'Ca phải là object.');
    const unknown=Object.keys(s).filter(k=>!fields.includes(k));
    if(unknown.length)throw new ApiError(400,'FIELD_NOT_ALLOWED','Ca có trường không được phép.',unknown.map(k=>({field:`time_slots.${i}.${k}`,reason:'Không thuộc kiểu lịch đã chọn.'})));
    if(type==='WEEKLY') {
      if(!Number.isInteger(s.day_of_week) || s.day_of_week<1 || s.day_of_week>7 || !clock(s.start_time) || !clock(s.end_time) || s.start_time===s.end_time)fail(`time_slots.${i}`,'Thứ/giờ không hợp lệ; không dùng 24:00 hoặc giờ bắt đầu bằng kết thúc.');
      return {day_of_week:s.day_of_week,start_time:s.start_time,end_time:s.end_time};
    }
    const a=timestamp(s.start_at),b=timestamp(s.end_at);
    if(!a || !b || Date.parse(a)>=Date.parse(b))fail(`time_slots.${i}`,'Nhập thời điểm có múi giờ, kết thúc sau bắt đầu.');
    return {start_at:a,end_at:b};
  });
  const ranges=slots.map(s=>type==='WEEKLY'?weeklyRange(s):[Date.parse(s.start_at),Date.parse(s.end_at)]);
  for(let i=0;i<ranges.length;i++)for(let j=0;j<i;j++)for(const shift of type==='WEEKLY'?[-WEEK,0,WEEK]:[0]) {
    const [a,b]=ranges[i],[c,d]=ranges[j];
    if(a<d+shift && c+shift<b)fail('time_slots','Các ca bị trùng hoặc chồng lấn, kể cả Chủ nhật qua Thứ Hai.');
  }
  const result={schedule_type:type,schedule_mode:mode,schedule_start_date:start,schedule_end_date:end,time_slots:slots};
  if(type==='WEEKLY' && !hasWeeklyOccurrence(result))fail('time_slots','Khoảng hiệu lực phải có ít nhất một lần xuất hiện ca.');
  if(type==='ONE_TIME' && requireFuture && !slots.some(s=>new Date(s.start_at)>now))fail('time_slots','Cần ít nhất một ca chưa bắt đầu.');
  return result;
}
// A single slot must satisfy the complete schedule filter. Work in Vietnam
// local dates and a 48-hour axis; adjacent intervals are never combined.
function matchesSchedule(job,q) {
  if(q.schedule_type && q.schedule_type!==job.schedule_type)return false;
  if(!['schedule_type','day_of_week','time_from','date_from'].some(k=>q[k]!==undefined))return true;
  if(!job.schedule_type || !job.time_slots.length)return false;
  return job.time_slots.some(s=>{
    let day,start,duration;
    if(job.schedule_type==='ONE_TIME') {
      const a=new Date(Date.parse(s.start_at)+7*3600000),date=a.toISOString().slice(0,10);
      day=a.getUTCDay()||7;start=a.getUTCHours()*60+a.getUTCMinutes()+a.getUTCSeconds()/60+a.getUTCMilliseconds()/60000;
      duration=(Date.parse(s.end_at)-Date.parse(s.start_at))/MINUTE;
      if(q.date_from && (date<q.date_from || date>q.date_to))return false;
    } else {
      day=s.day_of_week;start=minutes(s.start_time);duration=minutes(s.end_time)-start;if(duration<0)duration+=1440;
      if(q.date_from) {
        const first=job.schedule_start_date>q.date_from?job.schedule_start_date:q.date_from;
        const last=job.schedule_end_date && job.schedule_end_date<q.date_to?job.schedule_end_date:q.date_to;
        if(first>last)return false;
        const date=new Date(first+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+(day-(date.getUTCDay()||7)+7)%7);
        if(date.toISOString().slice(0,10)>last)return false;
      }
    }
    if(q.day_of_week && day!==Number(q.day_of_week))return false;
    if(q.time_from) {
      const from=minutes(q.time_from);let to=minutes(q.time_to);if(to<from)to+=1440;
      if(start<from || start+duration>to)return false;
    }
    return true;
  });
}
function validateAvailability(input) {
  const bad=reason=>{throw new ApiError(400,'VALIDATION_ERROR','Vui lòng kiểm tra lịch rảnh.',[{field:'slots',reason}]);};
  if(!input || typeof input!=='object' || Array.isArray(input) || Object.keys(input).some(k=>k!=='slots') || !Array.isArray(input.slots) || input.slots.length>21)bad('Nhập từ 0 đến 21 khoảng rảnh, chỉ dùng trường slots.');
  const slots=input.slots.map(s=>{
    if(!s || typeof s!=='object' || Array.isArray(s) || Object.keys(s).some(k=>!['day_of_week','start_time','end_time'].includes(k)) || !Number.isInteger(s.day_of_week) || s.day_of_week<1 || s.day_of_week>7 || !clock(s.start_time) || !clock(s.end_time) || s.start_time===s.end_time)bad('Thứ/giờ không hợp lệ; không dùng 24:00 hoặc giờ bắt đầu bằng kết thúc.');
    return {day_of_week:s.day_of_week,start_time:s.start_time,end_time:s.end_time};
  });
  const ranges=slots.map(weeklyRange);
  for(let i=0;i<ranges.length;i++)for(let j=0;j<i;j++)for(const shift of [-WEEK,0,WEEK]) {
    const [a,b]=ranges[i],[c,d]=ranges[j];
    if(a<d+shift && c+shift<b)bad('Các khoảng rảnh bị trùng hoặc chồng lấn, kể cả Chủ nhật qua Thứ Hai.');
  }
  return slots;
}
const vietnamDate=value=>new Date(new Date(value).getTime()+7*3600000).toISOString().slice(0,10);
// Bounds use actual occurrences, including the end of an overnight final shift.
// A missing bound stays unknown; legacy free text is never interpreted as a date.
function lifecycleBounds(job) {
  if(!job.time_slots.length)return {firstStart:null,lastEnd:null};
  if(job.schedule_type==='ONE_TIME')return {
    firstStart:new Date(Math.min(...job.time_slots.map(s=>Date.parse(s.start_at)))),
    lastEnd:new Date(Math.max(...job.time_slots.map(s=>Date.parse(s.end_at)))),
  };
  if(job.schedule_type!=='WEEKLY' || !job.schedule_start_date)return {firstStart:null,lastEnd:null};
  const starts=[],ends=[];
  for(const slot of job.time_slots) {
    const first=new Date(job.schedule_start_date+'T00:00:00Z');
    first.setUTCDate(first.getUTCDate()+(slot.day_of_week-(first.getUTCDay()||7)+7)%7);
    const date=first.toISOString().slice(0,10);
    if(job.schedule_end_date && date>job.schedule_end_date)continue;
    starts.push(Date.parse(date+'T'+slot.start_time+':00+07:00'));
    if(job.schedule_end_date) {
      const last=new Date(job.schedule_end_date+'T00:00:00Z');
      last.setUTCDate(last.getUTCDate()-((last.getUTCDay()||7)-slot.day_of_week+7)%7);
      const [a,b]=weeklyRange(slot);
      ends.push(Date.parse(last.toISOString().slice(0,10)+'T'+slot.start_time+':00+07:00')+(b-a)*MINUTE);
    }
  }
  return {firstStart:starts.length?new Date(Math.min(...starts)):null,lastEnd:ends.length?new Date(Math.max(...ends)):null};
}
module.exports={validateSchedule,matchesSchedule,validDate,validateAvailability,weeklyRange,lifecycleBounds,vietnamDate};
