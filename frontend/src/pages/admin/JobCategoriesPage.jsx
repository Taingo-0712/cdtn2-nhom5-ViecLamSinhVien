import { useEffect,useRef,useState } from 'react';
import { Link } from 'react-router-dom';
import { getAdminCategories,createCategory,updateCategory } from '../../api/adminApi.js';
import '../../styles/admin-users.css';
import '../../styles/job-categories.css';
function CategoryDialog({selection,onClose,onSaved}) {
  const {category,mode} = selection, toggling = mode==='status';
  const dialog = useRef(null), [name,setName] = useState(category?.name || ''), [busy,setBusy] = useState(false), [error,setError] = useState('');
  const title = toggling ? (category.is_active?'Ngừng sử dụng danh mục':'Kích hoạt lại danh mục') : category?'Sửa tên danh mục':'Thêm danh mục';
  useEffect(()=>{const element=dialog.current;element.showModal();return ()=>element.close();},[]);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (!toggling && (!name.trim() || [...name.trim()].length>100)) {setError('Nhập tên từ 1 đến 100 ký tự.');return;}
    setBusy(true);setError('');
    try {
      if (!category) await createCategory(name.trim());
      else await updateCategory(category.category_id,toggling?{is_active:!category.is_active}:{name:name.trim()});
      onSaved(toggling?`Đã ${category.is_active?'ngừng sử dụng':'kích hoạt lại'} danh mục ${category.name}.`:`Đã lưu danh mục ${name.trim()}.`);
    } catch (err) {
      setError(err.code==='CATEGORY_ALREADY_EXISTS'?'Tên danh mục đã tồn tại, kể cả danh mục đã ngừng dùng.':err.code==='CATEGORY_NOT_FOUND'?'Danh mục không còn tồn tại. Đóng hộp thoại và tải lại danh sách.':err.message);
    } finally {setBusy(false);}
  }
  return <dialog className="admin-status-dialog category-dialog" ref={dialog} aria-labelledby="category-dialog-title" onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
    <form onSubmit={submit} aria-busy={busy}><h2 id="category-dialog-title">{title}</h2>
      {toggling?<><p><strong>{category.name}</strong></p><p>{category.is_active?'Danh mục sẽ không còn được chọn cho tin hoặc lĩnh vực mới. Tin và hồ sơ đã liên kết vẫn được giữ.':'Danh mục sẽ xuất hiện trở lại trong lựa chọn ngành nghề và lĩnh vực.'}</p></>:<><label htmlFor="category-name">Tên danh mục *</label><input id="category-name" value={name} required maxLength={200} disabled={busy} onChange={event=>setName(event.target.value)} aria-describedby="category-name-help"/><p id="category-name-help">Từ 1 đến 100 ký tự. Tên cần khác các danh mục hiện có.</p>{category && <p>Đổi tên sẽ cập nhật tên hiển thị trên các tin và hồ sơ đã liên kết.</p>}</>}
      {error && <p role="alert" className="admin-error">{error}</p>}
      <div className="admin-actions"><button type="button" className="admin-secondary" disabled={busy} onClick={onClose}>Hủy</button><button type="submit" disabled={busy} className={toggling&&category.is_active?'admin-danger':''}>{busy?'Đang lưu…':toggling?'Xác nhận':'Lưu danh mục'}</button></div>
    </form>
  </dialog>;
}
export default function JobCategoriesPage() {
  const [filters,setFilters] = useState({is_active:'',page:1,size:20});
  const [result,setResult] = useState(null), [loading,setLoading] = useState(true), [error,setError] = useState('');
  const [refresh,setRefresh] = useState(0), [selection,setSelection] = useState(null), [notice,setNotice] = useState('');
  const sequence = useRef(0);
  useEffect(()=>{
    const controller = new AbortController(), request = ++sequence.current;
    setLoading(true);setError('');
    getAdminCategories(filters,{signal:controller.signal}).then(data=>{
      if (request!==sequence.current || controller.signal.aborted) return;
      if (filters.page>1 && filters.page>Math.max(1,data.meta.total_pages)) setFilters(current=>({...current,page:Math.max(1,data.meta.total_pages)}));
      else setResult(data);
    }).catch(err=>{if (!controller.signal.aborted && request===sequence.current) setError(err.message);})
      .finally(()=>{if (!controller.signal.aborted && request===sequence.current) setLoading(false);});
    return ()=>controller.abort();
  },[filters,refresh]);
  const choose = (category,mode)=>{setSelection({category,mode});setNotice('');};
  return <main id="main-content" className="site-container admin-users-page categories-page">
    <p className="section-kicker">QUẢN TRỊ</p><h1>Quản lý danh mục</h1><p className="admin-intro">Ngành nghề tuyển dụng và lĩnh vực nhà tuyển dụng dùng chung danh mục.</p>
    <Link to="/admin">Về tài khoản quản trị →</Link>
    <section className="admin-users-panel" aria-label="Danh sách danh mục"><div className="admin-filters">
      <div className="admin-filter-field"><label htmlFor="category-status">Trạng thái danh mục</label><select id="category-status" value={filters.is_active} onChange={event=>{setFilters(current=>({...current,is_active:event.target.value,page:1}));setNotice('');}}><option value="">Tất cả trạng thái</option><option value="true">Đang sử dụng</option><option value="false">Ngừng sử dụng</option></select></div>
      <button className="admin-secondary" disabled={loading} onClick={()=>setRefresh(n=>n+1)}>Tải lại danh sách</button><button onClick={()=>choose(null,'name')}>Thêm danh mục</button>
    </div>
      {notice && <p role="status" className="admin-notice">{notice}</p>}
      {loading?<p role="status">Đang tải danh mục…</p>:error?<div role="alert" className="admin-error"><p>{error}</p><button onClick={()=>setRefresh(n=>n+1)}>Thử lại danh sách</button></div>:result && <>
        <p className="admin-total">{result.meta.total_elements} danh mục</p>
        {!result.data.length?<p className="admin-empty">Không có danh mục phù hợp.</p>:<ul className="admin-user-list">{result.data.map(category=><li className="category-card" key={category.category_id}>
          <div className="admin-user-identity"><h2>{category.name}</h2><p>Mã danh mục: {category.category_id}</p></div><span className={'admin-user-status '+(category.is_active?'is-active':'is-locked')}>{category.is_active?'Đang sử dụng':'Ngừng sử dụng'}</span>
          <div className="category-actions"><button className="admin-secondary" onClick={()=>choose(category,'name')} aria-label={`Sửa tên ${category.name}`}>Sửa tên</button><button className={category.is_active?'admin-lock-button':'admin-secondary'} onClick={()=>choose(category,'status')} aria-label={`${category.is_active?'Ngừng sử dụng':'Kích hoạt lại'} ${category.name}`}>{category.is_active?'Ngừng sử dụng':'Kích hoạt lại'}</button></div>
        </li>)}</ul>}
        <nav className="admin-pagination" aria-label="Phân trang danh mục"><button className="admin-secondary" disabled={filters.page<=1} onClick={()=>setFilters(current=>({...current,page:current.page-1}))}>Trang trước</button><span>Trang {result.meta.page} / {Math.max(1,result.meta.total_pages)}</span><button className="admin-secondary" disabled={filters.page>=result.meta.total_pages} onClick={()=>setFilters(current=>({...current,page:current.page+1}))}>Trang sau</button></nav>
      </>}
    </section>
    {selection && <CategoryDialog selection={selection} onClose={()=>{setSelection(null);setRefresh(n=>n+1);}} onSaved={message=>{setSelection(null);setNotice(message);setRefresh(n=>n+1);}}/>}
  </main>;
}
