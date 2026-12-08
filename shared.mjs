import { randomBytes, createHash } from 'node:crypto';
export const secret = () => randomBytes(32).toString('base64url');
export const hash = value => createHash('sha256').update(value).digest('hex');
export function ensure(value, message, status = 400) {
  if (!value) throw Object.assign(new Error(message), { status });
}
export function field(value, max) {
  ensure(typeof value === 'string' && value.trim() && value.length <= max, 'Isi tidak valid atau terlalu panjang.');
  return value.trim();
}
export async function body(req) {
  ensure(req.headers['content-type']?.startsWith('application/json'), 'JSON diperlukan.', 415);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    ensure(size <= 1000000, 'Data terlalu besar.', 413);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()); }
  catch { throw Object.assign(new Error('JSON tidak valid.'), {status:400}); }
}
export function json(res, data, status = 200) {
  res.writeHead(status, {'content-type':'application/json', 'cache-control':'no-store','x-content-type-options':'nosniff'});
  res.end(JSON.stringify(data));
}
export function failure(res, error) {
  json(res, {error:error.status ? error.message : 'Operasi gagal. Cek koneksi dan coba lagi.'}, error.status || 500);
}
