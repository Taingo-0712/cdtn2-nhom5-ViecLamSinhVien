import {useEffect,useState} from 'react';
import {getJobCategories} from '../api/jobApi.js';
import {locationApi} from '../api/locationApi.js';
import {compatibleJobSearch} from '../api/jobSearchParams.js';

// Related query fields must be removed together so the next request stays valid.
export function removeJobFilter(search,{keys=[],provinceCode}) {
  const next=new URLSearchParams(search);
  if(provinceCode) {
    const groups=JSON.parse(compatibleJobSearch(next).get('locations')||'[]').filter(group=>group.province_code!==provinceCode);
    if(groups.length)next.set('locations',JSON.stringify(groups));else next.delete('locations');
  }
  for(const key of keys)next.delete(key);
  if(!next.has('salary_unit')){next.delete('salary_min');next.delete('salary_max');}
  if(!next.has('day_of_week')&&!next.has('date_from')){next.delete('time_from');next.delete('time_to');}
  next.set('page','1');
  return next;
}
const units={HOUR:'giờ',SHIFT:'ca',DAY:'ngày',MONTH:'tháng'};
const scheduleTypes={WEEKLY:'Hằng tuần',ONE_TIME:'Một lần'};
const statuses={RECRUITING:'Đang tuyển',FILLED:'Đã đóng tuyển',COMPLETED:'Đã hoàn thành',EXPIRED:'Đã hết hạn',CANCELLED:'Đã hủy'};
const days=['','Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy','Chủ nhật'];
const money=value=>Number(value).toLocaleString('vi-VN');
const date=value=>value.split('-').reverse().join('/');
export default function AppliedJobFilters({params,onRemove,advanced=true}) {
  const clean=compatibleJobSearch(params),category=clean.get('category_id');
  const groups=JSON.parse(clean.get('locations')||'[]');
  const provinceKey=JSON.stringify(groups.map(group=>group.province_code));
  const wardKey=JSON.stringify(groups.filter(group=>group.ward_codes.length).map(group=>group.province_code));
  const [categories,setCategories]=useState([]),[provinces,setProvinces]=useState([]),[wards,setWards]=useState({});
  useEffect(()=>{
    if(!category)return;
    const controller=new AbortController();
    getJobCategories({scope:'filter',signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted)setCategories(data);}).catch(()=>{});
    return()=>controller.abort();
  },[category]);
  useEffect(()=>{
    if(!JSON.parse(provinceKey).length)return;
    const controller=new AbortController();
    locationApi.provinces({signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted)setProvinces(data);}).catch(()=>{});
    return()=>controller.abort();
  },[provinceKey]);
  useEffect(()=>{
    const controller=new AbortController();
    for(const code of JSON.parse(wardKey))locationApi.wards(code,{signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted)setWards(current=>({...current,[code]:data}));}).catch(()=>{});
    return()=>controller.abort();
  },[wardKey]);
  const chips=[];
  const add=(id,label,keys)=>chips.push({id,label,action:{keys}});
  if(advanced&&clean.has('keyword'))add('keyword',`Từ khóa: ${clean.get('keyword')}`,['keyword']);
  if(category)add('category',`Ngành: ${categories.find(item=>item.category_id===category)?.name||'Mã '+category}`,['category_id']);
  for(const group of groups) {
    const province=provinces.find(item=>item.province_code===group.province_code)?.name||`Tỉnh/thành ${group.province_code}`;
    const names=group.ward_codes.map(code=>wards[group.province_code]?.find(item=>item.ward_code===code)?.name||`Mã ${code}`);
    chips.push({id:'location-'+group.province_code,label:names.length?`${province} · ${names[0]}${names.length>1?' +'+(names.length-1):''}`:province,title:names.length?`${province} · ${names.join(', ')}`:`${province} · Toàn tỉnh/thành`,action:{provinceCode:group.province_code}});
  }
  if(clean.has('city'))add('city',`Khu vực: ${clean.get('city')}`,['city']);
  if(advanced) {
    if(clean.has('salary_unit')) {
      const min=clean.get('salary_min'),max=clean.get('salary_max');
      const range=min&&max?`${money(min)}–${money(max)} đ`:min?`Từ ${money(min)} đ`:max?`Đến ${money(max)} đ`:'Theo';
      add('salary',`Lương: ${range}${min||max?'/':' '}${units[clean.get('salary_unit')]}`,['salary_min','salary_max','salary_unit']);
    }
    if(clean.has('schedule_type'))add('schedule',`Lịch: ${scheduleTypes[clean.get('schedule_type')]}`,['schedule_type']);
    if(clean.has('day_of_week'))add('day',days[Number(clean.get('day_of_week'))],['day_of_week']);
    if(clean.has('date_from'))add('dates',`Ngày: ${date(clean.get('date_from'))}–${date(clean.get('date_to'))}`,['date_from','date_to']);
    if(clean.has('time_from'))add('times',`Giờ: ${clean.get('time_from')}–${clean.get('time_to')}`,['time_from','time_to']);
    if(clean.has('status'))add('status',`Trạng thái: ${statuses[clean.get('status')]}`,['status']);
  }
  if(!chips.length)return null;
  return <div className="applied-job-filters"><p>Đang lọc:</p><ul aria-label="Điều kiện đang lọc">{chips.map(chip=><li key={chip.id} className="applied-filter-chip"><span title={chip.title||chip.label}>{chip.label}</span><button type="button" aria-label={`Bỏ lọc: ${chip.label}`} title="Bỏ điều kiện này" onClick={()=>onRemove(chip.action)}><span aria-hidden="true">×</span></button></li>)}</ul></div>;
}
