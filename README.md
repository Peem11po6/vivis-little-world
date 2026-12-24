# บ้านของวีวี่

เว็บเกมภาษาไทยแบบ static สำหรับ GitHub Pages

## เผยแพร่
เปิด Settings → Pages → Deploy from a branch → main → /(root) หรือใช้ workflow ใน `.github/workflows/pages.yml`.

## ฐานข้อมูลข้ามอุปกรณ์
ต้องสร้าง Supabase project แล้วตั้งค่า `config.js` ด้วย Project URL และ Publishable/anon key (ห้ามใช้ service_role key ในเว็บสาธารณะ) พร้อมเปิด RLS และนโยบายแยกข้อมูลตามผู้ใช้ก่อนเปิดระบบจดหมายออนไลน์

เวอร์ชันเริ่มต้นนี้เก็บโปรไฟล์และจดหมายใน localStorage ของแต่ละเบราว์เซอร์จนกว่าจะตั้งค่า Supabase เสร็จ.
