import PageHeading from '../../components/PageHeading.jsx';
import Breadcrumbs from '../../components/Breadcrumbs.jsx';
import {useEffect,useRef,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {getJobById} from '../../api/jobApi.js';
import {getAvailability} from '../../api/availabilityApi.js';
import {applyToJob} from '../../api/applicationApi.js';
import {useAuth} from '../../auth/AuthContext.jsx';
import {canChooseSlot,slotMatchesAvailability} from './applicationRules.js';
import JobSchedule from '../../components/JobSchedule.jsx';
import '../../styles/applications.css';
const days=['Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy','Chủ nhật'];
const dateTime=value=>new Intl.DateTimeFormat('vi-VN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(value));
function slotLabel(job,s) {return job.schedule_type==='WEEKLY'?`${days[s.day_of_week-1]} · ${s.start_time} – ${s.end_time}${s.end_time<s.start_time?' · Qua đêm, kết thúc ngày kế tiếp':''}`:`${dateTime(s.start_at)} – ${dateTime(s.end_at)}`;}
export default function ApplyPage() {
  const {jobId}=useParams(),{token}=useAuth(),busy=useRef(false),fileInput=useRef(null);
  const [state,setState]=useState({loading:true}),[attempt,retry]=useState(0),[ids,setIds]=useState([]),[file,setFile]=useState(null),[confirmed,confirm]=useState(false),[sending,setSending]=useState(false),[error,setError]=useState(null),[result,setResult]=useState(null),[clock,setClock]=useState({offset:0,now:new Date()});
  useEffect(()=>{const t=setInterval(()=>setClock(c=>({...c,now:new Date(Date.now()+c.offset)})),1000);return()=>clearInterval(t);},[]);
  useEffect(()=>{
    const c=new AbortController();setState({loading:true,availability:null});setIds([]);confirm(false);setFile(null);setResult(null);setError(null);if(fileInput.current)fileInput.current.value='';
    // Availability only supplies a warning; it must never delay the form or
    // move the job clock backwards when its response arrives later.
    getJobById(jobId,{signal:c.signal}).then(r=>{if(!c.signal.aborted){setState(current=>({...current,loading:false,job:r.data,error:null}));setClock({offset:r.serverTime-Date.now(),now:new Date(r.serverTime)});}}).catch(e=>{if(!c.signal.aborted)setState({error:e});});
    getAvailability({signal:c.signal}).then(r=>{if(!c.signal.aborted)setState(current=>({...current,availability:r.data.slots}));}).catch(()=>{/* httpClient still invalidates locked/expired sessions. */});
    return()=>c.abort();
  },[jobId,token,attempt]);
  const {job,availability}=state,now=clock.now;
  const open=job?.status==='RECRUITING' && job.moderation_status==='APPROVED' && (job.schedule_type===null || job.time_slots.some(s=>canChooseSlot(job,s,now)));
  const chosen=job?.time_slots.filter(s=>ids.includes(s.job_slot_id))||[];
  const invalid=chosen.some(s=>!canChooseSlot(job,s,now));
  const mismatch=availability?.length>0 && chosen.some(s=>!slotMatchesAvailability(s,job.schedule_type,availability));
  const allMismatch=availability?.length>0 && job?.schedule_mode==='ALL' && job.time_slots.some(s=>canChooseSlot(job,s,now) && !slotMatchesAvailability(s,job.schedule_type,availability));
  function pickFile(e) {
    const value=e.target.files[0]||null;setError(null);setFile(null);confirm(false);
    if(value && (!value.size || value.size>5242880 || value.type!=='application/pdf')){e.target.value='';setError(new Error(!value.size?'CV không được rỗng.':value.size>5242880?'CV tối đa 5 MiB.':'Vui lòng chọn file PDF.'));return;}
    setFile(value);
  }
  async function submit(e) {
    e.preventDefault();if(busy.current)return;
    if(!open || invalid || job.time_slots.length && !ids.length || !confirmed){setError(new Error('Kiểm tra ca còn đăng ký và xác nhận trước khi gửi.'));return;}
    busy.current=true;setSending(true);setError(null);
    try {const r=await applyToJob(jobId,ids,file);setResult(r.data);setFile(null);if(fileInput.current)fileInput.current.value='';}
    catch(e) {setError(e);confirm(false);}
    finally {busy.current=false;setSending(false);}
  }
  return <main id="main-content" className="site-container application-page apply-page"><PageHeading>Ứng tuyển công việc</PageHeading><Breadcrumbs items={[{label:'Trang chủ',to:'/'},{label:'Chi tiết tin tuyển dụng',to:'/jobs/'+jobId},{label:'Ứng tuyển công việc'}]}/>
    {state.loading && <p role="status">Đang tải lại tin và lịch ca…</p>}
    {state.error && <div role="alert"><p>{state.error.message}</p><button className="secondary-button" onClick={()=>retry(n=>n+1)}>Tải lại</button></div>}
    {result?<section className="detail-panel" role="status"><h2>Đã gửi đơn ứng tuyển</h2>
      <div className="apply-result-info"><p>Mã đơn: {result.application_id}</p><p>Trạng thái: Chờ xét duyệt (PENDING)</p><p>CV: {result.cv?result.cv.original_name:'Không nộp CV'}</p></div>
      <JobSchedule job={{...job,time_slots:result.selected_slots}} now={now}/>
      <div className="apply-result-actions"><Link className="primary-button" to={`/student/applications/${result.application_id}`}>Xem kết quả đơn ứng tuyển</Link><Link className="primary-button" to="/">Khám phá cơ hội khác</Link></div>
    </section>:job && <><h2 className="apply-job-title">{job.title}</h2>
      {!open?<div role="alert" className="detail-panel"><p>Tin hiện không còn nhận đơn ứng tuyển.</p><button className="secondary-button" onClick={()=>retry(n=>n+1)}>Tải lại tin và ca</button></div>:<form className="detail-panel apply-form" onSubmit={submit}>
        <fieldset disabled={sending}><legend>1. Chọn ca đăng ký</legend><p className="application-hint">Chọn một hoặc nhiều ca còn đăng ký. Bạn có thể ứng tuyển chỉ một phần lịch.</p>
          {!job.time_slots.length && <p>Tin cũ chưa có lịch ca cấu trúc. Bạn vẫn có thể ứng tuyển mà không chọn ca.</p>}
          <div className="application-slots">{job.time_slots.map(s=>{const enabled=canChooseSlot(job,s,now);return <label key={s.job_slot_id} className={!enabled?'slot-unavailable':''}><input type="checkbox" checked={ids.includes(s.job_slot_id)} disabled={!enabled} onChange={e=>{setIds(old=>e.target.checked?[...old,s.job_slot_id]:old.filter(id=>id!==s.job_slot_id));confirm(false);}}/><span>{slotLabel(job,s)}{!enabled && <strong> · Đã bắt đầu hoặc hết hiệu lực</strong>}</span></label>;})}</div>
          {invalid && <div role="alert"><p>Có ca vừa hết giờ đăng ký. Vui lòng tải lại tin để chọn ca tương lai.</p><button type="button" className="secondary-button" onClick={()=>retry(n=>n+1)}>Tải lại tin và ca</button></div>}
          {(mismatch || allMismatch) && <p className="application-warning">{mismatch?'Ca đã chọn không khớp trọn lịch rảnh của bạn. Bạn vẫn được gửi đơn nếu có thể sắp xếp thời gian.':'Lịch rảnh của bạn chưa khớp tất cả ca của tin. Bạn vẫn có thể chọn một phần lịch và gửi đơn.'}</p>}
          {availability===null && <p>Chưa tải được lịch rảnh để đối chiếu. Bạn vẫn có thể chủ động chọn ca và ứng tuyển.</p>}
        </fieldset>
        <fieldset disabled={sending}><legend>2. CV PDF (tùy chọn)</legend><label className="application-hint" htmlFor="cv">Có thể bỏ qua CV · PDF không rỗng, tối đa 5 MiB</label><input ref={fileInput} id="cv" name="cv" type="file" accept="application/pdf,.pdf" onChange={pickFile}/>{file && <p>{file.name} <button type="button" className="secondary-button" onClick={()=>{setFile(null);fileInput.current.value='';confirm(false);}}>Bỏ CV</button></p>}</fieldset>
        <label className="application-confirm"><input type="checkbox" checked={confirmed} disabled={sending} onChange={e=>confirm(e.target.checked)}/><span>Tôi xác nhận các ca đăng ký và {file?'CV đã chọn':'gửi đơn không kèm CV'}.</span></label>
        {error && <div role="alert"><p>{error.message}</p>{['SHIFT_ALREADY_STARTED','JOB_NOT_RECRUITING','JOB_NOT_FOUND'].includes(error.code) && <button type="button" className="secondary-button" onClick={()=>retry(n=>n+1)}>Tải lại tin và ca</button>}</div>}
        <button className="primary-button" disabled={sending || !confirmed || invalid || (job.time_slots.length>0 && !ids.length) || error?.code==='APPLICATION_ALREADY_EXISTS'}>{sending?'Đang gửi đơn…':'Gửi đơn ứng tuyển'}</button>
      </form>}</>}
  </main>;
}
