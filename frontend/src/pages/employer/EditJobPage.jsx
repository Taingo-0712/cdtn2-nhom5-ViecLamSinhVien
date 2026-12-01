import {useEffect,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {getJobById,updateJob} from '../../api/jobApi.js';
import JobEditor from '../../components/JobEditor.jsx';
export default function EditJobPage() {
  const {jobId}=useParams(),[state,setState]=useState({loading:true}),[attempt,retry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();setState({loading:true});
    getJobById(jobId,{signal:controller.signal}).then(({data,editLocked})=>{if(!controller.signal.aborted)setState({job:data,editLocked});}).catch(error=>{if(!controller.signal.aborted)setState({error});});
    return ()=>controller.abort();
  },[jobId,attempt]);
  return <main id="main-content" className="site-container employer-jobs-page"><p className="section-kicker">NHÀ TUYỂN DỤNG</p><h1>Sửa lịch ca</h1><Link to="/employer/jobs">← Tin tuyển dụng của tôi</Link>
    {state.loading && <p role="status">Đang tải lịch ca…</p>}
    {state.error && <div role="alert"><p>{state.error.message}</p><button onClick={()=>retry(n=>n+1)}>Thử lại</button></div>}
    {state.job && <><h2>{state.job.title}</h2>{state.job.status!=='RECRUITING'?<p>Tin không còn đang tuyển, không thể sửa lịch.</p>:<JobEditor key={jobId+'-'+attempt} job={state.job} editLocked={state.editLocked} onSave={input=>updateJob(jobId,input)}/>}</>}
  </main>;
}
