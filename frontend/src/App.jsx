import {lazy,Suspense} from 'react';
import {Link,Navigate,Route,Routes,useLocation} from 'react-router-dom';
import HomePage from './pages/jobs/HomePage.jsx';
import JobDetailPage from './pages/jobs/JobDetailPage.jsx';
import JobLayout from './components/JobLayout.jsx';
import {compatibleJobSearch} from './api/jobSearchParams.js';
import {AuthProvider} from './auth/AuthContext.jsx';
import RequireRole from './routes/RequireRole.jsx';
import LoginPage from './pages/auth/LoginPage.jsx';
import RegisterPage from './pages/auth/RegisterPage.jsx';
import AccountHomePage from './pages/auth/AccountHomePage.jsx';
import ProfilePage from './pages/profile/ProfilePage.jsx';
import AdminUsersPage from './pages/admin/AdminUsersPage.jsx';
import AdminDashboardPage from './pages/admin/AdminDashboardPage.jsx';
import JobCategoriesPage from './pages/admin/JobCategoriesPage.jsx';
import JobModerationPage from './pages/admin/JobModerationPage.jsx';
import EmployerJobsPage from './pages/employer/EmployerJobsPage.jsx';
import CreateJobPage from './pages/employer/CreateJobPage.jsx';
import EditJobPage from './pages/employer/EditJobPage.jsx';
import AvailabilityPage from './pages/student/AvailabilityPage.jsx';
import RecommendationsPage from './pages/student/RecommendationsPage.jsx';
import ApplyPage from './pages/applications/ApplyPage.jsx';
import EmployerApplicationsPage from './pages/applications/EmployerApplicationsPage.jsx';
import ApplicationDetailPage from './pages/applications/ApplicationDetailPage.jsx';
import StudentApplicationsPage from './pages/applications/StudentApplicationsPage.jsx';
import ReviewPage from './pages/applications/ReviewPage.jsx';
import NotificationsPage from './pages/student/NotificationsPage.jsx';
import './styles/jobs.css';
const LocationPreviewPage=import.meta.env.DEV?lazy(()=>import('./pages/dev/LocationPreviewPage.jsx')):null;
function LegacyJobsRedirect() {
  const {search}=useLocation();const clean=compatibleJobSearch(search);
  return <Navigate replace to={'/'+(clean.size?'?'+clean:'')}/>;
}
export default function App(){const location=useLocation();return <AuthProvider><Routes>
  {import.meta.env.DEV && <Route path="/dev/locations" element={<Suspense fallback={<p>Đang tải…</p>}><LocationPreviewPage/></Suspense>}/>}
  <Route element={<JobLayout/>}><Route path="/login" element={<LoginPage/>}/><Route path="/register" element={<RegisterPage/>}/>
    {['STUDENT','EMPLOYER','ADMIN'].map(role=><Route key={role} element={<RequireRole role={role}/>}><Route path={'/'+role.toLowerCase()} element={<AccountHomePage/>}/></Route>)}
    {['STUDENT','EMPLOYER'].map(role=><Route key={role+'-profile'} element={<RequireRole role={role}/>}><Route path={'/'+role.toLowerCase()+'/profile'} element={<ProfilePage key={role}/>}/></Route>)}
    {['STUDENT','EMPLOYER'].map(role=><Route key={role+'-reviews'} element={<RequireRole role={role}/>}><Route path={'/'+role.toLowerCase()+'/applications/:applicationId/reviews'} element={<ReviewPage key={location.pathname}/>}/></Route>)}
    <Route element={<RequireRole role="ADMIN"/>}><Route path="/admin/dashboard" element={<AdminDashboardPage/>}/><Route path="/admin/users" element={<AdminUsersPage/>}/><Route path="/admin/job-categories" element={<JobCategoriesPage/>}/><Route path="/admin/jobs" element={<JobModerationPage/>}/></Route>
    <Route element={<RequireRole role="EMPLOYER"/>}><Route path="/employer/jobs" element={<EmployerJobsPage/>}/><Route path="/employer/jobs/new" element={<CreateJobPage/>}/><Route path="/employer/jobs/:jobId/edit" element={<EditJobPage/>}/><Route path="/employer/jobs/:jobId/applications" element={<EmployerApplicationsPage key={location.pathname}/>}/><Route path="/employer/applications/:applicationId" element={<ApplicationDetailPage key={location.pathname}/>}/></Route>
    <Route element={<RequireRole role="STUDENT"/>}><Route path="/student/notifications" element={<NotificationsPage/>}/><Route path="/student/availability" element={<AvailabilityPage/>}/><Route path="/student/recommendations" element={<RecommendationsPage/>}/><Route path="/student/applications" element={<StudentApplicationsPage/>}/><Route path="/student/applications/:applicationId" element={<ApplicationDetailPage key={location.pathname}/>}/><Route path="/jobs/:jobId/apply" element={<ApplyPage key={location.pathname}/>}/></Route>
    <Route path="/" element={<HomePage/>}/><Route path="/jobs" element={<LegacyJobsRedirect/>}/><Route path="/jobs/:jobId" element={<JobDetailPage/>}/><Route path="*" element={<main id="main-content" className="site-container result-message"><h1>Trang không tồn tại</h1><Link className="primary-button" to="/">Về trang chủ</Link></main>}/></Route>
</Routes></AuthProvider>;}
