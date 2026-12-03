import {useEffect} from 'react';
import {Link,NavLink,Outlet,useLocation} from 'react-router-dom';
import {useAuth} from '../auth/AuthContext.jsx';
import {loginUrl} from '../auth/returnTo.js';
import AccountDropdown from './AccountDropdown.jsx';
import brandLogo from '../assets/job-ranh-logo.png';
import '../styles/auth.css';
export default function JobLayout() {
  const {user,token}=useAuth();
  const memberNavigation=['STUDENT','EMPLOYER','ADMIN'].includes(user?.role);
  const {pathname,hash}=useLocation();
  const authPage=/^\/(?:login|register)\/?$/.test(pathname);
  useEffect(()=>{
    // Query updates belong to the current form; only page/anchor navigation
    // moves focus, so typing a keyword keeps the keyboard in the search field.
    const target=document.getElementById(hash.slice(1)) || document.getElementById('main-content');
    if(!target)return;
    target.tabIndex=-1;
    target.focus({preventScroll:true});
    if(hash)target.scrollIntoView();else window.scrollTo(0,0);
  },[pathname,hash]);
  return <div className="jobs-app"><a className="skip-link" href="#main-content">Đến nội dung chính</a>
    {import.meta.env.MODE==='test' && <div className="fixture-notice" role="note">BẢN KIỂM THỬ D01 · Dữ liệu minh họa trong PostgreSQL riêng · Chưa mở tuyển dụng thực tế</div>}
    <header className="site-header"><div className={'site-container header-inner'+(memberNavigation?' header-inner--member':'')}>
      <Link to="/" className="brand" aria-label="JobRảnh — Trang chủ"><span className="brand-mark" aria-hidden="true"><img src={brandLogo} alt="" width="2000" height="2000" /></span><span className="brand-wordmark"><span className="brand-job">Job</span><span className="brand-ranh">Rảnh</span></span></Link>
      <nav className="site-nav" aria-label="Điều hướng chính">
        <NavLink to="/" className="nav-home" end>Trang chủ</NavLink>
        {user?.role==='STUDENT' ? <>
          <NavLink to="/student/notifications">Thông báo</NavLink>
          <NavLink to="/student/applications">Đơn ứng tuyển của tôi</NavLink>
          <NavLink to="/student/availability">Lịch rảnh</NavLink>
          <NavLink to="/student/recommendations">Công việc phù hợp</NavLink>
        </> : user?.role==='EMPLOYER' ? <>
          <NavLink to="/employer/jobs" end>Quản lý tin tuyển dụng</NavLink>
          <NavLink to="/employer/jobs/new">Đăng tin</NavLink>
        </> : user?.role==='ADMIN' ? <>
          <NavLink to="/admin/jobs">Kiểm duyệt tin</NavLink>
          <NavLink to="/admin/users">Quản lý tài khoản</NavLink>
          <NavLink to="/admin/job-categories">Quản lý danh mục</NavLink>
          <NavLink to="/admin/dashboard">Thống kê</NavLink>
        </> : null}
      </nav>
      {!authPage && <div className="header-auth">{user?<AccountDropdown key={token}/>:<><Link className="employer-post-cta" to={loginUrl('/employer/jobs/new')}>Đăng tuyển ngay</Link><NavLink to="/login">Đăng nhập →</NavLink></>}</div>}
    </div></header>
    <Outlet/><footer className="site-footer"><div className="site-container footer-inner"><div><strong className="brand-wordmark"><span className="brand-job">Job</span><span className="brand-ranh">Rảnh</span></strong><p>Cơ hội nhỏ hôm nay. Hành trình lớn ngày mai.</p></div><p>CDTN2 · Nhóm 5<br/>Kết nối sinh viên và nhà tuyển dụng</p></div></footer></div>;
}
