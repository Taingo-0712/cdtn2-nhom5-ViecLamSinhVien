import {useEffect,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import Breadcrumbs from '../../components/Breadcrumbs.jsx';
import {getJobById} from '../../api/jobApi.js';
import {EmployerMark,salaryLabel,dateLabel,jobStatusLabels} from '../../components/JobCard.jsx';
import JobSchedule from '../../components/JobSchedule.jsx';
import {useAuth} from '../../auth/AuthContext.jsx';
import {loginUrl} from '../../auth/returnTo.js';
export default function JobDetailPage() {
  const {user,token}=useAuth();
  const {jobId}=useParams();const [state,setState]=useState({loading:true,job:null,error:null});const [attempt,retry]=useState(0);const [offset,setOffset]=useState(0);const [now,setNow]=useState(()=>new Date());
  useEffect(()=>{setNow(new Date(Date.now()+offset));const timer=setInterval(()=>setNow(new Date(Date.now()+offset)),1000);return()=>clearInterval(timer);},[offset]);
  useEffect(()=>{const controller=new AbortController();setState({loading:true,job:null,error:null});getJobById(jobId,{signal:controller.signal}).then(({data,serverTime})=>{if(!controller.signal.aborted){setOffset(serverTime-Date.now());setState({loading:false,job:data,error:null});}}).catch(error=>{if(!controller.signal.aborted)setState({loading:false,job:null,error});});return()=>controller.abort();},[jobId,attempt,token]);
  const {job,error,loading}=state;
  const descriptionItems=job?job.description.split(/\r\n|\r|\n/).filter(line=>line.trim()):[];
  return <main id="main-content" className="site-container detail-page"><Breadcrumbs items={[{label:'Trang chủ',to:'/'},{label:'Chi tiết cơ hội'}]}/>
    {loading && <div className="result-message" role="status">Đang tải chi tiết tin tuyển dụng…</div>}
    {error && <div className="result-message" role="alert"><span className="message-icon" aria-hidden="true">⌕</span><h1>{error.status===404?'Không tìm thấy tin tuyển dụng':'Chưa tải được tin tuyển dụng'}</h1><p>{error.status===404?'Tin không tồn tại hoặc hiện chưa được phép công khai.':'Vui lòng kiểm tra kết nối và thử lại.'}</p>{error.status!==404 && <button className="secondary-button" onClick={()=>retry(n=>n+1)}>Thử lại</button>}<Link className="primary-button" to="/">Khám phá cơ hội khác →</Link></div>}
    {job && <><header className="detail-header"><EmployerMark name={job.employer.display_name}/><div><p className="section-kicker">{job.category.name}</p><h1>{job.title}</h1><p className="muted">{job.employer.display_name} <span aria-hidden="true">·</span> {job.city}</p></div><span className={`job-status status-${job.status.toLowerCase()}`}>{jobStatusLabels[job.status]}</span></header>
      <div className="detail-layout"><div className="detail-content"><section className="detail-panel"><span className="panel-number">01 / CÔNG VIỆC</span><h2>Một chút về cơ hội này</h2>
        <ul className="job-description-list">{descriptionItems.map((line,index)=><li key={index}><span className="task-check" aria-hidden="true">✓</span><span className="preserve-lines">{line}</span></li>)}</ul>
      </section><section className="detail-panel"><span className="panel-number">02 / THỜI GIAN</span><h2>Lịch làm việc</h2><JobSchedule job={job} now={now}/><h3>Mô tả thời gian làm việc</h3><p className="preserve-lines">{job.work_time}</p></section><section className="detail-panel"><span className="panel-number">03 / ĐỊA ĐIỂM</span><h2>Nơi bạn sẽ làm việc</h2><p>{job.location_detail}</p><p className="muted">{job.city}</p></section>{job.status==='CANCELLED' && job.cancel_reason && <section className="detail-panel"><h2>Lý do hủy tin</h2><p className="preserve-lines">{job.cancel_reason}</p></section>}</div>
      <aside className="detail-aside"><section className="detail-summary"><p className="section-kicker">THÔNG TIN NHANH</p><p className="salary-caption">Mức lương đăng tuyển</p><h2>{salaryLabel(job)}</h2><dl><div><dt>Nhà tuyển dụng</dt><dd>{job.employer.display_name}</dd></div><div><dt>Hình thức lịch</dt><dd>{job.schedule_type==='WEEKLY'?'Hằng tuần':job.schedule_type==='ONE_TIME'?'Theo ngày cụ thể':'Chưa có lịch ca cấu trúc'}</dd></div><div><dt>Ngày đăng</dt><dd>{dateLabel(job.created_at)}</dd></div><div><dt>Trạng thái</dt><dd>{jobStatusLabels[job.status]}</dd></div></dl>
        {!user && job.status==='RECRUITING' && <Link className="primary-button apply-login" to={loginUrl('/jobs/'+jobId)}>Đăng nhập để ứng tuyển →</Link>}
        {user?.role==='STUDENT' && job.status==='RECRUITING' && job.moderation_status==='APPROVED' && <Link className="primary-button apply-login" to={'/jobs/'+jobId+'/apply'}>Chọn ca và ứng tuyển →</Link>}
        {user && user.role!=='STUDENT' && <div className="apply-note">Chỉ tài khoản sinh viên được ứng tuyển.</div>}
        <Link className="secondary-button" to="/#co-hoi">← Xem cơ hội khác</Link>
      </section></aside></div></>}
  </main>;
}
