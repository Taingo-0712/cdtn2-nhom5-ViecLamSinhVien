import {dateLabel} from './JobCard.jsx';
const days=['Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy','Chủ nhật'];
const dateTime=value=>new Intl.DateTimeFormat('vi-VN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(value));
export default function JobSchedule({job,now}) {
  if (!job.time_slots.length) return <div className="schedule-empty"><p>Tin này chưa có lịch ca cấu trúc.</p><p className="muted">Bạn có thể tham khảo mô tả thời gian làm việc bên dưới.</p></div>;
  return <><p className="schedule-period">{job.schedule_type==='WEEKLY' ? `Lịch hằng tuần · Từ ${dateLabel(job.schedule_start_date)}${job.schedule_end_date?` đến ${dateLabel(job.schedule_end_date)}`:' · Không giới hạn ngày kết thúc'}` : 'Lịch theo ngày cụ thể · Giờ Việt Nam (UTC+07)'}</p>
    <p className="muted">Gợi ý lịch rảnh: {job.schedule_mode==='ALL'?'Khớp tất cả ca (ALL)':'Khớp ít nhất một ca (ANY)'}</p>
    <ul className="slot-list">{job.time_slots.map(slot=>{
      const weekly=job.schedule_type==='WEEKLY',started=!weekly && new Date(slot.start_at)<=now;
      return <li key={slot.job_slot_id} className={started?'slot-started':''}><span className="slot-icon" aria-hidden="true">▦</span><div><strong>{weekly?days[slot.day_of_week-1]:dateTime(slot.start_at)}</strong><p>{weekly?`${slot.start_time} – ${slot.end_time}${slot.end_time<slot.start_time?' · Qua đêm, kết thúc ngày kế tiếp':''}`:`Đến ${dateTime(slot.end_at)}`}</p>{started && <span className="slot-warning">Đã bắt đầu · Không nhận thêm đơn cho ca này</span>}</div></li>;
    })}</ul></>;
}
