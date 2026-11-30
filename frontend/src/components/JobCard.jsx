import {Link} from 'react-router-dom';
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
export default function JobCard({job}) {
  return <article className="job-card">
    <div className="job-card-top"><EmployerMark name={job.employer.display_name}/><span className="job-type">{job.schedule_type==='WEEKLY'?'Hằng tuần':job.schedule_type==='ONE_TIME'?'Theo ngày':'Chưa có lịch ca'}</span></div>
    <p className="company-name">{job.employer.display_name}</p><h3><Link to={`/jobs/${job.job_id}`}>{job.title}</Link></h3>
    <p className="job-salary">{salaryLabel(job)}</p><p className="job-place"><span aria-hidden="true">⌖</span> {job.city}</p>
    <div className="job-card-bottom"><span className={`job-status status-${job.status.toLowerCase()}`}>{jobStatusLabels[job.status]}</span><Link to={`/jobs/${job.job_id}`} aria-label={`Xem chi tiết ${job.title}`}>Chi tiết <span aria-hidden="true">↗</span></Link></div>
  </article>;
}
