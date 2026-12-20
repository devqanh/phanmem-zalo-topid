/* Dung bo du lieu lon, sat thuc te de do hieu nang. */
const db = require("../src/main/db");

function seed(opts) {
  const {
    accounts = 5,
    campaigns = 5,
    targetsPerCampaign = 2044,
    threads = 400,
    messagesPerThread = 14,
    alerts = 600,
    logs = 3000,
  } = opts || {};
  const now = Date.now();
  const accIds = [];
  const campIds = [];

  db.run("BEGIN");

  for (let i = 1; i <= accounts; i++) {
    accIds.push(
      db.insert("accounts", {
        uid: "uid" + i,
        display_name: "Nick phụ trách số " + i,
        phone: "09" + String(10000000 + i),
        status: i <= accounts - 1 ? "online" : "error",
        status_detail: i === accounts ? "Phiên đăng nhập hết hạn" : null,
        enabled: 1,
        daily_quota: 80,
        sent_today: 12 * i,
        quota_date: new Date().toISOString().slice(0, 10),
        cooldown_until: 0,
        next_action_at: 0,
        created_at: now,
      })
    );
  }

  const STATES = ["pending", "invited", "accepted", "messaged", "direct_sent", "failed", "no_zalo"];
  const LONG = "Trung tâm GDNN Giao thông vận tải An Giang (tên cũ là Trường Kỹ Thuật Nghiệp Vụ Giao Thông Vận Tải An Giang)";
  const LONG_ERR = "Zalo từ chối gửi tin nhắn tới người lạ vì cài đặt riêng tư của người nhận, đã thử lại 3 lần và dừng";

  for (let c = 1; c <= campaigns; c++) {
    const cid = db.insert("campaigns", {
      name: "Chiến dịch khách hàng đợt " + c,
      status: c === 1 ? "running" : c === 2 ? "paused" : "draft",
      friend_msg: "Xin chào, mình là Trung Tâm Việt, rất mong được kết nối với anh/chị.",
      followup_msg: "Cảm ơn anh/chị đã kết bạn. Em xin gửi bảng giá và tài liệu giới thiệu ạ.",
      followup_media: "[]",
      direct_msg: "",
      direct_media: "[]",
      wait_days: 3,
      accept_delay_min: 5,
      min_delay: 30,
      max_delay: 90,
      daily_quota: 80,
      work_start: 8,
      work_end: 21,
      recall_before_direct: 1,
      max_attempts: 3,
      retry_base_min: 10,
      created_at: now - c * 86400000,
      updated_at: now,
    });
    campIds.push(cid);

    for (let i = 0; i < targetsPerCampaign; i++) {
      const st = STATES[i % STATES.length];
      const seq = c * 100000 + i;
      db.run(
        `INSERT OR IGNORE INTO targets
          (campaign_id, phone, name, note, account_id, uid, display_name, state,
           invited_at, accepted_at, messaged_at, attempts, next_attempt_at, last_error, created_at, updated_at)
         VALUES (:cid, :phone, :name, :note, :aid, :uid, :dn, :st, :inv, :acc, :msg, :att, 0, :err, :ts, :ts)`,
        {
          ":cid": cid,
          ":phone": "09" + String(10000000 + seq).slice(0, 8),
          ":name": i % 3 === 0 ? LONG + " " + i : "Trung tâm lái xe " + i,
          ":note": "An Giang — Trường đào tạo lái xe — 853/37 Bình Đức 4, Long Xuyên",
          ":aid": accIds[i % accIds.length],
          ":uid": st === "pending" ? null : String(500000 + seq),
          ":dn": st === "pending" ? null : "Khách " + i,
          ":st": st,
          ":inv": st === "pending" ? null : now - 2 * 86400000,
          ":acc": ["accepted", "messaged"].includes(st) ? now - 3600000 : null,
          ":msg": st === "messaged" ? now - 1800000 : null,
          ":att": st === "failed" ? 3 : 0,
          ":err": st === "failed" ? LONG_ERR : null,
          ":ts": now,
        }
      );
    }
  }

  for (let t = 1; t <= threads; t++) {
    const aid = accIds[t % accIds.length];
    const tid = String(900000 + t);
    db.run(
      `INSERT OR IGNORE INTO threads (account_id, thread_id, peer_name, phone, last_message, last_at, unread, campaign_id)
       VALUES (:a,:t,:n,:p,:m,:ts,:u,:c)`,
      {
        ":a": aid,
        ":t": tid,
        ":n": t % 4 === 0 ? LONG : "Khách hàng số " + t,
        ":p": "09" + String(20000000 + t),
        ":m": "Cho mình hỏi khoá học này học mấy buổi và học phí bao nhiêu vậy ạ",
        ":ts": now - t * 60000,
        ":u": t % 5 === 0 ? 3 : 0,
        ":c": campIds[t % campIds.length],
      }
    );
    for (let m = 0; m < messagesPerThread; m++) {
      db.insert("messages", {
        account_id: aid,
        thread_id: tid,
        phone: "09" + String(20000000 + t),
        peer_name: "Khách hàng số " + t,
        direction: m % 2 ? "in" : "out",
        content:
          m % 3 === 0
            ? "Cảm ơn anh/chị đã kết bạn. Em xin gửi bảng giá khoá học tháng 12 ạ. Nếu anh/chị cần tư vấn thêm thì nhắn em nhé."
            : "Dạ vâng ạ",
        attachments: m % 4 === 0 ? '["D:/anh/bang-gia.jpg"]' : "[]",
        campaign_id: campIds[t % campIds.length],
        kind: m % 2 ? "incoming" : "followup",
        created_at: now - (threads - t) * 60000 - m * 1000,
      });
    }
  }

  for (let a = 1; a <= alerts; a++) {
    db.insert("alerts", {
      level: a % 3 === 0 ? "error" : a % 3 === 1 ? "warn" : "info",
      title: "Không gửi được tới 09" + String(30000000 + a),
      detail: LONG_ERR,
      account_id: accIds[a % accIds.length],
      campaign_id: campIds[a % campIds.length],
      target_id: null,
      read_at: a % 4 === 0 ? now : null,
      created_at: now - a * 30000,
    });
  }

  for (let l = 1; l <= logs; l++) {
    db.insert("logs", {
      level: l % 5 === 0 ? "warn" : "info",
      scope: "engine",
      message: "Da phan bo " + l + " so dien thoai cho cac nick, " + LONG_ERR,
      created_at: now - l * 10000,
    });
  }

  db.run("COMMIT");

  return {
    accounts: accIds,
    campaigns: campIds,
    counts: {
      targets: Number(db.get("SELECT COUNT(*) c FROM targets").c),
      messages: Number(db.get("SELECT COUNT(*) c FROM messages").c),
      threads: Number(db.get("SELECT COUNT(*) c FROM threads").c),
      alerts: Number(db.get("SELECT COUNT(*) c FROM alerts").c),
      logs: Number(db.get("SELECT COUNT(*) c FROM logs").c),
    },
  };
}

module.exports = { seed };
