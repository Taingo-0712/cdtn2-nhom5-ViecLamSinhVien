import PageHeading from '../../components/PageHeading.jsx';
import {useEffect,useId,useRef,useState} from 'react';
import {getAvailability,saveAvailability} from '../../api/availabilityApi.js';
import '../../styles/student-schedule.css';
import '../../styles/applications.css';
const days=['Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy','Chủ nhật'];
export function availabilityError(slots) {
  const ranges=[];
  for(const s of slots) {
    if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(s.start_time) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.end_time) || s.start_time===s.end_time)return 'Giờ bắt đầu và kết thúc phải hợp lệ và khác nhau.';
    const minute=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
    const start=(s.day_of_week-1)*1440+minute(s.start_time),duration=(minute(s.end_time)-minute(s.start_time)+1440)%1440;
    if(ranges.some(([a,b])=>[-10080,0,10080].some(shift=>start<b+shift && a+shift<start+duration)))return 'Các khoảng rảnh bị chồng lấn, kể cả Chủ nhật qua Thứ Hai.';
    ranges.push([start,start+duration]);
  }
  return null;
}
function AvailabilityIcon({type}) {
  const paths={plus:'M12 5v14M5 12h14',edit:'m15 4 5 5M4 20l4-1L20 7a3 3 0 0 0-4-4L4 15v5Z',trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',clock:'M12 7v5l3 2',save:'M4 3h13l4 4v14H3V3h1Zm3 0v6h10V3M7 21v-8h10v8'};
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{type==='clock' && <circle cx="12" cy="12" r="9"/>}<path d={paths[type]}/></svg>;
}
function AvailabilityEditor({initial,index,slots,onApply,onClose}) {
  const [draft,setDraft]=useState(initial),[error,setError]=useState(''),dialog=useRef(null),id=useId();
  const editing=index!==null;
  useEffect(()=>{const element=dialog.current;element.showModal();return ()=>element.close();},[]);
  function change(key,value) {setDraft(s=>({...s,[key]:value}));setError('');}
  function apply(event) {
    event.preventDefault();
    if(!editing && slots.length>=21){setError('Bạn chỉ được lưu tối đa 21 khoảng rảnh.');return;}
    const next=editing?slots.map((s,i)=>i===index?draft:s):[...slots,draft],invalid=availabilityError(next);
    if(invalid){setError(invalid);return;}
    onApply(next);
  }
  return <dialog ref={dialog} className="availability-editor" aria-labelledby={id} onCancel={event=>{event.preventDefault();onClose();}}><form onSubmit={apply}>
    <h2 id={id}>{editing?'Sửa khoảng rảnh':'Thêm khoảng rảnh'}</h2>
    <div className="availability-editor-fields"><label>Thứ<select aria-label="Thứ" value={draft.day_of_week} onChange={e=>change('day_of_week',Number(e.target.value))}>{days.map((day,i)=><option key={day} value={i+1}>{day}</option>)}</select></label>
      <label>Bắt đầu<input type="time" required value={draft.start_time} onChange={e=>change('start_time',e.target.value)}/></label>
      <label>Kết thúc<input type="time" required value={draft.end_time} onChange={e=>change('end_time',e.target.value)}/></label></div>
    {draft.end_time && draft.end_time<draft.start_time && <p className="slot-warning">Qua đêm, kết thúc ngày kế tiếp{draft.day_of_week===7?' (Thứ Hai)':''}.</p>}
    {error && <p role="alert">{error}</p>}
    <div className="availability-editor-actions"><button type="button" className="secondary-button" onClick={onClose}>Hủy</button><button type="submit">{editing?'Cập nhật khoảng':'Thêm khoảng'}</button></div>
  </form></dialog>;
}
export default function AvailabilityPage() {
  const [slots,setSlots]=useState([]),[savedSlots,setSavedSlots]=useState([]),[editor,setEditor]=useState(null),[status,setStatus]=useState('loading'),[error,setError]=useState(''),[message,setMessage]=useState(''),[attempt,retry]=useState(0);
  const pending=useRef(false),saveRequest=useRef(null),resultDialog=useRef(null);
  const dirty=JSON.stringify(slots)!==JSON.stringify(savedSlots);
  useEffect(()=>{
    const controller=new AbortController();setStatus('loading');setError('');setMessage('');setEditor(null);
    getAvailability({signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted){const next=data.slots.map(({day_of_week,start_time,end_time})=>({day_of_week,start_time,end_time}));setSlots(next);setSavedSlots(next);setStatus('ready');}}).catch(e=>{if(!controller.signal.aborted){setError(e.message);setStatus('error');}});
    return()=>{controller.abort();saveRequest.current?.abort();};
  },[attempt]);
  useEffect(()=>{
    if(!message)return;
    const popup=resultDialog.current;
    popup.showModal();
    const timer=setTimeout(()=>setMessage(''),1500);
    return ()=>{clearTimeout(timer);popup.close();};
  },[message]);
  const change=next=>{setSlots(next);setMessage('');setError('');};
  async function save(event) {
    event.preventDefault();if(pending.current || !dirty)return;
    const invalid=availabilityError(slots);if(invalid){setError(invalid);return;}
    pending.current=true;setStatus('saving');setError('');setMessage('');
    const controller=new AbortController();saveRequest.current=controller;
    try {const {data}=await saveAvailability(slots,{signal:controller.signal});if(!controller.signal.aborted){const next=data.slots.map(({day_of_week,start_time,end_time})=>({day_of_week,start_time,end_time}));setSlots(next);setSavedSlots(next);setMessage('Đã lưu lịch rảnh.');}}
    catch(e){if(!controller.signal.aborted)setError(e.message);}
    finally {pending.current=false;if(!controller.signal.aborted)setStatus('ready');}
  }
  function add(day=1) {setEditor({index:null,slot:{day_of_week:day,start_time:'08:00',end_time:'12:00'}});}
  return <main id="main-content" className="site-container student-schedule"><PageHeading eyebrow="LỊCH CỦA BẠN">Lịch rảnh hằng tuần</PageHeading>
    <p className="availability-intro">Cập nhật thời gian bạn có thể làm để nhận gợi ý việc làm phù hợp.</p>
    {status==='loading'?<p role="status">Đang tải lịch rảnh…</p>:status==='error'?<><p role="alert">{error}</p><button onClick={()=>retry(n=>n+1)}>Thử tải lại</button></>:<form onSubmit={save}><fieldset disabled={status==='saving'} className="availability-form"><legend className="availability-sr-only">Các khoảng rảnh của bạn</legend>
      <div className="availability-toolbar"><h2>Lịch hàng tuần</h2><button className="secondary-button" type="button" aria-label="Thêm lịch rảnh" disabled={slots.length>=21} onClick={()=>add()}><AvailabilityIcon type="plus"/>Thêm lịch rảnh <span className="availability-capacity" aria-hidden="true">{slots.length}/21</span></button></div>
      {!slots.length && <p className="availability-empty">Chưa có khoảng rảnh</p>}
      <div className="availability-week">{days.map((day,n)=>{
        const items=slots.map((s,index)=>({...s,index})).filter(s=>s.day_of_week===n+1).sort((a,b)=>a.start_time.localeCompare(b.start_time));
        return <section className="availability-day" key={day} aria-label={day}><header><h3>{day}</h3><p>{items.length} khoảng</p></header>
          <div className="availability-day-content">{items.length?<ul>{items.map(s=><li className="availability-period" key={s.index}><AvailabilityIcon type="clock"/><div className="availability-period-time"><strong>{s.start_time} – {s.end_time}</strong>{s.end_time<s.start_time && <span>Qua đêm, kết thúc ngày kế tiếp{s.day_of_week===7?' (Thứ Hai)':''}.</span>}</div>
            <div className="availability-period-actions"><button type="button" aria-label={`Sửa khoảng ${s.index+1}`} title="Sửa khoảng rảnh" onClick={()=>setEditor({index:s.index,slot:{day_of_week:s.day_of_week,start_time:s.start_time,end_time:s.end_time}})}><AvailabilityIcon type="edit"/></button><button className="availability-delete" type="button" aria-label={`Xóa khoảng ${s.index+1}`} title="Xóa khoảng rảnh" onClick={()=>change(slots.filter((_,i)=>i!==s.index))}><AvailabilityIcon type="trash"/></button></div>
          </li>)}</ul>:<p className="availability-day-empty">Chưa khai báo lịch rảnh</p>}</div>
          <button className="availability-day-add" type="button" aria-label={`Thêm khoảng rảnh ${day}`} title={`Thêm khoảng rảnh ${day}`} disabled={slots.length>=21} onClick={()=>add(n+1)}><AvailabilityIcon type="plus"/></button>
        </section>;
      })}</div>
      <div className="availability-footer"><div className="availability-save-state"><p className={!dirty && slots.length?'is-saved':''}>{!dirty && slots.length?'✓ Lịch rảnh đã được lưu.':dirty?'Có thay đổi chưa lưu.':'Thêm khoảng giờ rảnh để bắt đầu.'}</p><button className="availability-clear" type="button" disabled={!slots.length} onClick={()=>change([])}>Xóa tất cả khoảng</button></div>
        {error && <p role="alert">{error}</p>}<button className="primary-button availability-save" type="submit" disabled={!dirty}><AvailabilityIcon type="save"/>{status==='saving'?'Đang lưu…':'Lưu lịch rảnh'}</button>
      </div></fieldset></form>}
    {editor && <AvailabilityEditor initial={editor.slot} index={editor.index} slots={slots} onApply={next=>{change(next);setEditor(null);}} onClose={()=>setEditor(null)}/>}
    <dialog ref={resultDialog} className="application-result-dialog" aria-labelledby="availability-save-notice" onCancel={event=>event.preventDefault()}>
      <span className="application-result-icon" aria-hidden="true">✓</span>
      <p id="availability-save-notice" role="status" tabIndex={-1} autoFocus>{message}</p>
    </dialog>
    <p className="availability-hint">Gợi ý chỉ hỗ trợ lựa chọn. Lịch rảnh không giới hạn quyền chủ động ứng tuyển của bạn.</p></main>;
}
