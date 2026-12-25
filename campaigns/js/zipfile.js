// Reads and writes .zip files in the browser, for adventure files (advpack.js). A zip is read from its
// list of contents, so a big one is never held in memory as a whole. No page here: node can test it.
const LIMIT = { files: 5000, one: 30e6 };
const bad = () => new Error('This .zip file is damaged or cut short. Download or save it again.');

// → [{ name, size, blob(type) }], without folders and the hidden files computers add.
export async function readZip(file) {
  const part = async (a, b) => new DataView(await file.slice(a, b).arrayBuffer());
  const from = Math.max(0, file.size - 65557), tail = await part(from, file.size);
  let end = tail.byteLength - 22; while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw bad();
  const count = tail.getUint16(end + 10, true), size = tail.getUint32(end + 12, true), at = tail.getUint32(end + 16, true);
  if (at === 0xffffffff || count === 0xffff || count > LIMIT.files) throw new Error('This .zip file holds too much. Split it into smaller ones.');
  if (at + size > file.size) throw bad();
  const v = await part(at, at + size), out = [], text = new TextDecoder();
  for (let i = 0, p = 0; i < count; i++) {
    if (p + 46 > v.byteLength || v.getUint32(p, true) !== 0x02014b50) throw bad();
    const n = v.getUint16(p + 28, true), name = text.decode(new Uint8Array(v.buffer, p + 46, n)).replace(/\\/g, '/');
    const e = { how: v.getUint16(p + 10, true), locked: v.getUint16(p + 8, true) & 1, packed: v.getUint32(p + 20, true), size: v.getUint32(p + 24, true), local: v.getUint32(p + 42, true) };
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (name.endsWith('/') || /(^|\/)(__MACOSX\/|\.|Thumbs\.db$|desktop\.ini$)/.test(name)) continue;
    out.push({ name, size: e.size, blob: type => unpack(file, e, name, type) });
  }
  return out;
}
async function unpack(file, e, name, type = '') {
  const short = name.split('/').pop();
  if (e.locked) throw new Error(`“${short}” is locked with a password.`);
  if (e.size > LIMIT.one) throw new Error(`“${short}” is too big.`);
  const h = new DataView(await file.slice(e.local, e.local + 30).arrayBuffer()); if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw bad();
  const at = e.local + 30 + h.getUint16(26, true) + h.getUint16(28, true), raw = file.slice(at, at + e.packed);
  if (e.how === 0) return new Blob([raw], { type });
  if (e.how !== 8) throw new Error(`“${short}” was packed in a way that can’t be read here. Make the .zip again with your computer’s own tool.`);
  // The size a zip claims can be a lie: stop as soon as more than that comes out.
  const reader = raw.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = []; let n = 0;
  try { for (;;) { const { done, value } = await reader.read(); if (done) break; if ((n += value.length) > e.size) throw 0; parts.push(value); } } catch { reader.cancel().catch(() => {}); throw bad(); }
  if (n !== e.size) throw bad();
  return new Blob(parts, { type });
}

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = bytes => { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
// list: [{ name, data }], data a Blob or text. Pictures and models are packed already, so nothing is squeezed.
export async function writeZip(list, type = 'application/zip') {
  const out = [], index = [], enc = new TextEncoder(), now = new Date(); let at = 0;
  const day = (now.getFullYear() - 1980) << 9 | (now.getMonth() + 1) << 5 | now.getDate(), time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1;
  for (const { name, data } of list) {
    const blob = typeof data === 'string' ? new Blob([data]) : data, n = enc.encode(name), sum = crc(new Uint8Array(await blob.arrayBuffer()));
    const head = (central) => {
      const b = new Uint8Array((central ? 46 : 30) + n.length), v = new DataView(b.buffer); let p = 0; const u2 = x => { v.setUint16(p, x, true); p += 2; }, u4 = x => { v.setUint32(p, x, true); p += 4; };
      u4(central ? 0x02014b50 : 0x04034b50); if (central) u2(20); u2(20); u2(0x800); u2(0); u2(time); u2(day); u4(sum); u4(blob.size); u4(blob.size); u2(n.length); u2(0);
      if (central) { u2(0); u2(0); u2(0); u4(0); u4(at); } b.set(n, p); return b;
    };
    index.push(head(true)); const h = head(false); out.push(h, blob); at += h.length + blob.size;
    if (at > 4e9) throw new Error('This is too much for one file.');
  }
  const size = index.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, list.length, true); e.setUint16(10, list.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
  return new Blob([...out, ...index, e], { type });
}
