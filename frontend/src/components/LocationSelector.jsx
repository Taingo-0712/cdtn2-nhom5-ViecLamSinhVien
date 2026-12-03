import { useEffect, useId, useState } from 'react';
import { locationApi } from '../api/locationApi.js';
import '../styles/location-selector.css';

function useCatalog(load, key) {
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState({ key, status: 'loading', data: [] });
  useEffect(() => {
    const controller = new AbortController();
    if (!key) { setResult({ key, status: 'idle', data: [] }); return; }
    setResult({ key, status: 'loading', data: [] });
    load(controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setResult({ key, status: 'ready', data });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ key, status: 'error', data: [] });
    });
    return () => controller.abort();
    // key identifies the request; callers pass inline loaders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);
  return { ...(result.key === key ? result : { status: 'loading', data: [] }), retry: () => retry(n => n + 1) };
}

function CatalogStatus({ catalog, name }) {
  if (catalog.status === 'loading') return <p role="status">Đang tải {name}…</p>;
  if (catalog.status === 'error') return <div role="alert">Không tải được {name}. <button type="button" onClick={catalog.retry}>Thử lại {name}</button></div>;
  if (catalog.status === 'ready' && !catalog.data.length) return <p role="status">Không có {name} đang hoạt động.</p>;
  return null;
}

/** Controlled component. single: {province_code,ward_code}; multiple: LocationGroup[].
 * Empty ward_codes means the entire province. Commit only complete, valid groups.
 * A saved inactive code is displayed as unavailable; never silently replaced.
 */
export default function LocationSelector({ mode = 'single', value, onChange, disabled = false, required = false, label = 'Khu vực', compact = false, collapsible = false }) {
  const id = useId();
  const multiple = mode === 'multiple';
  const groups = multiple ? (value || []) : [];
  const [draftProvince, setDraftProvince] = useState('');
  const [draftWards, setDraftWards] = useState([]);
  const [whole, setWhole] = useState(true);
  const [editing, setEditing] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const folded = multiple && collapsible;
  const province = multiple ? draftProvince : (value?.province_code || '');
  const provinces = useCatalog(signal => locationApi.provinces({ signal }), 'provinces');
  const provinceActive = provinces.data.some(item => item.province_code === province);
  const wards = useCatalog(signal => locationApi.wards(province, { signal }), provinceActive ? province : '');
  const ward = value?.ward_code || '';
  const available = wards.status === 'ready';
  const activeWard = wards.data.some(item => item.ward_code === ward);
  const selectedWardsValid = draftWards.length > 0 && draftWards.every(code => wards.data.some(item => item.ward_code === code));
  const totalWards = groups.filter(group => group.province_code !== editing).reduce((sum, group) => sum + group.ward_codes.length, 0) + (whole ? 0 : draftWards.length);

  function clearDraft() {
    setDraftProvince(''); setDraftWards([]); setWhole(true); setEditing(null);
  }
  function changeProvince(code) {
    if (multiple) { setDraftProvince(code); setDraftWards([]); setWhole(true); }
    else onChange({ province_code: code, ward_code: '' });
  }
  function saveGroup() {
    if (!provinceActive || (!whole && (!available || !selectedWardsValid)) || totalWards > 200) return;
    const next = groups.filter(group => group.province_code !== editing);
    if (next.some(group => group.province_code === province) || next.length >= 34) return;
    next.push({ province_code: province, ward_codes: whole ? [] : draftWards });
    onChange(next); clearDraft();
  }
  return <fieldset className={`location-selector${folded ? ' location-selector-folded' : ''}`} disabled={disabled}>
    <legend>{label}</legend>
    {folded && <span className="location-filter-label" aria-hidden="true">{label}</span>}
    {folded && <button type="button" className="location-trigger" aria-expanded={pickerOpen} aria-controls={`${id}-picker`} onClick={() => setPickerOpen(open => !open)}>{groups.length ? `${groups.length} khu vực đã chọn` : 'Chọn khu vực'}<span aria-hidden="true">{pickerOpen ? '⌃' : '⌄'}</span></button>}
    {multiple && groups.length > 0 && <ul className="location-groups" aria-label="Khu vực đã chọn">{groups.map(group => {
      const name = provinces.data.find(item => item.province_code === group.province_code)?.name || `Mã ${group.province_code} (không còn trong danh mục)`;
      return <li key={group.province_code}>
        <span>{name}{group.ward_codes.length ? `${folded ? ' · ' : ' — '}${group.ward_codes.length} phường/xã${folded ? '' : '/đặc khu'}` : folded ? '' : ' — Toàn tỉnh/thành'}</span>
        <div className="location-group-actions">
          <button type="button" aria-label={`Sửa ${name}`} onClick={() => { setEditing(group.province_code); setDraftProvince(group.province_code); setDraftWards(group.ward_codes); setWhole(!group.ward_codes.length); setPickerOpen(true); }}>Sửa</button>
          <button type="button" aria-label={`Bỏ ${name}`} onClick={() => { onChange(groups.filter(item => item !== group)); clearDraft(); }}>Bỏ</button>
        </div>
      </li>;
    })}</ul>}
    <div id={`${id}-picker`} className={folded ? 'location-picker' : undefined} hidden={folded && !pickerOpen}>
    <div className="location-fields">
      <div><label htmlFor={`${id}-province`}>Tỉnh/thành phố</label>
        <select id={`${id}-province`} value={province} required={!multiple && required} disabled={provinces.status !== 'ready'} onChange={event => changeProvince(event.target.value)}>
          <option value="">Chọn tỉnh/thành phố</option>
          {province && !provinceActive && <option value={province} disabled>Mã {province} không còn khả dụng</option>}
          {provinces.data.map(item => <option key={item.province_code} value={item.province_code} disabled={multiple && groups.some(group => group.province_code === item.province_code && group.province_code !== editing)}>{item.name}</option>)}
        </select>
      </div>
      {!multiple && <div><label htmlFor={`${id}-ward`}>Phường/xã/đặc khu</label>
        <select id={`${id}-ward`} value={ward} required={required} disabled={!available} onChange={event => onChange({ province_code: province, ward_code: event.target.value })}>
          <option value="">Chọn phường/xã/đặc khu</option>
          {ward && !activeWard && <option value={ward} disabled>Mã {ward} không còn khả dụng</option>}
          {wards.data.map(item => <option key={item.ward_code} value={item.ward_code}>{item.name}</option>)}
        </select>
      </div>}
    </div>
    <CatalogStatus catalog={provinces} name="tỉnh/thành phố" />
    {provinceActive && <CatalogStatus catalog={wards} name="phường/xã/đặc khu" />}
    {multiple && (!compact || province || groups.length>0) && <>
      <label className="location-whole"><input type="checkbox" checked={whole} onChange={event => { setWhole(event.target.checked); setDraftWards([]); }} /> Toàn tỉnh/thành</label>
      {!whole && <div><label htmlFor={`${id}-wards`}>Phường/xã/đặc khu (chọn nhiều)</label>
        <select id={`${id}-wards`} multiple size={6} value={draftWards} disabled={!available} onChange={event => {
          const codes = [...event.target.selectedOptions].map(option => option.value);
          setDraftWards(codes);
        }}>{wards.data.map(item => <option key={item.ward_code} value={item.ward_code}>{item.name}</option>)}</select>
        <small>Giữ Ctrl hoặc Command để chọn nhiều; trên điện thoại dùng danh sách chọn của thiết bị.</small>
      </div>}
      {totalWards > 200 && <p role="alert">Chỉ được chọn tối đa 200 phường/xã/đặc khu.</p>}
      {groups.length >= 34 && !editing && <p role="status">Đã chọn tối đa 34 tỉnh/thành phố.</p>}
      <div className="location-actions">
        <button type="button" disabled={!provinceActive || (!whole && (!available || !selectedWardsValid)) || totalWards > 200 || (groups.length >= 34 && !editing)} onClick={saveGroup}>{editing ? 'Cập nhật khu vực' : 'Thêm khu vực'}</button>
        {!folded && <><button type="button" onClick={clearDraft}>Xóa lựa chọn đang nhập</button>
        <button type="button" onClick={() => { onChange([]); clearDraft(); }}>Bỏ toàn bộ khu vực</button></>}
        {folded && <button type="button" className="location-close" onClick={() => setPickerOpen(false)}>Đóng</button>}
      </div>
      {!whole && !draftWards.length && <p role="status">Chọn ít nhất một phường/xã/đặc khu trước khi thêm khu vực.</p>}
    </>}
    </div>
  </fieldset>;
}
