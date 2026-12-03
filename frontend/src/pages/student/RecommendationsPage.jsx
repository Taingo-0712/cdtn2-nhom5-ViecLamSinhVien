import PageHeading from '../../components/PageHeading.jsx';
import {useEffect,useRef,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {getRecommendations} from '../../api/availabilityApi.js';
import {EmployerMark,salaryLabel,dateLabel,postedLabel} from '../../components/JobCard.jsx';
import JobSchedule from '../../components/JobSchedule.jsx';
import JobFilters from '../../components/JobFilters.jsx';
import AppliedJobFilters,{removeJobFilter} from '../../components/AppliedJobFilters.jsx';
import '../../styles/student-schedule.css';
function RecommendationIcon({type}) {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{type==='filter'?<path d="M4 6h16M7 12h10M10 18h4M8 3v6m8 0v6m-4 0v6"/>:type==='pin'?<><path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></>:type==='work'?<><rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V4h8v3M3 12c6 3 12 3 18 0M10 13h4"/></>:<><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M7 14h3m4 0h3M7 17h3"/></>}</svg>;
}
function RecommendationCard({item}) {
  const {job}=item,titleId=`recommendation-title-${job.job_id}`;
  return <article className="recommendation-item" aria-labelledby={titleId}>
    <div className="recommendation-job-summary">
      <div className="recommendation-employer"><EmployerMark name={job.employer.display_name}/><div><p>{job.employer.display_name}</p><div className="recommendation-employer-meta"><time dateTime={job.created_at} title={dateLabel(job.created_at)}>{postedLabel(job.created_at)}</time><span aria-hidden="true">·</span><span>{job.schedule_type==='WEEKLY'?'Hằng tuần':job.schedule_type==='ONE_TIME'?'Theo ngày cụ thể':'Chưa có lịch ca'}</span></div></div></div>
      <h3 id={titleId}><Link to={`/jobs/${job.job_id}`}>{job.title}</Link></h3>
      <p className="recommendation-salary">{salaryLabel(job)}</p><p className="recommendation-place"><RecommendationIcon type="pin"/>{job.city}</p>
      <p className="recommendation-category"><RecommendationIcon type="work"/><span>{job.category.name}</span></p>
    </div>
    <div className="recommendation-match">
      <div className="recommendation-match-heading"><p>Phù hợp lịch rảnh</p><strong>{item.match_percent}%</strong></div>
      <progress max="100" value={item.match_percent} aria-label="Mức phù hợp lịch rảnh">{item.match_percent}%</progress>
      <h2 className="recommendation-match-count" aria-label={`Khớp ${item.match_percent}% · ${item.matched_slots_count}/${item.total_slots_count} ca`}><RecommendationIcon type="calendar"/>Khớp {item.matched_slots_count}/{item.total_slots_count} ca</h2>
      <p className="recommendation-mode">Yêu cầu: {item.schedule_mode==='ALL'?'tất cả ca (ALL)':'ít nhất một ca (ANY)'}</p>
      <details className="recommendation-shifts"><summary>Xem ca phù hợp <span aria-hidden="true">⌄</span></summary><JobSchedule job={{...job,schedule_mode:item.schedule_mode,time_slots:item.matched_slots}} now={new Date()}/></details>
      <Link className="primary-button recommendation-detail" to={`/jobs/${job.job_id}`} aria-label={`Xem chi tiết ${job.title}`}>Xem chi tiết <span aria-hidden="true">→</span></Link>
    </div>
  </article>;
}
export default function RecommendationsPage() {
  const [params,setParams]=useSearchParams(),search=params.toString();
  const [state,setState]=useState({loading:true,data:[],meta:null}),[attempt,retry]=useState(0),[resetCount,setResetCount]=useState(0);
  const filterKey=[...params].filter(([key])=>!['page','size'].includes(key)).map(entry=>entry.join('=')).join('&');
  const [filtersOpen,setFiltersOpen]=useState(true),[applied,setApplied]=useState(0);
  const resultsRef=useRef(null);
  useEffect(()=>{if(!applied)return;const target=resultsRef.current;target?.focus({preventScroll:true});target?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});},[applied]);
  useEffect(()=>{const controller=new AbortController();setState({loading:true,data:[],meta:null});getRecommendations(new URLSearchParams(search),{signal:controller.signal}).then(result=>{if(!controller.signal.aborted)setState({loading:false,...result});}).catch(error=>{if(!controller.signal.aborted)setState({loading:false,data:[],meta:null,error});});return()=>controller.abort();},[search,attempt]);
  function apply({category_id,locations}) {const next=new URLSearchParams(params);category_id?next.set('category_id',category_id):next.delete('category_id');if(locations.length){next.delete('city');next.set('locations',JSON.stringify(locations));}else next.delete('locations');next.set('page','1');setParams(next);setFiltersOpen(false);setApplied(n=>n+1);}
  function removeFilter(filter){setParams(current=>removeJobFilter(current,filter),{preventScrollReset:true});setApplied(n=>n+1);}
  function removeUnavailableCategory(id){const next=new URLSearchParams(params);if(next.get('category_id')!==id)return;next.delete('category_id');next.set('page','1');setParams(next,{replace:true,preventScrollReset:true});}
  function page(value){const next=new URLSearchParams(params);next.set('page',String(value));setParams(next);}
  return <main id="main-content" className="site-container student-schedule recommendations-page"><PageHeading eyebrow="GỢI Ý DÀNH RIÊNG CHO BẠN" subtitle="Khám phá những công việc phù hợp với lịch rảnh hằng tuần của bạn." actions={<div className="recommendation-actions"><Link className="secondary-button" to="/student/availability"><RecommendationIcon type="calendar"/>Chỉnh sửa lịch rảnh</Link><Link className="recommendation-home-link" to="/">Tự tìm công việc <span aria-hidden="true">→</span></Link></div>}>Công việc phù hợp</PageHeading>
    <div className="recommendation-results-header"><div><p role="status">{state.loading?'Đang tìm công việc phù hợp…':state.error?'Chưa tải được công việc phù hợp':`${state.meta.total_elements} công việc phù hợp`}</p><p>Ưu tiên mức độ phù hợp cao nhất</p></div><button type="button" className="secondary-button recommendation-filter-toggle" aria-expanded={filtersOpen} aria-controls="recommendation-filters" onClick={()=>setFiltersOpen(open=>!open)}><RecommendationIcon type="filter"/>Bộ lọc <span aria-hidden="true">{filtersOpen?'⌃':'⌄'}</span></button></div>
    <div id="recommendation-filters" hidden={!filtersOpen}><JobFilters key={`${filterKey}:${resetCount}`} params={params} advanced={false} onApply={apply} onUnavailableCategory={removeUnavailableCategory} onReset={()=>{setParams({});setResetCount(n=>n+1);retry(n=>n+1);}}/></div>
    <section ref={resultsRef} tabIndex={-1} className="job-results-target" aria-label="Danh sách công việc phù hợp" aria-busy={state.loading}>
    {!filtersOpen&&<AppliedJobFilters params={params} advanced={false} onRemove={removeFilter}/>}
    {state.loading?<p role="status">Đang tìm công việc phù hợp…</p>:state.error?<><p role="alert">{state.error.message}</p><button onClick={()=>retry(n=>n+1)}>Thử tải lại</button></>:<>{!state.data.length?<p className="recommendation-empty">Chưa có gợi ý. Hãy cập nhật lịch rảnh hoặc tự tìm công việc trên Trang chủ.</p>:<div className="recommendation-grid">{state.data.map(item=><RecommendationCard key={item.job.job_id} item={item}/>)}</div>}
      {state.meta.total_pages>1 && <nav className="pagination page-pagination" aria-label="Phân trang gợi ý"><button aria-label="Trang trước" disabled={state.meta.page<=1} onClick={()=>page(state.meta.page-1)}>←</button><span>Trang {state.meta.page} / {state.meta.total_pages}</span><button aria-label="Trang sau" disabled={state.meta.page>=state.meta.total_pages} onClick={()=>page(state.meta.page+1)}>→</button></nav>}</>}
    </section>
    <p className="muted">Bạn vẫn có thể ứng tuyển vào ca tương lai dù công việc không xuất hiện trong gợi ý.</p></main>;
}
