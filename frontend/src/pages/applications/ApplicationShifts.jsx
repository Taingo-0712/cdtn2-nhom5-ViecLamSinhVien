const days=['Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy','Chủ nhật'];
const dateFormat=new Intl.DateTimeFormat('vi-VN',{weekday:'long',day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Asia/Ho_Chi_Minh'});
const timeFormat=new Intl.DateTimeFormat('vi-VN',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Ho_Chi_Minh'});
const dayFormat=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Ho_Chi_Minh'});

function CalendarIcon() {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M7 14h2m3 0h2m3 0h1M7 17h2m3 0h2"/></svg>;
}

const applicationDate=value=>new Intl.DateTimeFormat('vi-VN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(value));

export default function ApplicationShifts({application:a,now}) {
  const past=a.selected_slots.some(s=>s.start_at && Date.parse(s.start_at)<=now);
  const future=a.selected_slots.some(s=>s.start_at && Date.parse(s.start_at)>now);
  return <>
      {!a.selected_slots.length?<p>Tin cũ chưa có lịch ca cấu trúc.</p>:<>
        {a.status==='PENDING' && past && future && <p role="status" className="application-warning">Cảnh báo duyệt muộn: có ca đã bắt đầu và ca còn trong tương lai. Ca đã qua trước khi duyệt sẽ không có hiệu lực.</p>}
        {a.status==='PENDING' && a.selected_slots.some(s=>s.day_of_week) && <p className="application-warning">Duyệt muộn lịch tuần: các lần đã bắt đầu trước khi duyệt không có hiệu lực; chỉ các lần bắt đầu sau thời điểm duyệt mới có hiệu lực.</p>}
        {a.job.schedule_type==='WEEKLY' && <p className="application-detail-hint">Lịch hằng tuần từ {a.job.schedule_start_date}{a.job.schedule_end_date?` đến ${a.job.schedule_end_date}`:' · Không giới hạn ngày kết thúc'}.</p>}
        <ul className="application-registered-shifts">{a.selected_slots.map(s=>{
          const passed=s.approval_effect==='PASSED_BEFORE_APPROVAL';
          const effective=a.status!=='JOB_CANCELLED' && (s.approval_effect==='EFFECTIVE' || (!s.start_at && a.status==='APPROVED'));
          const label=a.status==='JOB_CANCELLED'?'Đã hủy':passed?'Đã qua trước khi duyệt':effective?'Có hiệu lực sau khi duyệt':s.start_at && Date.parse(s.start_at)<=now?'Đã bắt đầu · Chưa được duyệt':'Chưa được duyệt';
          const overnight=s.start_at?dayFormat.format(new Date(s.start_at))!==dayFormat.format(new Date(s.end_at)):s.end_time<s.start_time;
          return <li key={s.job_slot_id} className={'application-registered-shift'+(passed?' application-slot-passed':'')}>
            <span className="application-shift-icon"><CalendarIcon/></span>
            <div className="application-shift-time"><strong>{s.start_at?dateFormat.format(new Date(s.start_at)):days[s.day_of_week-1]}</strong>
              <p>{s.start_at?<><time dateTime={s.start_at}>{timeFormat.format(new Date(s.start_at))}</time> – <time dateTime={s.end_at}>{timeFormat.format(new Date(s.end_at))}</time></>:<>{s.start_time} – {s.end_time}</>}</p>
              {overnight && <p className="application-detail-hint">Qua đêm, kết thúc {s.end_at?dateFormat.format(new Date(s.end_at)):'ngày kế tiếp'}</p>}
            </div>
            <span className={'application-shift-effect'+(effective?' is-effective':'')}>{label}</span>
          </li>;
        })}</ul>
        {a.job.schedule_type==='WEEKLY' && <p className="application-detail-hint">{a.status==='APPROVED'?`Chỉ các lần bắt đầu sau ${applicationDate(a.decided_at)} có hiệu lực. Các lần đã qua trước khi duyệt không có hiệu lực.`:'Lịch tuần giữ nguyên; hiệu lực từng lần phụ thuộc thời điểm duyệt.'}</p>}
      </>}
  </>;
}
