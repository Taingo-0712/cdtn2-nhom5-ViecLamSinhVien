import {useEffect,useRef,useState} from 'react';
import {getApplicationCv} from '../../api/applicationApi.js';
import ApplicationShifts from './ApplicationShifts.jsx';
export const applicationStatuses={PENDING:'Chờ xét duyệt',APPROVED:'Đã được duyệt',REJECTED:'Đã bị từ chối',JOB_EXPIRED:'Đơn đã hết hạn',JOB_CANCELLED:'Công việc đã hủy'};
export const jobStatuses={RECRUITING:'Đang tuyển',FILLED:'Đã đóng tuyển',COMPLETED:'Đã hoàn thành',EXPIRED:'Đã hết hạn',CANCELLED:'Đã hủy'};
export const applicationDate=value=>new Intl.DateTimeFormat('vi-VN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(value));
export function ApplicationCv({application:a,showCvSize=true,emptyLabel='Ứng viên không nộp CV'}) {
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
  return <>
    {a.cv===null?<p>{emptyLabel}</p>:<>
      <p>{a.cv.original_name}{showCvSize && <> · {new Intl.NumberFormat('vi-VN').format(a.cv.size_bytes)} byte</>}</p>
      <button disabled={busy} onClick={preview}>{busy?'Đang tải CV…':'Xem CV'}</button>
      {error && <p role="alert">{error}</p>}
      {url && <div className="application-cv-preview"><p><a href={url} target="_blank" rel="noreferrer">Mở CV trong thẻ mới</a> · <a href={url} download={a.cv.original_name}>Tải CV</a> · <button onClick={()=>{release();setUrl(null);}}>Đóng CV</button></p><iframe title="Xem trước CV" src={url}/></div>}
    </>}
  </>;
}
export default function ApplicationContent({application:a,now,showCvSize=true}) {
  const decidedStatus=a.status==='JOB_CANCELLED'?a.status_before_cancel:a.status;
  const decisionLabel=decidedStatus==='APPROVED'?'Được duyệt lúc':decidedStatus==='REJECTED'?'Bị từ chối lúc':'Quyết định lúc';
  return <>
    <header className="employer-applicant-header">
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/></svg>
      <div><h2>{a.student.full_name}</h2><p>Mã đơn: #{a.application_id}</p><span className={'application-result result-'+a.status.toLowerCase()} aria-label={`Trạng thái đơn: ${applicationStatuses[a.status]}`}>{applicationStatuses[a.status]}</span></div>
    </header>
    <section className="application-detail-section" aria-labelledby="employer-application-info">
      <h3 id="employer-application-info">Thông tin đơn ứng tuyển</h3>
      <dl className="application-info-rows">
        <div><dt>Vị trí ứng tuyển</dt><dd>{a.job.title}</dd></div>
        <div><dt>Nộp lúc</dt><dd><time dateTime={a.applied_at}>{applicationDate(a.applied_at)}</time></dd></div>
        {a.decided_at && <div><dt>{decisionLabel}</dt><dd><time dateTime={a.decided_at}>{applicationDate(a.decided_at)}</time></dd></div>}
        <div><dt>Trạng thái công việc</dt><dd><span className={'application-result result-'+a.job.status.toLowerCase()} aria-label={`Trạng thái tin: ${jobStatuses[a.job.status]}`}>{jobStatuses[a.job.status]}</span></dd></div>
      </dl>
      {a.status==='JOB_CANCELLED' && a.status_before_cancel && <p>Trước khi hủy: {applicationStatuses[a.status_before_cancel]}</p>}
      {a.job.status==='CANCELLED' && <div className="application-warning">
        {a.job.cancelled_at && <p>Hủy lúc {applicationDate(a.job.cancelled_at)}</p>}
        {a.job.cancel_reason && <p>Lý do hủy: {a.job.cancel_reason}</p>}
        <p>Công việc đã hủy; các ca đăng ký được giữ để xem lịch sử và không còn hiệu lực.</p>
      </div>}
    </section>
    <section className="application-detail-section" aria-labelledby="employer-application-shifts">
      <h3 id="employer-application-shifts">Ca làm việc đã chọn ({a.selected_slots.length} ca)</h3>
      <ApplicationShifts application={a} now={now}/>
    </section>
    <section className="application-detail-section" aria-labelledby="employer-application-cv">
      <h3 id="employer-application-cv">CV ứng viên</h3>
      <div className="application-cv-indicator" aria-hidden="true"><span className={a.cv?'is-selected':''}>Có CV</span><span className={a.cv===null?'is-selected':''}>Không có CV</span></div>
      <div className="application-submitted-cv"><ApplicationCv application={a} showCvSize={showCvSize}/></div>
    </section>
  </>;
}
