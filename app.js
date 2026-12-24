const $ = (id) => document.getElementById(id);
const FIELDS = ["printers", "perRound", "rest", "duplex"];
let src = null, fileName = "", plan = [], state = [], urls = new Map(), settings = null, audio = null;

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};
const showError = (msg) => { $("error").textContent = msg; $("error").hidden = !msg; };
const busy = () => state.some((s, i) => (s.index > 0 || s.phase !== "ready") && s.index < plan[i].rounds.length);
const pageText = (r) => (r.from === r.to ? `หน้า ${r.to}` : `หน้า ${r.to} → ${r.from}`);
const jobName = (p, r) => `เครื่อง${p.printer}_รอบ${String(r.round).padStart(2, "0")}_หน้า${r.to}-${r.from}.pdf`;

function readSettings() {
  const v = {};
  for (const id of ["printers", "perRound", "rest"]) {
    const input = $(id);
    if (input.value === "" || !input.checkValidity()) return null;
    v[id] = Number(input.value);
  }
  v.duplex = $("duplex").value === "2";
  return v;
}

function applySettings() {
  const next = readSettings();
  if (!next) return showError("กรุณาใส่ตัวเลขจำนวนเต็มที่ถูกต้องในช่องตั้งค่า");
  showError("");
  const splitChanged = !settings || ["printers", "perRound", "duplex"].some((k) => settings[k] !== next[k]);
  if (splitChanged && busy() && !confirm("เปลี่ยนการแบ่งแล้วความคืบหน้าจะเริ่มใหม่ ทำต่อไหม?")) {
    for (const id of ["printers", "perRound", "rest"]) $(id).value = settings[id];
    $("duplex").value = settings.duplex ? "2" : "1";
    return;
  }
  settings = next;
  if (src && splitChanged) rebuild();
  else if (src) summary();
}

function rebuild() {
  for (const u of urls.values()) URL.revokeObjectURL(u);
  urls = new Map();
  plan = Plan.makePlan(src.getPageCount(), settings);
  state = plan.map(() => ({ index: 0, phase: "ready", until: 0 }));
  $("result").hidden = false;
  $("grid").replaceChildren(...plan.map((_, i) => el("article", { className: "card", id: `card${i}` })));
  summary();
  plan.forEach((_, i) => render(i));
}

function summary() {
  const sheets = plan.reduce((a, p) => a + p.sheets, 0);
  const rounds = Math.max(...plan.map((p) => p.rounds.length));
  $("summary").textContent = `${src.getPageCount()} หน้า, ${sheets} แผ่น, สูงสุด ${rounds} รอบต่อเครื่อง, เวลาพักรวม ${(rounds - 1) * settings.rest} นาที (ไม่รวมเวลาปริ้น)`;
}

async function loadFile(file) {
  if (!file) return;
  if (busy() && !confirm("กำลังปริ้นค้างอยู่ เปลี่ยนไฟล์แล้วความคืบหน้าจะหาย ทำต่อไหม?")) return;
  showError("");
  $("dropText").textContent = "กำลังอ่านไฟล์…";
  try {
    const doc = await PDFLib.PDFDocument.load(await file.arrayBuffer());
    if (!doc.getPageCount()) throw new Error("empty");
    src = doc;
    fileName = file.name.replace(/\.pdf$/i, "");
    settings = readSettings();
    if (!settings) { $("result").hidden = true; plan = []; state = []; showError("กรุณาใส่ตัวเลขจำนวนเต็มที่ถูกต้องในช่องตั้งค่า"); }
    else rebuild();
  } catch (e) {
    console.error(e);
    showError(/encrypt/i.test(e.message) ? "ไฟล์นี้ติดรหัสหรือถูกล็อก ต้องปลดล็อกก่อนจึงแบ่งได้" : "อ่านไฟล์นี้ไม่ได้ ตรวจว่าเป็น PDF ที่เปิดได้ปกติ");
  }
  $("dropText").textContent = src ? `${fileName}.pdf (คลิกหรือลากไฟล์ใหม่มาวางเพื่อเปลี่ยน)` : "ลากไฟล์ PDF มาวาง หรือคลิกเพื่อเลือกไฟล์";
}

async function openJob(i, r) {
  const key = `${i}-${r.round}`;
  const cache = urls;
  if (!cache.has(key)) {
    const bytes = await Plan.buildPdf(PDFLib.PDFDocument, src, r.pages);
    if (cache !== urls) return false;
    cache.set(key, URL.createObjectURL(new Blob([bytes], { type: "application/pdf" })));
  }
  const url = cache.get(key);
  // ถ้าเบราว์เซอร์บล็อกแท็บใหม่ ให้ดาวน์โหลดแทน
  if (!window.open(url, "_blank")) el("a", { href: url, download: jobName(plan[i], r) }).click();
  return true;
}

async function run(button, task) {
  button.disabled = true;
  try { return await task(); }
  catch (e) { console.error(e); showError("สร้างไฟล์ไม่สำเร็จ: " + e.message); return false; }
  finally { button.disabled = false; }
}

function render(i) {
  const p = plan[i], s = state[i], r = p.rounds[s.index];
  const now = el("div", { className: "now" });
  if (!p.rounds.length) now.append(el("p", { textContent: "ไม่มีงานสำหรับเครื่องนี้" }));
  else if (!r) { now.classList.add("done"); now.append(el("p", {}, el("strong", { textContent: "ปริ้นครบแล้ว" }))); }
  else if (s.phase === "rest") {
    now.classList.add("rest");
    now.append(el("div", { textContent: `พักเครื่อง ก่อนรอบ ${r.round}` }), el("div", { className: "clock", id: `clock${i}` }),
      el("button", { className: "plain", textContent: "ข้ามการพัก", onclick: () => { s.phase = "ready"; render(i); } }));
  } else {
    now.append(el("p", { textContent: `${s.phase === "printing" ? "กำลังปริ้น" : "พร้อมปริ้น"}รอบ ${r.round}: ${pageText(r)} (${r.sheets} แผ่น)` }));
    const btns = el("div", { className: "btns" });
    const open = el("button", { textContent: s.phase === "printing" ? "เปิดอีกครั้ง" : "เปิดไฟล์เพื่อปริ้น" });
    open.onclick = async () => {
      audio ??= new AudioContext();
      if (await run(open, () => openJob(i, r)) && s.phase === "ready" && state[i] === s) { s.phase = "printing"; render(i); }
    };
    if (s.phase === "printing") {
      open.className = "plain";
      btns.append(el("button", { textContent: "ปริ้นเสร็จแล้ว", onclick: () => finish(i) }));
    }
    btns.append(open);
    now.append(btns);
  }
  const list = el("ol", {}, ...p.rounds.map((x, n) => {
    const b = el("button", { textContent: "เปิด", ariaLabel: `เปิดเครื่อง ${p.printer} รอบ ${x.round}` });
    b.onclick = () => run(b, () => openJob(i, x));
    return el("li", { className: n < s.index ? "past" : n === s.index ? "current" : "" },
      el("span", { textContent: `${n < s.index ? "✓ " : ""}รอบ ${x.round}: ${pageText(x)}` }), b);
  }));
  $(`card${i}`).replaceChildren(el("h2", { textContent: `เครื่อง ${p.printer}` }),
    el("p", { className: "range", textContent: p.sheets ? `หน้า ${p.from}–${p.to}, ${p.sheets} แผ่น` : "0 แผ่น" }), now, list);
  tick();
}

function finish(i) {
  const s = state[i];
  s.index++;
  const more = s.index < plan[i].rounds.length;
  s.phase = more && settings.rest > 0 ? "rest" : "ready";
  s.until = Date.now() + settings.rest * 60000;
  render(i);
}

function beep() {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain();
  g.gain.value = 0.15;
  o.frequency.value = 880;
  o.connect(g).connect(audio.destination);
  o.start();
  o.stop(audio.currentTime + 0.5);
}

function tick() {
  state.forEach((s, i) => {
    if (s.phase !== "rest") return;
    const left = Math.ceil((s.until - Date.now()) / 1000);
    if (left <= 0) { s.phase = "ready"; beep(); render(i); return; }
    const c = $(`clock${i}`);
    if (c) c.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  });
  const ready = state.filter((s, i) => s.phase === "ready" && s.index > 0 && s.index < plan[i].rounds.length).length;
  document.title = (ready ? `(${ready} เครื่องพร้อม) ` : "") + "แบ่ง PDF ตามเครื่องปริ้น";
}

async function makeZip() {
  const files = {};
  for (const p of plan) for (const r of p.rounds)
    files[`เครื่อง${p.printer}/${jobName(p, r)}`] = await Plan.buildPdf(PDFLib.PDFDocument, src, r.pages);
  return new Blob([fflate.zipSync(files, { level: 0 })], { type: "application/zip" });
}

$("zip").onclick = () => run($("zip"), async () => {
  const url = URL.createObjectURL(await makeZip());
  el("a", { href: url, download: `${fileName}_แบ่งแล้ว.zip` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
});
$("file").onchange = (e) => { loadFile(e.target.files[0]); e.target.value = ""; };
FIELDS.forEach((id) => { $(id).onchange = applySettings; });
addEventListener("dragover", (e) => { e.preventDefault(); $("drop").classList.add("over"); });
addEventListener("dragleave", (e) => { if (!e.relatedTarget) $("drop").classList.remove("over"); });
addEventListener("drop", (e) => { e.preventDefault(); $("drop").classList.remove("over"); loadFile(e.dataTransfer.files[0]); });
addEventListener("beforeunload", (e) => { if (busy()) e.preventDefault(); });
setInterval(tick, 500);
