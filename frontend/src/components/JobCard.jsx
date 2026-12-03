import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {getJobById} from '../api/jobApi.js';
import '../styles/job-card.css';
// Adapted from legacy JobCard; API IDs/money remain strings in state.
export const jobStatusLabels={RECRUITING:'Đang tuyển',FILLED:'Đã đóng tuyển',COMPLETED:'Đã hoàn thành',EXPIRED:'Đã hết hạn',CANCELLED:'Đã hủy'};
const units={HOUR:'giờ',DAY:'ngày',SHIFT:'ca',MONTH:'tháng'};
export function salaryLabel(job) {
  const format=value=>new Intl.NumberFormat('vi-VN',{maximumFractionDigits:2}).format(Number(value));
  return `${format(job.salary_min)} – ${format(job.salary_max)} đ / ${units[job.salary_unit] || job.salary_unit}`;
}
export function dateLabel(value) {
  if (!value) return 'Không giới hạn';
  return new Intl.DateTimeFormat('vi-VN',{dateStyle:'medium',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(value.length===10 ? value+'T00:00:00+07:00' : value));
}
export function EmployerMark({name}) { return <span className="employer-mark" aria-hidden="true">{name?.split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0]).join('') || 'VL'}</span>; }
const days=['Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy','Chủ nhật'];
const timeFormat=new Intl.DateTimeFormat('vi-VN',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Ho_Chi_Minh'});
const slotDateFormat=new Intl.DateTimeFormat('vi-VN',{weekday:'long',day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Asia/Ho_Chi_Minh'});
export function postedLabel(value) {
  const elapsed=Math.max(0,Date.now()-Date.parse(value));
  if(elapsed<60000)return 'Vừa đăng';
  if(elapsed<3600000)return `Đăng ${Math.floor(elapsed/60000)} phút trước`;
  if(elapsed<86400000)return `Đăng ${Math.floor(elapsed/3600000)} giờ trước`;
  if(elapsed<30*86400000)return `Đăng ${Math.floor(elapsed/86400000)} ngày trước`;
  return `Đăng ngày ${dateLabel(value)}`;
}
function CardIcon({type}) {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{type==='pin'?<><path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></>:type==='work'?<><rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V4h8v3M3 12c6 3 12 3 18 0M10 13h4"/></>:<><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M7 14h3m4 0h3M7 17h3"/></>}</svg>;
}
function CardShift({slot,weekly,now}) {
  const overnight=weekly?slot.end_time<slot.start_time:new Date(Date.parse(slot.end_at)+7*3600000).toISOString().slice(0,10)!==new Date(Date.parse(slot.start_at)+7*3600000).toISOString().slice(0,10);
  const started=!weekly&&Date.parse(slot.start_at)<=now;
  return <li className={`job-card-shift${started?' is-started':''}`}><CardIcon/><div><strong>{weekly?days[slot.day_of_week-1]:slotDateFormat.format(new Date(slot.start_at))}</strong>{started&&<small>Đã bắt đầu</small>}</div><span>{weekly?`${slot.start_time} – ${slot.end_time}`:`${timeFormat.format(new Date(slot.start_at))} – ${timeFormat.format(new Date(slot.end_at))}`}{overnight&&<small>Qua ngày kế tiếp</small>}</span></li>;
}
function CardSchedule({job,active}) {
  const key=`${job.job_id}:${job.updated_at}`;
  const [state,setState]=useState({key:null,data:null,error:false}),[attempt,retry]=useState(0);
  useEffect(()=>{
    if(!active||!job.schedule_type)return;
    const controller=new AbortController();setState({key,data:null,error:false});
    getJobById(job.job_id,{signal:controller.signal}).then(({data,serverTime})=>{if(!controller.signal.aborted)setState({key,data,serverTime,error:false});}).catch(()=>{if(!controller.signal.aborted)setState({key,data:null,error:true});});
    return()=>controller.abort();
  },[active,job.job_id,job.updated_at,job.schedule_type,attempt,key]);
  const current=state.key===key?state:{data:null,error:false};
  const slots=current.data?.time_slots||[],weekly=job.schedule_type==='WEEKLY';
  return <section className="job-card-schedule" aria-label={`Lịch làm việc của ${job.title}`}>
    <header><h4>Lịch làm việc</h4><span>{job.schedule_type?`${weekly?'Hằng tuần':'Một lần'}${current.data?` · ${slots.length} ca`:''}`:'Chưa có lịch ca'}</span></header>
    {!job.schedule_type?<p className="job-card-schedule-note">Tin này chưa có lịch ca cấu trúc.</p>:current.error?<div className="job-card-schedule-error"><p>Chưa tải được lịch làm việc.</p><button type="button" aria-label={`Tải lại lịch làm việc của ${job.title}`} onClick={()=>retry(n=>n+1)}>Thử lại lịch</button></div>:!current.data?<p className="job-card-schedule-note" role="status">Đang tải ca làm việc…</p>:!slots.length?<p className="job-card-schedule-note">Chưa có ca làm việc.</p>:<>
      {weekly&&<p className="job-card-schedule-period">Từ {dateLabel(job.schedule_start_date)}{job.schedule_end_date?` đến ${dateLabel(job.schedule_end_date)}`:' · Không giới hạn ngày kết thúc'}</p>}
      <ul className="job-card-shifts">{slots.slice(0,2).map(slot=><CardShift key={slot.job_slot_id} slot={slot} weekly={weekly} now={current.serverTime}/>)}</ul>
      {slots.length>2&&<details className="job-card-more-shifts"><summary><span className="job-card-more-label">Xem thêm {slots.length-2} ca làm việc</span><span className="job-card-less-label">Thu gọn các ca làm việc</span><span className="job-card-more-caret" aria-hidden="true">⌄</span></summary><ul className="job-card-shifts">{slots.slice(2).map(slot=><CardShift key={slot.job_slot_id} slot={slot} weekly={weekly} now={current.serverTime}/>)}</ul></details>}
    </>}
  </section>;
}
export default function JobCard({job}) {
  const cardRef=useRef(null),[active,setActive]=useState(false);
  useEffect(()=>{
    if(!window.IntersectionObserver){setActive(true);return;}
    const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){setActive(true);observer.disconnect();}},{rootMargin:'240px'});
    observer.observe(cardRef.current);return()=>observer.disconnect();
  },[]);
  return <article className="job-card job-card-expanded" ref={cardRef} aria-labelledby={`job-card-title-${job.job_id}`}>
    <div className="job-card-top"><EmployerMark name={job.employer.display_name}/><div><p className="company-name">{job.employer.display_name}</p><time dateTime={job.created_at} title={dateLabel(job.created_at)}>{postedLabel(job.created_at)}</time></div></div>
    <h3 id={`job-card-title-${job.job_id}`}><Link to={`/jobs/${job.job_id}`}>{job.title}</Link></h3>
    <p className="job-salary">{salaryLabel(job)}</p><div className="job-card-meta"><p><CardIcon type="pin"/><span>{job.city}</span></p><p><CardIcon type="work"/><span>{job.category.name}</span></p></div>
    <CardSchedule job={job} active={active}/>
    <div className="job-card-bottom"><span className={`job-status status-${job.status.toLowerCase()}`}><span className="job-card-status-dot" aria-hidden="true"/>{jobStatusLabels[job.status]}</span><Link className="primary-button job-card-detail" to={`/jobs/${job.job_id}`} aria-label={`Xem chi tiết ${job.title}`}>Xem chi tiết <span aria-hidden="true">→</span></Link></div>
  </article>;
}
