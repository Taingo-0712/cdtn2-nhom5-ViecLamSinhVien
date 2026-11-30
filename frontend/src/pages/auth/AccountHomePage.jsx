import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
const labels = { STUDENT: 'Sinh viên', EMPLOYER: 'Nhà tuyển dụng', ADMIN: 'Quản trị viên' };
export default function AccountHomePage() {
  const { user } = useAuth();
  return <main id="main-content" className="site-container account-page"><p className="section-kicker">TÀI KHOẢN CỦA BẠN</p><h1>{labels[user.role]}</h1><section className="auth-card"><h2>Đăng nhập thành công</h2><p className="account-email">{user.email}</p><p>Các chức năng dành cho {labels[user.role].toLowerCase()} sẽ xuất hiện tại đây khi được mở.</p><Link className="primary-button" to="/">Về trang chủ →</Link></section></main>;
}
