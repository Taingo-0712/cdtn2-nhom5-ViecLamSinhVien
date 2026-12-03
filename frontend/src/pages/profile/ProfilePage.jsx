import PageHeading from '../../components/PageHeading.jsx';
import Breadcrumbs from '../../components/Breadcrumbs.jsx';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../auth/AuthContext.jsx';
import { getProfile, getProfileLogo, updateProfile } from '../../api/profileApi.js';
import { businessIndustries } from '../../api/authApi.js';
import { locationApi } from '../../api/locationApi.js';
import LocationSelector from '../../components/LocationSelector.jsx';
import '../../styles/auth.css';
import '../../styles/profile.css';

const names = {full_name:'Họ và tên',display_name:'Tên đơn vị',contact_name:'Người liên hệ',phone:'Số điện thoại',business_type:'Loại hình',tax_code:'Mã số thuế',industry_id:'Lĩnh vực hoạt động',province_code:'Tỉnh/thành phố',ward_code:'Phường/xã/đặc khu',address_detail:'Địa chỉ cụ thể',website_url:'Website',introduction:'Giới thiệu'};
const studentFields = ['full_name','phone','introduction'];
const employerFields = ['display_name','contact_name','phone','business_type','tax_code','industry_id','province_code','ward_code','address_detail','website_url','introduction'];
export default function ProfilePage() {
  const { user } = useAuth(), employer = user.role === 'EMPLOYER';
  const [profile,setProfile] = useState(null), [values,setValues] = useState({}), [editing,setEditing] = useState(false);
  const [failure,setFailure] = useState(null), [loading,setLoading] = useState(true), [busy,setBusy] = useState(false), [success,setSuccess] = useState('');
  const [attempt,setAttempt] = useState(0), [catalogAttempt,setCatalogAttempt] = useState(0), [industries,setIndustries] = useState({status:'loading',data:[]});
  const [locationNames,setLocationNames] = useState({}), [logo,setLogo] = useState(null), [preview,setPreview] = useState(''), [savedLogo,setSavedLogo] = useState(''), [logoError,setLogoError] = useState(false);
  const pending = useRef(false), fileInput = useRef(null), mounted = useRef(true);
  useEffect(()=>{mounted.current = true; return ()=>{mounted.current = false;};},[]);
  useEffect(()=>{
    const controller = new AbortController(); setLoading(true); setFailure(null);
    getProfile(user.role,{signal:controller.signal}).then(({data})=>{if (!controller.signal.aborted) {setProfile(data);setValues(data);setEditing(false);}})
      .catch(error=>{if (!controller.signal.aborted) setFailure(error);}).finally(()=>{if (!controller.signal.aborted) setLoading(false);});
    return ()=>controller.abort();
  },[user.role,attempt]);
  useEffect(()=>{
    if (!employer) return;
    const controller = new AbortController(); setIndustries({status:'loading',data:[]});
    businessIndustries({signal:controller.signal}).then(({data})=>{if (!controller.signal.aborted) setIndustries({status:'ready',data});})
      .catch(()=>{if (!controller.signal.aborted) setIndustries({status:'error',data:[]});});
    return ()=>controller.abort();
  },[employer,catalogAttempt]);
  useEffect(()=>{
    if (!employer || !profile?.province_code) return;
    const controller = new AbortController(); setLocationNames({});
    Promise.all([locationApi.provinces({signal:controller.signal}),locationApi.wards(profile.province_code,{signal:controller.signal})]).then(([p,w])=>{
      if (!controller.signal.aborted) setLocationNames({province_code:p.data.find(x=>x.province_code===profile.province_code)?.name,ward_code:w.data.find(x=>x.ward_code===profile.ward_code)?.name});
    }).catch(()=>{});
    return ()=>controller.abort();
  },[employer,profile?.province_code,profile?.ward_code]);
  useEffect(()=>{
    const controller = new AbortController(); let url; setSavedLogo('');setLogoError(false);
    if (profile?.logo_url) getProfileLogo(profile.logo_url,{signal:controller.signal}).then(blob=>{
      if (!controller.signal.aborted) {url = URL.createObjectURL(blob);setSavedLogo(url);}
    }).catch(()=>{if (!controller.signal.aborted) setLogoError(true);});
    return ()=>{controller.abort();if (url) URL.revokeObjectURL(url);};
  },[profile?.logo_url,profile?.updated_at]);
  useEffect(()=>{if (!logo) {setPreview('');return;} const url = URL.createObjectURL(logo);setPreview(url);return ()=>URL.revokeObjectURL(url);},[logo]);
  const fields = employer ? employerFields : studentFields;
  function display(field) {
    const value = profile[field]; if (value == null || value === '') return 'Chưa cập nhật';
    if (field === 'business_type') return value === 'COMPANY' ? 'Doanh nghiệp' : 'Cá nhân / cửa hàng';
    if (field === 'industry_id') return industries.data.find(x=>x.industry_id===value)?.name || `Mã ${value} (đã lưu)`;
    if (['province_code','ward_code'].includes(field)) return locationNames[field] || `Mã ${value} (đã lưu)`;
    return value;
  }
  function change(name,value) {setValues(current=>({...current,[name]:value}));setSuccess('');}
  function errorFor(name) {return failure?.details?.find(item=>item.field===name)?.reason;}
  function errorText(name) {const reason=errorFor(name);return reason && <small className="field-error" id={'profile-error-'+name}>{reason}</small>;}
  function input(name,maxLength,required=false,type='text') {
    return <div className="register-field"><label htmlFor={'profile-'+name}>{names[name]}</label><input id={'profile-'+name} value={values[name] ?? ''} onChange={e=>change(name,e.target.value)} maxLength={maxLength} required={required && profile[name] != null} type={type} aria-invalid={!!errorFor(name)} aria-describedby={errorFor(name)?'profile-error-'+name:undefined}/>{errorText(name)}</div>;
  }
  function chooseLogo(event) {
    const file=event.target.files?.[0];setFailure(null);
    if (file && (!file.size || file.size>2097152 || !['image/png','image/jpeg','image/webp'].includes(file.type))) {
      setFailure({message:'Chọn logo JPG, PNG hoặc WebP không rỗng, tối đa 2 MiB.'});event.target.value='';setLogo(null);return;
    }
    setLogo(file || null);
  }
  async function save(event) {
    event.preventDefault();if (pending.current) return;
    const patch={};
    for (const field of fields) {
      const value=typeof values[field]==='string'?values[field].trim():values[field];
      if ((value || null)!==(profile[field] || null)) patch[field]=value;
    }
    if ('province_code' in patch || 'ward_code' in patch) {patch.province_code=values.province_code;patch.ward_code=values.ward_code;}
    if (!Object.keys(patch).length && !logo) {setSuccess('Chưa có thay đổi để lưu.');return;}
    pending.current=true;setBusy(true);setFailure(null);setSuccess('');
    try {
      const {data}=await updateProfile(user.role,patch,logo);
      if (mounted.current) {setProfile(data);setValues(data);setEditing(false);setLogo(null);setSuccess('Đã lưu hồ sơ.');}
    } catch(error) {if (mounted.current) {setFailure(error);requestAnimationFrame(()=>document.getElementById('profile-failure')?.focus());}}
    finally {pending.current=false;if (mounted.current) setBusy(false);}
  }
  return <main id="main-content" className="site-container profile-page"><PageHeading eyebrow="THÔNG TIN CỦA BẠN">{employer?'Hồ sơ nhà tuyển dụng':'Hồ sơ cá nhân'}</PageHeading><Breadcrumbs items={[{label:'Tài khoản',to:'/'+user.role.toLowerCase()},{label:employer?'Hồ sơ nhà tuyển dụng':'Hồ sơ cá nhân'}]}/>
    {loading ? <p role="status">Đang tải hồ sơ…</p> : <section className="auth-card profile-card">
      {failure && <div role="alert" id="profile-failure" tabIndex={-1} className="auth-error"><p>{failure.message || 'Chưa tải được hồ sơ.'}</p>{failure.details?.map((item,i)=><p key={i}>{names[item.field] || item.field}: {item.reason}</p>)}{!profile && <button type="button" onClick={()=>setAttempt(n=>n+1)}>Thử lại hồ sơ</button>}</div>}
      {success && <p role="status" className="profile-success">{success}</p>}
      {profile && <><div className="profile-identity"><div><span>Email</span><p>{profile.email}</p></div><div><span>Vai trò</span><p>{employer?'Nhà tuyển dụng':'Sinh viên'}</p></div></div>
        {employer && <div className="profile-logo">{savedLogo ? <img src={savedLogo} alt="Logo hiện tại"/> : <p>{logoError?'Chưa tải được logo.':'Chưa cập nhật logo'}</p>}</div>}
        {!editing ? <><dl className="profile-details">{fields.map(field=><div key={field}><dt>{names[field]}</dt><dd>{display(field)}</dd></div>)}</dl><button type="button" className="primary-button" onClick={()=>{setValues(profile);setFailure(null);setSuccess('');setEditing(true);}}>Chỉnh sửa hồ sơ</button></> :
          <form onSubmit={save} aria-busy={busy}><fieldset className="register-fields" disabled={busy}><div className="register-grid">
            {employer ? <>{input('display_name',200,true)}{input('contact_name',150,true)}</> : input('full_name',150,true)}{input('phone',11,employer,'tel')}
            {employer && <><div className="register-field"><label htmlFor="profile-business_type">Loại hình</label><select id="profile-business_type" value={values.business_type || ''} onChange={e=>change('business_type',e.target.value)}><option value="">Chưa cập nhật</option><option value="COMPANY">Doanh nghiệp</option><option value="INDIVIDUAL_SHOP">Cá nhân / cửa hàng</option></select>{errorText('business_type')}</div>
              <div className="register-field"><label htmlFor="profile-industry_id">Lĩnh vực hoạt động</label><select id="profile-industry_id" value={values.industry_id || ''} onChange={e=>change('industry_id',e.target.value)} disabled={industries.status!=='ready'} aria-invalid={!!errorFor('industry_id')}><option value="">Chưa cập nhật</option>{values.industry_id && !industries.data.some(x=>x.industry_id===values.industry_id) && <option value={values.industry_id}>Mã {values.industry_id} (đã lưu)</option>}{industries.data.map(x=><option key={x.industry_id} value={x.industry_id}>{x.name}</option>)}</select>{errorText('industry_id')}{industries.status!=='ready' && <small>{industries.status==='error'?'Chưa tải được lĩnh vực.':'Đang tải lĩnh vực…'}</small>}<button type="button" className="catalog-refresh" onClick={()=>setCatalogAttempt(n=>n+1)}>Tải lại lĩnh vực</button></div>{input('address_detail',255,true)}{input('tax_code',50)}{input('website_url',500,false,'url')}</>}
          </div>{employer && <><LocationSelector value={{province_code:values.province_code || '',ward_code:values.ward_code || ''}} onChange={value=>setValues(current=>({...current,...value}))}/>{errorText('province_code')}{errorText('ward_code')}<label htmlFor="profile-logo">Thay logo (tùy chọn)</label><input ref={fileInput} id="profile-logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={chooseLogo}/><small>JPG, PNG hoặc WebP, tối đa 2 MiB.</small>{preview && <div className="logo-preview"><img src={preview} alt="Logo mới đã chọn"/><button type="button" onClick={()=>{setLogo(null);fileInput.current.value='';}}>Bỏ logo mới</button></div>}</>}
          <label htmlFor="profile-introduction">Giới thiệu</label><textarea id="profile-introduction" rows={5} maxLength={5000} value={values.introduction || ''} onChange={e=>change('introduction',e.target.value)} aria-invalid={!!errorFor('introduction')}/>{errorText('introduction')}
          <div className="profile-actions"><button type="submit" className="primary-button">{busy?'Đang lưu…':'Lưu thay đổi'}</button><button type="button" className="outline-button" onClick={()=>{setEditing(false);setLogo(null);setFailure(null);setSuccess('');}}>Hủy chỉnh sửa</button></div></fieldset></form>}
      </>}
    </section>}
  </main>;
}
