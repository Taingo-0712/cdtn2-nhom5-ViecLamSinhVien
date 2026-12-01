import {useEffect,useRef,useState} from 'react';
import LocationSelector from './LocationSelector.jsx';
import {getJobCategories} from '../api/jobApi.js';
import '../styles/employer-jobs.css';
import ScheduleEditor from './ScheduleEditor.jsx';
import JobSchedule from './JobSchedule.jsx';
export default function JobEditor({job,onSave,editLocked=false}) {
  const [form,setForm] = useState({title:'',description:'',work_time:'',category_id:'',salary_min:'',salary_max:'',salary_unit:'HOUR',province_code:'',ward_code:'',location_detail:'',schedule_type:'WEEKLY',schedule_mode:'ANY',schedule_start_date:'',schedule_end_date:null,time_slots:[{day_of_week:1,start_time:'08:00',end_time:'12:00'}],...job});
  const [busy,setBusy]=useState(false),[error,setError]=useState(null),[saved,setSaved]=useState(null),[locked,setLocked]=useState(editLocked);
  const saving=useRef(false);
  const [catalog,setCatalog] = useState({status:'loading',data:[]}),[attempt,setAttempt] = useState(0);
  useEffect(()=>{
    if(job)return;
    const controller = new AbortController();setCatalog({status:'loading',data:[]});
    getJobCategories({signal:controller.signal}).then(payload=>{if (!controller.signal.aborted) setCatalog({status:'ready',data:payload.data});})
      .catch(()=>{if (!controller.signal.aborted) setCatalog({status:'error',data:[]});});
    return ()=>controller.abort();
  },[attempt,job]);
  const change = e=>setForm(current=>({...current,[e.target.name]:e.target.value}));
  async function submit(e) {
    e.preventDefault();if(saving.current || locked)return;
    saving.current=true;setBusy(true);setError(null);setSaved(null);
    try {
      let payload;
      if(job) {
        payload={};
        for(const k of ['schedule_type','schedule_mode','schedule_start_date','schedule_end_date','time_slots']) {
          const clean=value=>k==='time_slots'?value.map(({job_slot_id,...slot})=>slot):value;
          if(JSON.stringify(clean(form[k]))!==JSON.stringify(clean(job[k])))payload[k]=clean(form[k]);
        }
        if(!Object.keys(payload).length) {setError({message:'Bạn chưa thay đổi lịch ca.'});return;}
      } else payload={...form};
      const result=await onSave(payload);setSaved(result.data);
    } catch(err) {
      setError(err);if(['SCHEDULE_LOCKED','MODERATION_EDIT_NOT_ALLOWED','JOB_NOT_EDITABLE'].includes(err.code))setLocked(true);
    } finally {saving.current=false;setBusy(false);}
  }
  return <>
    <p className="employer-job-notice">{job?'Chỉ sửa lịch ca khi tin đang tuyển và chưa có bất kỳ đơn ứng tuyển nào.':'Tin mới cần từ 1 đến 21 ca làm việc.'} Lưu thành công sẽ chuyển tin về chờ kiểm duyệt.</p>
    {saved && <section role="status" className="employer-panel"><h2>Đã lưu tin · Chờ kiểm duyệt</h2><p>Tin chưa xuất hiện công khai.</p><JobSchedule job={saved} now={new Date()}/></section>}
    {error && <div role="alert"><p>{error.message}</p>{error.details?.length>0 && <ul>{error.details.map((d,i)=><li key={i}>{d.field}: {d.reason}</li>)}</ul>}</div>}
    <form className="employer-panel employer-job-form" onSubmit={submit}>
      <fieldset disabled={busy || locked || !!saved} className="job-editor-fields">
      {!job && <>
      <label>Tiêu đề *<input name="title" value={form.title} onChange={change} maxLength={200} required/></label>
      <label>Mô tả công việc *<textarea name="description" value={form.description} onChange={change} maxLength={20000} rows={6} required/></label>
      <div className="employer-form-field"><label htmlFor="job-category">Ngành nghề *</label><select id="job-category" name="category_id" value={form.category_id} onChange={change} required disabled={catalog.status!=='ready'}><option value="">Chọn ngành nghề</option>
        {form.category_id && !catalog.data.some(c=>c.category_id===form.category_id) && <option value={form.category_id} disabled>Ngành nghề không còn khả dụng</option>}
        {catalog.data.map(c=><option key={c.category_id} value={c.category_id}>{c.name}</option>)}</select></div>
      {catalog.status==='loading' && <p role="status">Đang tải ngành nghề…</p>}
      {catalog.status==='error' && <p role="alert">Không tải được ngành nghề. <button type="button" onClick={()=>setAttempt(n=>n+1)}>Thử lại ngành nghề</button></p>}
      {catalog.status==='ready' && !catalog.data.length && <p role="status">Không có ngành nghề đang hoạt động.</p>}
      <button type="button" disabled={catalog.status==='loading'} onClick={()=>setAttempt(n=>n+1)}>Tải lại ngành nghề</button>
      <div className="employer-salary-fields"><label>Lương tối thiểu (VND) *<input name="salary_min" inputMode="decimal" value={form.salary_min} onChange={change} pattern="[0-9]{1,10}(\.[0-9]{1,2})?" required/></label>
        <label>Lương tối đa (VND) *<input name="salary_max" inputMode="decimal" value={form.salary_max} onChange={change} pattern="[0-9]{1,10}(\.[0-9]{1,2})?" required/></label>
        <div className="employer-form-field"><label htmlFor="job-salary-unit">Đơn vị lương *</label><select id="job-salary-unit" name="salary_unit" value={form.salary_unit} onChange={change}>{Object.entries({HOUR:'Theo giờ',DAY:'Theo ngày',SHIFT:'Theo ca',MONTH:'Theo tháng'}).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div></div>
      <LocationSelector required value={form} onChange={value=>setForm(current=>({...current,...value}))}/>
      <label>Địa chỉ cụ thể *<input name="location_detail" value={form.location_detail} onChange={change} maxLength={255} required/></label>
      <label>Mô tả thời gian làm việc *<textarea name="work_time" value={form.work_time} onChange={change} maxLength={5000} rows={3} required/></label>
      </>}
      <ScheduleEditor value={form} onChange={value=>setForm(current=>({...current,...value}))}/>
      </fieldset>
      <button type="submit" disabled={busy || locked || !!saved || (!job && (catalog.status!=='ready' || !catalog.data.length))}>{busy?'Đang lưu…':job?'Lưu lịch và gửi kiểm duyệt':'Gửi kiểm duyệt'}</button>
      {locked && <p>Không thể sửa lịch ca của tin này. Hãy quay lại danh sách để tải thông tin mới nhất.</p>}
    </form>
  </>;
}
