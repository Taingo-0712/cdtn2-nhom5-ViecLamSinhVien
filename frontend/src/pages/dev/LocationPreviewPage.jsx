import { useState } from 'react';
import { Link } from 'react-router-dom';
import LocationSelector from '../../components/LocationSelector.jsx';

export default function LocationPreviewPage() {
  const [single, setSingle] = useState({ province_code: '', ward_code: '' });
  const [groups, setGroups] = useState([]);
  return <main className="foundation location-preview">
    <Link to="/">Về trang chủ</Link>
    <h1>Chọn địa bàn</h1>
    <p>Trang kiểm thử component D07C trong môi trường phát triển.</p>
    <LocationSelector label="Địa bàn đơn" value={single} onChange={setSingle} required />
    <pre aria-label="Giá trị địa bàn đơn">{JSON.stringify(single, null, 2)}</pre>
    <LocationSelector label="Nhóm địa bàn" mode="multiple" value={groups} onChange={setGroups} />
    <pre aria-label="Giá trị nhóm địa bàn">{JSON.stringify(groups, null, 2)}</pre>
  </main>;
}
