import PageHeading from '../../components/PageHeading.jsx';
import Breadcrumbs from '../../components/Breadcrumbs.jsx';
import {useEffect,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import JobEditor from '../../components/JobEditor.jsx';
import {createJob} from '../../api/jobApi.js';
export default function CreateJobPage() {
  const navigate=useNavigate(),[created,setCreated]=useState(false);
  useEffect(()=>{
    if(!created)return;
    const timer=setTimeout(()=>navigate('/employer/jobs',{replace:true,state:{jobCreated:true,jobCreatedApproved:created==='APPROVED'}}),1500);
    return ()=>clearTimeout(timer);
  },[created,navigate]);
  async function save(payload) {
    const result=await createJob(payload);
    setCreated(result.data.moderation_status);
    return result;
  }
  return <main id="main-content" className="site-container employer-jobs-page create-job-page"><PageHeading eyebrow="NHÀ TUYỂN DỤNG">Tạo tin tuyển dụng</PageHeading><Breadcrumbs items={[{label:'Quản lý tin tuyển dụng',to:'/employer/jobs'},{label:'Tạo tin tuyển dụng'}]}/><JobEditor onSave={save}/></main>;
}
