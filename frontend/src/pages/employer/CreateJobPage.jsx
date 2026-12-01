import {Link} from 'react-router-dom';
import JobEditor from '../../components/JobEditor.jsx';
import {createJob} from '../../api/jobApi.js';
export default function CreateJobPage() {
  return <main id="main-content" className="site-container employer-jobs-page"><p className="section-kicker">NHÀ TUYỂN DỤNG</p><h1>Tạo tin tuyển dụng</h1><Link to="/employer/jobs">← Tin tuyển dụng của tôi</Link><JobEditor onSave={createJob}/></main>;
}
