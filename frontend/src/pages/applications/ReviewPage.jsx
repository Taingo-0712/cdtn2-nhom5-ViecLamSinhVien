import {useEffect,useRef,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {useAuth} from '../../auth/AuthContext.jsx';
import {getApplication} from '../../api/applicationApi.js';
import {getReviews,createReview} from '../../api/workflowApi.js';
import '../../styles/reviews.css';
export default function ReviewPage() {
  const {applicationId}=useParams(),{user}=useAuth();
  const [application,setApplication]=useState(null),[reviews,setReviews]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[reload,setReload]=useState(0);
  const [rating,setRating]=useState(''),[comment,setComment]=useState(''),[busy,setBusy]=useState(false),[saveError,setSaveError]=useState(''),[notice,setNotice]=useState(''),[stale,setStale]=useState(false);
  const request=useRef(null),student=user.role==='STUDENT';
  const detail=`/${student?'student':'employer'}/applications/${applicationId}`;
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');setApplication(null);setReviews([]);setSaveError('');setStale(false);
    Promise.all([getApplication(applicationId,{signal:controller.signal}),getReviews(applicationId,{signal:controller.signal})])
      .then(([a,r])=>{if(!controller.signal.aborted){setApplication(a.data);setReviews(r.data);}})
      .catch(err=>{if(!controller.signal.aborted)setError(err.message);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[applicationId,reload]);
  useEffect(()=>()=>request.current?.abort(),[]);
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
  return <main id="main-content" className="site-container review-page"><h1>Đánh giá hai chiều</h1><Link to={detail}>Về chi tiết đơn ứng tuyển</Link>
    {loading?<p role="status">Đang tải đánh giá…</p>:error?<div role="alert"><p>{error}</p><button onClick={()=>setReload(n=>n+1)}>Thử lại</button></div>:application && <>
      <h2>{application.job.title}</h2><p>Đơn #{application.application_id} · {application.student.full_name}</p>
      <p>Mỗi bên được gửi một đánh giá cho đơn đã được duyệt khi công việc hoàn thành.</p>
      <section aria-label="Các đánh giá"><h2>Các đánh giá</h2>{reviews.length===0?<p>Chưa có đánh giá.</p>:<ul className="review-list">{reviews.map(r=><li key={r.review_id}>
        <h3>{r.reviewer_id===user.user_id?'Đánh giá của bạn':student?'Nhà tuyển dụng đánh giá bạn':'Sinh viên đánh giá bạn'}</h3>
        <p aria-label={`${r.rating} trên 5 sao`}>{'★'.repeat(r.rating)}{'☆'.repeat(5-r.rating)} · {r.rating}/5</p>
        <p className="review-comment">{r.comment||'Không có nhận xét.'}</p><time dateTime={r.created_at}>{new Date(r.created_at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}</time>
      </li>)}</ul>}</section>
      {notice && <p role="status">{notice}</p>}
      {own?<p>Bạn đã đánh giá đơn này. Mỗi bên chỉ được đánh giá một lần.</p>:!eligible?<p>Chưa thể đánh giá: tin phải hoàn thành và đơn phải được duyệt.</p>:!stale && <form onSubmit={submit} aria-label="Gửi đánh giá" aria-busy={busy}>
        <h2>{student?'Đánh giá nhà tuyển dụng':'Đánh giá sinh viên'}</h2>
        <fieldset disabled={busy}><legend>Điểm đánh giá (bắt buộc)</legend><div className="review-stars">{[1,2,3,4,5].map(n=><label key={n}><input type="radio" name="rating" value={n} checked={rating===String(n)} required onChange={e=>setRating(e.target.value)}/>{n} ★</label>)}</div></fieldset>
        <label htmlFor="review-comment">Nhận xét (không bắt buộc, tối đa 2000 ký tự)</label><textarea id="review-comment" rows="5" value={comment} disabled={busy} onChange={e=>setComment(e.target.value)} aria-describedby="comment-length"/>
        <p id="comment-length">{[...comment].length}/2000 ký tự</p><button disabled={busy}>{busy?'Đang gửi…':'Gửi đánh giá'}</button>
      </form>}
      {saveError && <p role="alert">{saveError}</p>}
      <p><button disabled={busy} onClick={()=>setReload(n=>n+1)}>Tải lại đánh giá</button></p>
    </>}
  </main>;
}
