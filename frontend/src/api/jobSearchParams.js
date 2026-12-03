// Keep valid legacy filters when redirecting /jobs to the unified home page.
const keys=['keyword','category_id','city','salary_min','salary_max','salary_unit','status','schedule_type','day_of_week','time_from','time_to','date_from','date_to','page','size','locations'];
const id=value=>/^[1-9]\d{0,18}$/.test(value)&&BigInt(value)<=9223372036854775807n;
const date=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&value>='0001-01-01'&&!Number.isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const time=value=>/^([01]\d|2[0-3]):[0-5]\d$/.test(value);
export function compatibleJobSearch(search) {
  const input=new URLSearchParams(search),out=new URLSearchParams();
  for(const key of keys) {
    if(input.getAll(key).length!==1)continue;
    const value=input.get(key).trim();if(/[\x00-\x1f\x7f]/.test(value))continue;
    if(key==='keyword'&&(!value||value.length>200)||key==='city'&&(!value||value.length>100))continue;
    if(key==='category_id'&&!id(value))continue;
    if(['page','size'].includes(key)&&(!/^[1-9]\d*$/.test(value)||!Number.isSafeInteger(Number(value))||(key==='size'&&Number(value)>100)))continue;
    if(['salary_min','salary_max'].includes(key)&&!/^\d{1,10}(\.\d{1,2})?$/.test(value))continue;
    const enums={status:['RECRUITING','FILLED','COMPLETED','EXPIRED','CANCELLED'],salary_unit:['HOUR','DAY','SHIFT','MONTH'],schedule_type:['WEEKLY','ONE_TIME']};
    if(enums[key]&&!enums[key].includes(value))continue;
    if(key==='day_of_week'&&!/^[1-7]$/.test(value))continue;
    if(key.startsWith('date_')&&!date(value)||key.startsWith('time_')&&!time(value))continue;
    if(key==='locations') {
      try {
        const groups=JSON.parse(value),provinces=new Set(),wards=new Set();
        if(!Array.isArray(groups)||!groups.length||groups.length>34)continue;
        let valid=true;
        for(const group of groups) {
          if(!group||Object.keys(group).sort().join()!=='province_code,ward_codes'||typeof group.province_code!=='string'||!/^\S{1,16}$/.test(group.province_code)||provinces.has(group.province_code)||!Array.isArray(group.ward_codes)){valid=false;break;}
          provinces.add(group.province_code);
          for(const ward of group.ward_codes){if(typeof ward!=='string'||!/^\S{1,16}$/.test(ward)||wards.has(ward))valid=false;wards.add(ward);}
        }
        if(!valid||wards.size>200)continue;
      }catch{continue;}
    }
    out.set(key,value);
  }
  if(out.has('locations'))out.delete('city');
  if(!out.has('salary_unit')||(out.has('salary_min')&&out.has('salary_max')&&Number(out.get('salary_min'))>Number(out.get('salary_max')))){out.delete('salary_min');out.delete('salary_max');}
  if(!out.has('date_from')||!out.has('date_to')||out.get('date_from')>out.get('date_to')){out.delete('date_from');out.delete('date_to');}
  if(!out.has('time_from')||!out.has('time_to')||out.get('time_from')===out.get('time_to')||(!out.has('day_of_week')&&!out.has('date_from'))){out.delete('time_from');out.delete('time_to');}
  if(!Number.isSafeInteger((Number(out.get('page')||1)-1)*Number(out.get('size')||20)))out.delete('page');
  return out;
}
