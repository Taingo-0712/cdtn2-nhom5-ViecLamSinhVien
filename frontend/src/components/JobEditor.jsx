import {useEffect,useId,useRef,useState} from 'react';
import LocationSelector from './LocationSelector.jsx';
import {getJobCategories} from '../api/jobApi.js';
import '../styles/employer-jobs.css';
import ScheduleEditor from './ScheduleEditor.jsx';
import JobSchedule from './JobSchedule.jsx';
export default function JobEditor({job,onSave,editLocked=false}) {
  const id=useId();
  const [form,setForm] = useState({title:'',description:'',work_time:'',salary_min:'',salary_max:'',salary_unit:'HOUR',province_code:'',ward_code:'',location_detail:'',schedule_type:'WEEKLY',schedule_mode:'ANY',schedule_start_date:'',schedule_end_date:null,time_slots:[{day_of_week:1,start_time:'08:00',end_time:'12:00'}],...job,category_id:job?.category.category_id??''});
  const [busy,setBusy]=useState(false),[error,setError]=useState(null),[saved,setSaved]=useState(null),[locked,setLocked]=useState(editLocked);
  const saving=useRef(false);
  const successNotice=useRef(null);
  useEffect(()=>{
    if (!saved || job) return;
    successNotice.current?.focus({preventScroll:true});
    successNotice.current?.scrollIntoView({block:'start'});
  },[saved,job]);
  const [catalog,setCatalog] = useState({status:'loading',data:[]}),[attempt,setAttempt] = useState(0);
  useEffect(()=>{
    const controller = new AbortController();setCatalog({status:'loading',data:[]});
    getJobCategories({signal:controller.signal}).then(payload=>{if (!controller.signal.aborted) setCatalog({status:'ready',data:payload.data});})
      .catch(()=>{if (!controller.signal.aborted) setCatalog({status:'error',data:[]});});
    return ()=>controller.abort();
  },[attempt]);
  const locationChanged=job && (form.province_code!==job.province_code || form.ward_code!==job.ward_code);
  const change = e=>setForm(current=>({...current,[e.target.name]:e.target.value}));
  async function submit(e) {
    e.preventDefault();if(saving.current || locked)return;
    saving.current=true;setBusy(true);setError(null);setSaved(null);
    try {
      let payload;
      if(job) {
        payload={};
        for(const k of ['title','description','category_id','work_time','salary_min','salary_max','salary_unit','location_detail','schedule_type','schedule_mode','schedule_start_date','schedule_end_date','time_slots']) {
          const clean=value=>k==='time_slots'?value.map(({job_slot_id,...slot})=>slot):value;
          const original=k==='category_id'?job.category.category_id:job[k];
          if(JSON.stringify(clean(form[k]))!==JSON.stringify(clean(original)))payload[k]=clean(form[k]);
        }
        if(locationChanged)Object.assign(payload,{province_code:form.province_code,ward_code:form.ward_code});
        if(!Object.keys(payload).length) {setError({message:'Bạn chưa thay đổi nội dung hoặc lịch ca.'});return;}
      } else payload={...form};
      const result=await onSave(payload);setSaved(result.data);
    } catch(err) {
      setError(err);if(['SCHEDULE_LOCKED','MODERATION_EDIT_NOT_ALLOWED','JOB_NOT_EDITABLE'].includes(err.code))setLocked(true);
    } finally {saving.current=false;setBusy(false);}
  }
  return <>
    {job && <p className="employer-job-notice">Chỉ sửa nội dung và lịch ca khi tin đang tuyển và chưa có bất kỳ đơn ứng tuyển nào, kể cả đơn đã bị từ chối hoặc hết hạn. Lưu thành công sẽ chuyển tin về chờ kiểm duyệt, xóa kết quả kiểm duyệt cũ và ẩn tin công khai cho đến khi được duyệt lại.</p>}
    {!saved && job?.moderation_reason && <p className="employer-job-reason"><strong>Lý do từ chối: </strong>{job.moderation_reason}</p>}
    {saved && <section ref={successNotice} role="status" aria-atomic="true" tabIndex={-1} className="employer-panel job-save-success"><h2>{saved.moderation_status==='APPROVED'?'Tạo tin thành công, tin đã được duyệt':job?'Đã lưu tin · Chờ kiểm duyệt':'Tạo tin thành công, chờ kiểm duyệt'}</h2><p>{saved.moderation_status==='APPROVED'?'Sinh viên có thể tìm và ứng tuyển vào các ca còn phù hợp.':'Tin chưa xuất hiện công khai.'}</p><JobSchedule job={saved} now={new Date()}/></section>}
    {error && <div role="alert"><p>{error.message}</p>{error.details?.length>0 && <ul>{error.details.map((d,i)=><li key={i}>{d.field}: {d.reason}</li>)}</ul>}</div>}
    <form className="employer-panel employer-job-form" onSubmit={submit}>
      <fieldset disabled={busy || locked || !!saved} className="job-editor-fields">
      <label>Tiêu đề *<input name="title" value={form.title} onChange={change} maxLength={200} required/></label>
      <div className="employer-form-field"><label htmlFor={id+'-description'}>Mô tả công việc *</label><textarea id={id+'-description'} name="description" value={form.description} onChange={change} maxLength={20000} rows={6} required/></div>
      <div className="employer-form-field"><label htmlFor="job-category">Ngành nghề *</label><select id="job-category" name="category_id" value={form.category_id} onChange={change} required disabled={catalog.status!=='ready'}><option value="">Chọn ngành nghề</option>
        {form.category_id && form.category_id!==job?.category.category_id && !catalog.data.some(c=>c.category_id===form.category_id) && <option value={form.category_id} disabled>Ngành nghề không còn khả dụng</option>}
        {job && !catalog.data.some(c=>c.category_id===job.category.category_id) && <option value={job.category.category_id}>{job.category.name} (giữ ngành hiện tại)</option>}
        {catalog.data.map(c=><option key={c.category_id} value={c.category_id}>{c.name}</option>)}</select></div>
      {catalog.status==='loading' && <p role="status">Đang tải ngành nghề…</p>}
      {catalog.status==='error' && <p role="alert">Không tải được ngành nghề. <button type="button" onClick={()=>setAttempt(n=>n+1)}>Thử lại ngành nghề</button></p>}
      {catalog.status==='ready' && !catalog.data.length && <p role="status">Không có ngành nghề đang hoạt động.</p>}
      <button type="button" disabled={catalog.status==='loading'} onClick={()=>setAttempt(n=>n+1)}>Tải lại ngành nghề</button>
      <div className="employer-salary-fields"><label>Lương tối thiểu (VND) *<input name="salary_min" inputMode="decimal" value={form.salary_min} onChange={change} pattern="[0-9]{1,10}(\.[0-9]{1,2})?" required/></label>
        <label>Lương tối đa (VND) *<input name="salary_max" inputMode="decimal" value={form.salary_max} onChange={change} pattern="[0-9]{1,10}(\.[0-9]{1,2})?" required/></label>
        <div className="employer-form-field"><label htmlFor="job-salary-unit">Đơn vị lương *</label><select id="job-salary-unit" name="salary_unit" value={form.salary_unit} onChange={change}>{Object.entries({HOUR:'Theo giờ',DAY:'Theo ngày',SHIFT:'Theo ca',MONTH:'Theo tháng'}).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div></div>
      <LocationSelector required={!job || locationChanged} value={form} onChange={value=>setForm(current=>({...current,...value}))}/>
      {job && <p className="muted">Có thể giữ ngành nghề và khu vực hiện tại, kể cả dữ liệu cũ không còn trong danh mục. Khi đổi khu vực, hãy chọn đủ tỉnh và phường/xã.</p>}
      <label>Địa chỉ cụ thể *<input name="location_detail" value={form.location_detail} onChange={change} maxLength={255} required/></label>
      <div className="employer-form-field"><label htmlFor={id+'-work-time'}>Mô tả thời gian làm việc *</label><textarea id={id+'-work-time'} name="work_time" value={form.work_time} onChange={change} maxLength={5000} rows={3} required/></div>
      <ScheduleEditor value={form} required={!job || !!form.schedule_type} onChange={value=>setForm(current=>({...current,...value}))}/>
      </fieldset>
      <button type="submit" disabled={busy || locked || !!saved || (!job && (catalog.status!=='ready' || !catalog.data.length))}>{busy?(job?'Đang lưu…':'Đang tạo tin…'):job?'Lưu tin và gửi kiểm duyệt':'Tạo tin'}</button>
      {locked && <p role="status">Không thể sửa nội dung hoặc lịch ca của tin này. Tin đã có đơn ứng tuyển hoặc không còn đang tuyển. Hãy quay lại danh sách để tải thông tin mới nhất.</p>}
    </form>
  </>;
}
