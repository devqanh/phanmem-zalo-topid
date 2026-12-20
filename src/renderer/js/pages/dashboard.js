/* Trang Tong quan. */
(function () {
  "use strict";
  const U = window.UI;
  window.Pages = window.Pages || {};

  function accountCard(accounts) {
    const online = accounts.filter((a) => a.status === "online");
    const rows = accounts.slice(0, 4).map((a) => {
      const tone = a.status === "online" ? "green" : a.status === "error" ? "red" : "";
      const label = a.status === "online" ? "Đã kết nối" : a.status === "error" ? "Lỗi phiên" : "Ngoại tuyến";
      return `<div class="account-box">
        ${U.avatar(a.avatar, a.display_name, true)}
        <div class="account-meta">
          <div class="account-name">${U.esc(a.display_name || "Tài khoản Zalo")}</div>
          <div class="account-sub">Hạn mức ${a.daily_quota} lời mời/ngày · đã gửi hôm nay ${a.sent_today || 0}</div>
        </div>
        <span class="pill ${tone}"><span class="dot"></span>${label}</span>
      </div>`;
    }).join("");

    return `<div class="card">
      <div class="card-head">
        <div class="card-icon blue">${U.icon("users", 23)}</div>
        <div class="spacer">
          <h3 class="card-title">Tài khoản Zalo</h3>
          <p class="card-sub">Các nick dùng để gửi lời mời kết bạn và nhắn tin cho khách.</p>
        </div>
        <span class="pill ${online.length ? "green" : "amber"}"><span class="dot"></span>${online.length}/${accounts.length} sẵn sàng</span>
      </div>
      ${accounts.length ? rows : `<div class="notice amber">${U.icon("alert", 19)}<div>Chưa có tài khoản nào. Hãy thêm ít nhất một nick Zalo trước khi chạy chiến dịch.</div></div>`}
      ${accounts.length > 4 ? `<p class="small muted mt-16">và ${accounts.length - 4} tài khoản khác…</p>` : ""}
      <div class="mt-16"><button class="btn primary" data-act="add-account">${U.icon("plus", 17)} Thêm tài khoản Zalo</button></div>
    </div>`;
  }

  function campaignCard(campaigns) {
    const running = campaigns.filter((c) => c.status === "running");
    const rows = (running.length ? running : campaigns).slice(0, 4).map((c) => {
      const s = c.stats;
      const done = s.messaged + s.direct_sent;
      const pct = s.total ? Math.round((done / s.total) * 100) : 0;
      const tone = c.status === "running" ? "green" : c.status === "paused" ? "amber" : c.status === "done" ? "blue" : "";
      const label = { running: "Đang chạy", paused: "Tạm dừng", done: "Hoàn tất", draft: "Nháp" }[c.status] || c.status;
      return `<div class="account-box" style="display:block">
        <div class="row">
          <div class="account-meta">
            <div class="account-name">${U.esc(c.name)}</div>
            <div class="account-sub">${s.total} số · đã kết bạn ${s.accepted + done} · đã nhắn ${done}</div>
          </div>
          <span class="pill ${tone}"><span class="dot"></span>${label}</span>
        </div>
        <div class="progress mt-16">
          <i class="done" style="width:${pct}%"></i>
          <i class="active" style="width:${s.total ? Math.round((s.invited / s.total) * 100) : 0}%"></i>
          <i class="bad" style="width:${s.total ? Math.round(((s.failed + s.no_zalo) / s.total) * 100) : 0}%"></i>
        </div>
      </div>`;
    }).join("");

    return `<div class="card">
      <div class="card-head">
        <div class="card-icon indigo">${U.icon("megaphone", 23)}</div>
        <div class="spacer">
          <h3 class="card-title">Chiến dịch</h3>
          <p class="card-sub">Danh sách số điện thoại được chia đều cho các nick, gửi giãn cách tự động.</p>
        </div>
        <span class="pill ${running.length ? "green" : ""}"><span class="dot"></span>${running.length} đang chạy</span>
      </div>
      ${campaigns.length ? rows : `<div class="notice blue">${U.icon("info", 19)}<div>Chưa có chiến dịch nào. Tạo chiến dịch, nhập danh sách số điện thoại rồi bấm chạy.</div></div>`}
      <div class="mt-16"><button class="btn" data-act="go-campaigns">${U.icon("chevron", 17)} Quản lý chiến dịch</button></div>
    </div>`;
  }

  function todayCard(stats) {
    const t = stats.targets;
    const tiles = [
      { label: "Đã gửi lời mời", value: stats.sentToday, icon: "userPlus", tone: "" },
      { label: "Đang chờ đồng ý", value: t.invited, icon: "clock", tone: "amber" },
      { label: "Đã kết bạn", value: t.accepted + t.messaged, icon: "checkCircle", tone: "green" },
      { label: "Tin đã gửi hôm nay", value: stats.messagesToday, icon: "send", tone: "blue" },
      { label: "Lỗi / không có Zalo", value: t.failed + t.no_zalo, icon: "alert", tone: "red" },
    ];
    return `<div class="card">
      <div class="card-head">
        <div class="card-icon green">${U.icon("inbox", 23)}</div>
        <div class="spacer">
          <h3 class="card-title">Hôm nay</h3>
          <p class="card-sub">Kết quả kết bạn và nhắn tin tính tới thời điểm hiện tại.</p>
        </div>
      </div>
      <div class="stat-row">
        ${tiles.map((x) => `<div class="stat ${x.tone}">
          <div class="stat-label">${U.icon(x.icon, 16)} ${x.label}</div>
          <div class="stat-value">${x.value}</div>
        </div>`).join("")}
      </div>
    </div>`;
  }

  function alertCard(alerts) {
    if (!alerts.length) {
      return `<div class="card">
        <div class="card-head"><div class="card-icon green">${U.icon("shield", 23)}</div>
        <div class="spacer"><h3 class="card-title">Cảnh báo gần đây</h3>
        <p class="card-sub">Mọi thứ đang chạy bình thường, chưa có lỗi nào cần xử lý.</p></div></div>
      </div>`;
    }
    return `<div class="card">
      <div class="card-head">
        <div class="card-icon red">${U.icon("bell", 23)}</div>
        <div class="spacer">
          <h3 class="card-title">Cảnh báo gần đây</h3>
          <p class="card-sub">Những trường hợp không gửi được cần bạn xem lại.</p>
        </div>
        <button class="btn sm" data-act="go-alerts">Xem tất cả</button>
      </div>
      ${alerts.slice(0, 5).map((a) => `<div class="account-box">
        <div class="card-icon ${a.level === "error" ? "red" : a.level === "warn" ? "amber" : "blue"}" style="width:38px;height:38px;flex:0 0 38px;border-radius:11px">${U.icon("alert", 18)}</div>
        <div class="account-meta">
          <div class="account-name">${U.esc(a.title)}</div>
          <div class="account-sub">${U.esc(a.detail || "")}</div>
        </div>
        <span class="small muted nowrap">${U.fmtRelative(a.created_at)}</span>
      </div>`).join("")}
    </div>`;
  }

  window.Pages.dashboard = {
    async render(root, _params, ctx) {
      const [stats, accounts, campaigns, alerts] = await Promise.all([
        U.call(window.api.stats()),
        U.call(window.api.accounts.list()),
        U.call(window.api.campaigns.list()),
        U.call(window.api.alerts.list(10)),
      ]);
      if (!stats) return;

      root.innerHTML = `<div class="page">
        <div class="page-head">
          <div>
            <h1>Xin chào, <span class="accent">anh/chị</span></h1>
            <p>Công cụ tự động gửi lời mời kết bạn Zalo theo danh sách số điện thoại và chăm sóc khách sau khi kết bạn.</p>
          </div>
          <div class="spacer"></div>
          <div class="page-head-actions">
            <button class="btn" data-act="go-messages">${U.icon("message", 17)} Hộp tin nhắn${stats.unreadMessages ? ` (${stats.unreadMessages})` : ""}</button>
          </div>
        </div>
        <div class="grid-2">
          ${accountCard(accounts || [])}
          ${campaignCard(campaigns || [])}
        </div>
        <div class="mt-16">${todayCard(stats)}</div>
        <div class="mt-16">${alertCard(alerts || [])}</div>
      </div>`;

      root.querySelector('[data-act="add-account"]').onclick = () => ctx.go("accounts", { openQR: true });
      root.querySelector('[data-act="go-campaigns"]').onclick = () => ctx.go("campaigns");
      root.querySelector('[data-act="go-messages"]').onclick = () => ctx.go("messages");
      const goAlerts = root.querySelector('[data-act="go-alerts"]');
      if (goAlerts) goAlerts.onclick = () => ctx.go("alerts");
    },
  };
})();
