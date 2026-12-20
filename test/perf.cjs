/* Do thoi gian phan hoi cua moi API duoi tai lon. */
const path = require("path");
const fs = require("fs");
const os = require("os");
const { app, BrowserWindow } = require("electron");

const OUT = process.env.AUDIT_OUT || null;
const LOG = OUT ? path.join(OUT, "perf.log") : null;
if (LOG) fs.writeFileSync(LOG, "");
const say = (...a) => {
  const line = a.join(" ");
  console.log(line);
  if (LOG) fs.appendFileSync(LOG, line + String.fromCharCode(10));
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "zk-perf-"));
app.setPath("userData", tmp);

const db = require("../src/main/db");
const { setBroadcast } = require("../src/main/logger");
const zalo = require("../src/main/zalo/client");
const scheduler = require("../src/main/engine/scheduler");
const testRun = require("../src/main/engine/test-run");
const updater = require("../src/main/updater");
const ipc = require("../src/main/ipc");
const { seed } = require("./seed.cjs");

// Nguong canh bao, dat lai duoc bang bien moi truong de tu kiem tra duong bao loi.
const SLOW = Number(process.env.SLOW_MS) || 150;
const SLOW_PAGE = Number(process.env.SLOW_PAGE_MS) || 600;

process.on("unhandledRejection", (e) => {
  say("LOI KHONG BAT DUOC: " + ((e && e.stack) || e));
  app.exit(2);
});
process.on("uncaughtException", (e) => {
  say("LOI KHONG BAT DUOC: " + ((e && e.stack) || e));
  app.exit(2);
});

// Huy cua so cuoi cung lam Electron tu thoat voi ma 0 truoc khi kip dat ma
// loi. Giu ung dung song de cac buoc don dep va app.exit() chay den noi.
app.on("window-all-closed", () => {});

app.whenReady().then(async () => {
  db.init(app.getPath("userData"));
  const bc = (ch, p) => {
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(ch, p);
  };
  setBroadcast(bc);
  zalo.setBroadcast(bc);
  scheduler.setBroadcast(bc);
  testRun.setBroadcast(bc);
  updater.setBroadcast(bc);
  updater.wire();
  ipc.register();

  const t0 = Date.now();
  const info = seed({});
  say("Du lieu mau:", JSON.stringify(info.counts), "| tao trong", Date.now() - t0, "ms");
  say("");

  // Phai hien cua so va tat background throttling, neu khong Chromium se
  // boc requestAnimationFrame lam phep do thoi gian ve trang sai hoan toan.
  const win = new BrowserWindow({
    show: true,
    width: 1460,
    height: 940,
    webPreferences: {
      preload: path.join(__dirname, "..", "src", "main", "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });
  await win.loadFile(path.join(__dirname, "..", "src", "renderer", "index.html"));
  await new Promise((r) => setTimeout(r, 1200));

  const cid = info.campaigns[0];
  const aid = info.accounts[0];

  const CALLS = [
    ["app:stats", `window.api.stats()`],
    ["app:info", `window.api.appInfo()`],
    ["accounts:list", `window.api.accounts.list()`],
    ["campaigns:list", `window.api.campaigns.list()`],
    ["campaigns:get", `window.api.campaigns.get(${cid})`],
    ["campaigns:targets trang 1", `window.api.campaigns.targets({id:${cid},state:'all',limit:50,offset:0})`],
    ["campaigns:targets trang cuoi", `window.api.campaigns.targets({id:${cid},state:'all',limit:50,offset:2000})`],
    ["campaigns:targets loc trang thai", `window.api.campaigns.targets({id:${cid},state:'failed',limit:50,offset:0})`],
    ["campaigns:targets tim kiem", `window.api.campaigns.targets({id:${cid},state:'all',search:'0910',limit:50,offset:0})`],
    ["campaigns:targets 200 dong", `window.api.campaigns.targets({id:${cid},state:'all',limit:200,offset:0})`],
    ["queue:list dang chay", `window.api.queue.list({state:'active',limit:50,offset:0})`],
    ["queue:list cho dong y", `window.api.queue.list({state:'waiting',limit:50,offset:0})`],
    ["queue:list co van de", `window.api.queue.list({state:'problem',limit:50,offset:0})`],
    ["queue:list trang 20", `window.api.queue.list({state:'active',limit:50,offset:1000})`],
    ["messages:threads", `window.api.messages.threads({})`],
    ["messages:threads tim kiem", `window.api.messages.threads({search:'Khách hàng số 1'})`],
    ["messages:threads chua doc", `window.api.messages.threads({onlyUnread:true})`],
    ["messages:list", `window.api.messages.list(${aid}, '900001')`],
    ["messages:markRead", `window.api.messages.markRead(${aid}, '900001')`],
    ["alerts:list 100", `window.api.alerts.list(100)`],
    ["alerts:list 200", `window.api.alerts.list(200)`],
    ["logs:list 300", `window.api.logs.list(300)`],
    ["update:status", `window.api.update.status()`],
  ];

  say("=== THOI GIAN PHAN HOI API (nguong canh bao " + SLOW + "ms) ===");
  const slow = [];
  for (const [name, expr] of CALLS) {
    const r = await win.webContents.executeJavaScript(`(async()=>{
      await ${expr};
      const runs=[];
      for(let i=0;i<5;i++){ const t=performance.now(); await ${expr}; runs.push(performance.now()-t); }
      runs.sort((a,b)=>a-b);
      return JSON.stringify({med:Math.round(runs[2]), max:Math.round(runs[4])});
    })()`);
    const { med, max } = JSON.parse(r);
    const flag = med > SLOW ? "  <<< CHAM" : "";
    say(`  ${name.padEnd(34)} trung vi ${String(med).padStart(5)}ms   cao nhat ${String(max).padStart(5)}ms${flag}`);
    if (med > SLOW) slow.push({ name, med });
  }

  say("");
  say("=== THOI GIAN VE TRANG ===");
  const PAGES = ["dashboard", "accounts", "campaigns", "testrun", "queue", "messages", "alerts", "logs", "settings"];
  for (const p of PAGES) {
    const r = await win.webContents.executeJavaScript(`(async()=>{
      const t=performance.now();
      await window.App.go(${JSON.stringify(p)});
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      return Math.round(performance.now()-t);
    })()`);
    const flag = r > SLOW_PAGE ? "  <<< CHAM" : "";
    say(`  ${p.padEnd(34)} ${String(r).padStart(5)}ms${flag}`);
    if (r > SLOW_PAGE) slow.push({ name: "trang " + p, med: r });
  }

  // trang chi tiet chien dich nang nhat
  const rd = await win.webContents.executeJavaScript(`(async()=>{
    const t=performance.now();
    await window.App.go("campaigns",{id:${cid}});
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    return Math.round(performance.now()-t);
  })()`);
  say(`  ${"campaigns (chi tiet)".padEnd(34)} ${String(rd).padStart(5)}ms${rd > SLOW_PAGE ? "  <<< CHAM" : ""}`);
  if (rd > SLOW_PAGE) slow.push({ name: "trang chi tiet chien dich", med: rd });

  say("");
  say("=== THAO TAC NGUOI DUNG ===");
  const ACTIONS = [
    ["doi tab hang doi", `window.App.go("queue")`, `document.querySelectorAll('[data-tab]')[4].click()`],
    ["sang trang cuoi hang doi", `window.App.go("queue")`, `document.querySelectorAll('[data-pg="go"]')[2].click()`],
    ["doi so dong moi trang", `window.App.go("queue")`, `const s=document.querySelector('[data-pg="size"]'); s.value="200"; s.dispatchEvent(new Event("change"))`],
    ["loc trang thai trong chien dich", `window.App.go("campaigns",{id:${cid}})`, `const s=document.querySelector('#fState'); s.value="failed"; s.dispatchEvent(new Event("change"))`],
    ["go tim kiem trong chien dich", `window.App.go("campaigns",{id:${cid}})`, `const i=document.querySelector('#fSearch'); i.value="0910"; i.dispatchEvent(new Event("input"))`],
    ["mo mot hoi thoai", `window.App.go("messages")`, `document.querySelectorAll('.thread-item')[5].click()`],
  ];
  for (const [name, setup, action] of ACTIONS) {
    const r = await win.webContents.executeJavaScript(`(async()=>{
      await ${setup};
      await new Promise(r=>setTimeout(r,500));
      const t=performance.now();
      ${action};
      await new Promise(r=>setTimeout(r,450));
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      return Math.round(performance.now()-t);
    })()`);
    const net = r - 450;
    const flag = net > 400 ? "  <<< CHAM" : "";
    say(`  ${name.padEnd(34)} ${String(net < 0 ? 0 : net).padStart(5)}ms (tru 450ms cho do tre go phim)${flag}`);
    if (net > 400) slow.push({ name, med: net });
  }

  say("");
  say(slow.length ? "KET LUAN: co " + slow.length + " cho cham." : "KET LUAN: khong co cho nao vuot nguong.");

  win.destroy();
  setTimeout(() => {
    try { db.close(); } catch (_) {}
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
    app.exit(slow.length ? 1 : 0);
  }, 300);
});
