import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { businessIndustries, register } from '../../api/authApi.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { loginDestination, safeReturnTo } from '../../auth/returnTo.js';
import LocationSelector from '../../components/LocationSelector.jsx';
import '../../styles/auth.css';

const messages = { EMAIL_ALREADY_EXISTS:'Email đã được đăng ký. Vui lòng dùng email khác hoặc đăng nhập.', VALIDATION_ERROR:'Vui lòng kiểm tra các thông tin bên dưới.', INDUSTRY_NOT_FOUND:'Lĩnh vực đã ngừng sử dụng. Vui lòng tải lại danh mục và chọn lại.', INVALID_LOCATION:'Khu vực không hợp lệ hoặc đã ngừng sử dụng. Vui lòng chọn lại.', LOGO_TOO_LARGE:'Logo tối đa 2 MiB.', LOGO_TYPE_NOT_ALLOWED:'Logo cần đúng định dạng JPG, PNG hoặc WebP.', LOGO_SAVE_FAILED:'Chưa lưu được logo. Vui lòng thử lại.' };
export default function RegisterPage() {
  const { user } = useAuth();
  const navigate = useNavigate(), [query] = useSearchParams();
  const requestedReturn = query.getAll('return_to').length === 1 ? query.get('return_to') : null;
  const returnTo = safeReturnTo(requestedReturn,'STUDENT') || safeReturnTo(requestedReturn,'EMPLOYER');
  const [role,setRole] = useState(() => returnTo === '/employer/jobs/new' ? 'EMPLOYER' : 'STUDENT');
  const [values,setValues] = useState({email:'',password:'',full_name:'',display_name:'',contact_name:'',phone:'',business_type:'COMPANY',tax_code:'',industry_id:'',address_detail:'',website_url:'',introduction:''});
  const [location,setLocation] = useState({province_code:'',ward_code:''});
  const [logo,setLogo] = useState(null), [preview,setPreview] = useState('');
  const [industries,setIndustries] = useState({status:'loading',data:[]}), [attempt,setAttempt] = useState(0);
  const [busy,setBusy] = useState(false), [failure,setFailure] = useState(null);
  const pending = useRef(false), fileInput = useRef(null);
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);
  const selectedReturn = safeReturnTo(returnTo,role);
  const loginPath = '/login' + (selectedReturn ? '?' + new URLSearchParams({return_to:selectedReturn}) : '');
  useEffect(() => {
    if (role !== 'EMPLOYER') return;
    const controller = new AbortController(); setIndustries({status:'loading',data:[]});
    businessIndustries({signal:controller.signal}).then(({data}) => { if (!controller.signal.aborted) setIndustries({status:'ready',data}); })
      .catch(() => { if (!controller.signal.aborted) setIndustries({status:'error',data:[]}); });
    return () => controller.abort();
  },[role,attempt]);
  useEffect(() => {
    if (!logo) { setPreview(''); return; }
    const url = URL.createObjectURL(logo); setPreview(url); return () => URL.revokeObjectURL(url);
  },[logo]);
  if (user) return <Navigate replace to={loginDestination(returnTo,user.role)} />;
  const employer = role === 'EMPLOYER', details = failure?.details || [];
  function field(name,label,maxLength,{required = false,type = 'text',...props} = {}) {
    const reason = details.find(item => item.field === name)?.reason;
    return <div className="register-field"><label htmlFor={'register-'+name}>{label}{!required && <span className="optional-field"> (tùy chọn)</span>}</label><input id={'register-'+name} name={name} type={type} maxLength={maxLength} required={required} value={values[name]} onChange={event=>setValues(current=>({...current,[name]:event.target.value}))} aria-invalid={!!reason} aria-describedby={reason ? name+'-error' : undefined} {...props}/>{reason && <small className="field-error" id={name+'-error'}>{reason}</small>}</div>;
  }
  function chooseLogo(event) {
    const file = event.target.files?.[0]; setFailure(null);
    if (file && (file.size > 2097152 || !['image/jpeg','image/png','image/webp'].includes(file.type) || !file.size)) {
      setFailure({message:'Chọn logo JPG, PNG hoặc WebP không rỗng, tối đa 2 MiB.'}); event.target.value = ''; setLogo(null); return;
    }
    setLogo(file || null);
  }
  async function submit(event) {
    event.preventDefault(); if (pending.current) return;
    const profile = {email:values.email,password:values.password,role};
    for (const name of employer ? ['display_name','contact_name','phone','business_type','tax_code','industry_id','address_detail','website_url','introduction'] : ['full_name','phone','introduction']) profile[name] = values[name];
    if (employer) Object.assign(profile,location);
    pending.current = true; setBusy(true); setFailure(null);
    const controller = new AbortController(); request.current = controller;
    const source = window.location.pathname + window.location.search;
    try {
      await register(profile,employer ? logo : null,{signal:controller.signal});
      if (controller.signal.aborted || source !== window.location.pathname + window.location.search) return;
      setValues(current=>({...current,password:''})); setLogo(null);
      navigate(loginPath,{replace:true,state:{registered:true}});
    } catch (error) {
      if (controller.signal.aborted) return;
      setFailure({message:messages[error.code] || 'Chưa thể đăng ký. Vui lòng thử lại.',details:error.details});
      requestAnimationFrame(()=>document.getElementById('register-error')?.focus());
    } finally { if (!controller.signal.aborted) { request.current = null; pending.current = false; setBusy(false); } }
  }
  return <main id="main-content" className="site-container auth-page register-page branded-auth-page">
    <section className="auth-intro"><h1>Chào mừng bạn<br/> đến với <span className="auth-brand">JobRảnh</span><span className="green-dot">.</span></h1><p>Tạo tài khoản để tìm việc phù hợp hoặc kết nối với sinh viên.</p><Link to="/" className="auth-explore">← Khám phá cơ hội việc làm</Link></section>
    <section className="auth-card" aria-labelledby="register-title"><h2 id="register-title">Đăng ký tài khoản</h2><p>Chọn vai trò và điền thông tin của bạn.</p>
      <form onSubmit={submit} aria-busy={busy}><fieldset className="register-fields" disabled={busy}>
        <label htmlFor="register-role">Bạn tham gia với vai trò</label><select id="register-role" value={role} onChange={event=>{setRole(event.target.value);setFailure(null);setLogo(null);}}><option value="STUDENT">Sinh viên</option><option value="EMPLOYER">Nhà tuyển dụng</option></select>
        <div className="register-grid">{field('email','Email',254,{required:true,type:'email',autoComplete:'email'})}{field('password','Mật khẩu',128,{required:true,type:'password',minLength:8,autoComplete:'new-password'})}</div><small>Mật khẩu từ 8 đến 128 ký tự, giữ nguyên khoảng trắng.</small>
        {employer ? <><div className="register-grid">{field('display_name','Tên đơn vị',200,{required:true})}{field('contact_name','Người liên hệ',150,{required:true})}</div>
          <div className="register-grid">{field('phone','Số điện thoại',11,{required:true,type:'tel',pattern:'[0-9]{10,11}',autoComplete:'tel'})}<div className="register-field"><label htmlFor="register-business-type">Loại hình</label><select id="register-business-type" value={values.business_type} onChange={event=>setValues(current=>({...current,business_type:event.target.value}))}><option value="COMPANY">Doanh nghiệp</option><option value="INDIVIDUAL_SHOP">Cá nhân / cửa hàng</option></select></div></div>
          <div className="register-field"><label htmlFor="register-industry">Lĩnh vực hoạt động</label><select id="register-industry" required disabled={industries.status !== 'ready'} value={values.industry_id} onChange={event=>setValues(current=>({...current,industry_id:event.target.value}))}><option value="">Chọn lĩnh vực</option>{industries.data.map(item=><option key={item.industry_id} value={item.industry_id}>{item.name}</option>)}</select>
            {industries.status === 'loading' && <small role="status">Đang tải lĩnh vực…</small>}{industries.status === 'error' && <p role="alert">Không tải được lĩnh vực. <button type="button" onClick={()=>setAttempt(n=>n+1)}>Thử lại danh mục</button></p>}{industries.status === 'ready' && !industries.data.length && <p role="status">Chưa có lĩnh vực đang hoạt động.</p>}<button type="button" className="catalog-refresh" onClick={()=>setAttempt(n=>n+1)}>Tải lại lĩnh vực</button></div>
          <LocationSelector required value={location} onChange={setLocation}/>{field('address_detail','Địa chỉ cụ thể',255,{required:true,autoComplete:'street-address'})}
          <div className="register-grid">{field('tax_code','Mã số thuế',50)}{field('website_url','Website',500,{type:'url',placeholder:'https://'})}</div>
          <div className="register-field"><label htmlFor="register-logo">Logo <span className="optional-field">(tùy chọn)</span></label><input ref={fileInput} id="register-logo" type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseLogo}/><small>JPG, PNG hoặc WebP, tối đa 2 MiB.</small>{preview && <div className="logo-preview"><img src={preview} alt="Logo đã chọn"/><button type="button" onClick={()=>{setLogo(null);if(fileInput.current)fileInput.current.value='';}}>Bỏ logo</button></div>}</div>
        </> : <div className="register-grid">{field('full_name','Họ và tên',150,{required:true,autoComplete:'name'})}{field('phone','Số điện thoại',11,{type:'tel',pattern:'[0-9]{10,11}',autoComplete:'tel'})}</div>}
        <label htmlFor="register-introduction">Giới thiệu <span className="optional-field">(tùy chọn)</span></label><textarea id="register-introduction" rows={3} maxLength={5000} value={values.introduction} onChange={event=>setValues(current=>({...current,introduction:event.target.value}))}/>
        {failure && <div id="register-error" tabIndex={-1} className="auth-error" role="alert"><p>{failure.message}</p>{details.length > 0 && <ul>{details.map((item,index)=><li key={index}>{item.reason}</li>)}</ul>}</div>}
        <button type="submit" className="primary-button auth-submit" disabled={busy || (employer && (industries.status !== 'ready' || !industries.data.some(item=>item.industry_id === values.industry_id) || !location.ward_code))}>{busy ? 'Đang tạo tài khoản…' : 'Tạo tài khoản →'}</button>
      </fieldset></form><p className="auth-switch">Đã có tài khoản? <Link to={loginPath}>Đăng nhập</Link></p>
    </section></main>;
}
