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
  say("=== 9. Khach nhan tin khi chua dong y ket ban ===");
  const recallsBefore9 = sent.recalls.length;
  db.update("campaigns", cid, { status: "running", wait_days: 3, reply_trigger: 1, reply_trigger_kind: "followup", followup_msg: "NOI DUNG GUI KHI KHACH NHAN TRUOC", updated_at: Date.now() });
  addTargets(2, "0977");
  await step(3);
  const inv = db.get("SELECT * FROM targets WHERE campaign_id=:c AND state='invited' AND uid IS NOT NULL LIMIT 1", { ":c": cid });
  check("co mot so dang cho dong y de thu", Boolean(inv), true);

  const hit = scheduler.handleIncomingFromPeer(inv.account_id, inv.uid);
  check("he thong nhan ra khach da nhan tin", hit, true);
  check("so do chuyen sang cho gui ngay",
    db.get("SELECT state FROM targets WHERE id=:i", { ":i": inv.id }).state, "reply_due");

  const nMsg = sent.messages.length;
  await step(2);
  check("da gui noi dung chien dich cho khach", sent.messages.length > nMsg, true);
  check("dung noi dung o muc 2", sent.messages[sent.messages.length - 1].msg, "NOI DUNG GUI KHI KHACH NHAN TRUOC");
  check("so do chuyen sang da gui tin",
    db.get("SELECT state FROM targets WHERE id=:i", { ":i": inv.id }).state, "messaged");
  check("khong thu hoi loi moi, khach van co the dong y sau", sent.recalls.length, recallsBefore9);

  say("");
  say("=== 10. Tat tuy chon thi khong gui ===");
  db.update("campaigns", cid, { reply_trigger: 0, updated_at: Date.now() });
  addTargets(2, "0988");
  await step(3);
  const inv2 = db.get("SELECT * FROM targets WHERE campaign_id=:c AND state='invited' AND uid IS NOT NULL LIMIT 1", { ":c": cid });
  check("tat tuy chon thi bo qua", scheduler.handleIncomingFromPeer(inv2.account_id, inv2.uid), false);
  check("trang thai giu nguyen",
    db.get("SELECT state FROM targets WHERE id=:i", { ":i": inv2.id }).state, "invited");

  say("");
  say("=== 11. Ngoai khung gio van tra loi khach da nhan tin ===");
  const h = new Date().getHours();
  const dead2 = (h + 3) % 24;
  db.update("campaigns", cid, { reply_trigger: 1, work_start: dead2, work_end: (dead2 + 1) % 24, updated_at: Date.now() });
  scheduler.handleIncomingFromPeer(inv2.account_id, inv2.uid);
  const nMsg2 = sent.messages.length;
  const nInv2 = sent.invites.length;
  await step(2);
  check("ngoai khung gio van gui cho khach da nhan tin", sent.messages.length > nMsg2, true);
  check("nhung khong gui loi moi moi", sent.invites.length, nInv2);
  db.update("campaigns", cid, { work_start: 0, work_end: 24, updated_at: Date.now() });

  say("");
  say("=== 12. Doc noi dung tin nhan den ===");
  const r = (data) => zalo.readIncoming(data).text;
  check("tin van ban thuong", r({ msgType: "webchat", content: "Cho minh hoi hoc phi" }), "Cho minh hoi hoc phi");
  check("ten lenh noi bo khong hien ra nhu tin khach",
    r({ msgType: "webchat", content: "sendBubbleMessage" }), "[Tin nhắn dạng webchat]");
  check("the lien ket lay tieu de",
    r({ msgType: "chat.link", content: { title: "Bang gia thang 12", href: "https://x" } }), "Bang gia thang 12");
  check("anh hien nhan de hieu", r({ msgType: "chat.photo", content: { thumb: "u" } }), "[Khách gửi ảnh]");
  check("sticker hien nhan de hieu", r({ msgType: "chat.sticker", content: { id: 1 } }), "[Khách gửi sticker]");
  check("tin thoai hien nhan de hieu", r({ msgType: "chat.voice", content: {} }), "[Khách gửi tin thoại]");
  check("dang la hien ro la dang gi", r({ msgType: "chat.xyz", content: {} }), "[Tin nhắn dạng chat.xyz]");
  check("tin van ban co dau cach van giu nguyen",
    r({ msgType: "webchat", content: "send Bubble Message" }), "send Bubble Message");

  say("");
  say("=== 13. Zalo bao ma 216 user khong hop le ===");
  db.update("campaigns", cid, { status: "running", wait_days: 3, updated_at: Date.now() });
  db.update("accounts", acc, { cooldown_until: 0, next_action_at: 0, status: "online" });
  addTargets(2, "0999");
  const bad = db.get("SELECT * FROM targets WHERE phone = '09991000000'", {});
  scheduler.assignTargets(cid);
  db.run("UPDATE targets SET state = 'done' WHERE state = 'pending' AND id <> :id", { ":id": bad.id });
  const realInvite = fakeApi.sendFriendRequest;
  fakeApi.sendFriendRequest = async () => {
    const e = new Error("User kh\u00f4ng h\u1ee3p l\u1ec7");
    e.code = 216;
    throw e;
  };
  const before216 = Date.now();
  await step(1);
  fakeApi.sendFriendRequest = realInvite;
  const accAfter = db.get("SELECT * FROM accounts WHERE id = :id", { ":id": acc });
  const badAfter = db.get("SELECT * FROM targets WHERE id = :id", { ":id": bad.id });
  check("phan loai dung la khong tim thay", zalo.classifyError({ code: 216, message: "User khong hop le" }), "not_found");
  check("nick khong bi tam nghi 45 phut", Number(accAfter.cooldown_until) || 0, 0);
  check("nick chi cho khoang 1 phut", Number(accAfter.next_action_at) - before216 <= 65000, true);
  check("so do duoc danh dau khong co Zalo", badAfter.state, "no_zalo");
  check("khong ton luot thu lai", Number(badAfter.attempts), 0);
  db.run("UPDATE targets SET state = 'pending' WHERE state = 'done'", {});
  const nInv216 = sent.invites.length;
  await step(1);
  check("chien dich chay tiep ngay sau do", sent.invites.length > nInv216, true);

  say("");
  say(failed ? `KET LUAN: HONG ${failed} muc.` : "KET LUAN: moi thay doi deu duoc nhan ngay, khong can khoi dong lai.");
  try { db.close(); } catch (_) {}
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
  app.exit(failed ? 1 : 0);
});
