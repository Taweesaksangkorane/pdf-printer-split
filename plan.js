// ตรรกะการแบ่งงาน: ไม่ยุ่งกับหน้าเว็บ จึงทดสอบแยกได้
(function (root) {
  // คืนค่า [{ printer, from, to, sheets, rounds: [{ round, pages, sheets, from, to }] }]
  // pages = ลำดับหน้าที่ส่งเข้าเครื่อง (เริ่มที่ 0), null = หน้าว่างเติมด้านหลัง
  function makePlan(pageCount, { printers, perRound, duplex }) {
    const perSheet = duplex ? 2 : 1;
    const total = Math.ceil(pageCount / perSheet);
    const base = Math.floor(total / printers);
    const extra = total % printers;
    const plan = [];
    let start = 0;
    for (let p = 0; p < printers; p++) {
      const count = base + (p < extra ? 1 : 0);
      const rounds = [];
      // รอบแรกหยิบจากท้ายช่วงก่อน รอบถัดไปจึงวางทับด้านบนได้เลย
      for (let end = start + count; end > start; end -= perRound) {
        const first = Math.max(start, end - perRound);
        const pages = [];
        for (let s = end - 1; s >= first; s--) {
          for (let k = 0; k < perSheet; k++) {
            const page = s * perSheet + k;
            pages.push(page < pageCount ? page : null);
          }
        }
        rounds.push({
          round: rounds.length + 1,
          pages,
          sheets: end - first,
          from: first * perSheet + 1,
          to: Math.min(end * perSheet, pageCount),
        });
      }
      plan.push({
        printer: p + 1,
        sheets: count,
        from: count ? start * perSheet + 1 : 0,
        to: Math.min((start + count) * perSheet, pageCount),
        rounds,
      });
      start += count;
    }
    return plan;
  }

  async function buildPdf(PDFDocument, src, pages) {
    const out = await PDFDocument.create();
    const copied = await out.copyPages(src, pages.filter((p) => p !== null));
    let i = 0;
    for (const p of pages) {
      if (p !== null) { out.addPage(copied[i++]); continue; }
      const front = copied[i - 1];
      const { width, height } = front.getSize();
      const blank = out.addPage([width, height]);
      blank.setRotation(front.getRotation());
    }
    return out.save();
  }

  const api = { makePlan, buildPdf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Plan = api;
})(typeof self !== "undefined" ? self : this);
