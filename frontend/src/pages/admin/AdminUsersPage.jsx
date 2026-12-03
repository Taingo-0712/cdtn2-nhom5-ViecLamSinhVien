import PageHeading from '../../components/PageHeading.jsx';
import { useEffect,useRef,useState } from 'react';
import { getAdminUsers,changeUserStatus } from '../../api/adminApi.js';
import '../../styles/admin-users.css';
const roleLabels = {STUDENT:'Sinh viên',EMPLOYER:'Nhà tuyển dụng'};
const statusLabels = {ACTIVE:'Hoạt động',LOCKED:'Đã khóa'};
const dateLabel = value => new Intl.DateTimeFormat('vi-VN',{dateStyle:'medium',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(value));
function StatusDialog({user,onClose,onSaved}) {
  const dialog = useRef(null), [reason,setReason] = useState(''), [busy,setBusy] = useState(false), [error,setError] = useState('');
  const locking = user.account_status === 'ACTIVE';
  useEffect(()=>{const element=dialog.current;element.showModal();return ()=>element.close();},[]);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (locking && (!reason.trim() || reason.trim().length>1000)) {setError('Nhập lý do khóa từ 1 đến 1.000 ký tự.');return;}
    setBusy(true);setError('');
    try {
      await changeUserStatus(user.user_id,{account_status:locking?'LOCKED':'ACTIVE',...(locking?{lock_reason:reason.trim()}:{})});
      onSaved(`Đã ${locking?'khóa':'mở khóa'} tài khoản ${user.email}.`);
    } catch (err) {
      setError(err.code === 'INVALID_ACCOUNT_TRANSITION' ? 'Trạng thái đã được thay đổi. Đóng hộp thoại và tải lại danh sách.' : err.message);
    } finally {setBusy(false);}
  }
  return <dialog className="admin-status-dialog" ref={dialog} aria-labelledby="status-dialog-title" onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
    <form onSubmit={submit} aria-busy={busy}>
      <h2 id="status-dialog-title">{locking?'Khóa':'Mở khóa'} tài khoản</h2>
      <p><strong>{user.display_name || 'Chưa có tên hiển thị'}</strong><br/>{user.email}</p>
      <p>{locking?'Tài khoản sẽ không thể đăng nhập hoặc sử dụng các chức năng cần xác thực.':'Tài khoản cần đăng nhập lại để tiếp tục sử dụng.'}</p>
      {locking && <div><label htmlFor="lock-reason">Lý do khóa *</label><textarea id="lock-reason" required maxLength={1000} rows={4} value={reason} disabled={busy} onChange={event=>setReason(event.target.value)}/></div>}
      {error && <p role="alert" className="admin-error">{error}</p>}
      <div className="admin-actions"><button type="button" className="admin-secondary" disabled={busy} onClick={onClose}>Hủy</button><button type="submit" disabled={busy} className={locking?'admin-danger':''}>{busy?'Đang lưu…':locking?'Xác nhận khóa':'Xác nhận mở khóa'}</button></div>
    </form>
  </dialog>;
}
export default function AdminUsersPage() {
  const [filters,setFilters] = useState({role:'',account_status:'',page:1,size:20});
  const [result,setResult] = useState(null), [loading,setLoading] = useState(true), [error,setError] = useState('');
  const [refresh,setRefresh] = useState(0), [selected,setSelected] = useState(null), [notice,setNotice] = useState('');
  const sequence = useRef(0);
  useEffect(()=>{
    const controller = new AbortController(), request = ++sequence.current;
    setLoading(true);setError('');
    getAdminUsers(filters,{signal:controller.signal}).then(data=>{
      if (request === sequence.current && !controller.signal.aborted) {
        if (filters.page>1 && filters.page>Math.max(1,data.meta.total_pages)) setFilters(current=>({...current,page:Math.max(1,data.meta.total_pages)}));
        else setResult(data);
      }
    }).catch(err=>{if(!controller.signal.aborted && request === sequence.current)setError(err.message);})
      .finally(()=>{if(!controller.signal.aborted && request === sequence.current)setLoading(false);});
    return ()=>controller.abort();
  },[filters,refresh]);
  function filter(key,value) {setFilters(current=>({...current,[key]:value,page:1}));setNotice('');}
  return <main id="main-content" className="site-container admin-users-page">
    <PageHeading eyebrow="QUẢN TRỊ">Quản lý tài khoản</PageHeading>
    <section className="admin-users-panel" aria-label="Danh sách tài khoản">
      <div className="admin-filters"><div className="admin-filter-field"><label htmlFor="user-role">Vai trò</label><select id="user-role" value={filters.role} onChange={event=>filter('role',event.target.value)}><option value="">Tất cả vai trò</option><option value="STUDENT">Sinh viên</option><option value="EMPLOYER">Nhà tuyển dụng</option></select></div>
        <div className="admin-filter-field"><label htmlFor="user-status">Trạng thái</label><select id="user-status" value={filters.account_status} onChange={event=>filter('account_status',event.target.value)}><option value="">Tất cả trạng thái</option><option value="ACTIVE">Hoạt động</option><option value="LOCKED">Đã khóa</option></select></div>
        <button className="admin-secondary" onClick={()=>setRefresh(value=>value+1)} disabled={loading}>Tải lại danh sách</button></div>
      {notice && <p role="status" className="admin-notice">{notice}</p>}
      {loading ? <p role="status">Đang tải tài khoản…</p> : error ? <div role="alert" className="admin-error"><p>{error}</p><button onClick={()=>setRefresh(value=>value+1)}>Thử lại danh sách</button></div> : result && <>
        <p className="admin-total">{result.meta.total_elements} tài khoản</p>
        {result.data.length === 0 ? <p className="admin-empty">Không có tài khoản phù hợp.</p> : <ul className="admin-user-list">{result.data.map(user=><li key={user.user_id} className="admin-user-card">
          <div className="admin-user-identity"><h2>{user.display_name || 'Chưa có tên hiển thị'}</h2><p>{user.email}</p><p>{roleLabels[user.role]} · Đăng ký <time dateTime={user.created_at}>{dateLabel(user.created_at)}</time></p></div>
          <span className={'admin-user-status '+(user.account_status==='LOCKED'?'is-locked':'is-active')}>{statusLabels[user.account_status]}</span>
          <button className={user.account_status==='ACTIVE'?'admin-lock-button':'admin-secondary'} onClick={()=>{setSelected(user);setNotice('');}} aria-label={`${user.account_status==='ACTIVE'?'Khóa':'Mở khóa'} ${user.email}`}>{user.account_status==='ACTIVE'?'Khóa tài khoản':'Mở khóa'}</button>
        </li>)}</ul>}
        <nav className="admin-pagination page-pagination" aria-label="Phân trang tài khoản"><button aria-label="Trang trước" className="admin-secondary" disabled={filters.page<=1} onClick={()=>setFilters(current=>({...current,page:current.page-1}))}>←</button><span>Trang {result.meta.page} / {Math.max(1,result.meta.total_pages)}</span><button aria-label="Trang sau" className="admin-secondary" disabled={filters.page>=result.meta.total_pages} onClick={()=>setFilters(current=>({...current,page:current.page+1}))}>→</button></nav>
      </>}
    </section>
    {selected && <StatusDialog user={selected} onClose={()=>{setSelected(null);setRefresh(value=>value+1);}} onSaved={message=>{setSelected(null);setNotice(message);setRefresh(value=>value+1);}}/>}
  </main>;
}
