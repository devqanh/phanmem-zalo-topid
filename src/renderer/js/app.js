/* Khung ung dung: thanh dieu huong, dinh tuyen va dong bo su kien. */
(function () {
  "use strict";

  const { icon } = window.UI;

  const NAV = [
    { key: "dashboard", label: "Tổng quan", icon: "dashboard" },
    { key: "accounts", label: "Tài khoản Zalo", icon: "users" },
    { key: "campaigns", label: "Chiến dịch", icon: "megaphone" },
    { key: "testrun", label: "Chạy thử", icon: "zap" },
    { key: "queue", label: "Hàng đợi", icon: "listChecks" },
    { key: "messages", label: "Hội thoại", icon: "message", badge: "messages" },
    { key: "alerts", label: "Cảnh báo", icon: "bell", badge: "alerts" },
    { key: "logs", label: "Nhật ký", icon: "scroll" },
    { key: "settings", label: "Cài đặt", icon: "settings" },
  ];

  const state = {
    route: "dashboard",
    params: {},
    badges: { messages: 0, alerts: 0 },
    cleanup: null,
  };

  const main = document.getElementById("main");
  const updateBar = document.getElementById("updateBar");
  const navEl = document.getElementById("nav");
  document.getElementById("brandMark").innerHTML = icon("message", 23);

  function renderNav() {
    navEl.innerHTML = NAV.map((item) => {
      const count = item.badge ? state.badges[item.badge] : 0;
      return `<button class="nav-item ${state.route === item.key ? "active" : ""}" data-route="${item.key}">
        ${icon(item.icon, 19)}
        <span>${item.label}</span>
        ${count > 0 ? `<span class="nav-badge">${count > 99 ? "99+" : count}</span>` : ""}
      </button>`;
    }).join("");
    navEl.querySelectorAll("[data-route]").forEach((btn) => {
      btn.onclick = () => go(btn.dataset.route);
    });
  }

  async function go(route, params) {
    if (typeof state.cleanup === "function") {
      try {
        state.cleanup();
      } catch (_) {
        /* trang cu da go bo */
      }
      state.cleanup = null;
    }
    state.route = route;
    state.params = params || {};
    renderNav();
    main.scrollTop = 0;
    main.innerHTML = '<div class="page"><div class="empty"><div class="spinner" style="margin:0 auto"></div></div></div>';
    const page = window.Pages[route];
    if (!page) {
      main.innerHTML = '<div class="page"><div class="card">Trang không tồn tại.</div></div>';
      return;
    }
    const cleanup = await page.render(main, state.params, { go, refreshBadges });
    state.cleanup = typeof cleanup === "function" ? cleanup : null;
  }

  async function refreshBadges() {
    const res = await window.api.stats();
    if (!res || !res.ok) return;
    state.badges.messages = res.data.unreadMessages || 0;
    state.badges.alerts = res.data.unreadAlerts || 0;
    renderNav();
  }

  function reloadIfOn(routes) {
    if (routes.includes(state.route)) go(state.route, state.params);
  }

  /* ---------- Thanh bao cap nhat ---------- */
  let updateDismissed = false;

  function renderUpdateBar(st) {
    if (!st || updateDismissed || ["idle", "none", "checking", "unsupported", "error"].includes(st.stage)) {
      updateBar.innerHTML = "";
      return;
    }

    if (st.stage === "available") {
      updateBar.innerHTML = `<div class="update-bar">
        <span class="u-icon">${icon("refresh", 21)}</span>
        <div class="u-text">
          <div>Đã có bản cập nhật <b>${st.newVersion}</b> — bạn đang dùng ${st.currentVersion}.</div>
          <div class="u-sub">Tải về rồi cài đặt ngay trong ứng dụng, không cần tải thủ công.</div>
        </div>
        <button class="btn primary sm" data-u="download">Tải bản mới</button>
        <button class="u-close" data-u="close" title="Để sau">${icon("x", 16)}</button>
      </div>`;
    } else if (st.stage === "downloading") {
      updateBar.innerHTML = `<div class="update-bar">
        <span class="u-icon">${icon("refresh", 21)}</span>
        <div class="u-text">
          <div>Đang tải bản <b>${st.newVersion || ""}</b>… ${st.percent}%</div>
          <div class="u-progress mt-0" style="margin-top:6px"><i style="width:${st.percent}%"></i></div>
        </div>
      </div>`;
    } else if (st.stage === "ready") {
      updateBar.innerHTML = `<div class="update-bar ready">
        <span class="u-icon">${icon("checkCircle", 21)}</span>
        <div class="u-text">
          <div>Bản <b>${st.newVersion}</b> đã tải xong và sẵn sàng cài đặt.</div>
          <div class="u-sub">Ứng dụng sẽ đóng lại trong giây lát rồi tự mở lại sau khi cài xong.</div>
        </div>
        <button class="btn primary sm" data-u="install">Cài đặt &amp; khởi động lại</button>
        <button class="u-close" data-u="close" title="Để sau">${icon("x", 16)}</button>
      </div>`;
    }

    const bind = (key, fn) => {
      const el = updateBar.querySelector(`[data-u="${key}"]`);
      if (el) el.onclick = fn;
    };
    bind("download", () => window.api.update.download());
    bind("install", () => window.api.update.install());
    bind("close", () => {
      updateDismissed = true;
      updateBar.innerHTML = "";
    });
  }

  window.api.on("update:status", (st) => {
    if (st.stage === "available" || st.stage === "ready") updateDismissed = false;
    renderUpdateBar(st);
    if (state.route === "settings") go("settings");
  });

  window.api.update.status().then((res) => {
    if (res && res.ok) renderUpdateBar(res.data);
  });

  // Hien so phien ban that thay vi ghi cung trong HTML.
  window.api.appInfo().then((res) => {
    if (res && res.ok) {
      document.getElementById("appVersion").textContent = "Phiên bản " + res.data.version;
    }
  });

  window.api.on("alert:new", (payload) => {
    window.UI.toast(
      payload.title,
      payload.detail,
      payload.level === "error" ? "red" : payload.level === "warn" ? "amber" : ""
    );
    refreshBadges();
    reloadIfOn(["alerts", "dashboard"]);
  });

  window.api.on("accounts:changed", () => {
    refreshBadges();
    reloadIfOn(["accounts", "dashboard"]);
  });

  window.api.on("campaigns:changed", () => reloadIfOn(["campaigns", "dashboard"]));

  window.api.on("campaign:progress", () => {
    if (state.route === "queue" || state.route === "dashboard") {
      clearTimeout(window.__progressTimer);
      window.__progressTimer = setTimeout(() => reloadIfOn(["queue", "dashboard"]), 1200);
    }
  });

  window.api.on("messages:new", () => {
    refreshBadges();
    if (state.route === "messages" && window.Pages.messages.onIncoming) {
      window.Pages.messages.onIncoming();
    }
  });

  window.App = { go, refreshBadges };

  renderNav();
  go("dashboard");
  refreshBadges();
  setInterval(refreshBadges, 30000);
})();
