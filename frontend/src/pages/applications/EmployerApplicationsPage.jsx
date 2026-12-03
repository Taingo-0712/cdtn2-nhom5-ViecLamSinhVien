import {useEffect,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {getJobApplications} from '../../api/applicationApi.js';
import ApplicationContent,{applicationStatuses} from './ApplicationContent.jsx';
import '../../styles/applications.css';
export default function EmployerApplicationsPage() {
  const {jobId}=useParams();
  const [filters,setFilters]=useState({status:'',page:1,size:20}),[result,setResult]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[reload,setReload]=useState(0),[now,setNow]=useState(Date.now());
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return ()=>clearInterval(timer);},[]);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');
    getJobApplications(jobId,filters,{signal:controller.signal}).then(payload=>{
      if(controller.signal.aborted)return;
      if(filters.page>Math.max(1,payload.meta.total_pages))setFilters(f=>({...f,page:Math.max(1,payload.meta.total_pages)}));
      else setResult(payload);
    }).catch(err=>{if(!controller.signal.aborted)setError(err.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[jobId,filters,reload]);
  return <main id="main-content" className="site-container application-page">
    <p className="section-kicker">NHÀ TUYỂN DỤNG</p><h1>Ứng viên của tin #{jobId}</h1><Link to="/employer/jobs">Về tin tuyển dụng của tôi</Link>
    <div className="application-list-filters"><label>Trạng thái đơn <select aria-label="Trạng thái đơn" value={filters.status} onChange={e=>setFilters(f=>({...f,status:e.target.value,page:1}))}><option value="">Tất cả trạng thái</option>{Object.entries(applicationStatuses).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <label>Số đơn mỗi trang <select aria-label="Số đơn mỗi trang" value={filters.size} onChange={e=>setFilters(f=>({...f,size:Number(e.target.value),page:1}))}>{[5,20,50,100].map(size=><option key={size} value={size}>{size}</option>)}</select></label>
      <button onClick={()=>setReload(n=>n+1)} disabled={loading}>Tải lại danh sách</button></div>
    {loading?<p role="status">Đang tải ứng viên…</p>:error?<div role="alert"><p>{error}</p><button onClick={()=>setReload(n=>n+1)}>Thử lại</button></div>:result && <>
      <p>{result.meta.total_elements} đơn ứng tuyển</p>
      {!result.data.length?<p>Chưa có đơn ứng tuyển phù hợp.</p>:<ul className="application-history-list">{result.data.map(a=><li key={a.application_id} className="application-history-card"><h2>{a.student.full_name}</h2><p>Mã đơn #{a.application_id}</p><ApplicationContent application={a} now={now}/><p><Link to={`/employer/applications/${a.application_id}`}>Xem chi tiết đơn #{a.application_id}</Link></p></li>)}</ul>}
      <nav className="application-pagination" aria-label="Phân trang ứng viên"><button disabled={filters.page===1} onClick={()=>setFilters(f=>({...f,page:f.page-1}))}>Trang trước</button><span>Trang {result.meta.page} / {Math.max(1,result.meta.total_pages)}</span><button disabled={filters.page>=result.meta.total_pages} onClick={()=>setFilters(f=>({...f,page:f.page+1}))}>Trang sau</button></nav>
    </>}
  </main>;
}
