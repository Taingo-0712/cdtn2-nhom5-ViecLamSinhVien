import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {getAdminDashboard} from '../../api/adminApi.js';
import '../../styles/admin-dashboard.css';
const metrics=[
  ['total_students','Tổng sinh viên','Gồm tài khoản đang hoạt động và bị khóa.'],
  ['total_employers','Tổng nhà tuyển dụng','Gồm tài khoản đang hoạt động và bị khóa.'],
  ['pending_jobs','Tin chờ duyệt','Tất cả tin chờ duyệt, ở mọi trạng thái vòng đời.'],
  ['recruiting_jobs','Tin đang tuyển','Tin đã duyệt, đủ điều kiện công khai và nhận đơn.'],
  ['total_applications','Tổng đơn ứng tuyển','Tất cả đơn, ở mọi trạng thái.'],
];
const numberFormat=new Intl.NumberFormat('vi-VN');
export default function AdminDashboardPage() {
  const [data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[reload,setReload]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');
    getAdminDashboard({signal:controller.signal}).then(payload=>{
      if(!controller.signal.aborted)setData(payload.data);
    }).catch(err=>{if(!controller.signal.aborted)setError(err.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[reload]);
  return <main id="main-content" className="site-container admin-dashboard-page">
    <p className="section-kicker">QUẢN TRỊ VIÊN</p><h1>Dashboard Admin</h1>
    <p>Tổng quan hoạt động của nền tảng. Chọn tải lại để cập nhật số liệu.</p>
    <nav className="dashboard-links" aria-label="Quản trị"><Link to="/admin">Về tài khoản</Link><Link to="/admin/users">Quản lý tài khoản</Link><Link to="/admin/jobs">Kiểm duyệt tin</Link><Link to="/admin/job-categories">Quản lý danh mục</Link></nav>
    <button className="dashboard-refresh" disabled={loading} onClick={()=>setReload(n=>n+1)}>Tải lại số liệu</button>
    {loading?<p role="status">Đang tải số liệu…</p>:error?<div role="alert"><p>{error}</p><button className="dashboard-refresh" onClick={()=>setReload(n=>n+1)}>Thử lại</button></div>:data &&
      <dl className="dashboard-metrics">{metrics.map(([key,label,description])=><div className="dashboard-metric" key={key} data-metric={key}><dt>{label}</dt><dd><span className="dashboard-value">{numberFormat.format(data[key])}</span><p>{description}</p></dd></div>)}</dl>}
  </main>;
}
