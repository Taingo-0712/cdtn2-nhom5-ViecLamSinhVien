import PageHeading from '../../components/PageHeading.jsx';
import Breadcrumbs from '../../components/Breadcrumbs.jsx';
import {useEffect,useRef,useState} from 'react';
import {useNavigate,useParams} from 'react-router-dom';
import {getApplication,decideApplication} from '../../api/applicationApi.js';
import ApplicationContent from './ApplicationContent.jsx';
import StudentApplicationDetails from './StudentApplicationDetails.jsx';
import ApplicationReviewLink from './ApplicationReviewLink.jsx';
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
    <div className="application-decision-actions"><button className="application-reject-button" disabled={disabled} onClick={()=>decide('REJECTED')}>Từ chối đơn</button><button className="application-approve-button" ref={approve} disabled={disabled} onClick={()=>decide('APPROVED')}>Duyệt đơn</button></div>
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
  const {applicationId}=useParams(),navigate=useNavigate();
  const {user}=useAuth(),student=user.role==='STUDENT';
  const resultDialog=useRef(null);
  const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reload,setReload]=useState(0),[now,setNow]=useState(Date.now());
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return ()=>clearInterval(timer);},[]);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');setData(null);setNotice('');
    getApplication(applicationId,{signal:controller.signal}).then(result=>{if(!controller.signal.aborted)setData(result.data);}).catch(err=>{if(!controller.signal.aborted)setError(err.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[applicationId,reload]);
  useEffect(()=>{
    if(student || !notice || data?.application_id!==applicationId || !['APPROVED','REJECTED'].includes(data.status))return;
    const popup=resultDialog.current;
    popup.showModal();
    const timer=setTimeout(()=>navigate(`/employer/jobs/${data.job_id}/applications`,{replace:true}),1500);
    return ()=>{clearTimeout(timer);popup.close();};
  },[student,notice,data,applicationId,navigate]);
  if(student)return <main id="main-content" className="site-container application-page student-application-detail">
    <PageHeading>Chi tiết đơn ứng tuyển</PageHeading>
    <Breadcrumbs items={[{label:'Đơn ứng tuyển của tôi',to:'/student/applications'},{label:'Chi tiết đơn ứng tuyển'}]}/>
    <section className="application-detail-card" aria-label="Thông tin đơn ứng tuyển">
      <header className="application-detail-header"><p>Mã đơn: #{applicationId}</p></header>
      {loading?<p role="status">Đang tải đơn ứng tuyển…</p>:error?<div role="alert"><p>{error}</p><button onClick={()=>setReload(n=>n+1)}>Thử lại</button></div>:data && <StudentApplicationDetails key={data.application_id} application={data} now={now}/>}
    </section>
  </main>;
  return <main id="main-content" className="site-container application-page employer-application-detail-page"><PageHeading>Chi tiết đơn ứng tuyển</PageHeading>
    <Breadcrumbs items={[{label:'Quản lý tin tuyển dụng',to:'/employer/jobs'},{label:'Ứng viên của tin',to:data?`/employer/jobs/${data.job_id}/applications`:undefined},{label:'Chi tiết đơn ứng tuyển'}]}/>
    <section className="application-detail-content application-detail-card employer-application-detail" aria-label="Thông tin đơn ứng tuyển">
    {loading?<p role="status">Đang tải đơn ứng tuyển…</p>:error?<div role="alert"><p>{error}</p><button onClick={()=>setReload(n=>n+1)}>Thử lại</button></div>:data && <>
      <ApplicationContent key={'content-'+data.application_id} application={data} now={now}/>
      <p className="employer-application-review"><ApplicationReviewLink applicationId={data.application_id} canReview={data.status==='APPROVED' && data.job.status==='COMPLETED'} reviewLabel="Đánh giá hai chiều"/></p>
      <ApplicationDecision key={'decision-'+data.application_id} application={data} onReload={()=>setReload(n=>n+1)} onSaved={value=>{setData(value);setNotice(value.status==='APPROVED'?'Đã duyệt đơn ứng tuyển.':'Đã từ chối đơn ứng tuyển.');}}/>
    </>}
    </section>
    <dialog ref={resultDialog} className="application-result-dialog" aria-labelledby="application-decision-notice" onCancel={event=>event.preventDefault()}>
      <span className="application-result-icon" aria-hidden="true">✓</span>
      <p id="application-decision-notice" role="status" tabIndex={-1} autoFocus>{notice}</p>
    </dialog>
  </main>;
}
