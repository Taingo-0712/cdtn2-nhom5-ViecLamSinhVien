import Breadcrumbs from '../../components/Breadcrumbs.jsx';
import PageHeading from '../../components/PageHeading.jsx';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
const labels = { STUDENT: 'Sinh viên', EMPLOYER: 'Nhà tuyển dụng', ADMIN: 'Quản trị viên' };
export default function AccountHomePage() {
  const { user } = useAuth();
  return <main id="main-content" className="site-container account-page"><PageHeading eyebrow="TÀI KHOẢN CỦA BẠN">{labels[user.role]}</PageHeading><Breadcrumbs items={[{label:'Trang chủ',to:'/'},{label:'Tài khoản'}]}/><section className="auth-card"><h2>Đăng nhập thành công</h2><p className="account-email">{user.email}</p>{user.role === 'ADMIN' ? <><p><Link className="primary-button" to="/admin/dashboard">Dashboard Admin →</Link></p><p><Link className="primary-button" to="/admin/users">Quản lý tài khoản →</Link></p><p><Link className="primary-button" to="/admin/job-categories">Quản lý danh mục →</Link></p><p><Link className="primary-button" to="/admin/jobs">Kiểm duyệt tin tuyển dụng →</Link></p></> : <p><Link className="primary-button" to={'/'+user.role.toLowerCase()+'/profile'}>Hồ sơ cá nhân →</Link></p>}{user.role === 'EMPLOYER' && <p><Link className="primary-button" to="/employer/jobs">Quản lý tin tuyển dụng →</Link></p>}{user.role === 'STUDENT' && <><p><Link className="primary-button" to="/student/notifications">Thông báo của tôi →</Link></p><p><Link className="primary-button" to="/student/applications">Đơn ứng tuyển của tôi →</Link></p><p><Link className="primary-button" to="/student/availability">Lịch rảnh hằng tuần →</Link></p><p><Link className="primary-button" to="/student/recommendations">Công việc phù hợp →</Link></p></>}</section></main>;
}
