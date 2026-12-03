import PageHeading from '../../components/PageHeading.jsx';
import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {getNotifications} from '../../api/workflowApi.js';
import '../../styles/notifications.css';
const dateFormat=new Intl.DateTimeFormat('vi-VN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'});
export default function NotificationsPage() {
  const [filters,setFilters]=useState({page:1,size:20}),[result,setResult]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[reload,setReload]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');
    getNotifications(filters,{signal:controller.signal}).then(payload=>{
      if(controller.signal.aborted)return;
      if(filters.page>Math.max(1,payload.meta.total_pages))setFilters(f=>({...f,page:Math.max(1,payload.meta.total_pages)}));
      else setResult(payload);
    }).catch(err=>{if(!controller.signal.aborted)setError(err.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[filters,reload]);
  return <main id="main-content" className="site-container notifications-page">
    <PageHeading eyebrow="SINH VIÊN">Thông báo của tôi</PageHeading>
    <div className="notification-controls"><label>Số thông báo mỗi trang <select aria-label="Số thông báo mỗi trang" value={filters.size} onChange={e=>setFilters({page:1,size:Number(e.target.value)})}>{[5,20,50,100].map(size=><option key={size} value={size}>{size}</option>)}</select></label></div>
    {loading?<p role="status">Đang tải thông báo…</p>:error?<div role="alert"><p>{error}</p><button onClick={()=>setReload(n=>n+1)}>Thử lại</button></div>:result && <>
      <p>{result.meta.total_elements} thông báo · Mới nhất trước</p>
      {!result.data.length?<p>Chưa có thông báo.</p>:<ul className="notification-list">{result.data.map(n=><li key={n.notification_id} className="notification-card">
        <time dateTime={n.created_at}>{dateFormat.format(new Date(n.created_at))}</time><p className="notification-message">{n.message}</p>
        <Link to={`/student/applications/${n.application_id}`}>Xem đơn #{n.application_id}</Link>
      </li>)}</ul>}
      <nav className="notification-pagination page-pagination" aria-label="Phân trang thông báo"><button aria-label="Trang trước" disabled={filters.page===1} onClick={()=>setFilters(f=>({...f,page:f.page-1}))}>←</button><span>Trang {result.meta.page} / {Math.max(1,result.meta.total_pages)}</span><button aria-label="Trang sau" disabled={filters.page>=result.meta.total_pages} onClick={()=>setFilters(f=>({...f,page:f.page+1}))}>→</button></nav>
    </>}
  </main>;
}
