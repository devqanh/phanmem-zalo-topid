/* Kiem tra: doi noi dung hoac them so khi chien dich DANG CHAY thi he thong
   co nhan thay ngay khong. Dung mot Zalo gia de chay that vong lap lap lich. */
const path = require("path");
const fs = require("fs");
const os = require("os");
const { app } = require("electron");

const OUT = process.env.AUDIT_OUT || null;
const LOG = OUT ? path.join(OUT, "live-changes.log") : null;
if (LOG) fs.writeFileSync(LOG, "");
const say = (...a) => {
  const line = a.join(" ");
  console.log(line);
  if (LOG) fs.appendFileSync(LOG, line + String.fromCharCode(10));
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "zk-live-"));
app.setPath("userData", tmp);

const db = require("../src/main/db");
const { setBroadcast } = require("../src/main/logger");
const zalo = require("../src/main/zalo/client");
const scheduler = require("../src/main/engine/scheduler");

let failed = 0;
const check = (label, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed += 1;
  say(`  ${ok ? "DAT   " : "HONG  "} ${label.padEnd(56)} ${ok ? "" : "duoc " + JSON.stringify(got) + ", can " + JSON.stringify(want)}`);
};

/** Zalo gia: ghi lai moi thu duoc gui di de kiem tra. */
const sent = { invites: [], messages: [], recalls: [] };
const fakeApi = {
  findUser: async (phone) => ({ uid: "uid-" + phone, display_name: "KH " + phone, avatar: null }),
  getFriendRequestStatus: async () => ({ is_friend: 0, is_requested: 0, is_requesting: 0 }),
  sendFriendRequest: async (msg, uid) => { sent.invites.push({ msg, uid }); return ""; },
  sendMessage: async (content, threadId) => {
    sent.messages.push({ msg: content.msg, media: content.attachments || [], threadId });
    return { message: { msgId: sent.messages.length }, attachment: [] };
  },
  undoFriendRequest: async (uid) => { sent.recalls.push(uid); return ""; },
};

process.on("unhandledRejection", (e) => { say("LOI: " + ((e && e.stack) || e)); app.exit(2); });

app.whenReady().then(async () => {
  db.init(app.getPath("userData"));
  setBroadcast(() => {});
  zalo.setBroadcast(() => {});
  scheduler.setBroadcast(() => {});
  zalo.getApi = () => fakeApi; // thay Zalo that bang Zalo gia

  const now = Date.now();
  const acc = db.insert("accounts", {
    uid: "acc1", display_name: "Nick A", status: "online", enabled: 1,
    daily_quota: 500, sent_today: 0, cooldown_until: 0, next_action_at: 0, created_at: now,
  });
  const cid = db.insert("campaigns", {
    name: "Chien dich dang chay", status: "running",
    friend_msg: "LOI MOI CU", followup_msg: "TIN SAU KET BAN CU", followup_media: "[]",
    direct_msg: "TIN NHAN THANG CU", direct_media: "[]",
    wait_days: 3, accept_delay_min: 0, min_delay: 1, max_delay: 1, daily_quota: 500,
    work_start: 0, work_end: 24, recall_before_direct: 1, max_attempts: 3, retry_base_min: 10,
    created_at: now, updated_at: now,
  });
  db.run("INSERT INTO campaign_accounts (campaign_id, account_id) VALUES (:c,:a)", { ":c": cid, ":a": acc });

  const addTargets = (n, prefix) => {
    db.txSync(() => {
      for (let i = 0; i < n; i++) {
        db.run(
          `INSERT OR IGNORE INTO targets (campaign_id, phone, name, state, attempts, next_attempt_at, created_at, updated_at)
           VALUES (:c, :p, :n, 'pending', 0, 0, :t, :t)`,
          { ":c": cid, ":p": prefix + String(1000000 + i), ":n": "KH " + i, ":t": Date.now() }
        );
      }
    });
  };
  /** Chay mot nhip, bo gian cach de khong phai cho that. */
  const step = async (times = 1) => {
    for (let i = 0; i < times; i++) {
      db.run("UPDATE accounts SET next_action_at = 0", {});
      await scheduler.tick();
    }
  };

  say("=== 1. Chien dich dang chay dung noi dung hien tai ===");
  addTargets(2, "090");
  await step(2);
  check("loi moi dau tien dung noi dung cu", sent.invites.map((i) => i.msg), ["LOI MOI CU", "LOI MOI CU"]);

  say("");
  say("=== 2. Doi loi nhan khi chien dich VAN DANG CHAY ===");
  db.update("campaigns", cid, { friend_msg: "LOI MOI MOI", updated_at: Date.now() });
  addTargets(1, "0912");
  await step(2);
  check("loi moi tiep theo dung noi dung moi", sent.invites[sent.invites.length - 1].msg, "LOI MOI MOI");
  check("tong so loi moi da gui", sent.invites.length, 3);

  say("");
  say("=== 3. Them so moi khi dang chay thi duoc chia va gui ngay ===");
  const before = sent.invites.length;
  addTargets(3, "0933");
  await step(4);
  check("ba so moi deu duoc gui loi moi", sent.invites.length - before, 3);
  check("khong con so nao chua chia", Number(db.get("SELECT COUNT(*) AS c FROM targets WHERE campaign_id=:c AND account_id IS NULL", { ":c": cid }).c), 0);

  say("");
  say("=== 4. Doi tin nhan sau ket ban khi dang chay ===");
  db.update("campaigns", cid, { followup_msg: "TIN SAU KET BAN MOI", updated_at: Date.now() });
  const t1 = db.get("SELECT * FROM targets WHERE campaign_id=:c AND state='invited' LIMIT 1", { ":c": cid });
  db.update("targets", t1.id, { state: "accepted", accepted_at: Date.now() - 1000 });
  await step(2);
  check("tin gui sau ket ban dung noi dung moi", sent.messages[sent.messages.length - 1].msg, "TIN SAU KET BAN MOI");

  say("");
  say("=== 5. Doi so ngay cho thi so da moi tu chuyen sang nhan thang ===");
  db.update("campaigns", cid, { wait_days: 0, direct_msg: "TIN NHAN THANG MOI", updated_at: Date.now() });
  const invitedBefore = Number(db.get("SELECT COUNT(*) AS c FROM targets WHERE campaign_id=:c AND state='invited'", { ":c": cid }).c);
  await step(2);
  check("co so da chuyen sang nhan thang", Number(db.get("SELECT COUNT(*) AS c FROM targets WHERE campaign_id=:c AND state='direct_sent'", { ":c": cid }).c) > 0, true);
  check("tin nhan thang dung noi dung moi", sent.messages[sent.messages.length - 1].msg, "TIN NHAN THANG MOI");
  check("co thu hoi loi moi truoc khi nhan thang", sent.recalls.length > 0, true);
  say(`  (truoc buoc nay co ${invitedBefore} so dang cho dong y)`);

  say("");
  say("=== 6. Doi khung gio chay thi dung ngay trong nhip sau ===");
  // Tra lai so ngay cho, neu khong buoc 5 da lam moi so dang treo den han
  // nhan thang, va bo lap lich uu tien nhan thang hon la gui loi moi moi.
  db.update("campaigns", cid, { wait_days: 3, updated_at: Date.now() });
  const hour = new Date().getHours();
  const dead = (hour + 2) % 24;
  db.update("campaigns", cid, { work_start: dead, work_end: (dead + 1) % 24, updated_at: Date.now() });
  addTargets(2, "0944");
  const n6 = sent.invites.length;
  await step(3);
  check("ngoai khung gio thi khong gui gi", sent.invites.length, n6);
  db.update("campaigns", cid, { work_start: 0, work_end: 24, updated_at: Date.now() });
  await step(3);
  check("tra lai khung gio thi gui tiep", sent.invites.length > n6, true);

  say("");
  say("=== 7. Tam dung thi ngung ngay, chay lai thi tiep tuc ===");
  db.update("campaigns", cid, { status: "paused" });
  addTargets(2, "0955");
  const n7 = sent.invites.length;
  await step(3);
  check("dang tam dung thi khong gui", sent.invites.length, n7);
  db.update("campaigns", cid, { status: "running" });
  await step(3);
  check("chay lai thi gui tiep", sent.invites.length > n7, true);

  say("");
  say("=== 8. Chien dich da chay xong roi them so moi ===");
  // Cho chay het de he thong tu dat trang thai hoan tat.
  db.update("campaigns", cid, { wait_days: 0, updated_at: Date.now() });
  await step(40);
  const st8 = db.get("SELECT status FROM campaigns WHERE id=:c", { ":c": cid }).status;
  check("chay het thi tu chuyen sang hoan tat", st8, "done");

  addTargets(3, "0966");
  const n8 = sent.invites.length;
  await step(3);
  check("so them vao sau do KHONG duoc gui", sent.invites.length, n8);
  check("so moi nam cho o trang thai chua gui",
    Number(db.get("SELECT COUNT(*) AS c FROM targets WHERE campaign_id=:c AND state='pending'", { ":c": cid }).c), 3);
  say("  (them so qua giao dien se tu dua chien dich ve tam dung va nhac bam Chay)");

  db.update("campaigns", cid, { status: "running" });
  await step(4);
  check("bam chay lai thi so moi duoc gui", sent.invites.length > n8, true);

  say("");
  say(failed ? `KET LUAN: HONG ${failed} muc.` : "KET LUAN: moi thay doi deu duoc nhan ngay, khong can khoi dong lai.");
  try { db.close(); } catch (_) {}
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  app.exit(failed ? 1 : 0);
});
