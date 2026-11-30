'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { ApiError } = require('../middleware/errorHandler');
const MAX_LOGO_BYTES = 2097152;
function logoType(bytes) {
  if (bytes.length >= 8 && bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (bytes.length >= 16 && bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP' && ['VP8 ','VP8L','VP8X'].includes(bytes.toString('ascii',12,16))) return 'image/webp';
  return null;
}
function validateLogo(file) {
  const type = logoType(file.buffer);
  if (file.buffer.length > MAX_LOGO_BYTES) throw new ApiError(413,'LOGO_TOO_LARGE','Logo tối đa 2 MiB.');
  if (!type || type !== file.mimetype) throw new ApiError(415,'LOGO_TYPE_NOT_ALLOWED','Logo cần đúng định dạng và chữ ký JPG, PNG hoặc WebP.');
  return type;
}
function logoStorageService(root = process.env.APP_STORAGE_DIR) {
  function filename(key) {
    if (!root) throw Error('APP_STORAGE_DIR is required.');
    if (!/^logos\/[0-9a-f-]{36}\.(png|jpg|webp)$/.test(key)) throw Error('Invalid logo key.');
    return path.resolve(root, key);
  }
  return {
    async save(file) {
      const type = validateLogo(file);
      const key = `logos/${randomUUID()}.${({ 'image/png':'png','image/jpeg':'jpg','image/webp':'webp' })[type]}`;
      let created = false;
      try {
        const target = filename(key);
        await fs.mkdir(path.dirname(target), { recursive:true });
        const handle = await fs.open(target,'wx',0o600); created = true;
        try { await handle.writeFile(file.buffer); } finally { await handle.close(); }
        return key;
      } catch {
        if (created) await fs.unlink(filename(key)).catch(() => console.error('LOGO_CLEANUP_FAILED'));
        throw new ApiError(500,'LOGO_SAVE_FAILED','Chưa lưu được logo.');
      }
    },
    async remove(key) { await fs.unlink(filename(key)).catch(error => { if (error.code !== 'ENOENT') throw error; }); },
    async read(key) {
      try {
        const target = filename(key);
        const stat = await fs.lstat(target);
        if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_LOGO_BYTES) throw Error();
        const buffer = await fs.readFile(target);
        const type = logoType(buffer);
        if (!type || !buffer.length || buffer.length > MAX_LOGO_BYTES) throw Error();
        return { buffer,type };
      } catch { throw new ApiError(500,'LOGO_UNAVAILABLE','Chưa đọc được logo.'); }
    },
  };
}
module.exports = { logoStorageService, validateLogo, logoType, MAX_LOGO_BYTES };
