import PageHeading from '../../components/PageHeading.jsx';
import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {getStudentApplications} from '../../api/applicationApi.js';
import {applicationStatuses,applicationDate} from './ApplicationContent.jsx';
import '../../styles/applications.css';
export default function StudentApplicationsPage() {
  const [filters,setFilters]=useState({status:'',page:1,size:20}),[result,setResult]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[reload,setReload]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');
    getStudentApplications(filters,{signal:controller.signal}).then(payload=>{
      if(controller.signal.aborted)return;
      if(filters.page>Math.max(1,payload.meta.total_pages))setFilters(f=>({...f,page:Math.max(1,payload.meta.total_pages)}));
      else setResult(payload);
    }).catch(err=>{if(!controller.signal.aborted)setError(err.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[filters,reload]);
  return <main id="main-content" className="site-container application-page student-applications-page">
    <PageHeading eyebrow="SINH VIÊN">Đơn ứng tuyển của tôi</PageHeading>
    <div className="application-list-filters"><label>Trạng thái đơn <select aria-label="Trạng thái đơn" value={filters.status} onChange={e=>setFilters(f=>({...f,status:e.target.value,page:1}))}><option value="">Tất cả trạng thái</option>{Object.entries(applicationStatuses).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <label>Số đơn mỗi trang <select aria-label="Số đơn mỗi trang" value={filters.size} onChange={e=>setFilters(f=>({...f,size:Number(e.target.value),page:1}))}>{[5,20,50,100].map(size=><option key={size} value={size}>{size}</option>)}</select></label></div>
    {loading?<p role="status">Đang tải đơn ứng tuyển…</p>:error?<div role="alert"><p>{error}</p><button onClick={()=>setReload(n=>n+1)}>Thử lại</button></div>:result && <>
      <p>{result.meta.total_elements} đơn ứng tuyển</p>
      {!result.data.length?<p>Chưa có đơn ứng tuyển phù hợp.</p>:<ul className="application-history-list">{result.data.map(a=>{
        const decidedStatus=a.status==='JOB_CANCELLED'?a.status_before_cancel:a.status;
        const decisionLabel=decidedStatus==='APPROVED'?'Được duyệt lúc':decidedStatus==='REJECTED'?'Bị từ chối lúc':'Quyết định lúc';
        return <li key={a.application_id} className="application-history-card">
          <header className="application-history-heading"><h2>{a.job.title}</h2><span className="application-status-badge" aria-label={`Trạng thái đơn: ${applicationStatuses[a.status]}`}>{applicationStatuses[a.status]}</span></header>
          <div className="application-history-dates"><p>Nộp lúc <time dateTime={a.applied_at}>{applicationDate(a.applied_at)}</time></p>{a.decided_at && <p>{decisionLabel} <time dateTime={a.decided_at}>{applicationDate(a.decided_at)}</time></p>}</div>
          <div className="application-history-actions"><Link className="secondary-button" aria-label={`Xem chi tiết đơn #${a.application_id}`} to={`/student/applications/${a.application_id}`}>Xem chi tiết</Link></div>
        </li>;
      })}</ul>}
      <nav className="application-pagination page-pagination" aria-label="Phân trang đơn ứng tuyển"><button aria-label="Trang trước" disabled={filters.page===1} onClick={()=>setFilters(f=>({...f,page:f.page-1}))}>←</button><span>Trang {result.meta.page} / {Math.max(1,result.meta.total_pages)}</span><button aria-label="Trang sau" disabled={filters.page>=result.meta.total_pages} onClick={()=>setFilters(f=>({...f,page:f.page+1}))}>→</button></nav>
    </>}
  </main>;
}
