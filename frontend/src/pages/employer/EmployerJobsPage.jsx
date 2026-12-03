import PageHeading from '../../components/PageHeading.jsx';
import {useEffect,useRef,useState} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {getEmployerJobs} from '../../api/jobApi.js';
import JobLifecycleActions from './JobLifecycleActions.jsx';
import '../../styles/employer-jobs.css';
const statuses = {RECRUITING:'Đang tuyển',FILLED:'Đã đóng tuyển',COMPLETED:'Đã hoàn thành',EXPIRED:'Đã hết hạn',CANCELLED:'Đã hủy'};
const moderation = {PENDING:'Chờ kiểm duyệt',APPROVED:'Đã duyệt',REJECTED:'Bị từ chối'};
const units = {HOUR:'giờ',DAY:'ngày',SHIFT:'ca',MONTH:'tháng'};
const money = value=>new Intl.NumberFormat('vi-VN',{maximumFractionDigits:2}).format(Number(value));
const date = value=>new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'short'}).format(new Date(value));
export default function EmployerJobsPage() {
  const location=useLocation(),navigate=useNavigate();
  const [filters,setFilters] = useState({status:'',moderation_status:'',page:1,size:20});
  const [result,setResult] = useState(null),[loading,setLoading] = useState(true),[error,setError] = useState(''),[refresh,setRefresh] = useState(0);
  const sequence = useRef(0);
  const [notice,setNotice]=useState(()=>location.state?.jobCreated===true?(location.state.jobCreatedApproved===true?'Tạo tin thành công, tin đã được duyệt':'Tạo tin thành công, chờ kiểm duyệt'):'');
  useEffect(()=>{
    if(location.state?.jobCreated!==true)return;
    const nextState={...location.state};delete nextState.jobCreated;delete nextState.jobCreatedApproved;
    navigate(location.pathname+location.search+location.hash,{replace:true,state:Object.keys(nextState).length?nextState:null});
  },[location,navigate]);
  const changed=message=>{setNotice(message);setRefresh(n=>n+1);};
  useEffect(()=>{
    const controller = new AbortController(),request = ++sequence.current;
    setLoading(true);setError('');
    getEmployerJobs(filters,{signal:controller.signal}).then(payload=>{
      if (controller.signal.aborted || request!==sequence.current) return;
      const last = Math.max(1,payload.meta.total_pages);
      if (filters.page>last) setFilters(current=>({...current,page:last}));
      else setResult(payload);
    }).catch(err=>{if (!controller.signal.aborted && request===sequence.current) setError(err.message);})
      .finally(()=>{if (!controller.signal.aborted && request===sequence.current) setLoading(false);});
    return ()=>controller.abort();
  },[filters,refresh]);
  const filter = (key,value)=>setFilters(current=>({...current,[key]:value,page:1}));
  return <main id="main-content" className="site-container employer-jobs-page">
    <PageHeading eyebrow="NHÀ TUYỂN DỤNG">Tin tuyển dụng của tôi</PageHeading>
    <p>Tin mới cần được kiểm duyệt trước khi xuất hiện công khai.</p>
    <div className="employer-job-actions"><Link className="primary-button" to="/employer/jobs/new">Tạo tin tuyển dụng</Link></div>
    {notice && <p role="status" className="employer-job-notice">{notice}</p>}
    <section className="employer-panel" aria-label="Danh sách tin của tôi">
      <div className="employer-job-filters employer-jobs-toolbar"><div className="employer-form-field"><label htmlFor="employer-job-status">Trạng thái tuyển dụng</label><select id="employer-job-status" value={filters.status} onChange={e=>filter('status',e.target.value)}><option value="">Tất cả trạng thái tuyển dụng</option>{Object.entries(statuses).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>
        <div className="employer-form-field"><label htmlFor="employer-job-moderation">Kiểm duyệt</label><select id="employer-job-moderation" value={filters.moderation_status} onChange={e=>filter('moderation_status',e.target.value)}><option value="">Tất cả kết quả kiểm duyệt</option>{Object.entries(moderation).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>
      </div>
      {loading?<p role="status">Đang tải tin tuyển dụng…</p>:error?<div role="alert"><p>{error}</p><button onClick={()=>setRefresh(n=>n+1)}>Thử lại danh sách</button></div>:result && <>
        <p className="employer-job-count"><strong>{result.meta.total_elements}</strong> tin tuyển dụng</p>
        {!result.data.length?<p>Không có tin tuyển dụng phù hợp.</p>:<ul className="employer-job-list">{result.data.map(job=><li className="employer-job-card" key={job.job_id}>
          <div className="employer-job-heading"><h2>{job.title}</h2><span className={'moderation-badge moderation-'+job.moderation_status.toLowerCase()}>{moderation[job.moderation_status]}</span></div>
          <p className="employer-job-meta">{statuses[job.status]} · {job.category.name}</p>
          <p>{money(job.salary_min)} – {money(job.salary_max)} ₫/{units[job.salary_unit]}</p>
          <p>{job.location_detail}, {job.city}</p><p className="employer-job-text">{job.work_time}</p>
          {job.moderation_status==='REJECTED' && <p className="employer-job-reason"><strong>Lý do từ chối: </strong>{job.moderation_reason}</p>}
          {job.moderated_at && <p>Kiểm duyệt: {date(job.moderated_at)}</p>}
          <p className="employer-job-meta">Mã tin {job.job_id} · Tạo lúc {date(job.created_at)}</p>
          <Link to={'/jobs/'+job.job_id}>Xem chi tiết và lịch ca</Link> · <Link to={'/employer/jobs/'+job.job_id+'/applications'}>Xem ứng viên</Link>{job.status==='RECRUITING' && <> · <Link to={'/employer/jobs/'+job.job_id+'/edit'}>Sửa tin</Link></>}
          <JobLifecycleActions job={job} onChanged={changed}/>
        </li>)}</ul>}
        <nav className="employer-job-pagination page-pagination" aria-label="Phân trang tin tuyển dụng"><button aria-label="Trang trước" disabled={filters.page<=1} onClick={()=>setFilters(current=>({...current,page:current.page-1}))}>←</button><span>Trang {result.meta.page} / {Math.max(1,result.meta.total_pages)}</span><button aria-label="Trang sau" disabled={filters.page>=result.meta.total_pages} onClick={()=>setFilters(current=>({...current,page:current.page+1}))}>→</button></nav>
      </>}
    </section>
  </main>;
}
