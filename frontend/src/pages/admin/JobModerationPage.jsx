import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {getAdminJobs,getAdminJob,moderateJob} from '../../api/adminApi.js';
import JobSchedule from '../../components/JobSchedule.jsx';
import '../../styles/admin-users.css';
import '../../styles/employer-jobs.css';
import '../../styles/job-moderation.css';
const moderation = {PENDING:'Chờ kiểm duyệt',APPROVED:'Đã duyệt',REJECTED:'Bị từ chối'};
const statuses = {RECRUITING:'Đang tuyển',FILLED:'Đã đóng tuyển',COMPLETED:'Đã hoàn thành',EXPIRED:'Đã hết hạn',CANCELLED:'Đã hủy'};
const units = {HOUR:'giờ',DAY:'ngày',SHIFT:'ca',MONTH:'tháng'};
const date = value=>new Intl.DateTimeFormat('vi-VN',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(value));
function ModerationDetail({id,onClose,onSaved,onChanged}) {
  const dialog = useRef(null), [job,setJob] = useState(null), [loading,setLoading] = useState(true), [error,setError] = useState('');
  const [reason,setReason] = useState(''), [busy,setBusy] = useState(false), [refresh,setRefresh] = useState(0), [stale,setStale] = useState(false);
  const [now,setNow] = useState(new Date());
  useEffect(()=>{const element=dialog.current;element.showModal();return ()=>element.close();},[]);
  useEffect(()=>{
    const controller = new AbortController();
    setLoading(true);setError('');setJob(null);setReason('');setStale(false);
    getAdminJob(id,{signal:controller.signal,onResponse:response=>{
      if(!controller.signal.aborted && response.headers.get('Date'))setNow(new Date(response.headers.get('Date')));
    }}).then(payload=>{if(!controller.signal.aborted)setJob(payload.data);})
      .catch(err=>{if(!controller.signal.aborted)setError(err.message);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[id,refresh]);
  async function decide(status) {
    if(busy || stale || !job || job.moderation_status!=='PENDING')return;
    if(status==='REJECTED' && (!reason.trim() || reason.trim().length>1000)) {setError('Nhập lý do từ chối từ 1 đến 1.000 ký tự.');return;}
    setBusy(true);setError('');
    try {
      await moderateJob(id,{moderation_status:status,...(status==='REJECTED'?{moderation_reason:reason.trim()}:{})});
      onSaved(`Đã ${status==='APPROVED'?'duyệt':'từ chối'} tin “${job.title}”.`);
    } catch(err) {
      if(['MODERATION_ALREADY_DECIDED','JOB_NOT_MODERATABLE','JOB_NOT_FOUND'].includes(err.code)) {
        setStale(true);onChanged();
        setError(err.code==='MODERATION_ALREADY_DECIDED'?'Tin đã có quyết định kiểm duyệt. Tải lại chi tiết để xem kết quả hiện tại.':'Tin không còn đủ điều kiện duyệt hoặc không tồn tại. Tải lại chi tiết trước khi tiếp tục.');
      } else setError(err.message);
    } finally {setBusy(false);}
  }
  return <dialog ref={dialog} className="moderation-dialog" aria-labelledby="moderation-title" onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
    <div className="moderation-dialog-heading"><h2 id="moderation-title">Chi tiết kiểm duyệt</h2><button className="admin-secondary" disabled={busy} onClick={onClose}>Đóng chi tiết</button></div>
    {loading?<p role="status">Đang tải chi tiết…</p>:<>
      {job && <article aria-busy={busy}>
        <h3>{job.title}</h3><p><strong>Nhà tuyển dụng: </strong>{job.employer.display_name} · Mã {job.employer.user_id}</p>
        <p><span className={'moderation-badge moderation-'+job.moderation_status.toLowerCase()}>{moderation[job.moderation_status]}</span> · {statuses[job.status]}</p>
        <p><strong>Ngành nghề: </strong>{job.category.name}</p>
        <p><strong>Mức lương: </strong>{job.salary_min} – {job.salary_max} ₫/{units[job.salary_unit]}</p>
        <p><strong>Địa điểm: </strong>{job.location_detail}, {job.city}</p>
        <p>Mã tỉnh: {job.province_code || 'Chưa có'} · Mã phường/xã: {job.ward_code || 'Chưa có'}</p>
        <h4>Nội dung tuyển dụng</h4><p className="moderation-text">{job.description}</p>
        <h4>Thời gian làm việc</h4><p className="moderation-text">{job.work_time}</p><JobSchedule job={job} now={now}/>
        <p>Mã tin {job.job_id} · Tạo lúc {date(job.created_at)}</p>
        {job.cancel_reason && <p><strong>Lý do hủy: </strong>{job.cancel_reason}</p>}
        {job.moderated_at && <p>Kiểm duyệt lúc {date(job.moderated_at)} · Người xử lý: {job.moderated_by}</p>}
        {job.moderation_reason && <p className="employer-job-reason"><strong>Lý do từ chối: </strong>{job.moderation_reason}</p>}
        {job.moderation_status==='PENDING' && <section className="moderation-decision" aria-label="Quyết định kiểm duyệt">
          <label htmlFor="moderation-reason">Lý do từ chối (bắt buộc khi từ chối)</label><textarea id="moderation-reason" rows={4} maxLength={1000} value={reason} disabled={busy || stale} onChange={e=>{setReason(e.target.value);setError('');}}/>
          <div className="admin-actions"><button disabled={busy || stale} onClick={()=>decide('APPROVED')}>{busy?'Đang lưu…':'Duyệt tin'}</button><button className="admin-danger" disabled={busy || stale} onClick={()=>decide('REJECTED')}>Từ chối tin</button></div>
        </section>}
      </article>}
      {error && <p role="alert" className="admin-error">{error}</p>}
      <button className="admin-secondary" disabled={busy} onClick={()=>setRefresh(n=>n+1)}>Tải lại chi tiết</button>
    </>}
  </dialog>;
}
export default function JobModerationPage() {
  const [filters,setFilters] = useState({moderation_status:'PENDING',status:'',page:1,size:20});
  const [result,setResult] = useState(null), [loading,setLoading] = useState(true), [error,setError] = useState('');
  const [selected,setSelected] = useState(null), [notice,setNotice] = useState(''), [refresh,setRefresh] = useState(0);
  const sequence = useRef(0);
  useEffect(()=>{
    const controller = new AbortController(),request = ++sequence.current;
    setLoading(true);setError('');
    const query = {...filters};
    if(!query.moderation_status) {delete query.moderation_status;query.scope='all';}
    getAdminJobs(query,{signal:controller.signal}).then(payload=>{
      if(controller.signal.aborted || request!==sequence.current)return;
      const last = Math.max(1,payload.meta.total_pages);
      if(filters.page>last)setFilters(current=>({...current,page:last}));
      else setResult(payload);
    }).catch(err=>{if(!controller.signal.aborted && request===sequence.current)setError(err.message);})
      .finally(()=>{if(!controller.signal.aborted && request===sequence.current)setLoading(false);});
    return ()=>controller.abort();
  },[filters,refresh]);
  function filter(key,value) {setFilters(current=>({...current,[key]:value,page:1}));setNotice('');}
  return <main id="main-content" className="site-container employer-jobs-page">
    <p className="section-kicker">QUẢN TRỊ</p><h1>Kiểm duyệt tin tuyển dụng</h1><p>Xem nội dung và lịch ca trước khi duyệt hoặc từ chối tin.</p><p><Link to="/admin">Về tài khoản quản trị</Link></p>
    <section className="employer-panel" aria-label="Danh sách kiểm duyệt">
      <div className="employer-job-filters">
        <div className="employer-form-field"><label htmlFor="moderation-filter">Kiểm duyệt</label><select id="moderation-filter" value={filters.moderation_status} onChange={e=>filter('moderation_status',e.target.value)}><option value="">Tất cả kết quả kiểm duyệt</option>{Object.entries(moderation).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>
        <div className="employer-form-field"><label htmlFor="lifecycle-filter">Trạng thái tuyển dụng</label><select id="lifecycle-filter" value={filters.status} onChange={e=>filter('status',e.target.value)}><option value="">Tất cả trạng thái tuyển dụng</option>{Object.entries(statuses).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>
        <button disabled={loading} onClick={()=>setRefresh(n=>n+1)}>Tải lại danh sách</button>
      </div>
      {notice && <p role="status" className="admin-notice">{notice}</p>}
      {loading?<p role="status">Đang tải tin kiểm duyệt…</p>:error?<div role="alert"><p>{error}</p><button onClick={()=>setRefresh(n=>n+1)}>Thử lại danh sách</button></div>:result && <>
        <p>{result.meta.total_elements} tin tuyển dụng</p>
        {!result.data.length?<p>Không có tin tuyển dụng phù hợp.</p>:<ul className="employer-job-list">{result.data.map(job=><li key={job.job_id} className="employer-job-card">
          <div className="employer-job-heading"><h2>{job.title}</h2><span className={'moderation-badge moderation-'+job.moderation_status.toLowerCase()}>{moderation[job.moderation_status]}</span></div>
          <p>{job.employer.display_name} · {job.category.name}</p><p>{statuses[job.status]} · {job.location_detail}, {job.city}</p>
          <p>Mã tin {job.job_id} · Tạo lúc {date(job.created_at)}</p>
          {job.moderation_reason && <p className="employer-job-reason">Lý do từ chối: {job.moderation_reason}</p>}
          <button onClick={()=>{setSelected(job.job_id);setNotice('');}} aria-label={'Xem kiểm duyệt '+job.title}>Xem nội dung và lịch ca</button>
        </li>)}</ul>}
        <nav className="employer-job-pagination" aria-label="Phân trang kiểm duyệt"><button disabled={filters.page<=1} onClick={()=>setFilters(current=>({...current,page:current.page-1}))}>Trang trước</button><span>Trang {result.meta.page} / {Math.max(1,result.meta.total_pages)}</span><button disabled={filters.page>=result.meta.total_pages} onClick={()=>setFilters(current=>({...current,page:current.page+1}))}>Trang sau</button></nav>
      </>}
    </section>
    {selected && <ModerationDetail key={selected} id={selected} onClose={()=>setSelected(null)} onChanged={()=>setRefresh(n=>n+1)} onSaved={message=>{setSelected(null);setNotice(message);setRefresh(n=>n+1);}}/>}
  </main>;
}
