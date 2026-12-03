import {useEffect,useRef,useState} from 'react';
import {getApplicationCv} from '../../api/applicationApi.js';
export const applicationStatuses={PENDING:'Chờ xét duyệt',APPROVED:'Đã được duyệt',REJECTED:'Đã bị từ chối',JOB_EXPIRED:'Đơn đã hết hạn',JOB_CANCELLED:'Công việc đã hủy'};
export const jobStatuses={RECRUITING:'Đang tuyển',FILLED:'Đã đóng tuyển',COMPLETED:'Đã hoàn thành',EXPIRED:'Đã hết hạn',CANCELLED:'Đã hủy'};
export const applicationDate=value=>new Intl.DateTimeFormat('vi-VN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(value));
const days=['Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy','Chủ nhật'];
export default function ApplicationContent({application:a,now}) {
  const [url,setUrl]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const request=useRef(null),objectUrl=useRef(null);
  const release=()=>{if(objectUrl.current)URL.revokeObjectURL(objectUrl.current);objectUrl.current=null;};
  useEffect(()=>()=>{request.current?.abort();release();},[a.application_id]);
  async function preview() {
    if(request.current)return;
    const controller=new AbortController();request.current=controller;setBusy(true);setError('');
    try {
      const blob=await getApplicationCv(a.application_id,{signal:controller.signal});
      if(controller.signal.aborted)return;
      release();objectUrl.current=URL.createObjectURL(blob);setUrl(objectUrl.current);
    } catch(err) {if(!controller.signal.aborted)setError(err.message);}
    finally {if(!controller.signal.aborted){request.current=null;setBusy(false);}}
  }
  const past=a.selected_slots.some(s=>s.start_at && Date.parse(s.start_at)<=now);
  const future=a.selected_slots.some(s=>s.start_at && Date.parse(s.start_at)>now);
  return <>
    <p><strong>Trạng thái đơn: {applicationStatuses[a.status]}</strong></p>
    <p>Nộp lúc {applicationDate(a.applied_at)}{a.decided_at && <> · Quyết định lúc {applicationDate(a.decided_at)}</>}</p>
    {a.status==='JOB_CANCELLED' && a.status_before_cancel && <p>Trước khi hủy: {applicationStatuses[a.status_before_cancel]}</p>}
    {a.job?.status==='CANCELLED' && <div className="application-warning">
      {a.job.cancelled_at && <p>Hủy lúc {applicationDate(a.job.cancelled_at)}</p>}
      {a.job.cancel_reason && <p>Lý do hủy: {a.job.cancel_reason}</p>}
      <p>Công việc đã hủy; các ca đăng ký được giữ để xem lịch sử và không còn hiệu lực.</p>
    </div>}
    <h3>Ca đã đăng ký</h3>
    {!a.selected_slots.length?<p>Tin cũ chưa có lịch ca cấu trúc.</p>:<>
      {a.status==='PENDING' && past && future && <p role="status" className="application-warning">Cảnh báo duyệt muộn: có ca đã bắt đầu và ca còn trong tương lai. Ca đã qua trước khi duyệt sẽ không có hiệu lực.</p>}
      {a.status==='PENDING' && a.selected_slots.some(s=>s.day_of_week) && <p className="application-warning">Duyệt muộn lịch tuần: các lần đã bắt đầu trước khi duyệt không có hiệu lực; chỉ các lần bắt đầu sau thời điểm duyệt mới có hiệu lực.</p>}
      {a.job?.schedule_type==='WEEKLY' && <p>Lịch hằng tuần từ {a.job.schedule_start_date}{a.job.schedule_end_date?` đến ${a.job.schedule_end_date}`:' · Không giới hạn ngày kết thúc'}.</p>}
      <ul className="application-slot-history">{a.selected_slots.map(s=><li key={s.job_slot_id} className={s.approval_effect==='PASSED_BEFORE_APPROVAL'?'application-slot-passed':undefined}>
        {s.start_at?<><strong>{applicationDate(s.start_at)}</strong> — {applicationDate(s.end_at)}<p>{s.approval_effect==='PASSED_BEFORE_APPROVAL'?'Đã qua trước khi duyệt':s.approval_effect==='EFFECTIVE'?'Có hiệu lực sau khi duyệt':Date.parse(s.start_at)<=now?'Đã bắt đầu · Chưa được duyệt':'Chưa được duyệt'}</p></>:<>
          <strong>{days[s.day_of_week-1]} · {s.start_time} – {s.end_time}</strong>{s.end_time<s.start_time && ' · Qua đêm, kết thúc ngày kế tiếp'}
          <p>{a.status==='APPROVED'?`Chỉ các lần bắt đầu sau ${applicationDate(a.decided_at)} có hiệu lực. Các lần đã qua trước khi duyệt không có hiệu lực.`:'Lịch tuần giữ nguyên; hiệu lực từng lần phụ thuộc thời điểm duyệt.'}</p>
        </>}
      </li>)}</ul>
    </>}
    <h3>CV</h3>
    {a.cv===null?<p>Ứng viên không nộp CV</p>:<>
      <p>{a.cv.original_name} · {new Intl.NumberFormat('vi-VN').format(a.cv.size_bytes)} byte</p>
      <button disabled={busy} onClick={preview}>{busy?'Đang tải CV…':'Xem CV'}</button>
      {error && <p role="alert">{error}</p>}
      {url && <div className="application-cv-preview"><p><a href={url} target="_blank" rel="noreferrer">Mở CV trong thẻ mới</a> · <a href={url} download={a.cv.original_name}>Tải CV</a> · <button onClick={()=>{release();setUrl(null);}}>Đóng CV</button></p><iframe title="Xem trước CV" src={url}/></div>}
    </>}
  </>;
}
