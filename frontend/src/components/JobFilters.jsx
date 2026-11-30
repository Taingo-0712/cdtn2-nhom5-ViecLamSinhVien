import {useState} from 'react';
import LocationSelector from './LocationSelector.jsx';
export default function JobFilters({onReset}) {
  const [locations,setLocations]=useState([]);
  return <aside className="filters-panel" aria-labelledby="filter-title"><div className="filter-heading"><h3 id="filter-title">Lọc cơ hội</h3><button className="text-button" onClick={()=>{setLocations([]);onReset();}}>Đặt lại</button></div><p className="filter-note">Bạn có thể khám phá địa bàn. Lọc danh sách sẽ được bổ sung trong phiên bản tiếp theo.</p><LocationSelector mode="multiple" label="Khu vực làm việc" value={locations} onChange={setLocations}/><div className="filter-upcoming"><span aria-hidden="true">◷</span><div><strong>Thêm lựa chọn, đúng nhu cầu</strong><p>Bộ lọc ngành nghề, mức lương và lịch làm việc sẽ sớm sẵn sàng.</p></div></div></aside>;
}
