"use strict";

const { ipcMain, dialog, BrowserWindow, shell } = require("electron");
const path = require("path");
const fs = require("fs");

const db = require("./db");
const zalo = require("./zalo/client");
const scheduler = require("./engine/scheduler");
const importer = require("./import");
const updater = require("./updater");
const testRun = require("./engine/test-run");
const { logger } = require("./logger");

const ok = (data) => ({ ok: true, data });
const fail = (err) => ({ ok: false, error: zalo.errorText(err) });

function handle(channel, fn) {
  ipcMain.handle(channel, async (event, payload) => {
    try {
      return ok(await fn(payload, event));
    } catch (err) {
      logger.error("ipc", `${channel}: ${err.stack || err.message}`);
      return fail(err);
    }
  });
}

/** Danh sach moi nick kem trang thai chon va so muc tieu dang giu trong chien dich. */
function campaignAccounts(campaignId) {
  return db
    .all(
      `SELECT a.id, a.display_name, a.avatar, a.status, a.enabled, a.daily_quota, a.sent_today,
              CASE WHEN ca.account_id IS NULL THEN 0 ELSE 1 END AS selected,
              (SELECT COUNT(*) FROM targets t
                WHERE t.campaign_id = :cid AND t.account_id = a.id) AS assigned,
              (SELECT COUNT(*) FROM targets t
                WHERE t.campaign_id = :cid AND t.account_id = a.id
                  AND t.state IN ('invited', 'accepted')) AS inflight
       FROM accounts a
       LEFT JOIN campaign_accounts ca
              ON ca.account_id = a.id AND ca.campaign_id = :cid
       ORDER BY a.created_at ASC`,
      db.params({ cid: campaignId })
    )
    .map((r) => ({
      ...r,
      selected: Number(r.selected) === 1,
      assigned: Number(r.assigned),
      inflight: Number(r.inflight),
    }));
}

function campaignStats(campaignId) {
  const rows = db.all(
    "SELECT state, COUNT(*) AS c FROM targets WHERE campaign_id = :cid GROUP BY state",
    db.params({ cid: campaignId })
  );
  const stats = {
    total: 0,
    pending: 0,
    invited: 0,
    reply_due: 0,
    accepted: 0,
    messaged: 0,
    direct_sent: 0,
    failed: 0,
    no_zalo: 0,
  };
  for (const r of rows) {
    const n = Number(r.c);
    stats.total += n;
    if (stats[r.state] !== undefined) stats[r.state] = n;
  }
  return stats;
}

function register() {
  // ---------- Tong quan ----------
  handle("app:stats", () => {
    const accounts = db.all("SELECT status, COUNT(*) AS c FROM accounts GROUP BY status");
    const accountTotal = db.get("SELECT COUNT(*) AS c FROM accounts");
    const online = accounts.find((a) => a.status === "online");
    const totals = db.get(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN state = 'pending' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN state = 'invited' THEN 1 ELSE 0 END) AS invited,
        SUM(CASE WHEN state IN ('accepted','reply_due') THEN 1 ELSE 0 END) AS accepted,
        SUM(CASE WHEN state = 'messaged' THEN 1 ELSE 0 END) AS messaged,
        SUM(CASE WHEN state = 'direct_sent' THEN 1 ELSE 0 END) AS direct_sent,
        SUM(CASE WHEN state = 'failed' THEN 1 ELSE 0 END) AS failed,
        SUM(CASE WHEN state = 'no_zalo' THEN 1 ELSE 0 END) AS no_zalo
      FROM targets`);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const sentToday = db.get(
      "SELECT COUNT(*) AS c FROM targets WHERE invited_at >= :from",
      db.params({ from: today.getTime() })
    );
    const msgToday = db.get(
      "SELECT COUNT(*) AS c FROM messages WHERE direction = 'out' AND created_at >= :from",
      db.params({ from: today.getTime() })
    );
    const unreadMsg = db.get("SELECT COALESCE(SUM(unread), 0) AS c FROM threads");
    const unreadAlerts = db.get("SELECT COUNT(*) AS c FROM alerts WHERE read_at IS NULL");
    const runningCampaigns = db.get("SELECT COUNT(*) AS c FROM campaigns WHERE status = 'running'");

    return {
      accounts: { total: Number(accountTotal.c), online: online ? Number(online.c) : 0 },
      targets: {
        total: Number(totals.total || 0),
        pending: Number(totals.pending || 0),
        invited: Number(totals.invited || 0),
        accepted: Number(totals.accepted || 0),
        messaged: Number(totals.messaged || 0),
        direct_sent: Number(totals.direct_sent || 0),
        failed: Number(totals.failed || 0),
        no_zalo: Number(totals.no_zalo || 0),
      },
      sentToday: Number(sentToday.c),
      messagesToday: Number(msgToday.c),
      unreadMessages: Number(unreadMsg.c),
      unreadAlerts: Number(unreadAlerts.c),
      runningCampaigns: Number(runningCampaigns.c),
    };
  });

  // ---------- Tai khoan Zalo ----------
  handle("accounts:list", () =>
    db.all("SELECT * FROM accounts ORDER BY created_at ASC").map((a) => ({
      ...a,
      credentials: undefined,
      hasSession: Boolean(a.credentials),
      live: zalo.isOnline(a.id),
    }))
  );

  handle("accounts:loginQR", async (_payload, event) => {
    const send = (data) => {
      if (!event.sender.isDestroyed()) event.sender.send("qr:event", data);
    };
    const id = await zalo.loginWithQR(send);

    // Chien dich chua co nick nao thi khong the chay. Gan nick vua them vao
    // nhung chien dich do, de nguoi dung khong phai mo tung cai bat bang tay.
    // Chien dich da chon nick san thi khong dong vao: do la lua chon co y.
    db.run(
      `INSERT OR IGNORE INTO campaign_accounts (campaign_id, account_id)
       SELECT c.id, :aid FROM campaigns c
       WHERE NOT EXISTS (SELECT 1 FROM campaign_accounts ca WHERE ca.campaign_id = c.id)`,
      db.params({ aid: id })
    );

    return { accountId: id };
  });

  handle("accounts:logout", async ({ id }) => {
    await zalo.logout(id);
    return true;
  });

  handle("accounts:reconnect", async ({ id }) => {
    const acc = db.get("SELECT * FROM accounts WHERE id = :id", db.params({ id }));
    if (!acc) throw new Error("Khong tim thay tai khoan");
    return zalo.restore(acc);
  });

  handle("accounts:remove", async ({ id }) => {
    await zalo.logout(id);
    db.run("UPDATE targets SET account_id = NULL WHERE account_id = :id", db.params({ id }));
    db.run("DELETE FROM campaign_accounts WHERE account_id = :id", db.params({ id }));
    db.run("DELETE FROM accounts WHERE id = :id", db.params({ id }));
    return true;
  });

  handle("accounts:update", ({ id, patch }) => {
    const allowed = {};
    if (patch.daily_quota !== undefined) allowed.daily_quota = Number(patch.daily_quota);
    if (patch.enabled !== undefined) allowed.enabled = patch.enabled ? 1 : 0;
    if (patch.cooldown_until !== undefined) allowed.cooldown_until = Number(patch.cooldown_until);
    db.update("accounts", id, allowed);
    return true;
  });

  // ---------- Chien dich ----------
  handle("campaigns:list", () =>
    db.all("SELECT * FROM campaigns ORDER BY created_at DESC").map((c) => ({
      ...c,
      stats: campaignStats(c.id),
      accountCount: Number(
        db.get(
          `SELECT COUNT(*) AS c FROM campaign_accounts ca
           JOIN accounts a ON a.id = ca.account_id
           WHERE ca.campaign_id = :cid AND a.enabled = 1`,
          db.params({ cid: c.id })
        ).c
      ),
    }))
  );

  handle("campaigns:get", ({ id }) => {
    const c = db.get("SELECT * FROM campaigns WHERE id = :id", db.params({ id }));
    if (!c) throw new Error("Khong tim thay chien dich");
    return { ...c, stats: campaignStats(id), accounts: campaignAccounts(id) };
  });

  handle("campaigns:setAccounts", ({ id, accountIds }) => {
    const ids = [...new Set((accountIds || []).map(Number).filter(Boolean))];
    const before = db
      .all("SELECT account_id FROM campaign_accounts WHERE campaign_id = :cid", db.params({ cid: id }))
      .map((r) => Number(r.account_id));
    const removed = before.filter((a) => !ids.includes(a));

    db.txSync(() => {
      db.run("DELETE FROM campaign_accounts WHERE campaign_id = :cid", db.params({ cid: id }));
      for (const a of ids) {
        db.run(
          "INSERT OR IGNORE INTO campaign_accounts (campaign_id, account_id) VALUES (:c, :a)",
          db.params({ c: id, a })
        );
      }
      // Tra lai nhung so chua gui loi moi cua nick bi bo, de chia lai cho nick khac.
      // Nhung so da mời hoac da ket ban thi giu nguyen: loi moi thuoc ve dung
      // nick da gui, chuyen sang nick khac thi tin nhan se den tu mot nguoi la.
      if (removed.length) {
        db.run(
          `UPDATE targets SET account_id = NULL, updated_at = :ts
           WHERE campaign_id = :cid AND state = 'pending'
             AND account_id IN (${removed.join(",")})`,
          db.params({ cid: id, ts: Date.now() })
        );
      }
    });

    const reassigned = scheduler.assignTargets(id);
    let keptInflight = 0;
    if (removed.length) {
      keptInflight = Number(
        db.get(
          `SELECT COUNT(*) AS c FROM targets
           WHERE campaign_id = :cid AND state IN ('invited', 'accepted')
             AND account_id IN (${removed.join(",")})`,
          db.params({ cid: id })
        ).c
      );
    }
    const usable = Number(
      db.get(
        `SELECT COUNT(*) AS c FROM accounts a
         JOIN campaign_accounts ca ON ca.account_id = a.id
         WHERE ca.campaign_id = :cid AND a.enabled = 1 AND a.status = 'online'`,
        db.params({ cid: id })
      ).c
    );
    return { selected: ids.length, reassigned, keptInflight, usable };
  });

  handle("campaigns:create", ({ name }) => {
    const now = Date.now();
    const id = db.insert("campaigns", {
      name: name || "Chien dich moi",
      status: "draft",
      friend_msg: "Xin chao, minh ket ban de trao doi them nhe!",
      followup_msg: "",
      followup_media: "[]",
      direct_msg: "",
      direct_media: "[]",
      wait_days: 3,
      recall_days: 2,
      accept_delay_min: 5,
      min_delay: 30,
      max_delay: 90,
      daily_quota: 80,
      work_start: 8,
      work_end: 21,
      recall_before_direct: 1,
      max_attempts: 3,
      retry_base_min: 10,
      created_at: now,
      updated_at: now,
    });
    // Chien dich moi mac dinh dung moi nick dang bat, nguoi dung bo bot sau.
    for (const a of db.all("SELECT id FROM accounts WHERE enabled = 1")) {
      db.run(
        "INSERT OR IGNORE INTO campaign_accounts (campaign_id, account_id) VALUES (:c, :a)",
        db.params({ c: id, a: a.id })
      );
    }
    return { id };
  });

  handle("campaigns:update", ({ id, patch }) => {
    const fields = [
      "name",
      "friend_msg",
      "followup_msg",
      "followup_media",
      "direct_msg",
      "direct_media",
      "wait_days",
      "recall_days",
      "accept_delay_min",
      "min_delay",
      "max_delay",
      "daily_quota",
      "work_start",
      "work_end",
      "recall_before_direct",
      "reply_trigger",
      "reply_trigger_kind",
      "max_attempts",
      "retry_base_min",
    ];
    const data = { updated_at: Date.now() };
    for (const f of fields) if (patch[f] !== undefined) data[f] = patch[f];
    db.update("campaigns", id, data);
    return true;
  });

  handle("campaigns:setStatus", ({ id, status }) => {
    if (status === "running") {
      const online = db.get(
        `SELECT COUNT(*) AS c FROM accounts a
         JOIN campaign_accounts ca ON ca.account_id = a.id
         WHERE ca.campaign_id = :cid AND a.enabled = 1 AND a.status = 'online'`,
        db.params({ cid: id })
      );
      if (Number(online.c) === 0) {
        const any = db.get("SELECT COUNT(*) AS c FROM accounts WHERE enabled = 1 AND status = 'online'");
        throw new Error(
          Number(any.c) === 0
            ? "Chua co nick Zalo nao dang dang nhap. Hay them tai khoan truoc."
            : "Chien dich nay chua chon nick nao dang hoat dong. Hay chon nick o muc Nick chay chien dich."
        );
      }
      const c = db.get("SELECT * FROM campaigns WHERE id = :id", db.params({ id }));
      if (!c.friend_msg || !c.friend_msg.trim()) {
        throw new Error("Chua nhap loi nhan kem loi moi ket ban.");
      }
      if (!c.followup_msg || !c.followup_msg.trim()) {
        throw new Error("Chua nhap noi dung tin nhan gui sau khi khach dong y ket ban.");
      }
      scheduler.assignTargets(id);
    }
    db.update("campaigns", id, { status, updated_at: Date.now() });
    return true;
  });

  handle("campaigns:delete", ({ id }) => {
    db.run("DELETE FROM targets WHERE campaign_id = :id", db.params({ id }));
    db.run("DELETE FROM campaign_accounts WHERE campaign_id = :id", db.params({ id }));
    db.run("DELETE FROM campaigns WHERE id = :id", db.params({ id }));
    return true;
  });

  handle("campaigns:targets", ({ id, state, search, limit = 200, offset = 0 }) => {
    // Moi cot deu phai ghi ro bang t, vi accounts cung co phone va display_name.
    const where = ["t.campaign_id = :cid"];
    const filters = { cid: id };
    if (state && state !== "all") {
      where.push("t.state = :state");
      filters.state = state;
    }
    if (search) {
      where.push("(t.phone LIKE :q OR t.name LIKE :q OR t.display_name LIKE :q)");
      filters.q = `%${search}%`;
    }
    const clause = where.join(" AND ");
    const rows = db.all(
      `SELECT t.*, a.display_name AS account_name FROM targets t
       LEFT JOIN accounts a ON a.id = t.account_id
       WHERE ${clause}
       ORDER BY t.id ASC LIMIT :limit OFFSET :offset`,
      db.params({ ...filters, limit, offset })
    );
    const total = db.get(
      `SELECT COUNT(*) AS c FROM targets t WHERE ${clause}`,
      db.params(filters)
    );
    return { rows, total: Number(total.c), stats: campaignStats(id) };
  });

  handle("campaigns:addTargets", async ({ id, rows }, event) => {
    const now = Date.now();
    const CHUNK = 400;
    const total = rows.length;

    const countTargets = () =>
      Number(
        db.get("SELECT COUNT(*) AS c FROM targets WHERE campaign_id = :cid", db.params({ cid: id })).c
      );
    const before = countTargets();

    const report = (done) => {
      if (event && !event.sender.isDestroyed()) {
        event.sender.send("import:progress", { done, total });
      }
    };

    // Moi lo la mot giao dich rieng. Gop ca danh sach vao mot giao dich thi
    // nhanh hon chut it, nhung lai phai giu giao dich mo qua cac lan nhuong
    // vong lap, va tin nhan Zalo den giua chung se ghi lan vao do.
    for (let i = 0; i < total; i += CHUNK) {
      const chunk = rows.slice(i, i + CHUNK);
      db.txSync(() => {
        for (const row of chunk) {
          db.run(
            `INSERT INTO contacts (phone, name, note, source, created_at)
             VALUES (:phone, :name, :note, :source, :ts)
             ON CONFLICT(phone) DO UPDATE SET
               name = COALESCE(NULLIF(:name, ''), contacts.name)`,
            db.params({
              phone: row.phone,
              name: row.name || "",
              note: row.note || "",
              source: row.source || "import",
              ts: now,
            })
          );
          db.run(
            `INSERT OR IGNORE INTO targets
               (campaign_id, phone, name, note, account_id, state, attempts, next_attempt_at, created_at, updated_at)
             VALUES (:cid, :phone, :name, :note, NULL, 'pending', 0, 0, :ts, :ts)`,
            db.params({
              cid: id,
              phone: row.phone,
              name: row.name || "",
              note: row.note || "",
              ts: now,
            })
          );
        }
      });
      report(Math.min(i + CHUNK, total));
      // Nhuong vong lap de tien trinh chinh khong bi dong bang.
      await new Promise((r) => setImmediate(r));
    }

    const added = countTargets() - before;
    scheduler.assignTargets(id);

    // Chien dich da chay xong thi vong lap khong con ngo toi no nua, nen so
    // vua them se nam im ma khong bao gi. Dua ve tam dung de giao dien hien
    // nut Chay chien dich. Khong tu chay lai: gui tin la viec phai co y.
    const campaign = db.get("SELECT status FROM campaigns WHERE id = :id", db.params({ id }));
    let wasDone = false;
    if (added && campaign && campaign.status === "done") {
      db.update("campaigns", id, { status: "paused", updated_at: Date.now() });
      wasDone = true;
    }

    return { added, duplicated: total - added, wasDone };
  });

  handle("campaigns:removeTarget", ({ targetId }) => {
    db.run("DELETE FROM targets WHERE id = :id", db.params({ id: targetId }));
    return true;
  });

  handle("campaigns:retryTarget", ({ targetId }) => {
    const t = db.get("SELECT * FROM targets WHERE id = :id", db.params({ id: targetId }));
    if (!t) throw new Error("Khong tim thay muc tieu");
    const state = t.uid && t.invited_at ? "invited" : "pending";
    db.update("targets", targetId, {
      state,
      attempts: 0,
      next_attempt_at: 0,
      last_error: null,
      updated_at: Date.now(),
    });
    return true;
  });

  // ---------- Hang doi chung ----------
  handle("queue:list", ({ state = "active", limit = 50, offset = 0 } = {}) => {
    const groups = {
      active: ["pending", "invited", "reply_due", "accepted"],
      waiting: ["invited"],
      ready: ["accepted", "reply_due"],
      done: ["messaged", "direct_sent"],
      problem: ["failed", "no_zalo"],
    };
    const states = groups[state] || groups.active;
    const list = states.map((s) => `'${s}'`).join(",");
    const rows = db.all(
      `SELECT t.*, a.display_name AS account_name, a.status AS account_status,
              a.next_action_at AS account_next_at, a.cooldown_until AS account_cooldown,
              c.name AS campaign_name, c.status AS campaign_status,
              c.wait_days AS wait_days, c.accept_delay_min AS accept_delay_min
       FROM targets t
       LEFT JOIN accounts a ON a.id = t.account_id
       LEFT JOIN campaigns c ON c.id = t.campaign_id
       WHERE t.state IN (${list})
       ORDER BY
         CASE t.state WHEN 'reply_due' THEN 0 WHEN 'accepted' THEN 1 WHEN 'invited' THEN 2 ELSE 3 END,
         COALESCE(t.next_attempt_at, 0) ASC,
         t.id ASC
       LIMIT :limit OFFSET :offset`,
      db.params({ limit, offset })
    );
    const counts = db.get(`
      SELECT
        SUM(CASE WHEN state IN ('pending','invited','reply_due','accepted') THEN 1 ELSE 0 END) AS active,
        SUM(CASE WHEN state = 'invited' THEN 1 ELSE 0 END) AS waiting,
        SUM(CASE WHEN state IN ('accepted','reply_due') THEN 1 ELSE 0 END) AS ready,
        SUM(CASE WHEN state IN ('messaged','direct_sent') THEN 1 ELSE 0 END) AS done,
        SUM(CASE WHEN state IN ('failed','no_zalo') THEN 1 ELSE 0 END) AS problem
      FROM targets`);
    return {
      rows,
      counts: {
        active: Number(counts.active || 0),
        waiting: Number(counts.waiting || 0),
        ready: Number(counts.ready || 0),
        done: Number(counts.done || 0),
        problem: Number(counts.problem || 0),
      },
    };
  });

  // ---------- Hoi thoai ----------
  handle("messages:threads", ({ search, onlyUnread, limit = 60, offset = 0 } = {}) => {
    const where = [];
    const filters = {};
    if (search) {
      where.push("(t.peer_name LIKE :q OR t.phone LIKE :q OR t.last_message LIKE :q)");
      filters.q = `%${search}%`;
    }
    if (onlyUnread) where.push("t.unread > 0");
    const clause = where.length ? "WHERE " + where.join(" AND ") : "";

    // Nhan ban be suy ra tu trang thai cua muc tieu, luon khop voi thuc te
    // ma khong phai luu them cot rieng.
    const rows = db.all(
      `SELECT t.*, a.display_name AS account_name, c.name AS campaign_name,
              (SELECT CASE
                        WHEN tg.state IN ('accepted', 'messaged') THEN 1
                        WHEN tg.state IN ('invited', 'reply_due', 'direct_sent') THEN 0
                      END
                 FROM targets tg
                WHERE tg.account_id = t.account_id AND tg.uid = t.thread_id
                LIMIT 1) AS is_friend
       FROM threads t
       LEFT JOIN accounts a ON a.id = t.account_id
       LEFT JOIN campaigns c ON c.id = t.campaign_id
       ${clause}
       ORDER BY t.last_at DESC LIMIT :limit OFFSET :offset`,
      db.params({ ...filters, limit, offset })
    );
    const total = Number(db.get(`SELECT COUNT(*) AS c FROM threads t ${clause}`, db.params(filters)).c);
    return { rows, total };
  });

  handle("messages:list", ({ accountId, threadId }) =>
    db.all(
      `SELECT * FROM messages WHERE account_id = :aid AND thread_id = :tid
       ORDER BY created_at ASC LIMIT 500`,
      db.params({ aid: accountId, tid: threadId })
    )
  );

  handle("messages:markRead", ({ accountId, threadId }) => {
    db.run(
      "UPDATE threads SET unread = 0 WHERE account_id = :aid AND thread_id = :tid",
      db.params({ aid: accountId, tid: threadId })
    );
    return true;
  });

  /**
   * Gui nguyen kich ban cua mot chien dich cho mot khach cu the, bam tay.
   * Dung cho nhung khach da nhan tin tu truoc khi co tinh nang tu dong gui.
   */
  handle("messages:sendScript", async ({ accountId, threadId, campaignId, kind }) => {
    const api = zalo.getApi(accountId);
    if (!api) throw new Error("Nick nay chua dang nhap. Hay ket noi lai truoc khi gui.");

    const c = db.get("SELECT * FROM campaigns WHERE id = :id", db.params({ id: campaignId }));
    if (!c) throw new Error("Khong tim thay chien dich");

    const useDirect = kind === "direct";
    const text = useDirect ? c.direct_msg || c.followup_msg : c.followup_msg;
    let declared = [];
    try {
      declared = JSON.parse((useDirect ? c.direct_media : c.followup_media) || "[]");
    } catch (_) {
      declared = [];
    }
    const media = declared.filter((f) => f && fs.existsSync(f));
    const missing = declared.length - media.length;
    if (!text && !media.length) throw new Error("Kich ban nay dang de trong, chua co gi de gui.");

    const content = { msg: text || "" };
    if (media.length) content.attachments = media;
    const res = await api.sendMessage(content, threadId, zalo.ThreadType.User);
    const msgId = res && res.message ? res.message.msgId : null;
    zalo.recordOutgoing(accountId, threadId, text || "", media, "script", c.id, msgId);

    // Danh dau da gui de he thong khong gui lai lan nua cho chinh khach nay.
    const t = db.get(
      "SELECT id, state FROM targets WHERE account_id = :a AND uid = :u LIMIT 1",
      db.params({ a: accountId, u: String(threadId) })
    );
    let marked = false;
    if (t && ["invited", "reply_due", "accepted"].includes(t.state)) {
      db.update("targets", t.id, {
        state: "messaged",
        messaged_at: Date.now(),
        attempts: 0,
        next_attempt_at: 0,
        last_error: null,
        updated_at: Date.now(),
      });
      marked = true;
    }
    return { media: media.length, missing, marked };
  });

  handle("messages:send", async ({ accountId, threadId, text, media }) => {
    const api = zalo.getApi(accountId);
    if (!api) throw new Error("Nick nay chua dang nhap. Hay ket noi lai truoc khi gui.");
    const content = { msg: text || "" };
    if (media && media.length) content.attachments = media;
    const res = await api.sendMessage(content, threadId, zalo.ThreadType.User);
    const msgId = res && res.message ? res.message.msgId : null;
    zalo.recordOutgoing(accountId, threadId, text || "", media || [], "manual", null, msgId);
    return true;
  });

  // ---------- Canh bao & nhat ky ----------
  handle("alerts:list", ({ limit = 100 } = {}) =>
    db.all(
      `SELECT al.*, a.display_name AS account_name, c.name AS campaign_name
       FROM alerts al
       LEFT JOIN accounts a ON a.id = al.account_id
       LEFT JOIN campaigns c ON c.id = al.campaign_id
       ORDER BY al.created_at DESC LIMIT :limit`,
      db.params({ limit })
    )
  );

  handle("alerts:markAllRead", () => {
    db.run("UPDATE alerts SET read_at = :ts WHERE read_at IS NULL", db.params({ ts: Date.now() }));
    return true;
  });

  handle("alerts:clear", () => {
    db.run("DELETE FROM alerts");
    return true;
  });

  handle("logs:list", ({ limit = 200 } = {}) =>
    db.all("SELECT * FROM logs ORDER BY id DESC LIMIT :limit", db.params({ limit }))
  );

  // ---------- Tien ich ----------
  handle("import:excel", async () => {
    const win = BrowserWindow.getFocusedWindow();
    const res = await dialog.showOpenDialog(win, {
      title: "Chon file danh sach so dien thoai",
      filters: [{ name: "Excel", extensions: ["xlsx", "xlsm"] }],
      properties: ["openFile"],
    });
    if (res.canceled || !res.filePaths.length) return { canceled: true };
    const parsed = await importer.readExcel(res.filePaths[0]);
    return { canceled: false, file: path.basename(res.filePaths[0]), ...parsed };
  });

  handle("import:paste", ({ text }) => importer.parsePasted(text));

  handle("dialog:pickMedia", async () => {
    const win = BrowserWindow.getFocusedWindow();
    const res = await dialog.showOpenDialog(win, {
      title: "Chon anh hoac video gui kem",
      filters: [
        { name: "Anh va video", extensions: ["jpg", "jpeg", "png", "gif", "webp", "mp4", "mov", "avi"] },
      ],
      properties: ["openFile", "multiSelections"],
    });
    if (res.canceled) return { canceled: true, files: [] };
    return { canceled: false, files: res.filePaths };
  });

  // ---------- Chay thu luong ----------
  handle("test:run", (opts) => testRun.run(opts));

  // ---------- Cap nhat phan mem ----------
  handle("update:status", () => updater.getState());
  handle("update:check", () => updater.check(false));
  handle("update:download", () => updater.download());
  handle("update:install", () => updater.install());

  handle("app:info", () => ({
    version: require("electron").app.getVersion(),
    electron: process.versions.electron,
    userData: require("electron").app.getPath("userData"),
  }));

  handle("shell:openPath", ({ target }) => shell.openPath(target));

  handle("settings:get", ({ key }) => {
    const row = db.get("SELECT value FROM settings WHERE key = :key", db.params({ key }));
    return row ? JSON.parse(row.value) : null;
  });

  handle("settings:set", ({ key, value }) => {
    db.run(
      "INSERT INTO settings (key, value) VALUES (:key, :value) ON CONFLICT(key) DO UPDATE SET value = :value",
      db.params({ key, value: JSON.stringify(value) })
    );
    return true;
  });
}

module.exports = { register, campaignStats, campaignAccounts };
