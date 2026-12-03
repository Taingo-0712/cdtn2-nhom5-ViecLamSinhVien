import PageHeading from '../../components/PageHeading.jsx';
import Breadcrumbs from '../../components/Breadcrumbs.jsx';
import {useEffect,useState} from 'react';
import {useParams} from 'react-router-dom';
import {getJobById,updateJob} from '../../api/jobApi.js';
import JobEditor from '../../components/JobEditor.jsx';
import {useAuth} from '../../auth/AuthContext.jsx';
export default function EditJobPage() {
  const {user}=useAuth();
  const {jobId}=useParams(),[state,setState]=useState({loading:true}),[attempt,retry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();setState({loading:true});
    getJobById(jobId,{signal:controller.signal}).then(({data,editLocked})=>{if(!controller.signal.aborted)setState({job:data,editLocked});}).catch(error=>{if(!controller.signal.aborted)setState({error});});
    return ()=>controller.abort();
  },[jobId,attempt]);
  return <main id="main-content" className="site-container employer-jobs-page"><PageHeading eyebrow="NHÀ TUYỂN DỤNG">Sửa tin tuyển dụng</PageHeading><Breadcrumbs items={[{label:'Quản lý tin tuyển dụng',to:'/employer/jobs'},{label:'Sửa tin tuyển dụng'}]}/>
    {state.loading && <p role="status">Đang tải tin tuyển dụng…</p>}
    {state.error && <div role="alert"><p>{state.error.message}</p><button onClick={()=>retry(n=>n+1)}>Thử lại</button></div>}
    {state.job && <><h2>{state.job.title}</h2>{state.job.employer.user_id!==user.user_id?<p role="alert">Bạn chỉ được sửa tin tuyển dụng của mình.</p>:state.job.status!=='RECRUITING'?<p>Tin không còn đang tuyển, không thể sửa nội dung hoặc lịch ca.</p>:<JobEditor key={jobId+'-'+attempt} job={state.job} editLocked={state.editLocked} onSave={input=>updateJob(jobId,input)}/>}</>}
  </main>;
}
