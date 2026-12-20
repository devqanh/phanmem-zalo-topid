/* Trang Canh bao: nhung truong hop khong gui duoc can xu ly. */
(function () {
  "use strict";
  const U = window.UI;
  window.Pages = window.Pages || {};

  const LEVEL = {
    error: { tone: "red", label: "Lỗi" },
    warn: { tone: "amber", label: "Cảnh báo" },
    info: { tone: "blue", label: "Thông tin" },
  };

  window.Pages.alerts = {
    async render(root, _params, ctx) {
      const alerts = await U.call(window.api.alerts.list(200));
      if (!alerts) return;
      const unread = alerts.filter((a) => !a.read_at).length;

      root.innerHTML = `<div class="page">
        <div class="page-head">
          <div>
            <h1>Cảnh <span class="accent">báo</span></h1>
            <p>Các trường hợp gửi lỗi, số không có Zalo, nick bị giới hạn hoặc mất phiên đăng nhập.</p>
          </div>
          <div class="spacer"></div>
          <div class="page-head-actions">
            ${unread ? `<button class="btn" data-act="read">${U.icon("check", 17)} Đánh dấu đã đọc (${unread})</button>` : ""}
            ${alerts.length ? `<button class="btn danger" data-act="clear">${U.icon("trash", 17)} Xoá tất cả</button>` : ""}
          </div>
        </div>
        ${alerts.length
          ? `<div class="table-wrap"><table>
              <thead><tr><th>Mức</th><th>Nội dung</th><th class="col-opt">Liên quan</th><th>Thời điểm</th></tr></thead>
              <tbody>${alerts.map((a) => {
                const lv = LEVEL[a.level] || LEVEL.info;
                return `<tr${a.read_at ? "" : ' style="background:#fcfdff"'}>
                  <td><span class="pill ${lv.tone} sm"><span class="dot"></span>${lv.label}</span></td>
                  <td><div style="font-weight:600;color:var(--ink-2)">${U.esc(a.title)}</div>
                      <div class="small muted">${U.esc(a.detail || "")}</div></td>
                  <td class="small muted col-opt">${U.esc([a.account_name, a.campaign_name].filter(Boolean).join(" · ") || "—")}</td>
                  <td class="small muted nowrap">${U.fmtDateTime(a.created_at)}</td>
                </tr>`;
              }).join("")}</tbody></table></div>`
          : `<div class="card">${U.empty("shield", "Không có cảnh báo nào", "Khi một số điện thoại không gửi được hoặc nick bị Zalo giới hạn, thông báo sẽ hiện ở đây.")}</div>`}
      </div>`;

      const readBtn = root.querySelector('[data-act="read"]');
      if (readBtn) {
        readBtn.onclick = async () => {
          await U.call(window.api.alerts.markAllRead(), "Không cập nhật được");
          ctx.refreshBadges();
          ctx.go("alerts");
        };
      }
      const clearBtn = root.querySelector('[data-act="clear"]');
      if (clearBtn) {
        clearBtn.onclick = async () => {
          const yes = await U.confirmDialog("Xoá toàn bộ cảnh báo?", "Danh sách cảnh báo sẽ được dọn sạch. Nhật ký hệ thống vẫn giữ nguyên.", "Xoá tất cả");
          if (!yes) return;
          await U.call(window.api.alerts.clear(), "Không xoá được");
          ctx.refreshBadges();
          ctx.go("alerts");
        };
      }
    },
  };
})();
