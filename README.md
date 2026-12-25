# dashboraddemotester

เว็บเครื่องมือและพอร์ตโฟลิโอบน GitHub Pages ล็อกด้วยอีเมลและรหัสผ่าน

ไฟล์จริงทั้งหมดอยู่ใน `private/` (ไม่ขึ้น git) ส่วนที่ขึ้นเว็บคือ `vault/` ซึ่งเข้ารหัสแล้ว

- **แก้เว็บ:** แก้ใน `private/` แล้วรัน `node lock/build.mjs` จากนั้น commit และ push
- **เปลี่ยนรหัสผ่าน:** รัน `node lock/build.mjs` แล้วใส่รหัสใหม่
- **ย้ายเครื่อง:** clone แล้วรัน `node lock/build.mjs unpack` จะได้ `private/` กลับมา
- **แก้หน้าล็อก:** แก้ `lock/lock.html` แล้วรัน build อีกครั้ง

`index.html`, `404.html`, `sw.js` และ `vault/` ถูกสร้างอัตโนมัติ อย่าแก้โดยตรง และอย่าใส่รหัสผ่านไว้ในไฟล์ที่ commit
