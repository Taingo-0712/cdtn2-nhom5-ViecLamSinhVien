'use strict';
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {openAvailabilityFixture}=require('./availabilityFixture');
const {createApp}=require('../../src/app');
const {SECRET}=require('./registrationFixture');
const {cvStorageService}=require('../../src/services/cvStorageService');
function pdfBytes(label='D08 fixture') {
  let text='%PDF-1.4\n';const offsets=[0];
  for(const [i,body] of ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>'].entries()){offsets.push(Buffer.byteLength(text));text+=`${i+1} 0 obj\n${body}\nendobj\n`;}
  text+=`% ${label}\n`;const xref=Buffer.byteLength(text);
  text+='xref\n0 4\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('');
  return Buffer.from(text+`trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
}
async function ensureOptionalCv(db) {
  const c=await db.connect();
  try {
    await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(20261126,8)');
    const exists=(await c.query("SELECT 1 FROM pg_constraint WHERE conrelid='public.applications'::regclass AND conname='chk_application_cv_complete'")).rowCount;
    const migration=(await require('../../scripts/migrate').readMigrations(path.join(__dirname,'../../migrations'))).find(m=>m.version==='013');
    if(!exists)await c.query(migration.sql);
    await c.query('INSERT INTO schema_migrations(version,filename,checksum) VALUES($1,$2,$3) ON CONFLICT(version) DO NOTHING',[migration.version,migration.filename,migration.checksum]);
    const applied=(await c.query("SELECT checksum FROM schema_migrations WHERE version='013'")).rows[0];
    if(applied.checksum!==migration.checksum)throw Error('Fixture V013 checksum mismatch.');
    await c.query('COMMIT');
  } catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
async function openApplicationFixture(options) {
  const f=await openAvailabilityFixture(options);let root;const close=f.close;
  f.close=async()=>{
    try {
      await f.db.query('DELETE FROM notifications WHERE application_id IN (SELECT application_id FROM applications WHERE student_id=ANY($1::bigint[]))',[[f.a.user_id,f.b.user_id]]);
      await f.db.query('DELETE FROM application_selected_slots WHERE application_id IN (SELECT application_id FROM applications WHERE student_id=ANY($1::bigint[]))',[[f.a.user_id,f.b.user_id]]);
      await f.db.query('DELETE FROM applications WHERE student_id=ANY($1::bigint[])',[[f.a.user_id,f.b.user_id]]);
    } finally {try{await close();}finally{
      if(root) {
        const target=path.resolve(root);
        if(path.dirname(target)!==path.resolve(os.tmpdir()) || !path.basename(target).startsWith('d08-cv-fixture-'))throw Error('Unsafe fixture cleanup path.');
        await fs.rm(target,{recursive:true,force:true});
      }
    }}
  };
  try {
    await ensureOptionalCv(f.db);root=await fs.mkdtemp(path.join(os.tmpdir(),'d08-cv-fixture-'));
    f.root=root;f.storage=cvStorageService(root);
    f.app=createApp({authDb:f.db,locationDb:f.db,jwtSecret:SECRET,cvStorage:f.storage,probe:async()=>{}});
    f.slots=async id=>(await f.db.query('SELECT job_slot_id FROM job_time_slots WHERE job_id=$1 ORDER BY job_slot_id',[id])).rows.map(s=>s.job_slot_id);
    return f;
  } catch(e){await f.close();throw e;}
}
module.exports={openApplicationFixture,pdfBytes};
