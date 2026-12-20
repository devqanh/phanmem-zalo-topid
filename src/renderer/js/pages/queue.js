/* Trang Hang doi: xem toan bo viec sap chay va dang cho. */
(function () {
  "use strict";
  const U = window.UI;
  window.Pages = window.Pages || {};

  const TABS = [
    { key: "active", label: "Đang chạy" },
    { key: "waiting", label: "Chờ đồng ý" },
    { key: "ready", label: "Chờ gửi tin" },
    { key: "done", label: "Đã xong" },
    { key: "problem", label: "Có vấn đề" },
  ];

  const STATE_META = {
    pending: { tone: "", label: "Chờ gửi lời mời" },
    invited: { tone: "amber", label: "Đã mời, chờ đồng ý" },
    reply_due: { tone: "indigo", label: "Khách nhắn trước, chờ gửi" },
    accepted: { tone: "indigo", label: "Đã kết bạn" },
    messaged: { tone: "green", label: "Đã gửi tin" },
    direct_sent: { tone: "blue", label: "Đã nhắn thẳng" },
    failed: { tone: "red", label: "Lỗi" },
    no_zalo: { tone: "red", label: "Không có Zalo" },
  };

  /** Mo ta viec sap toi cua mot muc tieu. */
  function nextAction(t) {
    const now = Date.now();
    if (t.state === "pending") {
      if (!t.account_id) return "Chưa phân bổ nick";
      if (t.next_attempt_at > now) return "Thử lại " + U.fmtRelativeFuture(t.next_attempt_at);
      return "Sắp gửi lời mời";
    }
    if (t.state === "invited") {
      const due = (t.invited_at || 0) + Math.round((t.wait_days || 0) * 86400000);
      if (due <= now) return "Sắp nhắn thẳng";
      return "Nhắn thẳng " + U.fmtRelativeFuture(due);
    }
    if (t.state === "reply_due") return "Sắp gửi nội dung cho khách đã nhắn";
    if (t.state === "accepted") {
      const due = (t.accepted_at || 0) + (t.accept_delay_min || 0) * 60000;
      if (due <= now) return "Sắp gửi tin nhắn";
      return "Gửi tin " + U.fmtRelativeFuture(due);
    }
    return "—";
  }

  function row(t) {
    const meta = STATE_META[t.state] || STATE_META.pending;
    const cooling = t.account_cooldown && t.account_cooldown > Date.now();
    return `<tr>
      <td class="num mono">${U.esc(t.phone)}</td>
      <td class="ellipsis" title="${U.esc(t.name || t.display_name || "")}">${U.esc(t.name || t.display_name || "—")}</td>
      <td class="ellipsis col-opt" title="${U.esc(t.campaign_name || "")}">${U.esc(t.campaign_name || "—")}</td>
      <td>${t.account_name ? U.esc(t.account_name) : '<span class="muted">Chưa phân bổ</span>'}
        ${cooling ? '<br><span class="pill amber sm"><span class="dot"></span>Nick đang nghỉ</span>' : ""}</td>
      <td><span class="pill ${meta.tone} sm"><span class="dot"></span>${meta.label}</span></td>
      <td class="small">${U.esc(nextAction(t))}</td>
      <td class="small muted ellipsis col-wide" title="${U.esc(t.last_error || "")}">${U.esc(t.last_error || "")}</td>
    </tr>`;
  }

  window.Pages.queue = {
    async render(root, _params, ctx) {
      let tab = "active";
      let page = 1;
      let pageSize = 50;

      root.innerHTML = `<div class="page">
        <div class="page-head">
          <div>
            <h1>Hàng đợi <span class="accent">xử lý</span></h1>
            <p>Toàn bộ số điện thoại đang trong quy trình, kèm việc sắp được thực hiện tiếp theo.</p>
          </div>
          <div class="spacer"></div>
          <div class="page-head-actions">
            <button class="btn" data-act="reload">${U.icon("refresh", 17)} Làm mới</button>
          </div>
        </div>
        <div class="toolbar">
          <div class="seg" id="tabs"></div>
          <div class="spacer"></div>
          <span class="small muted" id="count"></span>
        </div>
        <div id="body"></div>
      </div>`;

      const $ = (s) => root.querySelector(s);

      async function load() {
        const res = await U.call(
          window.api.queue.list({ state: tab, limit: pageSize, offset: (page - 1) * pageSize })
        );
        if (!res) return;

        const total = res.counts[tab] || 0;
        const pages = Math.max(1, Math.ceil(total / pageSize));
        if (page > pages) {
          page = pages;
          return load();
        }

        $("#tabs").innerHTML = TABS.map(
          (t) => `<button class="${t.key === tab ? "active" : ""}" data-tab="${t.key}">${t.label} (${res.counts[t.key]})</button>`
        ).join("");
        $("#tabs").querySelectorAll("[data-tab]").forEach((b) => {
          b.onclick = () => {
            tab = b.dataset.tab;
            page = 1;
            load();
          };
        });
        $("#count").textContent = `${total} dòng`;
        $("#body").innerHTML = res.rows.length
          ? `<div class="table-wrap"><table>
              <thead><tr><th>Số điện thoại</th><th>Tên</th><th class="col-opt">Chiến dịch</th><th>Nick phụ trách</th><th>Trạng thái</th><th>Việc tiếp theo</th><th class="col-wide">Lỗi</th></tr></thead>
              <tbody>${res.rows.map(row).join("")}</tbody></table></div>
             ${U.pager({ page, pageSize, total })}`
          : `<div class="card">${U.empty("listChecks", "Hàng đợi trống", "Chưa có số điện thoại nào ở trạng thái này.")}</div>`;

        U.bindPager($("#body"), {
          page,
          pageSize,
          total,
          onChange: (p) => {
            page = p;
            load();
          },
          onSize: (n) => {
            pageSize = n;
            page = 1;
            load();
          },
        });
      }

      $('[data-act="reload"]').onclick = load;
      await load();
      const timer = setInterval(load, 20000);
      void ctx;
      return () => clearInterval(timer);
    },
  };
})();
