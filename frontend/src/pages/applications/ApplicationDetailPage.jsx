import {useEffect,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {getApplication} from '../../api/applicationApi.js';
import ApplicationContent from './ApplicationContent.jsx';
import '../../styles/applications.css';
const jobStatuses={RECRUITING:'Đang tuyển',FILLED:'Đã đóng tuyển',COMPLETED:'Đã hoàn thành',EXPIRED:'Đã hết hạn',CANCELLED:'Đã hủy'};
export default function ApplicationDetailPage() {
  const {applicationId}=useParams();
  const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[reload,setReload]=useState(0),[now,setNow]=useState(Date.now());
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return ()=>clearInterval(timer);},[]);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');setData(null);
    getApplication(applicationId,{signal:controller.signal}).then(result=>{if(!controller.signal.aborted)setData(result.data);}).catch(err=>{if(!controller.signal.aborted)setError(err.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[applicationId,reload]);
  return <main id="main-content" className="site-container application-page"><h1>Đơn ứng tuyển #{applicationId}</h1><Link to="/employer/jobs">Về tin tuyển dụng của tôi</Link>
    {loading?<p role="status">Đang tải đơn ứng tuyển…</p>:error?<div role="alert"><p>{error}</p><button onClick={()=>setReload(n=>n+1)}>Thử lại</button></div>:data && <>
      <h2>{data.student.full_name}</h2><p>{data.job.title} · Trạng thái tin: {jobStatuses[data.job.status]}</p>
      <Link to={`/employer/jobs/${data.job_id}/applications`}>Về danh sách ứng viên</Link><ApplicationContent key={data.application_id} application={data} now={now}/>
    </>}
  </main>;
}
