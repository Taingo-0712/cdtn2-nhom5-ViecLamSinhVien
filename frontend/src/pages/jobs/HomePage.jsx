import {useEffect,useRef,useState} from 'react';
import {useLocation,useNavigationType,useSearchParams} from 'react-router-dom';
import {getJobs} from '../../api/jobApi.js';
import JobCard from '../../components/JobCard.jsx';
import JobFilters from '../../components/JobFilters.jsx';
import AppliedJobFilters,{removeJobFilter} from '../../components/AppliedJobFilters.jsx';
export default function HomePage() {
  const [params,setParams]=useSearchParams();
  const navigationType=useNavigationType();
  const {state:navigationState}=useLocation();
  const [keywordValue,setKeywordValue]=useState(()=>params.get('keyword')||'');
  const pendingSearch=useRef(null);
  const latestSearch=useRef(params.toString());
  const keywordTimer=useRef(null),keywordDraft=useRef(keywordValue),composing=useRef(false);
  const cancelKeyword=()=>{clearTimeout(keywordTimer.current);keywordTimer.current=null;};
  useEffect(()=>()=>cancelKeyword(),[]);
  const [resetCount,setResetCount]=useState(0),[filtersOpen,setFiltersOpen]=useState(true),[applied,setApplied]=useState(0);
  const resultsRef=useRef(null);
  useEffect(()=>{if(!applied)return;const target=resultsRef.current;target?.focus({preventScroll:true});target?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});},[applied]);
  const search=params.toString();
  useEffect(()=>{
    latestSearch.current=search;
    // Router transitions may commit after the next keystroke. Keep the urgent
    // input until its URL commits; Back/Forward always restores the URL value.
    if(navigationType==='POP' || !navigationState?.jobSearch){
      cancelKeyword();pendingSearch.current=null;keywordDraft.current=new URLSearchParams(search).get('keyword')||'';setKeywordValue(keywordDraft.current);
    }else if(pendingSearch.current===null || search===pendingSearch.current){
      pendingSearch.current=null;
      if(keywordTimer.current===null&&!composing.current){keywordDraft.current=new URLSearchParams(search).get('keyword')||'';setKeywordValue(keywordDraft.current);}
    }
  },[search,navigationType,navigationState]);
  const filterKey=[...params].filter(([key])=>!['keyword','page','size'].includes(key)).map(entry=>entry.join('=')).join('&');
  const page=/^[1-9]\d*$/.test(params.get('page')||'') && Number.isSafeInteger(Number(params.get('page'))) ? Number(params.get('page')) : 1;
  const [state,setState]=useState({loading:true,jobs:[],meta:null,error:null});const [attempt,retry]=useState(0);
  useEffect(()=>{const controller=new AbortController();setState({loading:true,jobs:[],meta:null,error:null});getJobs({params:new URLSearchParams(search),signal:controller.signal}).then(({data,meta})=>{if(!controller.signal.aborted)setState({loading:false,jobs:data,meta,error:null});}).catch(error=>{if(!controller.signal.aborted)setState({loading:false,jobs:[],meta:null,error});});return()=>controller.abort();},[search,attempt]);
  const navigateSearch=(next,{preserveDraft=false,...options}={})=>{pendingSearch.current=next.toString();if(!preserveDraft){cancelKeyword();keywordDraft.current=next.get('keyword')||'';setKeywordValue(keywordDraft.current);}setParams(next,{...options,state:{jobSearch:true}});};
  const reset=()=>{navigateSearch(new URLSearchParams());setResetCount(n=>n+1);setFiltersOpen(true);retry(n=>n+1);};
  const keyword=value=>{const next=new URLSearchParams(pendingSearch.current??latestSearch.current);value?next.set('keyword',value):next.delete('keyword');next.set('page','1');navigateSearch(next,{replace:true,preventScrollReset:true});};
  const changeKeyword=value=>{cancelKeyword();keywordDraft.current=value;setKeywordValue(value);if(composing.current)return;if(!value){keyword('');return;}keywordTimer.current=setTimeout(()=>{keywordTimer.current=null;keyword(value);},400);};
  const submitKeyword=event=>{event.preventDefault();if(composing.current||event.nativeEvent.isComposing)return;keyword(keywordDraft.current);setFiltersOpen(false);setApplied(n=>n+1);};
  const apply=({locations,...values})=>{const next=new URLSearchParams(pendingSearch.current??search);keywordValue?next.set('keyword',keywordValue):next.delete('keyword');for(const [key,value] of Object.entries(values)){value?next.set(key,value):next.delete(key);}if(locations.length){next.delete('city');next.set('locations',JSON.stringify(locations));}else next.delete('locations');next.set('page','1');navigateSearch(next,{preventScrollReset:true});setFiltersOpen(false);setApplied(n=>n+1);};
  const removeFilter=filter=>{const next=removeJobFilter(pendingSearch.current??search,filter);navigateSearch(next,{preventScrollReset:true,preserveDraft:!filter.keys?.includes('keyword')&&keywordTimer.current!==null});setApplied(n=>n+1);};
  const removeUnavailableCategory=id=>{const next=new URLSearchParams(pendingSearch.current??search);if(next.get('category_id')!==id)return;next.delete('category_id');next.set('page','1');navigateSearch(next,{replace:true,preventScrollReset:true,preserveDraft:true});};
  const setPage=value=>{if(keywordTimer.current!==null||composing.current){keyword(keywordDraft.current);return;}const next=new URLSearchParams(pendingSearch.current??search);next.set('page',String(value));navigateSearch(next,{preventScrollReset:true});};
  return <main id="main-content"><section className="home-hero"><div className="site-container hero-inner"><div className="hero-copy"><h1>Đi học hết mình.<br/>Đi làm <em>đúng ý.</em></h1><p>Khám phá công việc phù hợp với nhịp sống sinh viên.<br className="desktop-break"/> Thêm trải nghiệm, thêm tự tin cho hành trình phía trước.</p><a className="primary-button" href="#co-hoi">Khám phá cơ hội <span aria-hidden="true">↓</span></a></div><div className="hero-art" aria-hidden="true"><div className="art-orbit"/><div className="art-stamp">TƯƠNG LAI<br/><strong>bắt đầu từ đây</strong><span>↗</span></div><div className="art-card"><span className="art-icon">✳</span><span>HỌC HỎI MỖI NGÀY</span><strong>Trải nghiệm thật.<br/>Khởi đầu chất.</strong><div className="art-card-line"/><div className="art-card-bottom"><span>YOUR NEXT CHAPTER</span><b>↗</b></div></div><span className="art-star">✳</span></div></div></section>
    <section id="co-hoi" className="site-container opportunities" aria-labelledby="opportunity-title"><div className="section-heading page-heading"><div><p className="section-kicker">TÌM MỘT KHỞI ĐẦU PHÙ HỢP</p><h2 id="opportunity-title">Cơ hội dành cho bạn<span className="green-dot">.</span></h2></div></div>
    <form className="job-search" role="search" onSubmit={submitKeyword}><div><div className="job-search-field"><input id="job-keyword" aria-label="Tìm công việc" type="search" maxLength={200} placeholder="Tên công việc hoặc nội dung…" value={keywordValue} onChange={event=>changeKeyword(event.target.value)} onCompositionStart={()=>{composing.current=true;cancelKeyword();}} onCompositionEnd={event=>{composing.current=false;changeKeyword(event.currentTarget.value);}} onKeyDown={event=>{if(event.key==='Enter'&&(event.nativeEvent.isComposing||composing.current))event.preventDefault();}}/><button type="submit" className="job-search-submit" aria-label="Tìm kiếm công việc" title="Tìm kiếm công việc"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg></button></div><button type="button" className="secondary-button" disabled={!keywordValue} onClick={()=>keyword('')}>Xóa từ khóa</button></div></form>
    {(params.has('status')||params.has('city'))&&<p className="query-notice">Đang áp dụng đường dẫn lọc: {params.get('status')} {params.get('city')}. <button className="text-button" onClick={reset}>Bỏ toàn bộ bộ lọc</button></p>}
    <div className="browse-layout"><div className="job-filter-controls"><button type="button" className="secondary-button job-filter-toggle" aria-expanded={filtersOpen} aria-controls="home-job-filters" onClick={()=>setFiltersOpen(open=>!open)}>Bộ lọc <span aria-hidden="true">{filtersOpen?'⌃':'⌄'}</span></button><div id="home-job-filters" hidden={!filtersOpen}><JobFilters key={`${filterKey}:${resetCount}`} params={params} onApply={apply} onUnavailableCategory={removeUnavailableCategory} onReset={reset}/></div></div><div ref={resultsRef} tabIndex={-1} className="results job-results-target" role="region" aria-label="Danh sách công việc" aria-busy={state.loading}>{!filtersOpen&&<AppliedJobFilters params={params} onRemove={removeFilter}/>}<div className="results-heading"><p>{state.meta?<><strong>{state.meta.total_elements}</strong> cơ hội{!params.has('status')||params.get('status')==='RECRUITING'?' đang tuyển':''}</>:'Danh sách cơ hội'}</p><span>Mới nhất trước</span></div>
      {state.loading && <div className="loading-grid" role="status" aria-label="Đang tải tin tuyển dụng">{[1,2,3,4].map(i=><div className="skeleton-card" key={i}><span/><span/><span/></div>)}</div>}
      {state.error && <div className="result-message" role="alert"><span className="message-icon" aria-hidden="true">◎</span><h3>{state.error.status===400?'Bộ lọc không hợp lệ':'Chưa tải được cơ hội việc làm'}</h3><p>{state.error.status===400?'Vui lòng kiểm tra điều kiện hoặc bỏ toàn bộ bộ lọc.':'Kết nối có thể đang gián đoạn. Bạn hãy thử lại sau ít phút.'}</p><button className="secondary-button" onClick={()=>retry(n=>n+1)}>Thử lại</button><button className="text-button" onClick={reset}>Bỏ toàn bộ bộ lọc</button></div>}
      {!state.loading && !state.error && !state.jobs.length && <div className="result-message" role="status"><span className="message-icon" aria-hidden="true">⌕</span><h3>Chưa có cơ hội phù hợp</h3><p>Hãy thử từ khóa hoặc bộ lọc khác.</p><button className="secondary-button" onClick={reset}>Về danh sách mặc định</button></div>}
      {!!state.jobs.length && <div className="job-grid">{state.jobs.map(job=><JobCard key={job.job_id} job={job}/>)}</div>}
      {state.meta && state.meta.total_pages>1 && <nav className="pagination page-pagination" aria-label="Phân trang"><button aria-label="Trang trước" disabled={page===1} onClick={()=>setPage(page-1)}>←</button><span>Trang <strong>{page}</strong> / {state.meta.total_pages}</span><button aria-label="Trang sau" disabled={page>=state.meta.total_pages} onClick={()=>setPage(page+1)}>→</button></nav>}
    </div></div></section><section className="site-container encouragement"><span aria-hidden="true">✳</span><div><h2>Mỗi trải nghiệm là một bước tiến.</h2><p>Chọn cơ hội phù hợp. Viết tiếp hành trình của riêng bạn.</p></div><a href="#co-hoi" aria-label="Quay lại cơ hội việc làm">↗</a></section></main>;
}
