import {useEffect,useRef,useState} from 'react';
import {useLocation,useNavigationType,useSearchParams} from 'react-router-dom';
import {getJobs} from '../../api/jobApi.js';
import JobCard from '../../components/JobCard.jsx';
import JobFilters from '../../components/JobFilters.jsx';
export default function HomePage() {
  const [params,setParams]=useSearchParams();
  const navigationType=useNavigationType();
  const {state:navigationState}=useLocation();
  const [keywordValue,setKeywordValue]=useState(()=>params.get('keyword')||'');
  const pendingSearch=useRef(null);
  const [resetCount,setResetCount]=useState(0);
  const search=params.toString();
  useEffect(()=>{
    // Router transitions may commit after the next keystroke. Keep the urgent
    // input until its URL commits; Back/Forward always restores the URL value.
    if(navigationType==='POP' || !navigationState?.jobSearch || pendingSearch.current===null || search===pendingSearch.current){
      pendingSearch.current=null;setKeywordValue(new URLSearchParams(search).get('keyword')||'');
    }
  },[search,navigationType,navigationState]);
  const filterKey=[...params].filter(([key])=>!['keyword','page','size'].includes(key)).map(entry=>entry.join('=')).join('&');
  const page=/^[1-9]\d*$/.test(params.get('page')||'') && Number.isSafeInteger(Number(params.get('page'))) ? Number(params.get('page')) : 1;
  const [state,setState]=useState({loading:true,jobs:[],meta:null,error:null});const [attempt,retry]=useState(0);
  useEffect(()=>{const controller=new AbortController();setState({loading:true,jobs:[],meta:null,error:null});getJobs({params:new URLSearchParams(search),signal:controller.signal}).then(({data,meta})=>{if(!controller.signal.aborted)setState({loading:false,jobs:data,meta,error:null});}).catch(error=>{if(!controller.signal.aborted)setState({loading:false,jobs:[],meta:null,error});});return()=>controller.abort();},[search,attempt]);
  const navigateSearch=(next,options)=>{pendingSearch.current=next.toString();setKeywordValue(next.get('keyword')||'');setParams(next,{...options,state:{jobSearch:true}});};
  const reset=()=>{navigateSearch(new URLSearchParams());setResetCount(n=>n+1);retry(n=>n+1);};
  const keyword=value=>{const next=new URLSearchParams(pendingSearch.current??search);value?next.set('keyword',value):next.delete('keyword');next.set('page','1');navigateSearch(next,{replace:true,preventScrollReset:true});};
  const apply=({locations,...values})=>{const next=new URLSearchParams(pendingSearch.current??search);keywordValue?next.set('keyword',keywordValue):next.delete('keyword');for(const [key,value] of Object.entries(values)){value?next.set(key,value):next.delete(key);}if(locations.length){next.delete('city');next.set('locations',JSON.stringify(locations));}else next.delete('locations');next.set('page','1');navigateSearch(next,{preventScrollReset:true});};
  const setPage=value=>{const next=new URLSearchParams(pendingSearch.current??search);next.set('page',String(value));navigateSearch(next,{preventScrollReset:true});};
  return <main id="main-content"><section className="home-hero"><div className="site-container hero-inner"><div className="hero-copy"><span className="hero-kicker"><span/> DÀNH CHO NHỮNG KHỞI ĐẦU</span><h1>Đi học hết mình.<br/>Đi làm <em>đúng ý.</em></h1><p>Khám phá công việc phù hợp với nhịp sống sinh viên.<br className="desktop-break"/> Thêm trải nghiệm, thêm tự tin cho hành trình phía trước.</p><a className="primary-button" href="#co-hoi">Khám phá cơ hội <span aria-hidden="true">↓</span></a><div className="hero-footnote"><span aria-hidden="true">✦</span> Một công việc. Nhiều điều để trưởng thành.</div></div><div className="hero-art" aria-hidden="true"><div className="art-orbit"/><div className="art-stamp">TƯƠNG LAI<br/><strong>bắt đầu từ đây</strong><span>↗</span></div><div className="art-card"><span className="art-icon">✳</span><span>HỌC HỎI MỖI NGÀY</span><strong>Trải nghiệm thật.<br/>Khởi đầu chất.</strong><div className="art-card-line"/><div className="art-card-bottom"><span>YOUR NEXT CHAPTER</span><b>↗</b></div></div><div className="art-label">✧ Vừa sức bạn. Đúng lịch bạn.</div><span className="art-star">✳</span></div></div></section>
    <div className="benefits-bar"><div className="site-container benefits-inner"><span><b aria-hidden="true">◎</b> Cơ hội gần bạn</span><span><b aria-hidden="true">▦</b> Lịch làm việc rõ ràng</span><span><b aria-hidden="true">↗</b> Trải nghiệm để phát triển</span></div></div>
    <section id="co-hoi" className="site-container opportunities" aria-labelledby="opportunity-title"><div className="section-heading"><div><p className="section-kicker">TÌM MỘT KHỞI ĐẦU PHÙ HỢP</p><h2 id="opportunity-title">Cơ hội dành cho bạn<span className="green-dot">.</span></h2><p className="muted">Công việc mới, trải nghiệm mới — bắt đầu khám phá ngay hôm nay.</p></div><span className="section-pill">Dành cho sinh viên</span></div>
    <div className="job-search" role="search"><label htmlFor="job-keyword">Tìm công việc</label><div><input id="job-keyword" type="search" maxLength={200} placeholder="Tên công việc hoặc nội dung…" value={keywordValue} onChange={event=>keyword(event.target.value)}/><button className="secondary-button" disabled={!keywordValue} onClick={()=>keyword('')}>Xóa từ khóa</button></div></div>
    {(params.has('status')||params.has('city'))&&<p className="query-notice">Đang áp dụng đường dẫn lọc: {params.get('status')} {params.get('city')}. <button className="text-button" onClick={reset}>Bỏ toàn bộ bộ lọc</button></p>}
    <div className="browse-layout"><JobFilters key={`${filterKey}:${resetCount}`} params={params} onApply={apply} onReset={reset}/><div className="results" aria-busy={state.loading}><div className="results-heading"><p>{state.meta?<><strong>{state.meta.total_elements}</strong> cơ hội{!params.has('status')||params.get('status')==='RECRUITING'?' đang tuyển':''}</>:'Danh sách cơ hội'}</p><span>Mới nhất trước</span></div>
      {state.loading && <div className="loading-grid" role="status" aria-label="Đang tải tin tuyển dụng">{[1,2,3,4].map(i=><div className="skeleton-card" key={i}><span/><span/><span/></div>)}</div>}
      {state.error && <div className="result-message" role="alert"><span className="message-icon" aria-hidden="true">◎</span><h3>{state.error.status===400?'Bộ lọc không hợp lệ':'Chưa tải được cơ hội việc làm'}</h3><p>{state.error.status===400?'Vui lòng kiểm tra điều kiện hoặc bỏ toàn bộ bộ lọc.':'Kết nối có thể đang gián đoạn. Bạn hãy thử lại sau ít phút.'}</p><button className="secondary-button" onClick={()=>retry(n=>n+1)}>Thử lại</button><button className="text-button" onClick={reset}>Bỏ toàn bộ bộ lọc</button></div>}
      {!state.loading && !state.error && !state.jobs.length && <div className="result-message" role="status"><span className="message-icon" aria-hidden="true">⌕</span><h3>Chưa có cơ hội phù hợp</h3><p>Hãy thử từ khóa hoặc bộ lọc khác.</p><button className="secondary-button" onClick={reset}>Về danh sách mặc định</button></div>}
      {!!state.jobs.length && <div className="job-grid">{state.jobs.map(job=><JobCard key={job.job_id} job={job}/>)}</div>}
      {state.meta && state.meta.total_pages>1 && <nav className="pagination" aria-label="Phân trang"><button disabled={page===1} onClick={()=>setPage(page-1)}>← Trước</button><span>Trang <strong>{page}</strong> / {state.meta.total_pages}</span><button disabled={page>=state.meta.total_pages} onClick={()=>setPage(page+1)}>Sau →</button></nav>}
    </div></div></section><section className="site-container encouragement"><span aria-hidden="true">✳</span><div><h2>Mỗi trải nghiệm là một bước tiến.</h2><p>Chọn cơ hội phù hợp. Viết tiếp hành trình của riêng bạn.</p></div><a href="#co-hoi" aria-label="Quay lại cơ hội việc làm">↗</a></section></main>;
}
