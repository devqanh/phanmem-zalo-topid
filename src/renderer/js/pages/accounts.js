/* Trang Tai khoan Zalo. */
(function () {
  "use strict";
  const U = window.UI;
  window.Pages = window.Pages || {};

  const STATUS = {
    online: { tone: "green", label: "Đã kết nối" },
    offline: { tone: "", label: "Ngoại tuyến" },
    error: { tone: "red", label: "Lỗi phiên đăng nhập" },
  };

  function openQRModal(onDone) {
    let unsubscribe = null;
    const m = U.modal({
      title: "Thêm tài khoản Zalo",
      subtitle: "Mở Zalo trên điện thoại, vào Thêm → Quét mã QR rồi quét mã bên dưới.",
      body: `<div class="qr-stage" id="qrStage">
        <div class="qr-frame"><div class="spinner"></div></div>
        <p class="muted small" id="qrHint">Đang lấy mã QR từ Zalo…</p>
      </div>`,
      footer: `<button class="btn" data-x="close">Đóng</button>`,
      dismissable: false,
      onMount: ({ root, close }) => {
        root.querySelector('[data-x="close"]').onclick = () => {
          if (unsubscribe) unsubscribe();
          close();
        };
      },
    });

    const stage = m.root.querySelector("#qrStage");
    const setStage = (html) => {
      stage.innerHTML = html;
    };

    unsubscribe = window.api.on("qr:event", (ev) => {
      if (ev.stage === "qr") {
        const src = String(ev.image).startsWith("data:") ? ev.image : `data:image/png;base64,${ev.image}`;
        setStage(`<div class="qr-frame"><img src="${U.esc(src)}" alt="Mã QR đăng nhập Zalo"></div>
          <p class="muted small">Mã có hiệu lực trong khoảng một phút. Nếu hết hạn, hãy đóng và mở lại cửa sổ này.</p>`);
      } else if (ev.stage === "scanned") {
        setStage(`<div class="qr-frame">${U.avatar(ev.avatar, ev.name)}</div>
          <div><div style="font-weight:700;font-size:16px">${U.esc(ev.name || "")}</div>
          <p class="muted small mt-0">Đã quét xong. Hãy bấm <b>Đồng ý</b> trên điện thoại để hoàn tất.</p></div>`);
      } else if (ev.stage === "expired") {
        setStage(`<div class="notice amber">${U.icon("clock", 19)}<div>Mã QR đã hết hạn. Hãy đóng cửa sổ này rồi bấm Thêm tài khoản lần nữa.</div></div>`);
      } else if (ev.stage === "declined") {
        setStage(`<div class="notice red">${U.icon("x", 19)}<div>Bạn đã từ chối đăng nhập trên điện thoại.</div></div>`);
      } else if (ev.stage === "done") {
        setStage(`<div class="notice">${U.icon("checkCircle", 19)}<div>Đã thêm tài khoản <b>${U.esc(ev.name)}</b> thành công.</div></div>`);
      }
    });

    window.api.accounts.loginQR().then((res) => {
      if (unsubscribe) unsubscribe();
      if (!res.ok) {
        setStage(`<div class="notice red">${U.icon("alert", 19)}<div>${U.esc(res.error)}</div></div>`);
        return;
      }
      setTimeout(() => {
        m.close();
        onDone();
      }, 900);
    });
  }

  function accountRow(a) {
    const st = STATUS[a.status] || STATUS.offline;
    const cooling = a.cooldown_until && a.cooldown_until > Date.now();
    return `<div class="account-box">
      ${U.avatar(a.avatar, a.display_name)}
      <div class="account-meta">
        <div class="account-name">${U.esc(a.display_name || "Tài khoản Zalo")}</div>
        <div class="account-sub">
          ${a.phone ? U.esc(a.phone) + " · " : ""}Đã gửi hôm nay <b>${a.sent_today || 0}</b>/${a.daily_quota} lời mời
          ${a.status_detail ? " · " + U.esc(a.status_detail) : ""}
        </div>
        ${cooling ? `<div class="pill amber sm mt-16"><span class="dot"></span>Đang nghỉ tới ${U.fmtTime(a.cooldown_until)}</div>` : ""}
      </div>
      <div class="row">
        <span class="pill ${st.tone}"><span class="dot"></span>${st.label}</span>
        <button class="btn sm" data-act="quota" data-id="${a.id}">${U.icon("settings", 15)} Hạn mức</button>
        ${a.status === "online"
          ? `<button class="btn sm" data-act="logout" data-id="${a.id}">${U.icon("logout", 15)} Ngắt</button>`
          : `<button class="btn sm" data-act="reconnect" data-id="${a.id}">${U.icon("refresh", 15)} Kết nối lại</button>`}
        <button class="btn sm danger" data-act="remove" data-id="${a.id}">${U.icon("trash", 15)}</button>
      </div>
    </div>`;
  }

  function quotaModal(account, reload) {
    U.modal({
      title: `Hạn mức của "${account.display_name}"`,
      subtitle: "Số lời mời kết bạn tối đa mà nick này được gửi trong một ngày.",
      body: `<div class="field">
          <label>Lời mời tối đa mỗi ngày</label>
          <input class="input" type="number" min="1" max="200" id="q" value="${account.daily_quota}">
          <div class="hint">Zalo giới hạn số lời mời kết bạn mỗi ngày. Đặt càng cao thì nguy cơ khoá nick càng lớn; mức an toàn thường là 20–40.</div>
        </div>
        <div class="field">
          <label class="switch">
            <input type="checkbox" id="en" ${account.enabled ? "checked" : ""}>
            <span class="track"></span>
            <span>Cho phép nick này tham gia chiến dịch</span>
          </label>
        </div>`,
      footer: `<button class="btn" data-x="no">Huỷ</button><button class="btn primary" data-x="yes">Lưu</button>`,
      onMount: ({ root, close }) => {
        root.querySelector('[data-x="no"]').onclick = close;
        root.querySelector('[data-x="yes"]').onclick = async () => {
          const quota = Number(root.querySelector("#q").value) || account.daily_quota;
          const enabled = root.querySelector("#en").checked;
          await U.call(window.api.accounts.update(account.id, { daily_quota: quota, enabled }), "Không lưu được");
          close();
          reload();
        };
      },
    });
  }

  window.Pages.accounts = {
    async render(root, params, ctx) {
      const reload = () => ctx.go("accounts");
      const accounts = await U.call(window.api.accounts.list());
      if (!accounts) return;

      root.innerHTML = `<div class="page">
        <div class="page-head">
          <div>
            <h1>Tài khoản <span class="accent">Zalo</span></h1>
            <p>Đăng nhập nhiều nick để chia đều số lượng lời mời, giảm nguy cơ bị khoá tài khoản.</p>
          </div>
          <div class="spacer"></div>
          <div class="page-head-actions">
            <button class="btn primary" data-act="add">${U.icon("plus", 17)} Thêm tài khoản Zalo</button>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <div class="card-icon blue">${U.icon("users", 23)}</div>
            <div class="spacer">
              <h3 class="card-title">Danh sách nick</h3>
              <p class="card-sub">Phiên đăng nhập được lưu lại, lần mở app sau sẽ tự kết nối lại.</p>
            </div>
          </div>
          ${accounts.length
            ? accounts.map(accountRow).join("")
            : U.empty("userPlus", "Chưa có tài khoản nào", "Bấm Thêm tài khoản Zalo rồi quét mã QR bằng điện thoại để bắt đầu.")}
        </div>

        <div class="card">
          <div class="card-head">
            <div class="card-icon amber">${U.icon("shield", 23)}</div>
            <div class="spacer">
              <h3 class="card-title">Lưu ý khi dùng nhiều nick</h3>
            </div>
          </div>
          <div class="notice amber">${U.icon("alert", 19)}<div>
            Đây là công cụ dùng API Zalo không chính thức. Gửi quá nhiều lời mời trong thời gian ngắn có thể khiến nick bị hạn chế hoặc khoá.
            Nên để hạn mức thấp, bật giãn cách thời gian và chỉ gửi trong giờ hành chính.
          </div></div>
        </div>
      </div>`;

      root.querySelector('[data-act="add"]').onclick = () => openQRModal(reload);

      root.querySelectorAll("[data-act]").forEach((btn) => {
        const id = Number(btn.dataset.id);
        const act = btn.dataset.act;
        if (!id) return;
        btn.onclick = async () => {
          const account = accounts.find((a) => a.id === id);
          if (act === "quota") return quotaModal(account, reload);
          if (act === "logout") {
            await U.call(window.api.accounts.logout(id), "Không ngắt được");
            return reload();
          }
          if (act === "reconnect") {
            btn.innerHTML = '<span class="spinner"></span> Đang kết nối';
            btn.disabled = true;
            const okRes = await U.call(window.api.accounts.reconnect(id), "Không kết nối lại được");
            if (okRes) U.toast("Đã kết nối lại", account.display_name, "green");
            return reload();
          }
          if (act === "remove") {
            const yes = await U.confirmDialog(
              "Xoá tài khoản này?",
              `Nick "${account.display_name}" sẽ bị gỡ khỏi ứng dụng. Các số điện thoại đang gán cho nick sẽ được chia lại cho nick khác.`,
              "Xoá tài khoản"
            );
            if (!yes) return;
            await U.call(window.api.accounts.remove(id), "Không xoá được");
            return reload();
          }
        };
      });

      if (params && params.openQR) openQRModal(reload);
    },
  };
})();
