/* Kiem tra viec chon nick cho tung chien dich va cach chia so dien thoai. */
const path = require("path");
const fs = require("fs");
const os = require("os");
const { app, BrowserWindow } = require("electron");

const OUT = process.env.AUDIT_OUT || null;
const LOG = OUT ? path.join(OUT, "assignment.log") : null;
if (LOG) fs.writeFileSync(LOG, "");
const say = (...a) => {
  const line = a.join(" ");
  console.log(line);
  if (LOG) fs.appendFileSync(LOG, line + String.fromCharCode(10));
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "zk-assign-"));
app.setPath("userData", tmp);

const db = require("../src/main/db");
const { setBroadcast } = require("../src/main/logger");
const zalo = require("../src/main/zalo/client");
const scheduler = require("../src/main/engine/scheduler");
const testRun = require("../src/main/engine/test-run");
const updater = require("../src/main/updater");
const ipc = require("../src/main/ipc");

let failed = 0;
const check = (label, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed += 1;
  say(`  ${ok ? "DAT   " : "HONG  "} ${label.padEnd(58)} ${ok ? "" : "duoc " + JSON.stringify(got) + ", can " + JSON.stringify(want)}`);
};

/** Zalo gia, chi dung cho phan thu nut gui kich ban. */
const sentScripts = [];
zalo.getApi = () => ({
  sendMessage: async (content, threadId) => {
    sentScripts.push({ msg: content.msg, media: content.attachments || [], threadId });
    return { message: { msgId: sentScripts.length }, attachment: [] };
  },
});

const spread = (cid) =>
  db
    .all(
      "SELECT account_id, COUNT(*) AS c FROM targets WHERE campaign_id = :c GROUP BY account_id ORDER BY account_id",
      db.params({ c: cid })
    )
    .map((r) => [r.account_id === null ? "chua chia" : Number(r.account_id), Number(r.c)]);

process.on("unhandledRejection", (e) => { say("LOI: " + ((e && e.stack) || e)); app.exit(2); });

// Huy cua so cuoi cung lam Electron tu thoat voi ma 0 truoc khi kip dat ma
// loi. Giu ung dung song de cac buoc don dep va app.exit() chay den noi.
app.on("window-all-closed", () => {});

app.whenReady().then(async () => {
  db.init(app.getPath("userData"));
  const bc = (ch, p) => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(ch, p); };
  setBroadcast(bc); zalo.setBroadcast(bc); scheduler.setBroadcast(bc); testRun.setBroadcast(bc); updater.setBroadcast(bc);
  updater.wire(); ipc.register();

  const now = Date.now();
  const mkAcc = (name, status) =>
    db.insert("accounts", {
      uid: "u" + name, display_name: name, status, enabled: 1,
      daily_quota: 80, sent_today: 0, cooldown_until: 0, next_action_at: 0, created_at: now,
    });
  const A = mkAcc("Nick A", "online");
  const B = mkAcc("Nick B", "online");
  const C = mkAcc("Nick C", "online");
  const D = mkAcc("Nick D ngoai tuyen", "offline");

  const win = new BrowserWindow({
    show: false, width: 1200, height: 800,
    webPreferences: {
      preload: path.join(__dirname, "..", "src", "main", "preload.js"),
      contextIsolation: true, nodeIntegration: false, sandbox: false,
    },
  });
  await win.loadFile(path.join(__dirname, "..", "src", "renderer", "index.html"));
  await new Promise((r) => setTimeout(r, 1000));
  const api = (expr) => win.webContents.executeJavaScript(`(async()=>JSON.stringify(await ${expr}))()`).then(JSON.parse);

  const addRows = (cid, n, prefix) => {
    const rows = [];
    for (let i = 0; i < n; i++) rows.push({ phone: prefix + String(1000000 + i), name: "KH " + i, note: "" });
    return api(`window.api.campaigns.addTargets(${cid}, ${JSON.stringify(rows)})`);
  };

  say("=== 1. Chien dich moi mac dinh dung moi nick dang bat ===");
  const c1 = (await api(`window.api.campaigns.create("Chien dich 1")`)).data.id;
  let got = await api(`window.api.campaigns.get(${c1})`);
  check("so nick duoc chon san", got.data.accounts.filter((a) => a.selected).length, 4);

  say("");
  say("=== 2. Chi chia cho nick da chon, nick ngoai tuyen khong nhan ===");
  await api(`window.api.campaigns.setAccounts(${c1}, [${A}, ${B}, ${D}])`);
  await addRows(c1, 300, "090");
  check("A va B moi nick 150, D ngoai tuyen 0", spread(c1), [[A, 150], [B, 150]]);

  say("");
  say("=== 3. Hai chien dich dung hai bo nick khac nhau ===");
  const c2 = (await api(`window.api.campaigns.create("Chien dich 2")`)).data.id;
  await api(`window.api.campaigns.setAccounts(${c2}, [${C}])`);
  await addRows(c2, 120, "091");
  check("chien dich 2 chi vao nick C", spread(c2), [[C, 120]]);
  check("chien dich 1 khong bi dong vao", spread(c1), [[A, 150], [B, 150]]);

  say("");
  say("=== 4. Bo mot nick: so chua gui duoc tra lai, so dang cho giu nguyen ===");
  db.run(
    `UPDATE targets SET state='invited', uid='9001', invited_at=:t
     WHERE campaign_id=:c AND account_id=:a AND id IN
       (SELECT id FROM targets WHERE campaign_id=:c AND account_id=:a LIMIT 40)`,
    db.params({ c: c1, a: B, t: now })
  );
  const res = (await api(`window.api.campaigns.setAccounts(${c1}, [${A}])`)).data;
  check("bao cao so da chia lai", res.reassigned, 110);
  check("bao cao so dang cho giu lai", res.keptInflight, 40);
  check("A nhan them 110, B giu 40 dang cho", spread(c1), [[A, 260], [B, 40]]);
  check(
    "40 so cua B van o trang thai da moi",
    Number(db.get("SELECT COUNT(*) AS c FROM targets WHERE campaign_id=:c AND account_id=:a AND state='invited'", db.params({ c: c1, a: B })).c),
    40
  );

  say("");
  say("=== 5. Chia lai lan nua khong dong vao so dang cho cua nick da bo ===");
  await addRows(c1, 60, "092");
  check("so moi chi vao A", spread(c1), [[A, 320], [B, 40]]);

  say("");
  say("=== 6. Khong chon nick nao thi khong chay duoc ===");
  await api(`window.api.campaigns.setAccounts(${c1}, [])`);
  await addRows(c1, 10, "093");
  const noAcc = spread(c1).find((x) => x[0] === "chua chia");
  check("so moi nam cho, chua chia cho ai", Boolean(noAcc), true);
  const start = await api(`window.api.campaigns.setStatus(${c1}, "running")`);
  check("bam chay bi tu choi", start.ok, false);
  check("bao loi dung y", /chua chon nick nao/i.test(start.error || ""), true);

  say("");
  say("=== 7. Chien dich dang trong thi nick moi tu vao ===");
  // Giong tinh huong that: co chien dich tu truoc nhung chua dang nhap nick nao.
  const cEmpty = db.insert("campaigns", {
    name: "Chien dich chua co nick", status: "draft",
    friend_msg: "a", followup_msg: "b", followup_media: "[]", direct_msg: "", direct_media: "[]",
    wait_days: 3, accept_delay_min: 5, min_delay: 30, max_delay: 90, daily_quota: 80,
    work_start: 8, work_end: 21, recall_before_direct: 1, max_attempts: 3, retry_base_min: 10,
    created_at: now, updated_at: now,
  });
  check("ban dau chua co nick nao",
    Number(db.get("SELECT COUNT(*) AS c FROM campaign_accounts WHERE campaign_id=:c", db.params({ c: cEmpty })).c), 0);

  // Mo phong dung cau lenh ma handler dang nhap QR chay sau khi them nick.
  const E = mkAcc("Nick E moi", "online");
  db.run(
    `INSERT OR IGNORE INTO campaign_accounts (campaign_id, account_id)
     SELECT c.id, :aid FROM campaigns c
     WHERE NOT EXISTS (SELECT 1 FROM campaign_accounts ca WHERE ca.campaign_id = c.id)`,
    db.params({ aid: E })
  );
  check("nick moi vao chien dich dang trong",
    db.all("SELECT account_id FROM campaign_accounts WHERE campaign_id=:c", db.params({ c: cEmpty })).map((r) => Number(r.account_id)), [E]);
  check("khong dong vao chien dich da chon nick",
    db.all("SELECT account_id FROM campaign_accounts WHERE campaign_id=:c", db.params({ c: c2 })).map((r) => Number(r.account_id)), [C]);

  say("");
  say("=== 8. Them so vao chien dich da hoan tat ===");
  const cDone = db.insert("campaigns", {
    name: "Chien dich da xong", status: "done",
    friend_msg: "a", followup_msg: "b", followup_media: "[]", direct_msg: "", direct_media: "[]",
    wait_days: 3, accept_delay_min: 5, min_delay: 30, max_delay: 90, daily_quota: 80,
    work_start: 8, work_end: 21, recall_before_direct: 1, max_attempts: 3, retry_base_min: 10,
    created_at: now, updated_at: now,
  });
  db.run("INSERT INTO campaign_accounts (campaign_id, account_id) VALUES (:c,:a)", db.params({ c: cDone, a: A }));
  const addRes = (await addRows(cDone, 5, "094")).data;
  check("bao cho giao dien biet chien dich da tung hoan tat", addRes.wasDone, true);
  check("trang thai chuyen ve tam dung chu khong tu chay",
    db.get("SELECT status FROM campaigns WHERE id=:c", db.params({ c: cDone })).status, "paused");

  say("");
  say("=== 9. Nut gui kich ban tay cho mot khach ===");
  const cScript = db.insert("campaigns", {
    name: "Chien dich gui tay", status: "running",
    friend_msg: "moi", followup_msg: "NOI DUNG KICH BAN", followup_media: "[]",
    direct_msg: "NOI DUNG NHAN THANG", direct_media: "[]",
    wait_days: 3, accept_delay_min: 0, min_delay: 30, max_delay: 90, daily_quota: 80,
    work_start: 0, work_end: 24, recall_before_direct: 1, max_attempts: 3, retry_base_min: 10,
    reply_trigger: 1, reply_trigger_kind: "followup",
    created_at: now, updated_at: now,
  });
  const tScript = db.insert("targets", {
    campaign_id: cScript, phone: "0909999999", name: "Khach cu", account_id: A,
    uid: "uid-cu", state: "invited", invited_at: now - 86400000,
    attempts: 0, next_attempt_at: 0, created_at: now, updated_at: now,
  });
  db.run(
    `INSERT INTO threads (account_id, thread_id, peer_name, phone, last_message, last_at, unread, campaign_id)
     VALUES (:a, 'uid-cu', 'Khach cu', '0909999999', 'khach nhan truoc', :t, 1, :c)`,
    db.params({ a: A, t: now, c: cScript })
  );

  const r9 = (await api(`window.api.messages.sendScript(${A}, "uid-cu", ${cScript}, "followup")`)).data;
  check("gui dung noi dung kich ban", sentScripts[sentScripts.length - 1].msg, "NOI DUNG KICH BAN");
  check("co danh dau de he thong khong gui lai", r9.marked, true);
  check("muc tieu chuyen sang da gui tin",
    db.get("SELECT state FROM targets WHERE id=:i", db.params({ i: tScript })).state, "messaged");
  check("tin duoc luu vao hop hoi thoai",
    Number(db.get("SELECT COUNT(*) AS c FROM messages WHERE thread_id='uid-cu' AND kind='script'").c), 1);

  const r9b = (await api(`window.api.messages.sendScript(${A}, "uid-cu", ${cScript}, "direct")`)).data;
  check("gui lan hai dung noi dung nhan thang", sentScripts[sentScripts.length - 1].msg, "NOI DUNG NHAN THANG");
  check("lan hai khong danh dau lai vi da la da gui tin", r9b.marked, false);

  say("");
  say("=== 10. Xoa nick thi don sach lien ket ===");
  await api(`window.api.campaigns.setAccounts(${c2}, [${C}])`);
  await api(`window.api.accounts.remove(${C})`);
  check(
    "lien ket cua nick da xoa bi don",
    Number(db.get("SELECT COUNT(*) AS c FROM campaign_accounts WHERE account_id = :a", db.params({ a: C })).c),
    0
  );

  say("");
  say(failed ? `KET LUAN: HONG ${failed} muc.` : "KET LUAN: tat ca deu dat.");
  win.destroy();
  setTimeout(() => {
    try { db.close(); } catch (_) {}
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
    app.exit(failed ? 1 : 0);
  }, 300);
});
