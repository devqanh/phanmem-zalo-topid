"use strict";

const fs = require("fs");

const db = require("../db");
const zalo = require("../zalo/client");
const { logger } = require("../logger");
const { normalizePhone } = require("../import");

let broadcast = () => {};

function setBroadcast(fn) {
  broadcast = fn;
}

/** Mo ta tung buoc de giao dien hien danh sach truoc khi chay. */
const STEP_LABELS = {
  account: "Kiểm tra nick Zalo",
  find: "Tra số điện thoại trên Zalo",
  status: "Đọc trạng thái kết bạn hiện tại",
  invite: "Gửi lời mời kết bạn",
  verify: "Xác nhận lời mời đã gửi đi",
  message: "Gửi tin nhắn thử",
  recall: "Thu hồi lời mời vừa gửi",
};

function emit(step) {
  broadcast("test:progress", step);
  return step;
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
      "Người nhận chặn nhận lời mời hoặc tin nhắn từ người lạ. Chiến dịch thật sẽ ghi cảnh báo cho trường hợp này.",
    network: "Không kết nối được tới Zalo. Kiểm tra mạng rồi thử lại.",
    unknown: null,
  };
  return { kind, text, hint: hints[kind] || null };
}

/**
 * Chay thu luong tren mot so dien thoai that.
 * options: { accountId, phone, doInvite, doMessage, doRecall, message, media }
 */
async function run(options) {
  const results = [];
  const started = Date.now();
  const push = (step) => {
    results.push(step);
    emit(step);
    return step;
  };

  const run1 = async (key, fn, optional) => {
    const at = Date.now();
    emit({ key, label: STEP_LABELS[key], status: "running" });
    try {
      const detail = await fn();
      return push({
        key,
        label: STEP_LABELS[key],
        status: "ok",
        detail,
        ms: Date.now() - at,
      });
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
      results: [
        {
          key: "find",
          label: STEP_LABELS.find,
          status: "fail",
          detail: `"${options.phone}" không phải số điện thoại hợp lệ.`,
        },
      ],
      ms: 0,
    };
  }

  const context = { phone, uid: null, invited: false };

  try {
    const account = await run1("account", async () => {
      const row = db.get(
        "SELECT * FROM accounts WHERE id = :id",
        db.params({ id: options.accountId })
      );
      if (!row) throw new Error("Chưa chọn nick Zalo để chạy thử.");
      if (!zalo.getApi(row.id)) {
        throw new Error(`Nick "${row.display_name}" chưa đăng nhập. Hãy kết nối lại trước khi thử.`);
      }
      return `Dùng nick "${row.display_name}"`;
    });
    const accountId = options.accountId;
    const api = zalo.getApi(accountId);
    void account;

    const found = await run1("find", async () => {
      const user = await api.findUser(phone);
      if (!user || !user.uid) throw new Error("Không tìm thấy tài khoản Zalo cho số này.");
      context.uid = String(user.uid);
      context.name = user.display_name || user.zalo_name || "";
      context.avatar = user.avatar || null;
      return `Tìm thấy "${context.name || "không rõ tên"}" (ID ${context.uid})`;
    });
    void found;

    const relation = await run1("status", async () => {
      const st = await api.getFriendRequestStatus(context.uid);
      context.isFriend = Number(st && st.is_friend) === 1;
      context.isRequested = Number(st && st.is_requested) === 1;
      if (context.isFriend) return "Đã là bạn bè — chiến dịch thật sẽ bỏ qua bước mời và nhắn tin luôn.";
      if (context.isRequested) return "Đã có lời mời đang chờ người này đồng ý.";
      return "Chưa kết bạn và chưa có lời mời nào.";
    });
    void relation;

    if (options.doInvite && !context.isFriend && !context.isRequested) {
      await run1("invite", async () => {
        await api.sendFriendRequest(options.friendMessage || "Xin chào, mình muốn kết bạn.", context.uid);
        context.invited = true;
        return "Đã gửi lời mời kết bạn.";
      });

      await run1(
        "verify",
        async () => {
          await new Promise((r) => setTimeout(r, 2000));
          const st = await api.getFriendRequestStatus(context.uid);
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
        detail: context.isFriend ? "Bỏ qua vì đã là bạn bè." : "Bỏ qua vì đã có lời mời đang chờ.",
      });
    }

    if (options.doMessage) {
      await run1("message", async () => {
        const media = (options.media || []).filter((p) => p && fs.existsSync(p));
        const content = { msg: options.message || "" };
        if (media.length) content.attachments = media;
        if (!content.msg && !media.length) throw new Error("Chưa nhập nội dung tin nhắn thử.");
        const res = await api.sendMessage(content, context.uid, zalo.ThreadType.User);
        const msgId = res && res.message ? res.message.msgId : null;
        zalo.recordOutgoing(accountId, context.uid, options.message || "", media, "test", null, msgId);
        return media.length
          ? `Đã gửi tin nhắn kèm ${media.length} tệp.`
          : "Đã gửi tin nhắn.";
      });
    }

    if (options.doRecall && context.invited) {
      await run1(
        "recall",
        async () => {
          await api.undoFriendRequest(context.uid);
          return "Đã thu hồi lời mời để trả về trạng thái ban đầu.";
        },
        true
      );
    }

    logger.info("test", `Chay thu ${phone}: hoan tat`);
    return { ok: true, results, ms: Date.now() - started, uid: context.uid, name: context.name };
  } catch (err) {
    logger.warn("test", `Chay thu ${phone} dung lai: ${zalo.errorText(err)}`);
    return { ok: false, results, ms: Date.now() - started };
  }
}

module.exports = { run, setBroadcast, STEP_LABELS };
