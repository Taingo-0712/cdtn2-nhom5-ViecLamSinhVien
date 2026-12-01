import {useId} from 'react';
const days=['Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy','Chủ nhật'];
const localInput=value=>value?new Date(Date.parse(value)+7*3600000).toISOString().slice(0,16):'';
const slotInput=()=>({start_at:'',end_at:''});
export default function ScheduleEditor({value,onChange,required=true}) {
  const id=useId(),weekly=value.schedule_type==='WEEKLY',slots=value.time_slots;
  function type(schedule_type) {
    onChange({schedule_type,schedule_start_date:schedule_type==='WEEKLY'?'':null,schedule_end_date:null,time_slots:schedule_type==='WEEKLY'?[{day_of_week:1,start_time:'08:00',end_time:'12:00'}]:[slotInput()]});
  }
  function slot(index,field,next) {
    onChange({time_slots:slots.map((s,i)=>i===index?{...s,[field]:next}:s)});
  }
  return <section className="schedule-editor" aria-labelledby="job-schedule-heading"><h2 id="job-schedule-heading">Lịch ca làm việc</h2>
    <p>Giờ Việt Nam (UTC+07). Tối đa 21 ca, mỗi ca qua đêm được tính là một ca.</p>
    <div className="employer-form-field"><label htmlFor={id+'-type'}>Loại lịch</label><select id={id+'-type'} value={value.schedule_type??''} onChange={e=>type(e.target.value)} required={required}><option value="" disabled>Chọn loại lịch</option><option value="WEEKLY">Hằng tuần</option><option value="ONE_TIME">Theo ngày cụ thể</option></select></div>
    {!value.schedule_type && <p>Tin cũ chưa có lịch ca. Có thể giữ nguyên khi chỉ sửa nội dung; chọn loại lịch để bổ sung ca.</p>}
    <div className="employer-form-field"><label htmlFor={id+'-mode'}>Yêu cầu gợi ý lịch rảnh</label><select id={id+'-mode'} value={value.schedule_mode} onChange={e=>onChange({schedule_mode:e.target.value})}><option value="ANY">ANY — Khớp ít nhất một ca</option><option value="ALL">ALL — Khớp tất cả ca</option></select></div>
    <p className="muted">Lựa chọn này dùng để gợi ý công việc theo lịch rảnh; sinh viên vẫn có thể chủ động chọn ca ứng tuyển.</p>
    {weekly && <div className="schedule-dates"><label>Ngày bắt đầu hiệu lực<input type="date" required value={value.schedule_start_date??''} onChange={e=>onChange({schedule_start_date:e.target.value})}/></label><label>Ngày kết thúc hiệu lực (tùy chọn)<input type="date" min={value.schedule_start_date||undefined} value={value.schedule_end_date??''} onChange={e=>onChange({schedule_end_date:e.target.value||null})}/></label></div>}
    {slots.map((s,i)=><fieldset className="schedule-slot" key={i}><legend>Ca {i+1}</legend><div className="schedule-slot-fields">
      {weekly?<><div className="employer-form-field"><label htmlFor={id+'-day-'+i}>Thứ ca {i+1}</label><select id={id+'-day-'+i} value={s.day_of_week} onChange={e=>slot(i,'day_of_week',Number(e.target.value))}>{days.map((d,n)=><option key={n} value={n+1}>{d}</option>)}</select></div><label>Bắt đầu ca {i+1}<input type="time" required value={s.start_time} onChange={e=>slot(i,'start_time',e.target.value)}/></label><label>Kết thúc ca {i+1}<input type="time" required value={s.end_time} onChange={e=>slot(i,'end_time',e.target.value)}/></label></>:<><label>Bắt đầu ca {i+1}<input type="datetime-local" required value={localInput(s.start_at)} onChange={e=>slot(i,'start_at',e.target.value?e.target.value+':00+07:00':'')}/></label><label>Kết thúc ca {i+1}<input type="datetime-local" required value={localInput(s.end_at)} onChange={e=>slot(i,'end_at',e.target.value?e.target.value+':00+07:00':'')}/></label></>}
    </div>{weekly && s.end_time<s.start_time && <p className="slot-warning">Qua đêm, kết thúc ngày kế tiếp{Number(s.day_of_week)===7?' (Thứ Hai)':''}.</p>}
      <button type="button" disabled={slots.length<=1} onClick={()=>onChange({time_slots:slots.filter((_,n)=>n!==i)})}>Xóa ca {i+1}</button>
    </fieldset>)}
    <button type="button" disabled={!value.schedule_type || slots.length>=21} onClick={()=>onChange({time_slots:[...slots,weekly?{day_of_week:1,start_time:'08:00',end_time:'12:00'}:slotInput()]})}>Thêm ca ({slots.length}/21)</button>
  </section>;
}
