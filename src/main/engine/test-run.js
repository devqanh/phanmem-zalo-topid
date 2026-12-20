"use strict";

const fs = require("fs");
const path = require("path");

const db = require("../db");
const zalo = require("../zalo/client");
const { logger } = require("../logger");
const { normalizePhone } = require("../import");

let broadcast = () => {};

function setBroadcast(fn) {
  broadcast = fn;
}

const STEP_LABELS = {
  script: "Kiểm tra kịch bản chiến dịch",
  account: "Kiểm tra nick Zalo",
  find: "Tra số điện thoại trên Zalo",
  status: "Đọc trạng thái kết bạn hiện tại",
  invite: "Gửi lời mời kết bạn",
  verify: "Xác nhận lời mời đã gửi đi",
  message: "Gửi thử tin nhắn của chiến dịch",
  recall: "Thu hồi lời mời vừa gửi",
};

function parseMedia(json) {
  try {
    const list = JSON.parse(json || "[]");
    return Array.isArray(list) ? list : [];
  } catch (_) {
    return [];
  }
}

function describeError(err) {
  const kind = zalo.classifyError(err);
  const text = zalo.errorText(err);
  const hints = {
    rate_limit:
      "Zalo đang giới hạn thao tác của nick này. Hãy chờ ít nhất 30 phút rồi thử lại, và hạ hạn mức trong chiến dịch.",
    auth: "Phiên đăng nhập đã hết hạn. Vào trang Tài khoản Zalo và quét lại mã QR.",
    not_found: "Số điện thoại này không có tài khoản Zalo, hoặc đã ẩn khỏi tìm kiếm bằng số.",
    privacy:
      "Người nhận chặn nhận lời mời hoặc tin nhắn từ người lạ. Khi chạy thật, chiến dịch sẽ ghi cảnh báo cho trường hợp này.",
    network: "Không kết nối được tới Zalo. Kiểm tra mạng rồi thử lại.",
    unknown: null,
  };
  return { kind, text, hint: hints[kind] || null };
}

/**
 * Chay thu dung kich ban cua mot chien dich tren mot so dien thoai that.
 * options: { campaignId, accountId, phone, doInvite, doMessage, messageKind, doRecall }
 */
async function run(options) {
  const results = [];
  const started = Date.now();

  const push = (step) => {
    results.push(step);
    broadcast("test:progress", step);
    return step;
  };

  const run1 = async (key, fn, optional) => {
    const at = Date.now();
    broadcast("test:progress", { key, label: STEP_LABELS[key], status: "running" });
    try {
      const detail = await fn();
      return push({ key, label: STEP_LABELS[key], status: "ok", detail, ms: Date.now() - at });
    } catch (err) {
      const info = describeError(err);
      push({
        key,
        label: STEP_LABELS[key],
        status: optional ? "warn" : "fail",
        detail: info.text,
        hint: info.hint,
        kind: info.kind,
        ms: Date.now() - at,
      });
      if (!optional) throw err;
      return null;
    }
  };

  const phone = normalizePhone(options.phone);
  if (!phone) {
    return {
      ok: false,
      ms: 0,
      results: [
        {
          key: "find",
          label: STEP_LABELS.find,
          status: "fail",
          detail: `"${options.phone}" không phải số điện thoại hợp lệ.`,
        },
      ],
    };
  }

  const ctx = { phone, uid: null, invited: false };
  const useDirect = options.messageKind === "direct";

  try {
    const campaign = db.get(
      "SELECT * FROM campaigns WHERE id = :id",
      db.params({ id: options.campaignId })
    );

    await run1("script", async () => {
      if (!campaign) throw new Error("Chưa chọn chiến dịch để chạy thử.");
      const problems = [];
      if (!campaign.friend_msg || !campaign.friend_msg.trim()) {
        problems.push("chưa có lời nhắn kèm lời mời kết bạn");
      }
      if (!campaign.followup_msg || !campaign.followup_msg.trim()) {
        problems.push("chưa có tin nhắn gửi sau khi khách đồng ý");
      }
      const allMedia = parseMedia(campaign.followup_media).concat(parseMedia(campaign.direct_media));
      const missing = allMedia.filter((p) => !fs.existsSync(p));
      if (missing.length) {
        problems.push(
          `${missing.length} tệp đính kèm không còn trên máy (${missing
            .map((p) => path.basename(p))
            .slice(0, 3)
            .join(", ")})`
        );
      }
      if (problems.length) throw new Error(`Kịch bản chưa chạy được: ${problems.join("; ")}.`);

      const mediaCount = parseMedia(campaign.followup_media).length;
      return `Kịch bản "${campaign.name}" hợp lệ. Tin sau kết bạn kèm ${mediaCount} tệp, chờ ${campaign.wait_days} ngày rồi nhắn thẳng.`;
    });

    await run1("account", async () => {
      const row = db.get("SELECT * FROM accounts WHERE id = :id", db.params({ id: options.accountId }));
      if (!row) throw new Error("Chưa chọn nick Zalo để chạy thử.");
      if (!zalo.getApi(row.id)) {
        throw new Error(`Nick "${row.display_name}" chưa đăng nhập. Hãy kết nối lại trước khi thử.`);
      }
      return `Dùng nick "${row.display_name}"`;
    });

    const accountId = options.accountId;
    const api = zalo.getApi(accountId);

    await run1("find", async () => {
      const user = await api.findUser(phone);
      if (!user || !user.uid) throw new Error("Không tìm thấy tài khoản Zalo cho số này.");
      ctx.uid = String(user.uid);
      ctx.name = user.display_name || user.zalo_name || "";
      return `Tìm thấy "${ctx.name || "không rõ tên"}" (ID ${ctx.uid})`;
    });

    await run1("status", async () => {
      const st = await api.getFriendRequestStatus(ctx.uid);
      ctx.isFriend = Number(st && st.is_friend) === 1;
      ctx.isRequested = Number(st && st.is_requested) === 1;
      if (ctx.isFriend) return "Đã là bạn bè — khi chạy thật, chiến dịch sẽ bỏ qua bước mời và nhắn tin luôn.";
      if (ctx.isRequested) return "Đã có lời mời đang chờ người này đồng ý.";
      return "Chưa kết bạn và chưa có lời mời nào.";
    });

    if (options.doInvite && !ctx.isFriend && !ctx.isRequested) {
      await run1("invite", async () => {
        await api.sendFriendRequest(campaign.friend_msg, ctx.uid);
        ctx.invited = true;
        return `Đã gửi lời mời kèm lời nhắn: "${campaign.friend_msg.slice(0, 80)}${campaign.friend_msg.length > 80 ? "…" : ""}"`;
      });

      await run1(
        "verify",
        async () => {
          await new Promise((r) => setTimeout(r, 2000));
          const st = await api.getFriendRequestStatus(ctx.uid);
          if (Number(st && st.is_requested) === 1) return "Zalo xác nhận lời mời đang chờ người nhận đồng ý.";
          if (Number(st && st.is_friend) === 1) return "Người này đã đồng ý kết bạn ngay.";
          return "Zalo chưa ghi nhận lời mời. Có thể do cài đặt riêng tư của người nhận.";
        },
        true
      );
    } else if (options.doInvite) {
      push({
        key: "invite",
        label: STEP_LABELS.invite,
        status: "skip",
        detail: ctx.isFriend ? "Bỏ qua vì đã là bạn bè." : "Bỏ qua vì đã có lời mời đang chờ.",
      });
    }

    if (options.doMessage) {
      await run1("message", async () => {
        const text = useDirect ? campaign.direct_msg || campaign.followup_msg : campaign.followup_msg;
        const media = parseMedia(useDirect ? campaign.direct_media : campaign.followup_media).filter((p) =>
          fs.existsSync(p)
        );
        const content = { msg: text || "" };
        if (media.length) content.attachments = media;
        if (!content.msg && !media.length) throw new Error("Nội dung tin nhắn của chiến dịch đang để trống.");

        const res = await api.sendMessage(content, ctx.uid, zalo.ThreadType.User);
        const msgId = res && res.message ? res.message.msgId : null;
        zalo.recordOutgoing(accountId, ctx.uid, text || "", media, "test", campaign.id, msgId);
        const label = useDirect ? "tin nhắn thẳng" : "tin nhắn sau khi kết bạn";
        return media.length
          ? `Đã gửi ${label} kèm ${media.length} tệp đính kèm.`
          : `Đã gửi ${label}.`;
      });
    }

    if (options.doRecall && ctx.invited) {
      await run1(
        "recall",
        async () => {
          await api.undoFriendRequest(ctx.uid);
          return "Đã thu hồi lời mời để trả về trạng thái ban đầu.";
        },
        true
      );
    }

    logger.info("test", `Chay thu chien dich ${options.campaignId} voi ${phone}: hoan tat`);
    return { ok: true, results, ms: Date.now() - started, uid: ctx.uid, name: ctx.name };
  } catch (err) {
    logger.warn("test", `Chay thu ${phone} dung lai: ${zalo.errorText(err)}`);
    return { ok: false, results, ms: Date.now() - started };
  }
}

module.exports = { run, setBroadcast, STEP_LABELS };
