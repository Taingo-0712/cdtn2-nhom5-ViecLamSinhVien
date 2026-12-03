import {useEffect,useState} from 'react';
import LocationSelector from './LocationSelector.jsx';
import {getJobCategories} from '../api/jobApi.js';
import {compatibleJobSearch} from '../api/jobSearchParams.js';

const fields=['category_id','salary_min','salary_max','salary_unit','schedule_type','day_of_week','date_from','date_to','time_from','time_to'];
export default function JobFilters({params,onApply,onReset}) {
  const [values,setValues]=useState(()=>Object.fromEntries(fields.map(key=>[key,params.get(key)||''])));
  const [locations,setLocations]=useState(()=>JSON.parse(compatibleJobSearch(params).get('locations')||'[]'));
  const [catalog,setCatalog]=useState({loading:true,data:[],error:false}),[attempt,retry]=useState(0);
  const [error,setError]=useState('');
  useEffect(()=>{const controller=new AbortController();setCatalog({loading:true,data:[],error:false});
    getJobCategories({scope:'filter',signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted)setCatalog({loading:false,data,error:false});}).catch(()=>{if(!controller.signal.aborted)setCatalog({loading:false,data:[],error:true});});
    return()=>controller.abort();},[attempt]);
  const change=event=>{setValues({...values,[event.target.name]:event.target.value});setError('');};
  function submit(event) {
    event.preventDefault();
    if((values.salary_min||values.salary_max)&&!values.salary_unit)return setError('Chọn đơn vị lương khi nhập mức lương.');
    if(values.salary_min&&values.salary_max&&Number(values.salary_min)>Number(values.salary_max))return setError('Lương từ phải nhỏ hơn hoặc bằng lương đến.');
    if(!!values.date_from!==!!values.date_to || values.date_from>values.date_to)return setError('Nhập đủ khoảng ngày, từ ngày không sau đến ngày.');
    if(!!values.time_from!==!!values.time_to || values.time_from&&(values.time_from===values.time_to || !values.day_of_week&&!values.date_from))return setError('Nhập đủ khoảng giờ khác nhau và chọn thứ hoặc khoảng ngày.');
    onApply({...values,locations});
  }
  return <aside className="filters-panel" aria-labelledby="filter-title"><div className="filter-heading"><h3 id="filter-title">Lọc cơ hội</h3><button type="button" className="text-button" onClick={onReset}>Bỏ toàn bộ bộ lọc</button></div>
    <form className="job-filters" onSubmit={submit}>
      <label>Ngành nghề<select aria-label="Ngành nghề" name="category_id" value={values.category_id} onChange={change} disabled={catalog.loading||catalog.error}><option value="">Tất cả ngành nghề</option>{values.category_id&&!catalog.data.some(c=>c.category_id===values.category_id)&&<option value={values.category_id}>Mã ngành {values.category_id}</option>}{catalog.data.map(c=><option key={c.category_id} value={c.category_id}>{c.name}{c.is_active===false?' (ngừng dùng)':''}</option>)}</select></label>
      {catalog.loading&&<p role="status">Đang tải ngành nghề…</p>}{catalog.error&&<p role="alert">Không tải được ngành nghề. <button type="button" onClick={()=>retry(n=>n+1)}>Thử lại ngành nghề</button></p>}
      <LocationSelector mode="multiple" label="Khu vực làm việc" value={locations} onChange={setLocations}/>
      <fieldset><legend>Mức lương (VND)</legend><label>Đơn vị lương<select aria-label="Đơn vị lương" name="salary_unit" value={values.salary_unit} onChange={change}><option value="">Tất cả đơn vị</option>{[['HOUR','Giờ'],['DAY','Ngày'],['SHIFT','Ca'],['MONTH','Tháng']].map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label><div className="filter-pair">{[['salary_min','Lương từ'],['salary_max','Lương đến']].map(([name,label])=><label key={name}>{label}<input type="number" name={name} min="0" max="9999999999.99" step="0.01" value={values[name]} onChange={change}/></label>)}</div></fieldset>
      <fieldset><legend>Lịch làm việc</legend><label>Loại lịch<select aria-label="Loại lịch" name="schedule_type" value={values.schedule_type} onChange={change}><option value="">Tất cả loại lịch</option><option value="WEEKLY">Hằng tuần</option><option value="ONE_TIME">Ngày cụ thể</option></select></label><label>Ngày bắt đầu ca<select aria-label="Ngày bắt đầu ca" name="day_of_week" value={values.day_of_week} onChange={change}><option value="">Tất cả các thứ</option>{[1,2,3,4,5,6,7].map(day=><option key={day} value={day}>{day===7?'Chủ nhật':`Thứ ${day+1}`}</option>)}</select></label>
      <div className="filter-pair">{[['date_from','Từ ngày','date'],['date_to','Đến ngày','date'],['time_from','Từ giờ','time'],['time_to','Đến giờ','time']].map(([name,label,type])=><label key={name}>{label}<input name={name} type={type} value={values[name]} onChange={change}/></label>)}</div><p className="filter-note">Lọc ca nằm trọn khoảng giờ. Giờ kết thúc nhỏ hơn giờ bắt đầu là qua đêm.</p></fieldset>
      {error&&<p role="alert">{error}</p>}<button className="primary-button" type="submit">Áp dụng bộ lọc</button>
    </form></aside>;
}
