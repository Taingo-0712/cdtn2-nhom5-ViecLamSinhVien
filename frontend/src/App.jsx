import {lazy,Suspense} from 'react';
import {Link,Navigate,Route,Routes,useLocation} from 'react-router-dom';
import HomePage from './pages/jobs/HomePage.jsx';
import JobDetailPage from './pages/jobs/JobDetailPage.jsx';
import JobLayout from './components/JobLayout.jsx';
import {compatibleJobSearch} from './api/jobSearchParams.js';
import './styles/jobs.css';
const LocationPreviewPage=import.meta.env.DEV?lazy(()=>import('./pages/dev/LocationPreviewPage.jsx')):null;
function LegacyJobsRedirect() {
  const {search}=useLocation();const clean=compatibleJobSearch(search);
  return <Navigate replace to={'/'+(clean.size?'?'+clean:'')}/>;
}
export default function App(){return <Routes>
  {import.meta.env.DEV && <Route path="/dev/locations" element={<Suspense fallback={<p>Đang tải…</p>}><LocationPreviewPage/></Suspense>}/>}
  <Route element={<JobLayout/>}><Route path="/" element={<HomePage/>}/><Route path="/jobs" element={<LegacyJobsRedirect/>}/><Route path="/jobs/:jobId" element={<JobDetailPage/>}/><Route path="*" element={<main id="main-content" className="site-container result-message"><h1>Trang không tồn tại</h1><Link className="primary-button" to="/">Về trang chủ</Link></main>}/></Route>
</Routes>;}
