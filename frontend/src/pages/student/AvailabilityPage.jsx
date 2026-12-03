import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {getAvailability,saveAvailability} from '../../api/availabilityApi.js';
import '../../styles/student-schedule.css';
const days=['Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy','Chủ nhật'];
export function availabilityError(slots) {
  const ranges=[];
  for(const s of slots) {
    if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(s.start_time) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.end_time) || s.start_time===s.end_time)return 'Giờ bắt đầu và kết thúc phải hợp lệ và khác nhau.';
    const minute=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
    const start=(s.day_of_week-1)*1440+minute(s.start_time),duration=(minute(s.end_time)-minute(s.start_time)+1440)%1440;
    if(ranges.some(([a,b])=>[-10080,0,10080].some(shift=>start<b+shift && a+shift<start+duration)))return 'Các khoảng rảnh bị chồng lấn, kể cả Chủ nhật qua Thứ Hai.';
    ranges.push([start,start+duration]);
  }
  return null;
}
export default function AvailabilityPage() {
  const [slots,setSlots]=useState([]),[status,setStatus]=useState('loading'),[error,setError]=useState(''),[message,setMessage]=useState(''),[attempt,retry]=useState(0);
  const pending=useRef(false),saveRequest=useRef(null);
  useEffect(()=>{
    const controller=new AbortController();setStatus('loading');setError('');
    getAvailability({signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted){setSlots(data.slots.map(({day_of_week,start_time,end_time})=>({day_of_week,start_time,end_time})));setStatus('ready');}}).catch(e=>{if(!controller.signal.aborted){setError(e.message);setStatus('error');}});
    return()=>{controller.abort();saveRequest.current?.abort();};
  },[attempt]);
  const change=next=>{setSlots(next);setMessage('');setError('');};
  async function save(event) {
    event.preventDefault();if(pending.current)return;
    const invalid=availabilityError(slots);if(invalid){setError(invalid);return;}
    pending.current=true;setStatus('saving');setError('');setMessage('');
    const controller=new AbortController();saveRequest.current=controller;
    try {const {data}=await saveAvailability(slots,{signal:controller.signal});if(!controller.signal.aborted){setSlots(data.slots.map(({day_of_week,start_time,end_time})=>({day_of_week,start_time,end_time})));setMessage('Đã lưu lịch rảnh.');}}
    catch(e){if(!controller.signal.aborted)setError(e.message);}
    finally {pending.current=false;if(!controller.signal.aborted)setStatus('ready');}
  }
  return <main id="main-content" className="site-container student-schedule"><p className="section-kicker">LỊCH CỦA BẠN</p><h1>Lịch rảnh hằng tuần</h1><p>Giờ Việt Nam (UTC+07). Lưu từ 0 đến 21 khoảng rảnh. Khoảng qua đêm tính là một khoảng.</p><p><Link to="/student/recommendations">Xem công việc phù hợp →</Link></p>
    {status==='loading'?<p role="status">Đang tải lịch rảnh…</p>:status==='error'?<><p role="alert">{error}</p><button onClick={()=>retry(n=>n+1)}>Thử tải lại</button></>:<form onSubmit={save}><fieldset disabled={status==='saving'} className="availability-form"><legend>Các khoảng rảnh của bạn</legend>
      {!slots.length && <p>Chưa có khoảng rảnh. Bạn vẫn có thể tự tìm công việc và ứng tuyển.</p>}
      {slots.map((s,i)=><fieldset className="availability-slot" key={i}><legend>Khoảng {i+1}</legend><div className="availability-fields"><label>Thứ khoảng {i+1}<select aria-label={`Thứ khoảng ${i+1}`} value={s.day_of_week} onChange={e=>change(slots.map((v,n)=>n===i?{...v,day_of_week:Number(e.target.value)}:v))}>{days.map((day,n)=><option key={day} value={n+1}>{day}</option>)}</select></label>{[['start_time','Bắt đầu'],['end_time','Kết thúc']].map(([key,label])=><label key={key}>{label} khoảng {i+1}<input required type="time" value={s[key]} onChange={e=>change(slots.map((v,n)=>n===i?{...v,[key]:e.target.value}:v))}/></label>)}</div>
        {s.end_time<s.start_time && <p className="slot-warning">Qua đêm, kết thúc ngày kế tiếp{s.day_of_week===7?' (Thứ Hai)':''}.</p>}<button type="button" onClick={()=>change(slots.filter((_,n)=>n!==i))}>Xóa khoảng {i+1}</button></fieldset>)}
      <div className="student-actions"><button type="button" disabled={slots.length>=21} onClick={()=>change([...slots,{day_of_week:1,start_time:'08:00',end_time:'12:00'}])}>Thêm khoảng ({slots.length}/21)</button><button type="button" disabled={!slots.length} onClick={()=>change([])}>Xóa tất cả khoảng</button><button className="primary-button" type="submit">{status==='saving'?'Đang lưu…':'Lưu lịch rảnh'}</button></div></fieldset></form>}
    {status!=='error' && error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}<p className="muted">Gợi ý chỉ hỗ trợ lựa chọn. Lịch rảnh không giới hạn quyền chủ động ứng tuyển của bạn.</p></main>;
}
