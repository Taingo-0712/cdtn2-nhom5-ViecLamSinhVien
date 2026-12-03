import {useEffect,useId,useRef,useState} from 'react';
import {changeJobStatus} from '../../api/workflowApi.js';
const labels={FILLED:'Đóng tuyển',COMPLETED:'Xác nhận hoàn thành',CANCELLED:'Hủy tin'};
function Confirmation({job,action,onClose,onChanged}) {
  const dialog=useRef(null),id=useId();
  const [reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{const element=dialog.current;element.showModal();return ()=>element.close();},[]);
  async function submit(event) {
    event.preventDefault();if(busy)return;
    setBusy(true);setError('');
    try {
      await changeJobStatus(job.job_id,{status:action,...(action==='CANCELLED'?{cancel_reason:reason.trim()||null}:{})});
      onChanged(`${labels[action]} thành công: ${job.title}`);
      onClose();
    } catch(err) {setError(err.message);}
    finally {setBusy(false);}
  }
  return <dialog ref={dialog} className="job-lifecycle-dialog" aria-labelledby={id} onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
    <form onSubmit={submit}>
      <h2 id={id}>{labels[action]}</h2><p className="employer-job-text">{job.title}</p>
      {action==='FILLED' && <p>Chỉ đóng tuyển khi có ít nhất một đơn đã được duyệt và không còn đơn chờ xét duyệt. Tin sẽ ngừng nhận đơn mới.</p>}
      {action==='COMPLETED' && <p>Bạn xác nhận toàn bộ công việc đã hoàn thành thực tế. Tin sẽ chuyển sang Đã hoàn thành.</p>}
      {action==='CANCELLED' && <><p>Chỉ được hủy trước ngày ca đầu tiên theo giờ Việt Nam. Tất cả đơn sẽ ghi nhận công việc đã hủy và sinh viên nhận thông báo kèm lý do.</p>
        <label htmlFor={id+'-reason'}>Lý do hủy (bắt buộc khi đã có ứng viên)</label>
        <textarea id={id+'-reason'} value={reason} onChange={event=>setReason(event.target.value)} maxLength={1000} rows={4} disabled={busy}/></>}
      <p>Không thể mở tuyển lại sau thao tác này.</p>
      {error && <p role="alert">{error}</p>}
      <div className="job-lifecycle-buttons"><button className={action==='COMPLETED'?'job-complete-button':undefined} type="submit" disabled={busy}>{busy?'Đang xử lý…':action==='COMPLETED'?'Xác nhận hoàn thành':'Xác nhận '+labels[action].toLowerCase()}</button><button type="button" disabled={busy} onClick={onClose}>Quay lại</button></div>
    </form>
  </dialog>;
}
export default function JobLifecycleActions({job,onChanged}) {
  const [action,setAction]=useState(null);
  if(!['RECRUITING','FILLED'].includes(job.status))return null;
  return <div className="job-lifecycle-buttons">
    {job.status==='RECRUITING'?<button onClick={()=>setAction('FILLED')}>Đóng tuyển</button>:<button className="job-complete-button" onClick={()=>setAction('COMPLETED')}>Xác nhận hoàn thành</button>}
    <button onClick={()=>setAction('CANCELLED')}>Hủy tin</button>
    {action && <Confirmation job={job} action={action} onClose={()=>setAction(null)} onChanged={onChanged}/>}
  </div>;
}
