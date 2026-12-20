/* Quet tran layout tren moi trang o nhieu do rong cua so. */
const path = require("path");
const fs = require("fs");
const os = require("os");
const { app, BrowserWindow } = require("electron");

const OUT = process.env.AUDIT_OUT || null;
const LOG = OUT ? path.join(OUT, "layout.log") : null;
if (LOG) fs.writeFileSync(LOG, "");
const say = (...a) => {
  const line = a.join(" ");
  console.log(line);
  if (LOG) fs.appendFileSync(LOG, line + String.fromCharCode(10));
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "zk-layout-"));
app.setPath("userData", tmp);

const db = require("../src/main/db");
const { setBroadcast } = require("../src/main/logger");
const zalo = require("../src/main/zalo/client");
const scheduler = require("../src/main/engine/scheduler");
const testRun = require("../src/main/engine/test-run");
const updater = require("../src/main/updater");
const ipc = require("../src/main/ipc");
const { seed } = require("./seed.cjs");

process.on("unhandledRejection", (e) => { say("LOI: " + ((e && e.stack) || e)); app.exit(2); });
process.on("uncaughtException", (e) => { say("LOI: " + ((e && e.stack) || e)); app.exit(2); });

// Cac kich thuoc can kiem: nho nhat ma cua so cho phep, laptop, man hinh thuong, man hinh rong.
// Dat lai duoc bang bien moi truong, vi du SIZES=820x640 de tu kiem tra
// duong bao loi cua chinh bo kiem thu nay.
const SIZES = process.env.SIZES
  ? process.env.SIZES.split(",").map((s) => {
      const [w, h] = s.split("x").map(Number);
      return [w, h, s];
    })
  : [
      [1100, 700, "nho nhat"],
      [1280, 800, "laptop"],
      [1460, 940, "thuong"],
      [1920, 1080, "man rong"],
    ];

const PROBE = `(() => {
  const issues = [];
  const vw = document.documentElement.clientWidth;

  // 1) Ca trang bi tran ngang
  if (document.documentElement.scrollWidth > vw + 1) {
    issues.push("ca trang tran ngang " + (document.documentElement.scrollWidth - vw) + "px");
  }

  // 2) Bang rong hon khung chua, nghia la co cot bi khuat
  document.querySelectorAll(".table-wrap").forEach((w, i) => {
    const t = w.querySelector("table");
    if (t && t.scrollWidth > w.clientWidth + 2) {
      issues.push("bang #" + i + " rong hon khung " + (t.scrollWidth - w.clientWidth) + "px, co cot bi khuat");
    }
  });

  // 3) Phan tu loi ra ngoai man hinh
  document.querySelectorAll(".page *, .update-bar *, .modal *").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.right > vw + 1) {
      const tag = el.className && typeof el.className === "string" ? el.className.split(" ")[0] : el.tagName;
      issues.push("phan tu ." + tag + " loi ra ngoai man hinh " + Math.round(r.right - vw) + "px");
    }
  });

  // 4) Hop chua noi dung rong hon chinh no (chu bi cat ma khong cuon duoc)
  document.querySelectorAll(".card, .page-head, .toolbar, .field-row, .stat-row, .pager").forEach((el) => {
    const st = getComputedStyle(el);
    if (st.overflowX === "visible" && el.scrollWidth > el.clientWidth + 2) {
      const tag = el.className.split(" ")[0];
      issues.push("khoi ." + tag + " co noi dung rong hon " + (el.scrollWidth - el.clientWidth) + "px");
    }
  });

  // 5) Nut bi chong len nhau trong thanh cong cu
  document.querySelectorAll(".page-head-actions, .table-actions").forEach((row) => {
    const kids = [...row.children].map((k) => k.getBoundingClientRect()).filter((r) => r.width > 0);
    for (let i = 1; i < kids.length; i++) {
      if (kids[i].left < kids[i - 1].right - 1) issues.push("nut trong " + row.className + " chong len nhau");
    }
  });

  return JSON.stringify([...new Set(issues)]);
})()`;

// Huy cua so cuoi cung lam Electron tu thoat voi ma 0 truoc khi kip dat ma
// loi. Giu ung dung song de cac buoc don dep va app.exit() chay den noi.
app.on("window-all-closed", () => {});

app.whenReady().then(async () => {
  db.init(app.getPath("userData"));
  const bc = (ch, p) => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(ch, p); };
  setBroadcast(bc); zalo.setBroadcast(bc); scheduler.setBroadcast(bc); testRun.setBroadcast(bc); updater.setBroadcast(bc);
  updater.wire(); ipc.register();

  const info = seed({ targetsPerCampaign: 400, threads: 60, alerts: 80, logs: 200 });
  const cid = info.campaigns[0];

  const win = new BrowserWindow({
    // Khong dat minWidth o day: bo kiem thu can do duoc o kich thuoc tuy y,
    // con gioi han 1100 la rang buoc cua chinh ung dung.
    show: true, width: 1460, height: 940,
    webPreferences: {
      preload: path.join(__dirname, "..", "src", "main", "preload.js"),
      contextIsolation: true, nodeIntegration: false, sandbox: false, backgroundThrottling: false,
    },
  });
  win.setMenuBarVisibility(false);
  await win.loadFile(path.join(__dirname, "..", "src", "renderer", "index.html"));
  await new Promise((r) => setTimeout(r, 1300));

  const VIEWS = [
    ["Tong quan", `window.App.go("dashboard")`],
    ["Tai khoan Zalo", `window.App.go("accounts")`],
    ["Chien dich (danh sach)", `window.App.go("campaigns")`],
    ["Chien dich (chi tiet)", `window.App.go("campaigns",{id:${cid}})`],
    ["Chay thu", `window.App.go("testrun")`],
    ["Hang doi", `window.App.go("queue")`],
    ["Hoi thoai", `window.App.go("messages")`],
    ["Canh bao", `window.App.go("alerts")`],
    ["Nhat ky", `window.App.go("logs")`],
    ["Cai dat", `window.App.go("settings")`],
  ];

  let total = 0;
  for (const [w, h, label] of SIZES) {
    win.setContentSize(w, h);
    await new Promise((r) => setTimeout(r, 450));
    say(`=== ${w}x${h} (${label}) ===`);
    for (const [name, go] of VIEWS) {
      await win.webContents.executeJavaScript(go);
      await new Promise((r) => setTimeout(r, 650));
      const raw = await win.webContents.executeJavaScript(PROBE);
      const issues = JSON.parse(raw);
      if (issues.length) {
        total += issues.length;
        say(`  ${name}: ${issues.length} van de`);
        for (const i of issues) say(`      - ${i}`);
      } else {
        say(`  ${name}: khong van de`);
      }
    }

    // kiem tra them cac hop thoai
    for (const [name, open] of [
      ["Hop them so dien thoai", `window.App.go("campaigns",{id:${cid}}).then(()=>new Promise(r=>setTimeout(r,500))).then(()=>document.querySelector('[data-act="import"]').click())`],
      ["Hop han muc tai khoan", `window.App.go("accounts").then(()=>new Promise(r=>setTimeout(r,400))).then(()=>document.querySelector('[data-act="quota"]').click())`],
    ]) {
      await win.webContents.executeJavaScript(open);
      await new Promise((r) => setTimeout(r, 700));
      const issues = JSON.parse(await win.webContents.executeJavaScript(PROBE));
      if (issues.length) {
        total += issues.length;
        say(`  ${name}: ${issues.length} van de`);
        for (const i of issues) say(`      - ${i}`);
      } else {
        say(`  ${name}: khong van de`);
      }
      await win.webContents.executeJavaScript(`document.querySelector('.modal-backdrop')?.remove()`);
    }
    say("");
  }

  say(total ? `TONG CONG: ${total} van de layout.` : "TONG CONG: khong co van de layout nao.");
  win.destroy();
  setTimeout(() => {
    try { db.close(); } catch (_) {}
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
    app.exit(total ? 1 : 0);
  }, 300);
});
