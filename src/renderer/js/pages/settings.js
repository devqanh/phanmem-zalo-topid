/* Trang Cai dat va thong tin ung dung. */
(function () {
  "use strict";
  const U = window.UI;
  window.Pages = window.Pages || {};

  window.Pages.settings = {
    async render(root, _params, ctx) {
      const info = await U.call(window.api.appInfo());
      const upd = await U.call(window.api.update.status());

      root.innerHTML = `<div class="page">
        <div class="page-head">
          <div>
            <h1>Cài <span class="accent">đặt</span></h1>
            <p>Thông tin ứng dụng và nơi lưu dữ liệu trên máy của bạn.</p>
          </div>
        </div>

        <div class="card" id="updateCard"></div>

        <div class="card">
          <div class="card-head">
            <div class="card-icon blue">${U.icon("folder", 23)}</div>
            <div class="spacer">
              <h3 class="card-title">Dữ liệu ứng dụng</h3>
              <p class="card-sub">Tài khoản, danh sách số điện thoại và lịch sử tin nhắn được lưu trong một tệp cơ sở dữ liệu trên máy, không gửi đi đâu khác.</p>
            </div>
          </div>
          <div class="field">
            <label>Thư mục dữ liệu</label>
            <input class="input mono" readonly value="${U.esc(info ? info.userData : "")}">
            <div class="hint">Sao lưu thư mục này là sao lưu toàn bộ dữ liệu. Hãy giữ kín vì nó chứa phiên đăng nhập Zalo.</div>
          </div>
          <button class="btn" data-act="open">${U.icon("folder", 17)} Mở thư mục dữ liệu</button>
        </div>

        <div class="card">
          <div class="card-head">
            <div class="card-icon green">${U.icon("info", 23)}</div>
            <div class="spacer">
              <h3 class="card-title">Quy trình hoạt động</h3>
              <p class="card-sub">Mỗi số điện thoại đi qua các bước sau.</p>
            </div>
          </div>
          <ol class="muted" style="line-height:2;padding-left:20px;margin:0">
            <li>Tra số điện thoại trên Zalo để lấy tài khoản tương ứng.</li>
            <li>Gửi lời mời kết bạn kèm lời nhắn, giãn cách ngẫu nhiên giữa các lần gửi.</li>
            <li>Theo dõi tới khi khách bấm đồng ý, rồi gửi tin nhắn kèm ảnh hoặc video.</li>
            <li>Quá số ngày chờ mà khách chưa đồng ý thì thu hồi lời mời và nhắn thẳng.</li>
            <li>Gửi lỗi thì tự chờ rồi thử lại; hết số lần thử sẽ hiện cảnh báo.</li>
          </ol>
        </div>

        <div class="card">
          <div class="card-head">
            <div class="card-icon amber">${U.icon("shield", 23)}</div>
            <div class="spacer"><h3 class="card-title">Lưu ý quan trọng</h3></div>
          </div>
          <div class="notice amber">${U.icon("alert", 19)}<div>
            Ứng dụng dùng API Zalo không chính thức (thư viện zca-js). Zalo không cho phép tự động hoá tài khoản cá nhân,
            nên nick có thể bị hạn chế hoặc khoá. Hãy dùng hạn mức thấp, giãn cách rộng, nội dung tin nhắn tự nhiên
            và chỉ liên hệ những người đã đồng ý nhận thông tin từ bạn.
          </div></div>
          <p class="small muted mt-16">Phiên bản ${U.esc(info ? info.version : "0.1.0")} · Electron ${U.esc(info ? info.electron : "")}</p>
        </div>
      </div>`;

      root.querySelector('[data-act="open"]').onclick = () => {
        if (info) window.api.openPath(info.userData);
      };

      /* ---------- Thẻ cập nhật phần mềm ---------- */
      const card = root.querySelector("#updateCard");

      function updateBody(st) {
        const stage = st ? st.stage : "idle";
        let status;
        let actions = `<button class="btn" data-u="check">${U.icon("refresh", 17)} Kiểm tra cập nhật</button>`;

        if (stage === "checking") {
          status = `<div class="row"><span class="spinner"></span><span class="muted">Đang kiểm tra bản mới…</span></div>`;
          actions = "";
        } else if (stage === "available") {
          status = `<div class="notice blue">${U.icon("refresh", 19)}<div>Đã có bản <b>${U.esc(st.newVersion)}</b>. Bấm tải về để cập nhật ngay trong ứng dụng.</div></div>`;
          actions = `<button class="btn primary" data-u="download">${U.icon("refresh", 17)} Tải bản ${U.esc(st.newVersion)}</button>`;
        } else if (stage === "downloading") {
          status = `<div class="muted">Đang tải bản ${U.esc(st.newVersion || "")}… ${st.percent}%</div>
            <div class="progress mt-16"><i class="active" style="width:${st.percent}%"></i></div>`;
          actions = "";
        } else if (stage === "ready") {
          status = `<div class="notice">${U.icon("checkCircle", 19)}<div>Bản <b>${U.esc(st.newVersion)}</b> đã tải xong. Cài đặt xong ứng dụng sẽ tự mở lại.</div></div>`;
          actions = `<button class="btn primary" data-u="install">${U.icon("checkCircle", 17)} Cài đặt &amp; khởi động lại</button>`;
        } else if (stage === "none") {
          status = `<div class="notice">${U.icon("checkCircle", 19)}<div>Bạn đang dùng phiên bản mới nhất.</div></div>`;
        } else if (stage === "unsupported") {
          status = `<div class="notice amber">${U.icon("info", 19)}<div>Chỉ bản đã cài đặt mới tự cập nhật được. Khi chạy từ mã nguồn, hãy dùng <span class="mono">git pull</span>.</div></div>`;
          actions = "";
        } else if (stage === "error") {
          status = `<div class="notice red">${U.icon("alert", 19)}<div>Không kiểm tra được cập nhật: ${U.esc(st.error || "")}</div></div>`;
        } else {
          status = `<div class="muted">Chưa kiểm tra lần nào trong phiên này.</div>`;
        }

        card.innerHTML = `
          <div class="card-head">
            <div class="card-icon indigo">${U.icon("refresh", 23)}</div>
            <div class="spacer">
              <h3 class="card-title">Cập nhật phần mềm</h3>
              <p class="card-sub">Bản mới được tải thẳng từ GitHub của dự án. Ứng dụng tự kiểm tra lúc khởi động và sáu giờ một lần.</p>
            </div>
            <span class="pill sm"><span class="dot"></span>Phiên bản ${U.esc(st ? st.currentVersion : "")}</span>
          </div>
          ${status}
          ${actions ? `<div class="mt-16">${actions}</div>` : ""}
          ${st && st.checkedAt ? `<p class="small muted mt-16">Kiểm tra lần cuối lúc ${U.fmtDateTime(st.checkedAt)}</p>` : ""}`;

        const bind = (key, fn) => {
          const el = card.querySelector(`[data-u="${key}"]`);
          if (el) el.onclick = fn;
        };
        bind("check", async () => {
          updateBody({ ...(st || {}), stage: "checking" });
          const res = await U.call(window.api.update.check(), "Không kiểm tra được");
          updateBody(res || st);
        });
        bind("download", async () => {
          updateBody({ ...st, stage: "downloading", percent: 0 });
          await window.api.update.download();
        });
        bind("install", () => window.api.update.install());
      }

      updateBody(upd);
      void ctx;
    },
  };
})();
