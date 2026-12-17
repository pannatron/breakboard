// Public terms of service (linked from the LINE / Google / Facebook sign-in screens).
export const metadata = { title: "ข้อตกลงการใช้งาน · BREAKBOARD" };

export default function TermsPage() {
  return (
    <article className="card mx-auto my-10 max-w-2xl space-y-4 p-6 text-sm leading-relaxed">
      <h1 className="text-2xl">ข้อตกลงการใช้งาน</h1>
      <p className="text-muted">ปรับปรุงล่าสุด 17 ธันวาคม 2569</p>
      <ul className="list-disc space-y-2 pl-5">
        <li>BREAKBOARD เป็นเครื่องมือช่วยร้านจุ่มการ์ดจดกระดาน ลงเลข และสรุปยอด ร้านเป็นผู้รับผิดชอบความถูกต้องของข้อมูลที่กรอกและการดำเนินกิจกรรมของร้านให้ถูกต้องตามกฎหมาย</li>
        <li>แพ็กเกจ Free ใช้ได้ตามขีดจำกัดที่แสดงในระบบ แพ็กเกจและขีดจำกัดอาจเปลี่ยนได้ โดยจะแจ้งในระบบล่วงหน้า</li>
        <li>เราขอสงวนสิทธิ์ระงับร้านที่ใช้ระบบผิดวัตถุประสงค์หรือผิดกฎหมาย</li>
        <li>เราพยายามให้ระบบทำงานต่อเนื่องและสำรองข้อมูล แต่ไม่รับประกันว่าระบบจะไม่มีข้อผิดพลาดหรือหยุดชั่วคราว</li>
        <li>
          การเก็บและใช้ข้อมูลเป็นไปตาม{" "}
          <a className="text-gold underline" href="/privacy">
            นโยบายความเป็นส่วนตัว
          </a>
        </li>
      </ul>
    </article>
  );
}
