'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{once}=require('node:events');
const {openJobSearchFixture}=require('./helpers/jobSearchFixture');
const {signToken}=require('../src/config/jwt'),{SECRET}=require('./helpers/registrationFixture');
let fixture,server,base;
test.before(async()=>{fixture=await openJobSearchFixture();server=fixture.app.listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;});
test.after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));if(fixture)await fixture.close();});
async function read(q={},headers={}){const r=await fetch(base+'/api/jobs?'+(typeof q==='string'?q:new URLSearchParams(Object.entries(q).map(([k,v])=>[k,k==='locations'?JSON.stringify(v):String(v)]))),{headers});return {status:r.status,body:await r.json(),headers:r.headers};}
async function ids(q){const r=await read(q);assert.equal(r.status,200,JSON.stringify(r.body));return r.body.data.map(j=>j.job_id);}
const groups=[{province_code:'D07_A',ward_codes:[]},{province_code:'D07_B',ward_codes:['D07_B1']}];
test('D07 actual app: public visibility, metadata, deterministic pages and empty pages',async()=>{
  assert.deepEqual(await ids({}),['706','705','704','703','702','701']);
  assert.deepEqual(await ids({page:2,size:2}),['704','703']);assert.deepEqual(await ids({page:999}),[]);
  const r=await read({});assert.equal(r.headers.get('cache-control'),'no-store');assert.deepEqual(r.body.meta,{page:1,size:20,total_elements:6,total_pages:1});
  for(const j of r.body.data){assert.equal(j.moderation_status,'APPROVED');assert.equal(typeof j.job_id,'string');assert.equal(typeof j.salary_min,'string');assert(!('moderation_reason' in j));assert(!('token_version' in j.employer));}
});
test('D07 keyword searches title OR description ignoring case, trims, literal wildcards, empty and injection',async()=>{
  assert.deepEqual(await ids({keyword:'  aLpHa  '}),['702','701']);assert.deepEqual(await ids({keyword:'PHA CHẾ'}),['701']);
  assert.deepEqual(await ids({keyword:'100%'}),['703']);assert.deepEqual(await ids({keyword:'_'}),['703']);
  assert.deepEqual(await ids({keyword:"' OR true --"}),[]);assert.deepEqual(await ids({keyword:'   '}),await ids({}));
  assert.deepEqual(await ids({keyword:'Alpha',category_id:'201'}),['701']);assert.deepEqual(await ids({keyword:'Alpha',category_id:'202'}),['702']);
});

test('D07 Vietnamese keyword search folds accents, decomposed Unicode and đ in title and description',async()=>{
  assert.deepEqual(await ids({keyword:'pha che'}),['701']);
  assert.deepEqual(await ids({keyword:'PHA CHE'}),['701']);
  assert.deepEqual(await ids({keyword:'PHA CHẾ'.normalize('NFD')}),['701']);
  await fixture.db.query('SAVEPOINT keyword_accents');
  try {
    await fixture.db.query("UPDATE job_posts SET title='Tuyển nhân viên phụ bếp',description='Nhận phiếu order từ thu ngân; pha chế nước chấm; hỗ trợ đóng gói.' WHERE job_id=701");
    for(const keyword of ['thu ngan','THU NGÂN','pha che','dong goi','đóng gói'.normalize('NFD')])assert.deepEqual(await ids({keyword}),['701'],keyword);
    assert.deepEqual(await ids({keyword:'khong lien quan'}),[]);
    assert.deepEqual(await ids({keyword:'thu ngan',category_id:'202'}),[]);
    const result=await read({keyword:'dong goi'});
    assert.equal(result.body.data[0].title,'Tuyển nhân viên phụ bếp');
  }finally{await fixture.db.query('ROLLBACK TO keyword_accents');}
});
test('D07 grouped locations OR, AND other filters; whole province includes known province legacy only',async()=>{
  assert.deepEqual(await ids({locations:groups}),['704','703','702','701']);
  assert.deepEqual(await ids({locations:groups,keyword:'alpha',category_id:201}),['701']);
  assert.deepEqual(await ids({locations:[{province_code:'D07_A',ward_codes:['D07_A1']}]}),['701']);
  assert.deepEqual(await ids({locations:[]}),await ids({}));
  assert.deepEqual(await ids({city:'TỈNH FIXTURE A'}),['705','704','703','701']);assert.deepEqual(await ids({city:'fixture A'}),[]);
});
test('D07 salary overlap is inclusive, same unit, decimal and AND category/location/keyword',async()=>{
  assert.deepEqual(await ids({salary_min:'35.00',salary_max:'50.00',salary_unit:'HOUR'}),['705','704','703','702','701']);
  assert.deepEqual(await ids({salary_max:'24.99',salary_unit:'HOUR'}),[]);
  assert.deepEqual(await ids({salary_min:'0',salary_unit:'DAY'}),['706']);
  assert.deepEqual(await ids({keyword:'alpha',locations:groups,category_id:201,salary_min:'30.01',salary_max:'35',salary_unit:'HOUR',schedule_type:'WEEKLY',day_of_week:7,time_from:'21:00',time_to:'03:00',date_from:'2099-01-01',date_to:'2099-01-31'}),['701']);
});
test('D07 schedule conjunction stays within one slot; Vietnam dates, Sunday nights, weekly occurrence and legacy',async()=>{
  assert.deepEqual(await ids({day_of_week:7,time_from:'21:00',time_to:'03:00'}),['701']);
  assert.deepEqual(await ids({schedule_type:'ONE_TIME',date_from:'2099-01-01',date_to:'2099-01-01',time_from:'21:00',time_to:'03:00'}),['702']);
  assert.deepEqual(await ids({schedule_type:'ONE_TIME',date_from:'2099-01-02',date_to:'2099-01-02'}),[]);
  assert.deepEqual(await ids({schedule_type:'WEEKLY',date_from:'2098-01-01',date_to:'2098-12-31'}),[]);
  assert.deepEqual(await ids({schedule_type:'WEEKLY',date_from:'2099-01-04',date_to:'2099-01-04',day_of_week:7}),['703','701']);
  assert.deepEqual(await ids({day_of_week:7,time_from:'22:00',time_to:'01:59'}),[]);
});
test('D07 strict query shapes and DB catalog validation, duplicates, wrong parent and inactive codes',async()=>{
  const bad=['x=1','page=0','page=1&page=2','size=101','page=9007199254740991&size=100','category_id=01','keyword='+('a'.repeat(201)),'keyword=%00','salary_min=1','salary_min=1e2&salary_unit=HOUR','salary_min=-1&salary_unit=HOUR','salary_min=3&salary_max=2&salary_unit=DAY','salary_unit=YEAR','status=OPEN','schedule_type=DAILY','day_of_week=0','time_from=22:00&day_of_week=7','time_from=24:00&time_to=02:00&day_of_week=7','time_from=22:00&time_to=22:00&day_of_week=7','time_from=22:00&time_to=02:00','date_from=2026-02-30&date_to=2026-03-01','date_from=0000-01-01&date_to=0000-01-02','date_from=2099-01-01','date_from=2099-02-01&date_to=2099-01-01','locations=%257B%257D','locations={}','locations=[]&city=abc'];
  const invalidGroups=[[{province_code:'D07_A',ward_codes:['D07_B1']}],[{province_code:'D07_OFF',ward_codes:[]}],[{province_code:'D07_B',ward_codes:['D07_B_OFF']}],[{province_code:'missing',ward_codes:[]}],[groups[0],groups[0]],[{province_code:'D07_A',ward_codes:['D07_A1','D07_A1']}],Array.from({length:35},(_,i)=>({province_code:String(i),ward_codes:[]})),[{province_code:'D07_A',ward_codes:Array.from({length:201},(_,i)=>String(i))}]];
  for(const q of [...bad,...invalidGroups.map(locations=>({locations}))]){const r=await read(q);assert.equal(r.status,400,JSON.stringify(q));assert.equal(r.body.error.code,'INVALID_QUERY');}
});
test('D07 explicit historical status stays public-only; supplied locked/stale/bad JWT is never guest',async()=>{
  for(const [status,id] of [['FILLED','710'],['COMPLETED','715'],['EXPIRED','716'],['CANCELLED','717']])assert.deepEqual(await ids({status}),[id]);
  assert.equal((await read({}, {Authorization:'Bearer bad'})).body.error.code,'INVALID_TOKEN');
  const token=u=>({Authorization:'Bearer '+signToken(u,SECRET)});
  assert.equal((await read({},token({user_id:'102',role:'EMPLOYER',token_version:0}))).body.error.code,'ACCOUNT_LOCKED');
  assert.equal((await read({},token({user_id:'101',role:'EMPLOYER',token_version:1}))).body.error.code,'INVALID_TOKEN');
  assert.equal((await read({},token({user_id:'103',role:'STUDENT',token_version:0}))).status,200);
});
test('D07 future eligibility re-evaluates after SQL changes, no writes from GET and no exposure before approval',async()=>{
  await fixture.db.query('SAVEPOINT visibility');
  try {
    const before=(await fixture.db.query('SELECT md5(jsonb_agg(to_jsonb(j) ORDER BY job_id)::text) digest FROM job_posts j')).rows[0].digest;
    await read({locations:groups});assert.equal((await fixture.db.query('SELECT md5(jsonb_agg(to_jsonb(j) ORDER BY job_id)::text) digest FROM job_posts j')).rows[0].digest,before);
    await fixture.db.query("UPDATE job_posts SET moderation_status='PENDING',moderated_at=NULL,moderated_by=NULL WHERE job_id=701");assert(!(await ids({})).includes('701'));
    await fixture.db.query("UPDATE job_posts SET moderation_status='APPROVED',moderated_at=now(),moderated_by=104 WHERE job_id=701");assert((await ids({})).includes('701'));
    await fixture.db.query("UPDATE job_time_slots SET start_at=now()-interval '1 minute',end_at=now()+interval '1 hour' WHERE job_id=702");assert(!(await ids({})).includes('702'));
  } finally {await fixture.db.query('ROLLBACK TO visibility');}
});
test('D07 full 34-province/200-ward URL survives actual HTTP without truncation',async t=>{
  await fixture.db.query('SAVEPOINT url_limits');
  try {
    const locations=Array.from({length:34},(_,i)=>({province_code:'P'+String(i).padStart(15,'0'),ward_codes:[]}));
    for(const group of locations)await fixture.db.query('INSERT INTO administrative_provinces VALUES($1,$2,true,$3)',[group.province_code,'Tỉnh fixture giới hạn','TEST_ONLY']);
    for(let i=0;i<200;i++) {
      const ward='W'+String(i).padStart(15,'0'),group=locations[i%34];group.ward_codes.push(ward);
      await fixture.db.query('INSERT INTO administrative_wards VALUES($1,$2,$3,true,$4)',[ward,group.province_code,'Phường fixture giới hạn','TEST_ONLY']);
    }
    const query=new URLSearchParams({locations:JSON.stringify(locations)}).toString();
    const r=await read(query);assert.equal(r.status,200,JSON.stringify(r.body));assert.deepEqual(r.body.data,[]);
    t.diagnostic('Encoded locations query: '+query.length+' characters, 34 groups / 200 wards.');
  } finally {await fixture.db.query('ROLLBACK TO url_limits');}
});
