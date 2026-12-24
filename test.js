// รัน: node test.js
const assert = require("node:assert");
const { PDFDocument } = require("./lib/pdf-lib.min.js");
const { makePlan, buildPdf } = require("./plan.js");

for (const duplex of [false, true]) for (const printers of [1, 6]) for (let n = 1; n <= 260; n++) {
  const plan = makePlan(n, { printers, perRound: 10, duplex });
  assert.equal(plan.length, printers);
  // ซ้อนกองเครื่อง 1 บนสุด + กลับลำดับแผ่น ต้องได้เอกสารเดิมครบ
  const k = duplex ? 2 : 1, book = [];
  for (const p of plan) {
    const sent = p.rounds.flatMap((r) => { assert(r.sheets <= 10 && r.pages.length === r.sheets * k); return r.pages; });
    const sheets = [];
    for (let i = 0; i < sent.length; i += k) sheets.unshift(sent.slice(i, i + k));
    book.push(...sheets.flat());
  }
  assert.deepEqual(book.filter((x) => x !== null), Array.from({ length: n }, (_, i) => i));
  assert(book.indexOf(null) === -1 || book.indexOf(null) === n);
  const c = plan.map((p) => p.sheets);
  assert(Math.max(...c) - Math.min(...c) <= 1);
}

(async () => {
  const src = await PDFDocument.create();
  for (let i = 0; i < 125; i++) src.addPage([300 + i, 500]); // ความกว้างใช้ระบุหน้า
  for (const duplex of [false, true]) for (const p of makePlan(125, { printers: 6, perRound: 10, duplex })) for (const r of p.rounds) {
    const out = await PDFDocument.load(await buildPdf(PDFDocument, src, r.pages));
    assert.deepEqual(out.getPages().map((x) => x.getWidth() - 300), r.pages.map((x, i) => x ?? r.pages[i - 1]));
  }
  console.log("ผ่านทั้งหมด");
})();
