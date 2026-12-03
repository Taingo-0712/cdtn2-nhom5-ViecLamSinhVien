import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {useAuth} from '../../auth/AuthContext.jsx';
import {getReviews} from '../../api/workflowApi.js';

export default function ApplicationReviewLink({applicationId,canReview,reviewLabel,className}) {
  const {user}=useAuth(),[status,setStatus]=useState(null);
  const reviewerId=user.user_id;
  useEffect(()=>{
    setStatus(null);
    if(!canReview)return;
    const controller=new AbortController();
    getReviews(applicationId,{signal:controller.signal})
      .then(({data})=>{if(!controller.signal.aborted)setStatus({applicationId,reviewerId,canCreate:!data.some(review=>review.reviewer_id===reviewerId)});})
      .catch(()=>{if(!controller.signal.aborted)setStatus({applicationId,reviewerId,canCreate:false});});
    return ()=>controller.abort();
  },[applicationId,canReview,reviewerId]);
  const currentStatus=status?.applicationId===applicationId && status.reviewerId===reviewerId?status:null;
  const canCreate=canReview && currentStatus?.canCreate;
  return <Link className={className} aria-busy={canReview && !currentStatus} to={`/${user.role==='STUDENT'?'student':'employer'}/applications/${applicationId}/reviews`}>{canCreate?reviewLabel:'Xem đánh giá'}</Link>;
}
