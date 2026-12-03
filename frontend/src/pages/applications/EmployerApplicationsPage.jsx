import PageHeading from '../../components/PageHeading.jsx';
import Breadcrumbs from '../../components/Breadcrumbs.jsx';
import ApplicationReviewLink from './ApplicationReviewLink.jsx';
import {useEffect,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {getJobApplications} from '../../api/applicationApi.js';
import {getJobById} from '../../api/jobApi.js';
import {salaryLabel,jobStatusLabels} from '../../components/JobCard.jsx';
import {applicationStatuses,applicationDate} from './ApplicationContent.jsx';
import '../../styles/applications.css';
function CandidateIcon({type}) {
  const paths={user:'M20 21v-2a7 7 0 0 0-14 0v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',calendar:'M7 3v4m10-4v4M3 10h18M7 14h2m3 0h2m3 0h1M7 17h2m3 0h2',cv:'M8 3h7l5 5v13H4V3h4m7 0v6h5M8 13h8m-8 4h6'};
  return <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{type==='calendar' && <rect x="3" y="5" width="18" height="16" rx="2"/>}<path d={paths[type]}/></svg>;
}
export default function EmployerApplicationsPage() {
  const {jobId}=useParams();
  const [filters,setFilters]=useState({status:'',page:1,size:20}),[result,setResult]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[reload,setReload]=useState(0);
  const [jobInfo,setJobInfo]=useState({loading:false,job:null,error:''}),[jobAttempt,retryJob]=useState(0),[candidateTotal,setCandidateTotal]=useState(null);
  const jobInfoAllowed=Boolean(result?.jobId===jobId && !error);
  const completedJob=jobInfoAllowed && jobInfo.job?.job_id===jobId && jobInfo.job.status==='COMPLETED';
  useEffect(()=>{
    if(!jobInfoAllowed){setJobInfo({loading:false,job:null,error:''});return;}
    const controller=new AbortController();setJobInfo({loading:true,job:null,error:''});
    getJobById(jobId,{signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted)setJobInfo({loading:false,job:data,error:''});}).catch(err=>{if(!controller.signal.aborted)setJobInfo({loading:false,job:null,error:err.message});});
    return ()=>controller.abort();
  },[jobId,jobInfoAllowed,jobAttempt]);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');
    getJobApplications(jobId,filters,{signal:controller.signal}).then(payload=>{
      if(controller.signal.aborted)return;
      if(filters.page>Math.max(1,payload.meta.total_pages))setFilters(f=>({...f,page:Math.max(1,payload.meta.total_pages)}));
      else {setResult({...payload,jobId});if(!filters.status)setCandidateTotal({jobId,count:payload.meta.total_elements});}
    }).catch(err=>{if(!controller.signal.aborted)setError(err.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[jobId,filters,reload]);
  return <main id="main-content" className="site-container application-page employer-applications-page">
    <PageHeading eyebrow="NHÀ TUYỂN DỤNG">Ứng viên của tin #{jobId}</PageHeading><Breadcrumbs items={[{label:'Quản lý tin tuyển dụng',to:'/employer/jobs'},{label:'Ứng viên của tin'}]}/>
    {jobInfoAllowed && <section className="candidate-job-summary" aria-label="Tin tuyển dụng" aria-busy={jobInfo.loading}>
      <h2>{jobInfo.job?.title||`Tin tuyển dụng #${jobId}`}</h2>
      <p className="candidate-job-meta">{jobInfo.job && salaryLabel(jobInfo.job)}{jobInfo.job && candidateTotal?.jobId===jobId && ' · '}{candidateTotal?.jobId===jobId && `${candidateTotal.count} ứng viên`}</p>
      {jobInfo.job && <p className={'candidate-job-status candidate-job-status-'+jobInfo.job.status.toLowerCase()}>{jobStatusLabels[jobInfo.job.status]}</p>}
      {jobInfo.error && <p role="alert">Chưa tải được thông tin tin tuyển dụng. <button type="button" onClick={()=>retryJob(n=>n+1)}>Thử lại thông tin tin</button></p>}
    </section>}
    <div className="application-list-filters"><label>Trạng thái đơn <select aria-label="Trạng thái đơn" value={filters.status} onChange={e=>setFilters(f=>({...f,status:e.target.value,page:1}))}><option value="">Tất cả trạng thái</option>{Object.entries(applicationStatuses).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <label>Số đơn mỗi trang <select aria-label="Số đơn mỗi trang" value={filters.size} onChange={e=>setFilters(f=>({...f,size:Number(e.target.value),page:1}))}>{[5,20,50,100].map(size=><option key={size} value={size}>{size}</option>)}</select></label></div>
    {loading?<p role="status">Đang tải ứng viên…</p>:error?<div role="alert"><p>{error}</p><button onClick={()=>setReload(n=>n+1)}>Thử lại</button></div>:result && <>
      <p>{result.meta.total_elements} đơn ứng tuyển</p>
      {!result.data.length?<p>Chưa có đơn ứng tuyển phù hợp.</p>:<ul className="application-history-list candidate-list">{result.data.map(a=>{
        const decidedStatus=a.status==='JOB_CANCELLED'?a.status_before_cancel:a.status;
        const decisionLabel=decidedStatus==='APPROVED'?'Được duyệt lúc':decidedStatus==='REJECTED'?'Bị từ chối lúc':'Quyết định lúc';
        return <li key={a.application_id} className="application-history-card candidate-card">
          <header className="candidate-heading"><span className="candidate-person-icon"><CandidateIcon type="user"/></span><div className="candidate-identity"><h2>{a.student.full_name}</h2>
            <div className="application-history-dates"><p>Ứng tuyển: <time dateTime={a.applied_at}>{applicationDate(a.applied_at)}</time></p>{a.decided_at && <p>{decisionLabel} <time dateTime={a.decided_at}>{applicationDate(a.decided_at)}</time></p>}</div>
          </div><span className={'candidate-status candidate-status-'+a.status.toLowerCase()} aria-label={`Trạng thái đơn: ${applicationStatuses[a.status]}`}>{applicationStatuses[a.status]}</span></header>
          <div className="candidate-facts"><p><CandidateIcon type="calendar"/><span>{a.selected_slots.length?`${a.selected_slots.length} ca đã đăng ký`:'Tin cũ chưa có lịch ca cấu trúc.'}</span></p><p><CandidateIcon type="cv"/><span>{a.cv===null?'Ứng viên không nộp CV':'Có đính kèm CV'}</span></p></div>
          <div className="application-history-actions"><Link className="secondary-button" aria-label={`Xem chi tiết đơn #${a.application_id}`} to={`/employer/applications/${a.application_id}`}>Xem chi tiết</Link>
            {completedJob && a.status==='APPROVED' && <ApplicationReviewLink className="primary-button application-review-button" applicationId={a.application_id} canReview reviewLabel="Đánh giá ứng viên"/>}
          </div>
        </li>;
      })}</ul>}
      <nav className="application-pagination page-pagination" aria-label="Phân trang ứng viên"><button aria-label="Trang trước" disabled={filters.page===1} onClick={()=>setFilters(f=>({...f,page:f.page-1}))}>←</button><span>Trang {result.meta.page} / {Math.max(1,result.meta.total_pages)}</span><button aria-label="Trang sau" disabled={filters.page>=result.meta.total_pages} onClick={()=>setFilters(f=>({...f,page:f.page+1}))}>→</button></nav>
    </>}
  </main>;
}
