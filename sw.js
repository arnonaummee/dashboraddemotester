/* ถอดรหัสไฟล์ใน vault/ ให้เบราว์เซอร์ที่ล็อกอินแล้ว — สร้างจาก lock/sw.js ด้วย lock/build.mjs */
const BASE = '/dashboraddemotester/';
const TYPES = { html:'text/html; charset=utf-8', js:'text/javascript; charset=utf-8', css:'text/css; charset=utf-8',
  json:'application/json; charset=utf-8', svg:'image/svg+xml', png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg',
  webp:'image/webp', gif:'image/gif', ico:'image/x-icon', woff:'font/woff', woff2:'font/woff2', mp4:'video/mp4', pdf:'application/pdf' };
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

function store(mode, fn) {
  return new Promise((ok, no) => {
    const open = indexedDB.open('site-lock', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => no(open.error);
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction('kv', mode), req = fn(tx.objectStore('kv'));
      tx.oncomplete = () => { db.close(); ok(req.result); };
      tx.onerror = tx.onabort = () => { db.close(); no(tx.error); };
    };
  });
}
const clearKey = () => store('readwrite', s => s.delete('key'));
async function getKey() {
  const k = await store('readonly', s => s.get('key'));
  if (k && k.exp < Date.now()) { await clearKey(); return null; }
  return k || null;
}
const sign = async (k, text) => hex(await crypto.subtle.sign('HMAC', k.mac, enc.encode(text)));

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(BASE)) return;
  const path = decodeURIComponent(url.pathname.slice(BASE.length));
  if (path.startsWith('vault/') || path === 'sw.js') return;
  e.respondWith(serve(e.request, url, path));
});

async function serve(request, url, path) {
  if (path === '__lock') { await clearKey(); return Response.redirect(BASE, 302); }
  const key = await getKey();
  if (!key) return fetch(request);
  let file = path;
  if (!file || file.endsWith('/')) file += 'index.html';
  else if (!file.split('/').pop().includes('.')) return Response.redirect(url.pathname + '/' + url.search, 302);

  // GitHub Pages ให้แคช 10 นาที: หน้าเว็บและโค้ดต้องถามเวอร์ชันล่าสุดทุกครั้ง ส่วนรูปและวิดีโอใช้แคชได้
  const live = /\.(html|js|css|json)$/i.test(file);
  const res = await fetch(BASE + 'vault/' + await sign(key, 'path:' + file), { cache: live ? 'no-cache' : 'default' });
  if (res.status === 404) {
    // ไม่มีไฟล์นี้จริง หรือรหัสผ่านถูกเปลี่ยนไปแล้ว
    const meta = await fetch(BASE + 'vault/meta.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null);
    if (meta && meta.check !== await sign(key, 'check')) { await clearKey(); return fetch(request); }
    return new Response('<!doctype html><meta charset="utf-8"><title>ไม่พบหน้านี้</title><p>ไม่พบหน้านี้ <a href="' + BASE + '">กลับหน้าแรก</a>',
      { status: 404, headers: { 'Content-Type': TYPES.html } });
  }
  if (!res.ok) return res;
  const data = await res.arrayBuffer();
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12), additionalData: enc.encode(file) }, key.aes, data.slice(12));
  return new Response(plain, { headers: {
    'Content-Type': TYPES[file.split('.').pop().toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' } });
}
