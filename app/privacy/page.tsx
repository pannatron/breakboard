// Public privacy policy (linked from the LINE / Google / Facebook sign-in screens).
export const metadata = { title: "นโยบายความเป็นส่วนตัว · BREAKBOARD" };

const CONTACT = "bong.pannatorn@gmail.com";

export default function PrivacyPage() {
  return (
    <article className="card mx-auto my-10 max-w-2xl space-y-4 p-6 text-sm leading-relaxed">
      <h1 className="text-2xl">นโยบายความเป็นส่วนตัว</h1>
      <p className="text-muted">ปรับปรุงล่าสุด 17 ธันวาคม 2569</p>
      <p>BREAKBOARD เป็นระบบหลังบ้านสำหรับร้านจุ่มการ์ด หน้านี้อธิบายว่าเราเก็บข้อมูลอะไร ใช้ทำอะไร และขอลบได้อย่างไร</p>

      <h2 className="text-lg">ข้อมูลที่เราเก็บ</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          เมื่อเข้าสู่ระบบด้วย LINE / Google / Facebook: รหัสบัญชีที่ผู้ให้บริการนั้นส่งมา ชื่อที่แสดง รูปโปรไฟล์ และอีเมล (Google เท่านั้น) เราไม่ได้รับรหัสผ่านของบัญชีเหล่านั้น
        </li>
        <li>ข้อมูลที่ร้านกรอกเอง: ชื่อร้าน กระดาน รางวัล ชื่อลูกค้า ยอดซื้อและการชำระเงิน บัญชีพนักงาน และประวัติการใช้งาน (Log)</li>
      </ul>

      <h2 className="text-lg">เราใช้ข้อมูลทำอะไร</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>ให้เข้าสู่ระบบได้ และแยกข้อมูลแต่ละร้านออกจากกัน</li>
        <li>แสดงผลและคำนวณยอดตามที่ร้านใช้งาน</li>
      </ul>
      <p>เราไม่ขายหรือส่งต่อข้อมูลให้ผู้อื่นเพื่อการตลาด ข้อมูลเก็บบนผู้ให้บริการที่เราใช้รันระบบ (Render และ Neon) รูปการ์ดที่ร้านส่งให้ AI อ่าน จะส่งไปประมวลผลที่ Google Gemini</p>

      <h2 id="delete" className="text-lg">การขอลบข้อมูล</h2>
      <p>
        เลิกผูกบัญชี LINE / Google / Facebook ได้เองที่หน้า &quot;ร้านของฉัน&quot; หรือ &quot;บัญชีของฉัน&quot; ถ้าต้องการลบร้านหรือข้อมูลทั้งหมด ส่งอีเมลมาที่{" "}
        <a className="text-gold underline" href={`mailto:${CONTACT}`}>
          {CONTACT}
        </a>{" "}
        พร้อมชื่อร้านหรือรหัสร้าน เราจะลบให้ภายใน 30 วัน
      </p>

      <h2 className="text-lg">ติดต่อ</h2>
      <p>
        <a className="text-gold underline" href={`mailto:${CONTACT}`}>
          {CONTACT}
        </a>
      </p>
    </article>
  );
}
