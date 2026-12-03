import {useEffect,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {getRecommendations} from '../../api/availabilityApi.js';
import {getJobCategories} from '../../api/jobApi.js';
import {compatibleJobSearch} from '../../api/jobSearchParams.js';
import JobCard from '../../components/JobCard.jsx';
import JobSchedule from '../../components/JobSchedule.jsx';
import LocationSelector from '../../components/LocationSelector.jsx';
import '../../styles/student-schedule.css';
export default function RecommendationsPage() {
  const [params,setParams]=useSearchParams(),search=params.toString();
  const [state,setState]=useState({loading:true,data:[],meta:null}),[attempt,retry]=useState(0),[categories,setCategories]=useState({data:[],error:false}),[categoryAttempt,retryCategories]=useState(0);
  const [category,setCategory]=useState(params.get('category_id')||''),[locations,setLocations]=useState([]);
  useEffect(()=>{const clean=compatibleJobSearch(search);setCategory(clean.get('category_id')||'');setLocations(JSON.parse(clean.get('locations')||'[]'));},[search]);
  useEffect(()=>{const controller=new AbortController();setState({loading:true,data:[],meta:null});getRecommendations(new URLSearchParams(search),{signal:controller.signal}).then(result=>{if(!controller.signal.aborted)setState({loading:false,...result});}).catch(error=>{if(!controller.signal.aborted)setState({loading:false,data:[],meta:null,error});});return()=>controller.abort();},[search,attempt]);
  useEffect(()=>{const controller=new AbortController();getJobCategories({scope:'filter',signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted)setCategories({data,error:false});}).catch(()=>{if(!controller.signal.aborted)setCategories({data:[],error:true});});return()=>controller.abort();},[categoryAttempt]);
  function apply(event) {event.preventDefault();const next=new URLSearchParams();if(category)next.set('category_id',category);if(locations.length)next.set('locations',JSON.stringify(locations));const city=compatibleJobSearch(search).get('city');if(city && !locations.length)next.set('city',city);next.set('page','1');setParams(next);}
  function page(value){const next=new URLSearchParams(params);next.set('page',String(value));setParams(next);}
  return <main id="main-content" className="site-container student-schedule"><p className="section-kicker">THEO LỊCH RẢNH CỦA BẠN</p><h1>Công việc phù hợp</h1><p>Mỗi ca được chứa trọn trong một khoảng rảnh liên tục. ANY khớp ít nhất một ca; ALL khớp tất cả ca còn có thể ứng tuyển.</p><p><Link to="/student/availability">Chỉnh sửa lịch rảnh →</Link> · <Link to="/">Tự tìm công việc</Link></p>
    <form className="recommendation-filters" onSubmit={apply}><label>Ngành nghề<select aria-label="Ngành nghề" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Tất cả ngành nghề</option>{categories.data.map(c=><option key={c.category_id} value={c.category_id}>{c.name}</option>)}</select></label>{categories.error && <p role="alert">Chưa tải được ngành nghề. <button type="button" onClick={()=>retryCategories(n=>n+1)}>Tải lại ngành nghề</button></p>}<LocationSelector mode="multiple" value={locations} onChange={setLocations}/><div className="student-actions"><button type="submit" className="primary-button">Lọc gợi ý</button><button type="button" onClick={()=>{setCategory('');setLocations([]);setParams({});retry(n=>n+1);}}>Bỏ toàn bộ lọc</button></div></form>
    {state.loading?<p role="status">Đang tìm công việc phù hợp…</p>:state.error?<><p role="alert">{state.error.message}</p><button onClick={()=>retry(n=>n+1)}>Thử tải lại</button></>:<><p role="status">{state.meta.total_elements} công việc phù hợp</p>{!state.data.length?<p>Chưa có gợi ý. Hãy cập nhật lịch rảnh hoặc tự tìm công việc trên Trang chủ.</p>:<div className="recommendation-grid">{state.data.map(item=><section className="recommendation-item" key={item.job.job_id}><JobCard job={item.job}/><div className="matched-schedule"><h2>Khớp {item.match_percent}% · {item.matched_slots_count}/{item.total_slots_count} ca</h2><JobSchedule job={{...item.job,schedule_mode:item.schedule_mode,time_slots:item.matched_slots}} now={new Date()}/></div></section>)}</div>}
      {state.meta.total_pages>1 && <nav className="pagination" aria-label="Phân trang gợi ý"><button disabled={state.meta.page<=1} onClick={()=>page(state.meta.page-1)}>← Trước</button><span>Trang {state.meta.page} / {state.meta.total_pages}</span><button disabled={state.meta.page>=state.meta.total_pages} onClick={()=>page(state.meta.page+1)}>Sau →</button></nav>}</>}
    <p className="muted">Bạn vẫn có thể ứng tuyển vào ca tương lai dù công việc không xuất hiện trong gợi ý.</p></main>;
}
