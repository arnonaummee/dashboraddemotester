// node lock/build.mjs          เข้ารหัส private/ -> vault/ และสร้างหน้าล็อก
// node lock/build.mjs unpack   ถอด vault/ กลับเป็น private/ (เช่น ย้ายเครื่อง)
// อีเมล/รหัสผ่าน: ถามตอนรัน หรือส่งผ่าน LOCK_EMAIL, LOCK_PASSWORD
import { promises as fs, existsSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.LOCK_ROOT || path.dirname(here);
const src = process.env.LOCK_SRC || path.join(root, 'private');
const vault = path.join(root, 'vault');
const BASE = '/dashboraddemotester/';
const ITER = 1_000_000;

let { LOCK_EMAIL: email, LOCK_PASSWORD: password } = process.env;
if (!email || !password) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  email ||= await rl.question('อีเมล: ');
  password ||= await rl.question('รหัสผ่าน (จะเห็นบนจอ): ');
  rl.close();
}
if (!email.trim() || !password) throw new Error('ต้องมีอีเมลและรหัสผ่าน');

const metaFile = path.join(vault, 'meta.json');
const old = existsSync(metaFile) ? JSON.parse(await fs.readFile(metaFile, 'utf8')) : null;
const derive = (salt, iter) => {
  const bits = crypto.pbkdf2Sync(email.trim().toLowerCase() + '\n' + password, Buffer.from(salt, 'hex'), iter, 64, 'sha256');
  return { aes: bits.subarray(0, 32), mac: bits.subarray(32) };
};
const sign = (k, ...parts) => { const h = crypto.createHmac('sha256', k.mac); parts.forEach(p => h.update(p)); return h.digest(); };

if (process.argv[2] === 'unpack') {
  const k = derive(old.salt, old.iter);
  if (sign(k, 'check').toString('hex') !== old.check) throw new Error('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
  const open = async file => {
    const d = await fs.readFile(path.join(vault, sign(k, 'path:' + file).toString('hex')));
    const c = crypto.createDecipheriv('aes-256-gcm', k.aes, d.subarray(0, 12));
    c.setAAD(Buffer.from(file)); c.setAuthTag(d.subarray(-16));
    return Buffer.concat([c.update(d.subarray(12, -16)), c.final()]);
  };
  const files = JSON.parse(await open('__files.json'));
  if (existsSync(src)) throw new Error('มีโฟลเดอร์ปลายทางอยู่แล้ว ไม่เขียนทับ: ' + src);
  for (const f of files) {
    const to = path.join(src, f);
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.writeFile(to, await open(f));
  }
  console.log(`ถอดแล้ว ${files.length} ไฟล์ -> ${src}`);
} else {
  const files = (await fs.readdir(src, { recursive: true, withFileTypes: true })).filter(d => d.isFile())
    .map(d => path.relative(src, path.join(d.parentPath, d.name)).replaceAll('\\', '/')).sort();
  if (!files.includes('index.html')) throw new Error('ไม่พบ index.html ใน ' + src);
  // รหัสเดิมใช้ salt เดิม ไฟล์ที่ไม่ได้แก้จะได้ผลลัพธ์เหมือนเดิม; เปลี่ยนรหัสได้ salt ใหม่
  let salt = old?.salt, k = old && derive(salt, old.iter);
  if (!k || old.iter !== ITER || sign(k, 'check').toString('hex') !== old.check) {
    salt = crypto.randomBytes(16).toString('hex');
    k = derive(salt, ITER);
  }
  await fs.mkdir(vault, { recursive: true });
  const keep = new Set(['meta.json']);
  const seal = async (file, data) => {
    const iv = sign(k, 'iv:' + file + '\0', data).subarray(0, 12);
    const c = crypto.createCipheriv('aes-256-gcm', k.aes, iv);
    c.setAAD(Buffer.from(file));
    const name = sign(k, 'path:' + file).toString('hex');
    keep.add(name);
    await fs.writeFile(path.join(vault, name), Buffer.concat([iv, c.update(data), c.final(), c.getAuthTag()]));
  };
  for (const f of files) await seal(f, await fs.readFile(path.join(src, f)));
  await seal('__files.json', Buffer.from(JSON.stringify(files)));
  await fs.writeFile(metaFile, JSON.stringify({ salt, iter: ITER, check: sign(k, 'check').toString('hex') }) + '\n');
  for (const f of await fs.readdir(vault)) if (/^[0-9a-f]{64}$/.test(f) && !keep.has(f)) await fs.unlink(path.join(vault, f));

  const page = (await fs.readFile(path.join(here, 'lock.html'), 'utf8')).replaceAll('__BASE__', BASE);
  await fs.writeFile(path.join(root, 'index.html'), page);
  await fs.writeFile(path.join(root, '404.html'), page); // ลิงก์ตรงไปหน้าอื่นก็เจอหน้าล็อก
  await fs.writeFile(path.join(root, 'sw.js'), (await fs.readFile(path.join(here, 'sw.js'), 'utf8')).replaceAll('__BASE__', BASE));
  console.log(`เข้ารหัสแล้ว ${files.length} ไฟล์ -> vault/`);
}
