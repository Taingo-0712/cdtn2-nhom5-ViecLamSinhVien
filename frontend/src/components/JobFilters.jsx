import {useEffect,useId,useState} from 'react';
import LocationSelector from './LocationSelector.jsx';
import {getJobCategories} from '../api/jobApi.js';
import {compatibleJobSearch} from '../api/jobSearchParams.js';
import '../styles/job-filters.css';

const fields=['category_id','salary_min','salary_max','salary_unit','schedule_type','day_of_week','date_from','date_to','time_from','time_to'];
const salaryUnits=[['','Tất cả'],['HOUR','Theo giờ'],['SHIFT','Theo ca'],['DAY','Theo ngày'],['MONTH','Theo tháng']];
const scheduleTypes=[['','Tất cả'],['WEEKLY','Hằng tuần'],['ONE_TIME','Một lần']];
const days=[['','Tất cả'],...Array.from({length:7},(_,i)=>[String(i+1),i===6?'CN':`T${i+2}`])];
function FilterIcon({calendar=false}) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">{calendar?<><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M7 14h3m4 0h3M7 17h3"/></>:<path d="M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-4 0v6"/>}</svg>;
}
function Choices({name,label,options,value,onChange}) {
  return <fieldset className="filter-choice-group"><legend>{label}</legend><div className="filter-choices">{options.map(([code,text])=><label className="filter-choice" key={code}><input type="radio" name={name} value={code} checked={value===code} onChange={onChange}/><span>{text}</span></label>)}</div></fieldset>;
}
export default function JobFilters({params,onApply,onReset,onUnavailableCategory,advanced=true}) {
  const id=useId();
  const [values,setValues]=useState(()=>Object.fromEntries(fields.map(key=>[key,params.get(key)||''])));
  const [locations,setLocations]=useState(()=>JSON.parse(compatibleJobSearch(params).get('locations')||'[]'));
  const [catalog,setCatalog]=useState({loading:true,data:[],error:false}),[attempt,retry]=useState(0);
  const [error,setError]=useState(''),[locationVersion,setLocationVersion]=useState(0);
  useEffect(()=>{const controller=new AbortController();setCatalog({loading:true,data:[],error:false});
    getJobCategories({scope:'selection',signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted)setCatalog({loading:false,data:data.filter(category=>category.is_active),error:false});}).catch(()=>{if(!controller.signal.aborted)setCatalog({loading:false,data:[],error:true});});
    return()=>controller.abort();},[attempt]);
  useEffect(()=>{
    const selected=params.get('category_id');
    if(selected!==compatibleJobSearch(params).get('category_id'))return;
    if(catalog.loading||catalog.error||!selected||catalog.data.some(category=>category.category_id===selected))return;
    setValues(current=>({...current,category_id:''}));
    onUnavailableCategory?.(selected);
  },[catalog,params,onUnavailableCategory]);
  const change=event=>{const {name,value}=event.target;setValues(current=>({...current,[name]:value}));setError('');};
  function reset() {
    setValues(Object.fromEntries(fields.map(key=>[key,''])));setLocations([]);setError('');setLocationVersion(n=>n+1);onReset();
  }
  function submit(event) {
    event.preventDefault();
    if(advanced) {
      if((values.salary_min||values.salary_max)&&!values.salary_unit)return setError('Chọn đơn vị lương khi nhập mức lương.');
      if(values.salary_min&&values.salary_max&&Number(values.salary_min)>Number(values.salary_max))return setError('Lương từ phải nhỏ hơn hoặc bằng lương đến.');
      if(!!values.date_from!==!!values.date_to || values.date_from>values.date_to)return setError('Nhập đủ khoảng ngày, từ ngày không sau đến ngày.');
      if(!!values.time_from!==!!values.time_to || values.time_from&&(values.time_from===values.time_to || !values.day_of_week&&!values.date_from))return setError('Nhập đủ khoảng giờ khác nhau và chọn thứ hoặc khoảng ngày.');
    }
    onApply(advanced?{...values,locations}:{category_id:values.category_id,locations});
  }
  const salarySelected=!!(values.salary_unit||values.salary_min||values.salary_max);
  const scheduleSelected=fields.slice(4).some(key=>values[key]);
  const count=Number(!!values.category_id)+Number(!!locations.length)+(advanced?Number(salarySelected)+Number(scheduleSelected):0);
  return <aside className="filters-panel shared-job-filters" aria-labelledby={`${id}-title`}>
    <div className="filter-heading"><div className="filter-heading-copy"><span className="filter-heading-icon"><FilterIcon/></span><div><h3 id={`${id}-title`}>Bộ lọc công việc</h3><p>Tìm cơ hội phù hợp với nhu cầu của bạn</p></div></div><button type="button" className="filter-reset" aria-label="Bỏ toàn bộ bộ lọc" onClick={reset}><span aria-hidden="true">↶</span> Đặt lại</button></div>
    <form className="job-filters" onSubmit={submit} aria-label="Bộ lọc công việc">
      <div className="filter-basics"><label><span className="filter-section-title">Ngành nghề</span><select aria-label="Ngành nghề" name="category_id" value={catalog.data.some(category=>category.category_id===values.category_id)?values.category_id:''} onChange={change} disabled={catalog.loading||catalog.error}><option value="">Tất cả ngành nghề</option>{catalog.data.map(c=><option key={c.category_id} value={c.category_id}>{c.name}</option>)}</select></label>
        <LocationSelector key={locationVersion} mode="multiple" collapsible label="Khu vực làm việc" value={locations} onChange={setLocations}/>
      </div>
      {catalog.loading&&<p role="status">Đang tải ngành nghề…</p>}{catalog.error&&<p role="alert">Không tải được ngành nghề. <button type="button" onClick={()=>retry(n=>n+1)}>Thử lại ngành nghề</button></p>}
      {advanced&&<>
        <details className="filter-disclosure filter-salary"><summary><div><strong>Mức lương</strong><span>{salarySelected?`${salaryUnits.find(([code])=>code===values.salary_unit)?.[1]||'Chưa chọn đơn vị'}${values.salary_min?' · Từ '+Number(values.salary_min).toLocaleString('vi-VN')+' đ':''}${values.salary_max?' · Đến '+Number(values.salary_max).toLocaleString('vi-VN')+' đ':''}`:'Chọn đơn vị và khoảng lương mong muốn'}</span></div><span className="filter-caret" aria-hidden="true">⌄</span></summary><div className="filter-disclosure-body">
          <Choices name="salary_unit" label="Đơn vị lương" options={salaryUnits} value={values.salary_unit} onChange={change}/>
          <div className="filter-pair">{[['salary_min','Lương từ','0'],['salary_max','Lương đến','Không giới hạn']].map(([name,label,placeholder])=><label key={name}>{label}<input type="number" name={name} min="0" max="9999999999.99" step="0.01" placeholder={placeholder} value={values[name]} onChange={change}/></label>)}</div>
        </div></details>
        <details className="filter-disclosure filter-schedule"><summary><span className="filter-heading-icon"><FilterIcon calendar/></span><div><strong>Lịch làm việc</strong><span>{scheduleSelected?'Đã chọn điều kiện lịch làm việc':'Loại lịch, ngày và khung giờ làm việc'}</span></div><span className="filter-caret" aria-hidden="true">⌄</span></summary><div className="filter-disclosure-body">
          <Choices name="schedule_type" label="Loại lịch" options={scheduleTypes} value={values.schedule_type} onChange={change}/>
          <Choices name="day_of_week" label="Thứ bắt đầu ca" options={days} value={values.day_of_week} onChange={change}/>
          <div className="filter-pair">{[['date_from','Từ ngày','date'],['date_to','Đến ngày','date'],['time_from','Từ giờ','time'],['time_to','Đến giờ','time']].map(([name,label,type])=><label key={name}>{label}<input name={name} type={type} value={values[name]} onChange={change}/></label>)}</div>
          <p className="filter-help">Khi lọc theo giờ, cần chọn thứ bắt đầu ca hoặc khoảng ngày.</p>
        </div></details>
      </>}
      {error&&<p role="alert">{error}</p>}
      <div className="filter-actions"><div><strong>{count?`${count} nhóm điều kiện đã chọn`:'Chưa chọn điều kiện lọc'}</strong></div><button className="primary-button" type="submit">Áp dụng bộ lọc <span aria-hidden="true">→</span></button></div>
    </form>
  </aside>;
}
