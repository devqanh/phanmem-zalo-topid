"use strict";

const fs = require("fs");
const path = require("path");
const { nativeImage } = require("electron");
const { Zalo, ThreadType, LoginQRCallbackEventType, FriendEventType } = require("zca-js");

const db = require("../db");
const { logger, alert } = require("../logger");

/** accountId -> { api, status, listenerOn } */
const live = new Map();
let broadcast = () => {};
let onFriendAccepted = () => {};

function setBroadcast(fn) {
  broadcast = fn;
}

function setFriendAcceptedHandler(fn) {
  onFriendAccepted = fn;
}

let onIncomingFromPeer = () => {};

function setIncomingHandler(fn) {
  onIncomingFromPeer = fn;
}

/**
 * Lay noi dung doc duoc tu mot tin nhan den.
 *
 * Zalo gui nhieu dang khac nhau: chuoi thuan cho tin van ban, object cho the
 * lien ket, va mot so tin he thong co content la ten lenh noi bo nhu
 * "sendBubbleMessage". Khong loc ra thi ten lenh do hien thang len man hinh
 * nhu mot tin nhan cua khach.
 */
const MSG_LABELS = {
  "chat.photo": "[Khách gửi ảnh]",
  "chat.gif": "[Khách gửi ảnh động]",
  "chat.sticker": "[Khách gửi sticker]",
  "chat.voice": "[Khách gửi tin thoại]",
  "chat.video.msg": "[Khách gửi video]",
  "share.file": "[Khách gửi tệp]",
  "chat.location": "[Khách gửi vị trí]",
  "chat.link": "[Khách gửi liên kết]",
};

function readIncoming(data) {
  const type = String(data.msgType || "");
  const c = data.content;

  // Ten lenh noi bo cua Zalo luon co dang sendXxx, khong phai chu khach go.
  const isActionName = (v) => typeof v === "string" && /^[a-z]+[A-Z][A-Za-z]*$/.test(v.trim());

  if (typeof c === "string" && c.trim() && !isActionName(c)) {
    return { text: c, isText: true };
  }
  if (c && typeof c === "object") {
    for (const key of ["title", "description", "text", "caption"]) {
      const v = c[key];
      if (typeof v === "string" && v.trim() && !isActionName(v)) return { text: v, isText: true };
    }
  }
  return {
    text: MSG_LABELS[type] || `[Tin nhắn dạng ${type || "không rõ"}]`,
    isText: false,
    raw: c,
    type,
  };
}

async function imageMetadataGetter(filePath) {
  try {
    const stat = fs.statSync(filePath);
    const img = nativeImage.createFromPath(filePath);
    const size = img.getSize();
    if (!size.width || !size.height) return { width: 1024, height: 1024, size: stat.size };
    return { width: size.width, height: size.height, size: stat.size };
  } catch (err) {
    logger.warn("zalo", `Khong doc duoc metadata anh ${filePath}: ${err.message}`);
    return null;
  }
}

function newZalo() {
  return new Zalo({
    selfListen: false,
    checkUpdate: false,
    logging: false,
    imageMetadataGetter,
  });
}

/**
 * Phan loai loi de scheduler quyet dinh cho bao lau, co canh bao hay khong.
 * Tra ve: list_full | rate_limit | auth | not_found | privacy | network | unknown
 *
 * Zalo tra loi bang tieng Viet CO DAU, nen moi mau chu o day deu phai co dau.
 * Cac ma so la can cu chac chan nhat, cau chu chi la luoi do phong khi Zalo
 * doi loi nhan hoac khong kem ma.
 */
function classifyError(err) {
  const msg = String((err && err.message) || err || "").toLowerCase();
  const code = err && typeof err.code === "number" ? err.code : null;

  // Danh sach loi moi dang treo cua nick da day. Khong phai loi cua so dien
  // thoai, cung khong phai bi phat: chi can thu hoi bot loi moi cu la gui tiep.
  if (code === 223 || /danh sách yêu cầu kết bạn đã đầy|friend request list is full/.test(msg)) {
    return "list_full";
  }
  if (
    code === 102 ||
    /spam|too many|rate|limit|quá nhiều|vượt quá|qu[aá] nhi[eề]u/.test(msg)
  ) {
    return "rate_limit";
  }
  if (code === 101 || code === 110 || /login|session|expired|unauthor|đăng nhập|token/.test(msg)) {
    return "auth";
  }
  // Ma 216 "User khong hop le" va 212 "Khong tim thay" deu nghia la so nay
  // khong co tai khoan Zalo hoac uid da doi.
  if (
    code === 216 ||
    code === 212 ||
    /not found|no user|invalid phone|user not exist|không tìm thấy|không hợp lệ/.test(msg)
  ) {
    return "not_found";
  }
  // Nguoi nhan chan ket ban hoac chan tin nhan tu nguoi la, hoac tai khoan ho
  // da bi Zalo khoa. Gui lai bao nhieu lan cung khong qua duoc.
  if (
    code === 251 ||
    code === 126 ||
    /privacy|block|permission|not allowed|chặn|không cho phép|không thể nhận|vi phạm chính sách/.test(msg)
  ) {
    return "privacy";
  }
  if (/timeout|network|econn|socket|fetch failed|enotfound|getaddrinfo/.test(msg)) {
    return "network";
  }
  return "unknown";
}

function errorText(err) {
  if (!err) return "Loi khong xac dinh";
  if (err.code !== undefined && err.code !== null) return `${err.message} (code ${err.code})`;
  return err.message || String(err);
}

function setStatus(accountId, status, detail) {
  db.update("accounts", accountId, {
    status,
    status_detail: detail || null,
    last_active_at: Date.now(),
  });
  const entry = live.get(accountId);
  if (entry) entry.status = status;
  broadcast("accounts:changed", { id: accountId, status });
}

function attachListener(accountId, api) {
  const entry = live.get(accountId);
  if (!entry || entry.listenerOn) return;

  api.listener.on("message", (message) => {
    try {
      if (message.isSelf) return;
      if (message.type !== ThreadType.User) return;
      const data = message.data || {};
      const parsed = readIncoming(data);
      if (!parsed.isText) {
        // Ghi lai dang chua doc duoc de con bo sung nhan dien ve sau.
        logger.info(
          "listener",
          `Tin nhan khong phai van ban, msgType=${parsed.type}, content=${JSON.stringify(parsed.raw).slice(0, 180)}`
        );
      }
      saveIncomingMessage(accountId, message.threadId, data.dName || "", parsed.text, data.msgId);
      onIncomingFromPeer(accountId, String(message.threadId));
    } catch (err) {
      logger.error("listener", `Loi xu ly tin nhan den: ${err.message}`);
    }
  });

  api.listener.on("friend_event", (event) => {
    try {
      const type = event && event.type;
      const uid =
        (event && event.data && (event.data.userId || event.data.uid || event.data.toUid)) || null;
      if (!uid) return;
      if (type === FriendEventType.ADD) {
        onFriendAccepted(accountId, String(uid));
      } else if (type === FriendEventType.REJECT_REQUEST) {
        broadcast("friend:rejected", { accountId, uid: String(uid) });
      }
    } catch (err) {
      logger.error("listener", `Loi xu ly su kien ket ban: ${err.message}`);
    }
  });

  api.listener.on("closed", () => {
    setStatus(accountId, "offline", "Mat ket noi toi Zalo");
  });

  api.listener.onError?.((err) => {
    logger.error("listener", `Account ${accountId}: ${errorText(err)}`);
  });

  api.listener.start();
  entry.listenerOn = true;
}

function saveIncomingMessage(accountId, threadId, peerName, content, msgId) {
  const now = Date.now();
  const target = db.get(
    "SELECT phone, name, campaign_id FROM targets WHERE uid = :uid AND account_id = :aid LIMIT 1",
    db.params({ uid: threadId, aid: accountId })
  );
  const phone = target ? target.phone : null;
  const name = peerName || (target && target.name) || "";

  db.txSync(() => {
    db.insert("messages", {
      account_id: accountId,
      thread_id: threadId,
      phone,
      peer_name: name,
      direction: "in",
      content,
      attachments: "[]",
      msg_id: msgId ? String(msgId) : null,
      campaign_id: target ? target.campaign_id : null,
      kind: "incoming",
      created_at: now,
    });
    db.run(
    `INSERT INTO threads (account_id, thread_id, peer_name, phone, last_message, last_at, unread, campaign_id)
     VALUES (:aid, :tid, :name, :phone, :msg, :ts, 1, :cid)
     ON CONFLICT(account_id, thread_id) DO UPDATE SET
       peer_name = COALESCE(NULLIF(:name, ''), threads.peer_name),
       phone = COALESCE(threads.phone, :phone),
       last_message = :msg,
       last_at = :ts,
       unread = threads.unread + 1`,
    db.params({
      aid: accountId,
      tid: threadId,
      name,
      phone,
      msg: content.slice(0, 500),
      ts: now,
        cid: target ? target.campaign_id : null,
      })
    );
  });

  broadcast("messages:new", { accountId, threadId, content, peerName: name });
}

function recordOutgoing(accountId, threadId, content, attachments, kind, campaignId, msgId) {
  const now = Date.now();
  const target = db.get(
    "SELECT phone, name FROM targets WHERE uid = :uid AND account_id = :aid LIMIT 1",
    db.params({ uid: threadId, aid: accountId })
  );
  db.txSync(() => {
    db.insert("messages", {
      account_id: accountId,
      thread_id: threadId,
      phone: target ? target.phone : null,
      peer_name: target ? target.name : "",
      direction: "out",
      content,
      attachments: JSON.stringify(attachments || []),
      msg_id: msgId ? String(msgId) : null,
      campaign_id: campaignId || null,
      kind,
      created_at: now,
    });
    db.run(
    `INSERT INTO threads (account_id, thread_id, peer_name, phone, last_message, last_at, unread, campaign_id)
     VALUES (:aid, :tid, :name, :phone, :msg, :ts, 0, :cid)
     ON CONFLICT(account_id, thread_id) DO UPDATE SET
       last_message = :msg,
       last_at = :ts,
       phone = COALESCE(threads.phone, :phone),
       campaign_id = COALESCE(threads.campaign_id, :cid)`,
    db.params({
      aid: accountId,
      tid: threadId,
      name: target ? target.name || "" : "",
      phone: target ? target.phone : null,
      msg: (content || "[Tep dinh kem]").slice(0, 500),
      ts: now,
        cid: campaignId || null,
      })
    );
  });
  broadcast("messages:new", { accountId, threadId, content, outgoing: true });
}

/** Dang nhap bang QR. onEvent nhan {stage, image, name, avatar, message}. */
async function loginWithQR(onEvent) {
  const zalo = newZalo();
  const qrPath = path.join(require("os").tmpdir(), `zalo-qr-${Date.now()}.png`);
  let credentials = null;

  const api = await zalo.loginQR({ qrPath }, (event) => {
    switch (event.type) {
      case LoginQRCallbackEventType.QRCodeGenerated:
        onEvent({ stage: "qr", image: event.data.image });
        break;
      case LoginQRCallbackEventType.QRCodeScanned:
        onEvent({
          stage: "scanned",
          name: event.data.display_name,
          avatar: event.data.avatar,
        });
        break;
      case LoginQRCallbackEventType.QRCodeExpired:
        onEvent({ stage: "expired" });
        break;
      case LoginQRCallbackEventType.QRCodeDeclined:
        onEvent({ stage: "declined" });
        break;
      case LoginQRCallbackEventType.GotLoginInfo:
        credentials = {
          cookie: event.data.cookie,
          imei: event.data.imei,
          userAgent: event.data.userAgent,
        };
        break;
      default:
        break;
    }
  });

  try {
    fs.unlinkSync(qrPath);
  } catch (_) {
    /* file QR tam, xoa duoc thi tot */
  }

  const uid = String(await api.getOwnId());
  let profile = {};
  try {
    const info = await api.fetchAccountInfo();
    profile = (info && info.profile) || {};
  } catch (err) {
    logger.warn("zalo", `Khong lay duoc thong tin tai khoan: ${errorText(err)}`);
  }

  const existing = db.get("SELECT * FROM accounts WHERE uid = :uid", db.params({ uid }));
  const row = {
    uid,
    display_name: profile.displayName || profile.zaloName || "Tai khoan Zalo",
    phone: profile.phoneNumber || null,
    avatar: profile.avatar || null,
    credentials: credentials ? JSON.stringify(credentials) : null,
    status: "online",
    status_detail: null,
    error_count: 0,
    enabled: 1,
    last_active_at: Date.now(),
  };

  let accountId;
  if (existing) {
    accountId = existing.id;
    if (!credentials) delete row.credentials;
    db.update("accounts", accountId, row);
  } else {
    accountId = db.insert("accounts", {
      ...row,
      daily_quota: 80,
      sent_today: 0,
      quota_date: null,
      cooldown_until: 0,
      next_action_at: 0,
      created_at: Date.now(),
    });
  }

  live.set(accountId, { api, status: "online", listenerOn: false });
  attachListener(accountId, api);
  broadcast("accounts:changed", { id: accountId, status: "online" });
  onEvent({ stage: "done", accountId, name: row.display_name });
  return accountId;
}

/** Dang nhap lai bang phien da luu. */
async function restore(account) {
  if (!account.credentials) {
    setStatus(account.id, "offline", "Chua co phien dang nhap, can quet QR lai");
    return false;
  }
  try {
    const zalo = newZalo();
    const api = await zalo.login(JSON.parse(account.credentials));
    live.set(account.id, { api, status: "online", listenerOn: false });
    attachListener(account.id, api);
    setStatus(account.id, "online", null);
    db.update("accounts", account.id, { error_count: 0 });
    logger.info("zalo", `Khoi phuc phien: ${account.display_name}`);
    return true;
  } catch (err) {
    const kind = classifyError(err);
    setStatus(account.id, "error", errorText(err));
    alert(
      "error",
      `Khong khoi phuc duoc phien "${account.display_name}"`,
      kind === "auth"
        ? "Phien dang nhap het han. Hay quet lai ma QR cho tai khoan nay."
        : errorText(err),
      { accountId: account.id }
    );
    return false;
  }
}

async function restoreAll() {
  const accounts = db.all("SELECT * FROM accounts WHERE enabled = 1");
  for (const acc of accounts) {
    await restore(acc);
  }
}

function getApi(accountId) {
  const entry = live.get(accountId);
  return entry ? entry.api : null;
}

function isOnline(accountId) {
  return live.has(accountId);
}

async function logout(accountId) {
  const entry = live.get(accountId);
  if (entry) {
    try {
      await entry.api.listener.stop();
    } catch (_) {
      /* listener co the da dung */
    }
    live.delete(accountId);
  }
  setStatus(accountId, "offline", "Da dang xuat");
}

function stopAll() {
  for (const [id, entry] of live.entries()) {
    try {
      entry.api.listener.stop();
    } catch (_) {
      /* dang tat ung dung */
    }
    live.delete(id);
  }
}

module.exports = {
  ThreadType,
  setBroadcast,
  setFriendAcceptedHandler,
  setIncomingHandler,
  readIncoming,
  loginWithQR,
  restore,
  restoreAll,
  getApi,
  isOnline,
  logout,
  stopAll,
  setStatus,
  classifyError,
  errorText,
  recordOutgoing,
  saveIncomingMessage,
};
