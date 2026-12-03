import PageHeading from '../../components/PageHeading.jsx';
import Breadcrumbs from '../../components/Breadcrumbs.jsx';
import {useEffect,useRef,useState} from 'react';
import {useNavigate,useParams} from 'react-router-dom';
import {useAuth} from '../../auth/AuthContext.jsx';
import {getApplication} from '../../api/applicationApi.js';
import {getJobById} from '../../api/jobApi.js';
import {getReviews,createReview} from '../../api/workflowApi.js';
import {jobStatusLabels} from '../../components/JobCard.jsx';
import '../../styles/reviews.css';
import '../../styles/applications.css';
const ratingLabels=['','Rất không hài lòng','Chưa hài lòng','Bình thường','Hài lòng','Rất hài lòng'];
function ReviewIcon({store=false}) {
  return <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{store?<><path d="M3 10h18l-2-6H5l-2 6Zm1 4v7h16v-7M9 21v-6h6v6"/><path d="M3 10v2a3 3 0 0 0 4 2 3 3 0 0 0 5 0 3 3 0 0 0 5 0 3 3 0 0 0 4-2v-2"/></>:<><circle cx="12" cy="7" r="4"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/></>}</svg>;
}
export default function ReviewPage() {
  const {applicationId}=useParams(),{user}=useAuth(),navigate=useNavigate();
  const [application,setApplication]=useState(null),[reviews,setReviews]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[reload,setReload]=useState(0);
  const [rating,setRating]=useState(''),[comment,setComment]=useState(''),[busy,setBusy]=useState(false),[saveError,setSaveError]=useState(''),[notice,setNotice]=useState(''),[stale,setStale]=useState(false);
  const [employer,setEmployer]=useState(null),[profileAttempt,retryProfile]=useState(0);
  const request=useRef(null),resultDialog=useRef(null),student=user.role==='STUDENT';
  const reviewTitle=student?'Đánh giá nhà tuyển dụng':'Đánh giá ứng viên';
  const detail=`/${student?'student':'employer'}/applications/${applicationId}`;
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');setApplication(null);setReviews([]);setSaveError('');setNotice('');setStale(false);
    Promise.all([getApplication(applicationId,{signal:controller.signal}),getReviews(applicationId,{signal:controller.signal})])
      .then(([a,r])=>{if(!controller.signal.aborted){setApplication(a.data);setReviews(r.data);}})
      .catch(err=>{if(!controller.signal.aborted)setError(err.message);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[applicationId,reload]);
  const jobId=application?.job_id;
  useEffect(()=>{
    setEmployer(null);
    if(!student || !jobId)return;
    const controller=new AbortController();
    getJobById(jobId,{signal:controller.signal})
      .then(({data})=>{if(!controller.signal.aborted)setEmployer({jobId,name:data.employer.display_name,error:false});})
      .catch(()=>{if(!controller.signal.aborted)setEmployer({jobId,name:null,error:true});});
    return ()=>controller.abort();
  },[student,jobId,profileAttempt]);
  useEffect(()=>()=>request.current?.abort(),[]);
  useEffect(()=>{
    if(!notice || application?.application_id!==applicationId)return;
    const popup=resultDialog.current;
    popup.showModal();
    const timer=setTimeout(()=>navigate(student?detail:`/employer/jobs/${application.job_id}/applications`,{replace:true}),1500);
    return ()=>{clearTimeout(timer);popup.close();};
  },[student,notice,application,applicationId,detail,navigate]);
  const own=reviews.find(r=>r.reviewer_id===user.user_id),eligible=application?.status==='APPROVED' && application?.job.status==='COMPLETED';
  async function submit(event) {
    event.preventDefault();if(request.current)return;
    setSaveError('');setNotice('');
    if(!rating || [...comment].length>2000){setSaveError('Chọn từ 1 đến 5 sao; nhận xét tối đa 2000 ký tự.');return;}
    const controller=new AbortController();request.current=controller;setBusy(true);
    try {
      const result=await createReview(applicationId,{rating:Number(rating),comment:comment||null},{signal:controller.signal});
      if(!controller.signal.aborted){setReviews(rows=>[...rows,result.data].sort((a,b)=>a.created_at.localeCompare(b.created_at)|| (BigInt(a.review_id)<BigInt(b.review_id)?-1:1)));setNotice('Đã gửi đánh giá.');}
    } catch(err) {
      if(!controller.signal.aborted){setSaveError(err.message);if(err.status===409)setStale(true);}
    } finally {if(!controller.signal.aborted){request.current=null;setBusy(false);}}
  }
  return <main id="main-content" className="site-container review-page"><PageHeading>{reviewTitle}</PageHeading>
    <Breadcrumbs items={student?[{label:'Đơn ứng tuyển của tôi',to:'/student/applications'},{label:'Chi tiết đơn ứng tuyển',to:detail},{label:reviewTitle}]:[{label:'Quản lý tin tuyển dụng',to:'/employer/jobs'},{label:'Ứng viên của tin',to:application?`/employer/jobs/${application.job_id}/applications`:undefined},{label:'Chi tiết đơn ứng tuyển',to:detail},{label:reviewTitle}]}/>
    {loading?<p role="status">Đang tải đánh giá…</p>:error?<div role="alert"><p>{error}</p><button onClick={()=>setReload(n=>n+1)}>Thử lại</button></div>:application && <div className="review-workspace">
      <section className="review-context" aria-label="Thông tin đánh giá">
        <div className="review-person"><span className="review-person-icon"><ReviewIcon store={student}/></span><div>
          <h2>{student?(employer?.jobId===jobId?employer.name||'Nhà tuyển dụng':'Đang tải nhà tuyển dụng…'):application.student.full_name}</h2>
          <p>{student?'Nhà tuyển dụng':'Sinh viên'}</p>
          {student && employer?.jobId===jobId && employer.error && <button className="review-profile-retry" type="button" onClick={()=>retryProfile(n=>n+1)}>Tải lại thông tin nhà tuyển dụng</button>}
        </div></div>
        <div className="review-job"><p className="review-context-label">Công việc <span>Đơn #{application.application_id}</span></p><h3>{application.job.title}</h3>
          <p className={'review-job-status'+(application.job.status==='COMPLETED'?' is-completed':'')}><span aria-hidden="true">{application.job.status==='COMPLETED'?'✓':'•'}</span>{application.job.status==='COMPLETED'?'Công việc đã hoàn thành':jobStatusLabels[application.job.status]}</p>
        </div>
      </section>
      {own?<p className="review-info">Bạn đã đánh giá đơn này. Mỗi bên chỉ được đánh giá một lần.</p>:!eligible?<p className="review-info">Chưa thể đánh giá: tin phải hoàn thành và đơn phải được duyệt.</p>:!stale && <form className="review-form" onSubmit={submit} aria-label="Gửi đánh giá" aria-busy={busy}>
        <fieldset className="review-rating" disabled={busy} aria-describedby="rating-hint"><legend>Trải nghiệm làm việc của bạn thế nào?</legend><div className="review-stars">{[1,2,3,4,5].map(n=><label key={n} className={Number(rating)>=n?'is-selected':''}>
          <input type="radio" name="rating" aria-label={`${n} ★`} value={n} checked={rating===String(n)} required onChange={e=>setRating(e.target.value)}/>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.5 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5-5.8-3-5.8 3 1.1-6.5-4.7-4.6 6.5-.9Z"/></svg>
        </label>)}</div><p id="rating-hint" aria-live="polite">{rating?`${rating}/5 · ${ratingLabels[Number(rating)]}`:'Chọn số sao đánh giá'}</p></fieldset>
        <label htmlFor="review-comment">Nhận xét (không bắt buộc, tối đa 2000 ký tự)</label>
        <textarea id="review-comment" rows="5" value={comment} disabled={busy} placeholder={student?'Chia sẻ trải nghiệm của bạn về nhà tuyển dụng, môi trường và công việc…':'Chia sẻ trải nghiệm của bạn về thái độ, trách nhiệm và quá trình làm việc của sinh viên…'} onChange={e=>setComment(e.target.value)} aria-describedby="comment-length"/>
        <p id="comment-length" className={'review-character-count'+([...comment].length>2000?' is-over-limit':'')}>{[...comment].length}/2000 ký tự</p>
        <p className="review-info"><span aria-hidden="true">ⓘ</span> Bạn chỉ được gửi đánh giá một lần. Đánh giá không thể chỉnh sửa hoặc xóa sau khi gửi.</p>
        {saveError && <p role="alert">{saveError}</p>}
        <button className="review-submit" disabled={busy || !rating}>{busy?'Đang gửi…':'Gửi đánh giá'}</button>
      </form>}
      {saveError && (own || !eligible || stale) && <p role="alert">{saveError}</p>}
      <section className="review-history" aria-label="Các đánh giá"><h2>Các đánh giá</h2>{reviews.length===0?<p>Chưa có đánh giá.</p>:<ul className="review-list">{reviews.map(r=><li key={r.review_id}>
        <h3>{r.reviewer_id===user.user_id?'Đánh giá của bạn':student?'Nhà tuyển dụng đánh giá bạn':'Sinh viên đánh giá bạn'}</h3>
        <p className="review-saved-rating" aria-label={`${r.rating} trên 5 sao`}>{'★'.repeat(r.rating)}{'☆'.repeat(5-r.rating)} <span>· {r.rating}/5</span></p>
        <p className="review-comment">{r.comment||'Không có nhận xét.'}</p><time dateTime={r.created_at}>{new Date(r.created_at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}</time>
      </li>)}</ul>}</section>
    </div>}
    <dialog ref={resultDialog} className="application-result-dialog" aria-labelledby="review-result-notice" onCancel={event=>event.preventDefault()}>
      <span className="application-result-icon" aria-hidden="true">✓</span>
      <p id="review-result-notice" role="status" tabIndex={-1} autoFocus>{notice}</p>
    </dialog>
  </main>;
}
