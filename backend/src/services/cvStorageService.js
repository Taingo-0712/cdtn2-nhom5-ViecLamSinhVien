'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const {ApiError}=require('../middleware/errorHandler');
const MAX_CV_BYTES=5242880;
function validateCv(file) {
  const bytes=file.buffer;
  if(!bytes.length)throw new ApiError(400,'CV_EMPTY','CV không được rỗng.');
  if(bytes.length>MAX_CV_BYTES)throw new ApiError(413,'CV_TOO_LARGE','CV tối đa 5 MiB.');
  const text=bytes.toString('latin1'),ending=/startxref\s+(\d+)\s+%%EOF\s*$/.exec(text);
  const offset=ending?Number(ending[1]):-1;
  if(file.mimetype!=='application/pdf' || !/^%PDF-(1\.[0-7]|2\.0)[\r\n]/.test(text) || !/\b\d{1,10}\s+\d{1,5}\s+obj\b/.test(text) || !/\bendobj\b/.test(text) || !/\/Root\s+\d+\s+\d+\s+R\b/.test(text) || !ending || offset<0 || offset>=ending.index || !/^(xref\b|\d+\s+\d+\s+obj\b)/.test(text.slice(offset)))
    throw new ApiError(415,'CV_TYPE_NOT_ALLOWED','CV phải có định dạng và chữ ký PDF hợp lệ.');
  if(!file.originalname?.trim() || file.originalname.length>255 || /[\x00-\x1f\x7f]/.test(file.originalname))throw new ApiError(400,'VALIDATION_ERROR','Tên CV không hợp lệ.');
}
function cvStorageService(root=process.env.APP_STORAGE_DIR) {
  function filename(key) {
    if(!root || !/^cv\/[0-9a-f-]{36}\.pdf$/.test(key))throw Error('Invalid CV storage configuration or key.');
    return path.resolve(root,key);
  }
  const remove=async key=>{await fs.unlink(filename(key)).catch(e=>{if(e.code!=='ENOENT')throw e;});};
  return {
    async read(key,expectedSize) {
      try {
        // Historical server-generated filenames need not be UUIDs. Keep reads
        // within the private cv directory and reject links and path syntax.
        if(!root || typeof key!=='string' || !/^(?:cv\/)?[A-Za-z0-9_-][A-Za-z0-9_.-]*\.pdf$/.test(key))throw Error();
        const directory=path.resolve(root,'cv'),target=path.resolve(directory,key.startsWith('cv/')?key.slice(3):key);
        if(path.dirname(target)!==directory)throw Error();
        const parent=await fs.lstat(directory);
        if(!parent.isDirectory() || parent.isSymbolicLink())throw Error();
        const stat=await fs.lstat(target);
        if(!stat.isFile() || stat.isSymbolicLink() || stat.size!==expectedSize || stat.size<1 || stat.size>MAX_CV_BYTES)throw Error();
        const buffer=await fs.readFile(target);
        if(buffer.length!==expectedSize || !/^%PDF-/.test(buffer.toString('ascii',0,5)))throw Error();
        return buffer;
      } catch {throw new ApiError(500,'CV_UNAVAILABLE','Chưa đọc được CV đã nộp. Vui lòng thử lại.');}
    },
    async save(file) {
      validateCv(file);
      const key=`cv/${randomUUID()}.pdf`;let created=false;
      try {
        const target=filename(key);await fs.mkdir(path.dirname(target),{recursive:true});
        const handle=await fs.open(target,'wx',0o600);created=true;
        try {await handle.writeFile(file.buffer);}finally {await handle.close();}
        return key;
      } catch {
        if(created)await remove(key).catch(()=>console.error('CV_CLEANUP_FAILED'));
        throw new ApiError(500,'APPLICATION_SAVE_FAILED','Chưa lưu được CV. Vui lòng thử lại.');
      }
    },
    remove,
  };
}
module.exports={cvStorageService,validateCv,MAX_CV_BYTES};
