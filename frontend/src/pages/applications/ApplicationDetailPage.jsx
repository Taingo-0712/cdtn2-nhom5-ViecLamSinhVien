import {useEffect,useRef,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {getApplication,decideApplication} from '../../api/applicationApi.js';
import ApplicationContent,{jobStatuses} from './ApplicationContent.jsx';
import {useAuth} from '../../auth/AuthContext.jsx';
import '../../styles/applications.css';
function ApplicationDecision({application:a,onSaved,onReload}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[stale,setStale]=useState(false),[late,setLate]=useState(null);
  const request=useRef(null),dialog=useRef(null),approve=useRef(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  useEffect(()=>{if(late)dialog.current.showModal();else if(dialog.current?.open)dialog.current.close();},[late]);
  async function decide(status,confirm=false) {
    if(request.current)return;
    const controller=new AbortController();request.current=controller;setBusy(true);setError('');
    try {
      const result=await decideApplication(a.application_id,{status,...(confirm?{confirm_late_approval:true}:{})},{signal:controller.signal});
      if(!controller.signal.aborted){setLate(null);onSaved(result.data);}
    } catch(err) {
      if(controller.signal.aborted)return;
      if(err.code==='LATE_APPROVAL_CONFIRMATION_REQUIRED')setLate(err.details);
      else {setLate(null);setError(err.message);if(err.status===409)setStale(true);}
    } finally {if(!controller.signal.aborted){request.current=null;setBusy(false);}}
  }
  function cancelLate() {if(busy)return;setLate(null);approve.current?.focus();}
  const disabled=busy || stale || a.status!=='PENDING' || a.job.status!=='RECRUITING';
  return <section className="application-decision" aria-label="Quyết định đơn ứng tuyển" aria-busy={busy}>
    <h3>Quyết định đơn ứng tuyển</h3><p>Quyết định áp dụng cho toàn bộ đơn và các ca đã chọn.</p>
    <div className="application-decision-actions"><button ref={approve} disabled={disabled} onClick={()=>decide('APPROVED')}>Duyệt đơn</button><button disabled={disabled} onClick={()=>decide('REJECTED')}>Từ chối đơn</button></div>
    {busy && <p role="status">Đang lưu quyết định…</p>}
    {error && <p role="alert">{error}</p>}
    {stale && <button onClick={onReload}>Tải lại đơn</button>}
    {a.status!=='PENDING' && <p>Đơn đã có kết quả, không thể quyết định lại.</p>}
    {a.status==='PENDING' && a.job.status!=='RECRUITING' && <p>Tin đã ngừng tuyển, không thể quyết định đơn.</p>}
    <dialog ref={dialog} className="application-late-dialog" aria-labelledby="late-title" onCancel={event=>{event.preventDefault();cancelLate();}}>
      <h2 id="late-title">Xác nhận duyệt muộn</h2><p>Có ca hoặc lần làm đã bắt đầu. Các lần bắt đầu trước hoặc đúng thời điểm duyệt không có hiệu lực; lịch sử ca vẫn được giữ.</p>
      <ul>{late?.map((detail,i)=><li key={i}>{detail.message}</li>)}</ul>
      <p>Chỉ những lần bắt đầu sau thời điểm duyệt mới có hiệu lực.</p>
      <div className="application-decision-actions"><button autoFocus disabled={busy} onClick={cancelLate}>Hủy thao tác</button><button disabled={busy} onClick={()=>decide('APPROVED',true)}>Xác nhận duyệt muộn</button></div>
    </dialog>
  </section>;
}
export default function ApplicationDetailPage() {
  const {applicationId}=useParams();
  const {user}=useAuth(),student=user.role==='STUDENT';
  const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reload,setReload]=useState(0),[now,setNow]=useState(Date.now());
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return ()=>clearInterval(timer);},[]);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');setData(null);setNotice('');
    getApplication(applicationId,{signal:controller.signal}).then(result=>{if(!controller.signal.aborted)setData(result.data);}).catch(err=>{if(!controller.signal.aborted)setError(err.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[applicationId,reload]);
  return <main id="main-content" className="site-container application-page"><h1>Đơn ứng tuyển #{applicationId}</h1><Link to={student?'/student/applications':'/employer/jobs'}>{student?'Về đơn ứng tuyển của tôi':'Về tin tuyển dụng của tôi'}</Link>
    {loading?<p role="status">Đang tải đơn ứng tuyển…</p>:error?<div role="alert"><p>{error}</p><button onClick={()=>setReload(n=>n+1)}>Thử lại</button></div>:data && <>
      <h2>{data.student.full_name}</h2><p>{data.job.title} · Trạng thái tin: {jobStatuses[data.job.status]}</p>
      {!student && <Link to={`/employer/jobs/${data.job_id}/applications`}>Về danh sách ứng viên</Link>}
      {student && <p><button onClick={()=>setReload(n=>n+1)}>Tải lại đơn</button></p>}<ApplicationContent key={'content-'+data.application_id} application={data} now={now}/>
      {notice && <p role="status">{notice}</p>}
      <p><Link to={`/${student?'student':'employer'}/applications/${data.application_id}/reviews`}>{data.status==='APPROVED' && data.job.status==='COMPLETED'?'Đánh giá hai chiều':'Xem đánh giá'}</Link></p>
      {!student && <ApplicationDecision key={'decision-'+data.application_id} application={data} onReload={()=>setReload(n=>n+1)} onSaved={value=>{setData(value);setNotice(value.status==='APPROVED'?'Đã duyệt đơn ứng tuyển.':'Đã từ chối đơn ứng tuyển.');}}/>}
    </>}
  </main>;
}
