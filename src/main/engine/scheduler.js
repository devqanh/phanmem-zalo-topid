"use strict";

const fs = require("fs");
const db = require("../db");
const { logger, alert } = require("../logger");
const zalo = require("../zalo/client");

const TICK_MS = 10000;
const ACCEPT_CHECK_MS = 120000;
const ACCEPT_CHECK_BATCH = 15;
const RATE_LIMIT_COOLDOWN_MS = 45 * 60 * 1000;
// So khong co Zalo thi chi la van de cua so do, nick nghi ngan roi chay tiep.
const NOT_FOUND_PAUSE_MS = 60 * 1000;
// Danh sach loi moi day thi ngung gui loi moi; thu hoi duoc cho nao la mo lai ngay.
const INVITE_BLOCK_MS = 30 * 60 * 1000;

let tickTimer = null;
let acceptTimer = null;
let running = false;
let busy = false;
let broadcast = () => {};

function setBroadcast(fn) {
  broadcast = fn;
}

const rand = (min, max) => Math.floor(min + Math.random() * (max - min + 1));
const todayKey = () => new Date().toISOString().slice(0, 10);

function parseMedia(json) {
  try {
    const list = JSON.parse(json || "[]");
    return Array.isArray(list) ? list.filter((p) => p && fs.existsSync(p)) : [];
  } catch (_) {
    return [];
  }
}

function inWorkHours(campaign) {
  const hour = new Date().getHours();
  const start = campaign.work_start ?? 0;
  const end = campaign.work_end ?? 24;
  if (start === end) return true;
  if (start < end) return hour >= start && hour < end;
  return hour >= start || hour < end;
}

function resetQuotaIfNeeded(account) {
  const key = todayKey();
  if (account.quota_date !== key) {
    db.update("accounts", account.id, { quota_date: key, sent_today: 0 });
    account.quota_date = key;
    account.sent_today = 0;
  }
}

/** Phan bo deu cac so dien thoai chua gan cho cac nick dang hoat dong. */
function assignTargets(campaignId) {
  // Chi chia cho nhung nick da duoc chon cho chinh chien dich nay.
  const accounts = db.all(
    `SELECT a.id FROM accounts a
     JOIN campaign_accounts ca ON ca.account_id = a.id
     WHERE ca.campaign_id = :cid AND a.enabled = 1 AND a.status = 'online'
     ORDER BY a.id`,
    db.params({ cid: campaignId })
  );
  if (!accounts.length) return 0;

  const pending = db.all(
    "SELECT id FROM targets WHERE campaign_id = :cid AND account_id IS NULL ORDER BY id",
    db.params({ cid: campaignId })
  );
  if (!pending.length) return 0;

  // Bat dau tu nick dang giu it muc tieu nhat de tai duoc can bang.
  const loads = new Map(accounts.map((a) => [a.id, 0]));
  for (const row of db.all(
    `SELECT account_id, COUNT(*) AS c FROM targets
     WHERE campaign_id = :cid AND account_id IS NOT NULL GROUP BY account_id`,
    db.params({ cid: campaignId })
  )) {
    if (loads.has(row.account_id)) loads.set(row.account_id, Number(row.c));
  }

  // Gom tat ca lenh ghi vao mot giao dich: 2000 so mat chua toi mot giay
  // thay vi hang phut neu ghi dia tung dong mot.
  const now = Date.now();
  db.txSync(() => {
    for (const target of pending) {
      let bestId = accounts[0].id;
      let bestLoad = Infinity;
      for (const acc of accounts) {
        const load = loads.get(acc.id);
        if (load < bestLoad) {
          bestLoad = load;
          bestId = acc.id;
        }
      }
      db.run("UPDATE targets SET account_id = :aid, updated_at = :ts WHERE id = :id", {
        ":aid": bestId,
        ":ts": now,
        ":id": target.id,
      });
      loads.set(bestId, bestLoad + 1);
    }
  });
  logger.info("engine", `Da phan bo ${pending.length} so dien thoai cho ${accounts.length} nick`);
  return pending.length;
}

function backoffMs(campaign, attempts) {
  const base = (campaign.retry_base_min || 10) * 60 * 1000;
  const grow = base * Math.pow(2, Math.max(0, attempts - 1));
  const capped = Math.min(grow, 6 * 60 * 60 * 1000);
  return capped + rand(0, 120000);
}

function failTarget(target, campaign, err, kindOverride) {
  const kind = kindOverride || zalo.classifyError(err);
  const text = zalo.errorText(err);

  // Zalo bao so nay khong hop le: thu lai bao nhieu lan cung the, danh dau luon.
  if (kind === "not_found") {
    db.update("targets", target.id, {
      state: "no_zalo",
      last_error: text,
      next_attempt_at: 0,
      updated_at: Date.now(),
    });
    alert(
      "warn",
      `${target.phone} khong co Zalo`,
      `Zalo tra ve: ${text}. Bo qua so nay va chay tiep.`,
      { campaignId: campaign.id, targetId: target.id, accountId: target.account_id }
    );
    return kind;
  }

  const attempts = target.attempts + 1;
  const giveUp = attempts >= (campaign.max_attempts || 3);

  if (giveUp) {
    db.update("targets", target.id, {
      state: "failed",
      attempts,
      last_error: text,
      updated_at: Date.now(),
    });
    alert(
      "error",
      `Khong gui duoc toi ${target.phone}`,
      `Da thu ${attempts} lan va dung lai. Ly do: ${text}`,
      { campaignId: campaign.id, targetId: target.id, accountId: target.account_id }
    );
  } else {
    const wait = backoffMs(campaign, attempts);
    db.update("targets", target.id, {
      attempts,
      next_attempt_at: Date.now() + wait,
      last_error: text,
      updated_at: Date.now(),
    });
    logger.warn(
      "engine",
      `${target.phone}: ${text}. Thu lai sau ${Math.round(wait / 60000)} phut (lan ${attempts}).`
    );
  }
  return kind;
}

function coolDownAccount(accountId, reason) {
  const until = Date.now() + RATE_LIMIT_COOLDOWN_MS;
  db.update("accounts", accountId, { cooldown_until: until, status_detail: reason });
  const acc = db.get("SELECT display_name FROM accounts WHERE id = :id", db.params({ id: accountId }));
  alert(
    "warn",
    `Nick "${acc ? acc.display_name : accountId}" tam nghi ${Math.round(RATE_LIMIT_COOLDOWN_MS / 60000)} phut`,
    `Zalo bao gioi han thao tac: ${reason}. He thong se tu dong chay lai sau khi het thoi gian cho.`,
    { accountId }
  );
}

/**
 * Nick het cho gui loi moi. Giu nguyen so dien thoai trong hang doi, chi ngung
 * gui loi moi; cac viec khac (thu hoi, nhan tin, tra loi khach) van chay binh thuong.
 */
function blockInvites(account, target, err) {
  const now = Date.now();
  const text = zalo.errorText(err);
  const wasBlocked = Number(account.invite_block_until || 0) > now;

  db.update("targets", target.id, { next_attempt_at: 0, last_error: text, updated_at: now });
  db.run(
    "UPDATE accounts SET invite_block_until = :u, next_action_at = :n WHERE id = :id",
    { ":u": now + INVITE_BLOCK_MS, ":n": now + 30 * 1000, ":id": account.id }
  );

  if (!wasBlocked) {
    alert(
      "warn",
      `Nick "${account.display_name}" het cho gui loi moi`,
      `${text}. He thong se thu hoi nhung loi moi treo qua lau de lay lai cho, ` +
        `roi tu gui tiep. Khong so nao bi bo.`,
      { accountId: account.id }
    );
  }
}

async function buildMessageContent(text, mediaPaths) {
  const content = { msg: text || "" };
  if (mediaPaths.length) content.attachments = mediaPaths;
  return content;
}

/** Gui loi moi ket ban cho mot muc tieu. */
async function doInvite(api, target, campaign) {
  let uid = target.uid;
  let displayName = target.display_name;
  let avatar = target.avatar;

  if (!uid) {
    const found = await api.findUser(target.phone);
    if (!found || !found.uid) {
      db.update("targets", target.id, {
        state: "no_zalo",
        last_error: "So dien thoai nay khong co tai khoan Zalo",
        updated_at: Date.now(),
      });
      alert("warn", `${target.phone} khong co Zalo`, "Khong tim thay tai khoan Zalo cho so nay.", {
        campaignId: campaign.id,
        targetId: target.id,
      });
      return "skipped";
    }
    uid = String(found.uid);
    displayName = found.display_name || found.zalo_name || "";
    avatar = found.avatar || null;
    db.update("targets", target.id, { uid, display_name: displayName, avatar });
  }

  const status = await api.getFriendRequestStatus(uid);
  if (status && Number(status.is_friend) === 1) {
    db.update("targets", target.id, {
      state: "accepted",
      accepted_at: Date.now(),
      last_error: null,
      updated_at: Date.now(),
    });
    logger.info("engine", `${target.phone} da la ban tu truoc, chuyen sang gui tin nhan.`);
    return "already_friend";
  }

  if (status && Number(status.is_requested) === 1) {
    db.update("targets", target.id, {
      state: "invited",
      invited_at: target.invited_at || Date.now(),
      last_error: null,
      updated_at: Date.now(),
    });
    return "pending_invite";
  }

  await api.sendFriendRequest(campaign.friend_msg || "", uid);
  db.update("targets", target.id, {
    state: "invited",
    invited_at: Date.now(),
    attempts: 0,
    next_attempt_at: 0,
    last_error: null,
    updated_at: Date.now(),
  });
  return "invited";
}

/** Gui tin nhan + anh/video sau khi khach chap nhan ket ban. */
async function doFollowUp(api, target, campaign) {
  const media = parseMedia(campaign.followup_media);
  const content = await buildMessageContent(campaign.followup_msg, media);
  const res = await api.sendMessage(content, target.uid, zalo.ThreadType.User);
  const msgId = res && res.message ? res.message.msgId : null;

  db.update("targets", target.id, {
    state: "messaged",
    messaged_at: Date.now(),
    attempts: 0,
    next_attempt_at: 0,
    last_error: null,
    updated_at: Date.now(),
  });
  zalo.recordOutgoing(
    target.account_id,
    target.uid,
    campaign.followup_msg,
    media,
    "followup",
    campaign.id,
    msgId
  );
  return "messaged";
}

/**
 * Loi moi treo qua lau ma khach khong bam dong y: thu hoi de nhuong cho cho so
 * khac. Zalo gioi han so loi moi dang cho cua moi nick, khong thu hoi thi het cho.
 * Muc tieu van o trang thai 'invited' nen den han wait_days he thong van nhan thang.
 */
async function doRecall(api, target, campaign) {
  try {
    await api.undoFriendRequest(target.uid);
  } catch (err) {
    const kind = zalo.classifyError(err);
    // Loi cua ca nick hoac cua duong truyen thi de vong lap chinh xu ly, con loi
    // rieng cua so nay (vi du loi moi khong con ton tai) thi coi nhu da thu hoi.
    if (["rate_limit", "list_full", "auth", "network"].includes(kind)) throw err;
    logger.warn("engine", `Khong thu hoi duoc loi moi toi ${target.phone}: ${zalo.errorText(err)}`);
  }

  db.update("targets", target.id, { recalled_at: Date.now(), updated_at: Date.now() });
  // Vua co cho trong nen cho nick gui loi moi lai ngay, khong doi het gio chan.
  db.run("UPDATE accounts SET invite_block_until = 0 WHERE id = :id", { ":id": target.account_id });
  logger.info("engine", `Da thu hoi loi moi toi ${target.phone} de nhuong cho cho so khac.`);
  return "recalled";
}

/** Qua han cho ma khach khong chap nhan: thu hoi loi moi roi nhan thang. */
async function doDirect(api, target, campaign) {
  if (campaign.recall_before_direct && !target.recalled_at) {
    try {
      await api.undoFriendRequest(target.uid);
    } catch (err) {
      logger.warn("engine", `Khong thu hoi duoc loi moi toi ${target.phone}: ${zalo.errorText(err)}`);
    }
  }

  const media = parseMedia(campaign.direct_media);
  const text = campaign.direct_msg || campaign.followup_msg;
  const content = await buildMessageContent(text, media);
  const res = await api.sendMessage(content, target.uid, zalo.ThreadType.User);
  const msgId = res && res.message ? res.message.msgId : null;

  db.update("targets", target.id, {
    state: "direct_sent",
    direct_sent_at: Date.now(),
    attempts: 0,
    next_attempt_at: 0,
    last_error: null,
    updated_at: Date.now(),
  });
  zalo.recordOutgoing(target.account_id, target.uid, text, media, "direct", campaign.id, msgId);
  return "direct_sent";
}

/** Gui noi dung chien dich cho khach da nhan tin truoc khi dong y ket ban. */
async function doReply(api, target, campaign) {
  const useDirect = campaign.reply_trigger_kind === "direct";
  const text = useDirect ? campaign.direct_msg || campaign.followup_msg : campaign.followup_msg;
  const media = parseMedia(useDirect ? campaign.direct_media : campaign.followup_media);
  if (!text && !media.length) throw new Error("Noi dung tin nhan cua chien dich dang de trong");

  const content = await buildMessageContent(text, media);
  const res = await api.sendMessage(content, target.uid, zalo.ThreadType.User);
  const msgId = res && res.message ? res.message.msgId : null;

  // Khong thu hoi loi moi: khach van co the bam dong y sau khi doc tin.
  db.update("targets", target.id, {
    state: "messaged",
    messaged_at: Date.now(),
    attempts: 0,
    next_attempt_at: 0,
    last_error: null,
    updated_at: Date.now(),
  });
  zalo.recordOutgoing(target.account_id, target.uid, text, media, "reply", campaign.id, msgId);
  return "replied";
}

/** Chon viec ke tiep cho mot nick trong mot chien dich. */
function nextTask(campaign, accountId, opts) {
  const now = Date.now();

  // Khach da chu dong nhan tin thi tra loi truoc tien, ke ca ngoai khung gio:
  // day la dap lai hanh dong cua khach chu khong phai chu dong nhan nguoi la.
  const reply = db.get(
    `SELECT * FROM targets
     WHERE campaign_id = :cid AND account_id = :aid AND state = 'reply_due'
       AND uid IS NOT NULL AND next_attempt_at <= :now
     ORDER BY updated_at ASC LIMIT 1`,
    db.params({ cid: campaign.id, aid: accountId, now })
  );
  if (reply) return { kind: "reply", target: reply };
  if (opts && opts.onlyReply) return null;
  const waitMs = Math.round((campaign.wait_days || 0) * 24 * 60 * 60 * 1000);
  const acceptDelayMs = (campaign.accept_delay_min || 0) * 60 * 1000;
  const recallMs = Math.round((campaign.recall_days || 0) * 24 * 60 * 60 * 1000);

  // Thu hoi truoc tien vi moi loi moi thu hoi duoc la mot cho trong de gui so moi.
  if (recallMs > 0) {
    const stale = db.get(
      `SELECT * FROM targets
       WHERE campaign_id = :cid AND account_id = :aid AND state = 'invited'
         AND uid IS NOT NULL AND recalled_at IS NULL
         AND invited_at IS NOT NULL AND invited_at + :recall <= :now
         AND next_attempt_at <= :now
       ORDER BY invited_at ASC LIMIT 1`,
      db.params({ cid: campaign.id, aid: accountId, recall: recallMs, now })
    );
    if (stale) return { kind: "recall", target: stale };
  }

  const direct = db.get(
    `SELECT * FROM targets
     WHERE campaign_id = :cid AND account_id = :aid AND state = 'invited'
       AND uid IS NOT NULL AND invited_at IS NOT NULL AND invited_at + :wait <= :now
       AND next_attempt_at <= :now
     ORDER BY invited_at ASC LIMIT 1`,
    db.params({ cid: campaign.id, aid: accountId, wait: waitMs, now })
  );
  if (direct) return { kind: "direct", target: direct };

  const followUp = db.get(
    `SELECT * FROM targets
     WHERE campaign_id = :cid AND account_id = :aid AND state = 'accepted'
       AND uid IS NOT NULL AND COALESCE(accepted_at, 0) + :delay <= :now
       AND next_attempt_at <= :now
     ORDER BY accepted_at ASC LIMIT 1`,
    db.params({ cid: campaign.id, aid: accountId, delay: acceptDelayMs, now })
  );
  if (followUp) return { kind: "followup", target: followUp };

  const invite = db.get(
    `SELECT t.* FROM targets t JOIN accounts a ON a.id = t.account_id
     WHERE t.campaign_id = :cid AND t.account_id = :aid AND t.state = 'pending'
       AND t.next_attempt_at <= :now
       AND COALESCE(a.invite_block_until, 0) <= :now
     ORDER BY t.id ASC LIMIT 1`,
    db.params({ cid: campaign.id, aid: accountId, now })
  );
  if (invite) return { kind: "invite", target: invite };

  return null;
}

async function runAccountStep(campaign, account, opts) {
  const api = zalo.getApi(account.id);
  if (!api) return false;

  const task = nextTask(campaign, account.id, opts);
  if (!task) return false;

  // Han muc ngay chi ap dung cho loi moi ket ban. sent_today dem theo nick
  // tren toan bo cac chien dich, nen lay muc chat hon giua hai cai de khong
  // bao gio vuot ca gioi han cua nick lan gioi han cua chien dich.
  const quota = Math.min(
    Number(account.daily_quota) || Infinity,
    Number(campaign.daily_quota) || Infinity
  );
  if (task.kind === "invite" && account.sent_today >= quota) {
    return false;
  }

  const { target } = task;
  try {
    let result;
    if (task.kind === "invite") result = await doInvite(api, target, campaign);
    else if (task.kind === "recall") result = await doRecall(api, target, campaign);
    else if (task.kind === "reply") result = await doReply(api, target, campaign);
    else if (task.kind === "followup") result = await doFollowUp(api, target, campaign);
    else result = await doDirect(api, target, campaign);

    if (task.kind === "invite" && result === "invited") {
      db.update("accounts", account.id, {
        sent_today: account.sent_today + 1,
        last_active_at: Date.now(),
      });
    }

    const delay = rand(campaign.min_delay || 30, campaign.max_delay || 90) * 1000;
    db.update("accounts", account.id, { next_action_at: Date.now() + delay, error_count: 0 });
    broadcast("campaign:progress", { campaignId: campaign.id, targetId: target.id, result });
    return true;
  } catch (err) {
    // Danh sach loi moi cua nick da day. So dien thoai nay khong co loi gi, de
    // nguyen trong hang doi va ngung gui loi moi cho toi khi thu hoi duoc cho.
    if (task.kind === "invite" && zalo.classifyError(err) === "list_full") {
      blockInvites(account, target, err);
      broadcast("campaign:progress", { campaignId: campaign.id, targetId: target.id, result: "list_full" });
      return true;
    }

    const kind = failTarget(target, campaign, err);
    if (kind === "rate_limit") {
      coolDownAccount(account.id, zalo.errorText(err));
    } else if (kind === "auth") {
      zalo.setStatus(account.id, "error", "Phien dang nhap het han");
      alert(
        "error",
        `Nick "${account.display_name}" mat phien dang nhap`,
        "Hay vao muc Tai khoan va quet lai ma QR de tiep tuc chay.",
        { accountId: account.id }
      );
    } else if (kind === "not_found") {
      db.update("accounts", account.id, { next_action_at: Date.now() + NOT_FOUND_PAUSE_MS });
    } else if (kind === "network") {
      db.update("accounts", account.id, { next_action_at: Date.now() + 5 * 60 * 1000 });
    } else {
      const delay = rand(campaign.min_delay || 30, campaign.max_delay || 90) * 1000;
      db.update("accounts", account.id, { next_action_at: Date.now() + delay });
    }
    broadcast("campaign:progress", { campaignId: campaign.id, targetId: target.id, result: "error" });
    return true;
  }
}

async function tick() {
  if (busy) return;
  busy = true;
  try {
    const campaigns = db.all("SELECT * FROM campaigns WHERE status = 'running'");
    if (!campaigns.length) return;

    const now = Date.now();
    for (const campaign of campaigns) {
      const inHours = inWorkHours(campaign);
      if (inHours) assignTargets(campaign.id);

      // Duyet dung nhung nick dang giu viec cua chien dich nay. Cach nay bao
      // gom ca nick da bi bo khoi danh sach nhung van con loi moi dang treo,
      // vi loi moi thuoc ve dung nick da gui, khong the chuyen cho nick khac.
      const accounts = db.all(
        `SELECT DISTINCT a.* FROM accounts a
         JOIN targets t ON t.account_id = a.id
         WHERE t.campaign_id = :cid
           AND t.state IN ('pending', 'invited', 'accepted', 'reply_due')
           AND a.enabled = 1 AND a.status = 'online'
         ORDER BY a.id`,
        db.params({ cid: campaign.id })
      );
      for (const account of accounts) {
        resetQuotaIfNeeded(account);
        if ((account.cooldown_until || 0) > now) continue;
        if ((account.next_action_at || 0) > now) continue;
        await runAccountStep(campaign, account, { onlyReply: !inHours });
      }

      const remaining = db.get(
        `SELECT COUNT(*) AS c FROM targets
         WHERE campaign_id = :cid AND state IN ('pending', 'invited', 'accepted', 'reply_due')`,
        db.params({ cid: campaign.id })
      );
      if (Number(remaining ? remaining.c : 0) === 0) {
        db.update("campaigns", campaign.id, { status: "done", updated_at: Date.now() });
        alert("info", `Chien dich "${campaign.name}" da chay xong`, "Tat ca so dien thoai da duoc xu ly.", {
          campaignId: campaign.id,
        });
        broadcast("campaigns:changed", { id: campaign.id });
      }
    }
  } catch (err) {
    logger.error("engine", `Loi vong lap: ${err.stack || err.message}`);
  } finally {
    busy = false;
  }
}

/** Kiem tra dinh ky xem khach da chap nhan loi moi chua. */
async function checkAcceptance() {
  try {
    const campaigns = db.all("SELECT id FROM campaigns WHERE status = 'running'");
    if (!campaigns.length) return;
    const ids = campaigns.map((c) => c.id);

    const invited = db.all(
      `SELECT * FROM targets
       WHERE state = 'invited' AND uid IS NOT NULL AND recalled_at IS NULL
         AND campaign_id IN (${ids.join(",")})
       ORDER BY COALESCE(updated_at, 0) ASC LIMIT ${ACCEPT_CHECK_BATCH}`
    );

    for (const target of invited) {
      const api = zalo.getApi(target.account_id);
      if (!api) continue;
      try {
        const status = await api.getFriendRequestStatus(target.uid);
        if (status && Number(status.is_friend) === 1) {
          markAccepted(target.account_id, target.uid);
        } else {
          db.update("targets", target.id, { updated_at: Date.now() });
        }
      } catch (err) {
        if (zalo.classifyError(err) === "rate_limit") {
          coolDownAccount(target.account_id, zalo.errorText(err));
          break;
        }
        db.update("targets", target.id, { updated_at: Date.now() });
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
  } catch (err) {
    logger.error("engine", `Loi kiem tra ket ban: ${err.message}`);
  }
}

/**
 * Khach chua dong y ket ban nhung da nhan tin truoc. Kenh hoi thoai da mo,
 * nen gui luon noi dung chien dich thay vi cho het so ngay cho.
 * Goi tu listener moi khi co tin nhan den.
 */
function handleIncomingFromPeer(accountId, uid) {
  const target = db.get(
    `SELECT t.id, t.phone, t.campaign_id, c.status AS campaign_status, c.reply_trigger
     FROM targets t
     JOIN campaigns c ON c.id = t.campaign_id
     WHERE t.account_id = :aid AND t.uid = :uid AND t.state = 'invited'
     LIMIT 1`,
    db.params({ aid: accountId, uid: String(uid) })
  );
  if (!target) return false;
  if (target.campaign_status !== "running") return false;
  if (!Number(target.reply_trigger)) return false;

  db.update("targets", target.id, {
    state: "reply_due",
    attempts: 0,
    next_attempt_at: 0,
    updated_at: Date.now(),
  });
  logger.info(
    "engine",
    `${target.phone} nhan tin khi chua ket ban, se gui noi dung chien dich ngay.`
  );
  broadcast("campaign:progress", {
    campaignId: target.campaign_id,
    targetId: target.id,
    result: "reply_due",
  });
  return true;
}

/** Danh dau da ket ban, goi tu listener hoac tu vong kiem tra. */
function markAccepted(accountId, uid) {
  const target = db.get(
    `SELECT * FROM targets WHERE account_id = :aid AND uid = :uid AND state = 'invited' LIMIT 1`,
    db.params({ aid: accountId, uid: String(uid) })
  );
  if (!target) return;
  db.update("targets", target.id, {
    state: "accepted",
    accepted_at: Date.now(),
    attempts: 0,
    next_attempt_at: 0,
    updated_at: Date.now(),
  });
  logger.info("engine", `${target.phone} da chap nhan ket ban.`);
  broadcast("campaign:progress", { campaignId: target.campaign_id, targetId: target.id, result: "accepted" });
}

function start() {
  if (running) return;
  running = true;
  tickTimer = setInterval(tick, TICK_MS);
  acceptTimer = setInterval(checkAcceptance, ACCEPT_CHECK_MS);
  logger.info("engine", "Bo lap lich da khoi dong.");
}

function stop() {
  running = false;
  if (tickTimer) clearInterval(tickTimer);
  if (acceptTimer) clearInterval(acceptTimer);
  tickTimer = null;
  acceptTimer = null;
}

module.exports = {
  start,
  stop,
  setBroadcast,
  assignTargets,
  markAccepted,
  handleIncomingFromPeer,
  tick,
};
