import {Link,Outlet} from 'react-router-dom';
export default function JobLayout() {
  return <div className="jobs-app"><a className="skip-link" href="#main-content">Đến nội dung chính</a>
    {import.meta.env.MODE==='test' && <div className="fixture-notice" role="note">BẢN KIỂM THỬ D01 · Dữ liệu minh họa trong PostgreSQL riêng · Chưa mở tuyển dụng thực tế</div>}
    <header className="site-header"><div className="site-container header-inner"><Link to="/" className="brand" aria-label="Việc làm sinh viên — Trang chủ"><span className="brand-mark" aria-hidden="true">v<span>•</span></span><span>việc làm<span className="brand-sub">sinh viên</span></span></Link><nav aria-label="Điều hướng chính"><Link to="/" className="nav-home">Trang chủ</Link><a href="/#co-hoi">Khám phá cơ hội <span aria-hidden="true">↗</span></a></nav><span className="header-tag">Bước đầu sự nghiệp của bạn</span></div></header>
    <Outlet/><footer className="site-footer"><div className="site-container footer-inner"><div><strong>việc làm sinh viên<span className="green-dot">.</span></strong><p>Cơ hội nhỏ hôm nay. Hành trình lớn ngày mai.</p></div><p>CDTN2 · Nhóm 5<br/>Kết nối sinh viên và nhà tuyển dụng</p></div></footer></div>;
}
